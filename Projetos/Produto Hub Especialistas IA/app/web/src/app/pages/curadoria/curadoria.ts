import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HubApiService } from '../../core/hub-api.service';
import { CuradoriaConfig, Parecer } from '../../core/models';
import { copiarTexto } from '../../core/markdown';
import { ImagensCaso } from '../../shared/imagens-caso/imagens-caso';

// 'processando' = sincrono (replay/llm); 'aguardando' = fila (polling do agente)
type Estado = 'form' | 'processando' | 'aguardando' | 'resultado';

@Component({
  selector: 'app-curadoria',
  imports: [FormsModule, RouterLink, ImagensCaso],
  templateUrl: './curadoria.html',
  styleUrl: './curadoria.scss',
})
export class Curadoria implements OnDestroy {
  private api = inject(HubApiService);

  estado = signal<Estado>('form');
  erro = signal<string | null>(null);
  parecer = signal<Parecer | null>(null);
  caseIdAtual = signal<string | null>(null);

  private pollingId: ReturnType<typeof setInterval> | null = null;

  ticketOriginal = signal<File | null>(null);
  ticketCuradoria = signal<File | null>(null);
  anexos = signal<File[]>([]);
  /** Prints avulsos (selecionados ou colados) e envio visual ao agente. */
  imagens = signal<File[]>([]);
  enviarImagens = signal(false);
  caseId = signal('');
  observacoes = signal('');
  /** Dicas do analista: o que o parecer precisa cobrir (opcional). */
  pontos = signal('');

  config = signal<CuradoriaConfig>({
    permitirDocumentacao: true,
    permitirBaseConhecimento: true,
    permitirLogs: false,
    permitirCodigo: false,
    permitirDeParaCodigoDoc: false,
    resultado: 'parecer',
  });

  /** Controla quais cartoes estao expandidos. */
  abertos = signal<Record<string, boolean>>({ resumoExecutivo: true });

  podeAnalisar = computed(
    () => !!this.ticketOriginal() && !!this.ticketCuradoria(),
  );

  /**
   * Garante exibicao como texto. Se um campo vier como objeto (bug do modelo),
   * converte para "Chave: valor" em vez de mostrar "[object Object]".
   */
  txt(valor: unknown): string {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'string') return valor;
    if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
    if (Array.isArray(valor)) return valor.map((v) => `- ${this.txt(v)}`).join('\n');
    if (typeof valor === 'object') {
      return Object.entries(valor as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${this.txt(v)}`)
        .join('\n\n');
    }
    return String(valor);
  }

  onTicketOriginal(e: Event): void {
    this.ticketOriginal.set(this.primeiroArquivo(e));
  }
  onTicketCuradoria(e: Event): void {
    this.ticketCuradoria.set(this.primeiroArquivo(e));
  }
  onAnexos(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.anexos.set(input.files ? Array.from(input.files) : []);
  }

  toggleConfig(chave: keyof CuradoriaConfig): void {
    const atual = this.config();
    if (chave === 'resultado') return;
    this.config.set({ ...atual, [chave]: !atual[chave] });
  }

  setResultado(valor: 'parecer' | 'parecer_kcs'): void {
    this.config.set({ ...this.config(), resultado: valor });
  }

  toggleCartao(chave: string): void {
    const atual = this.abertos();
    this.abertos.set({ ...atual, [chave]: !atual[chave] });
  }

  analisar(): void {
    if (!this.podeAnalisar()) return;
    this.pararPolling();
    this.erro.set(null);

    // Gera/define o identificador ANTES de enviar, para exibir na tela ja no
    // estado "processando" e permitir rastrear no log desde o inicio.
    const id = this.caseId().trim() || this.gerarId();
    this.caseIdAtual.set(id);
    this.estado.set('processando');

    this.api
      .analisarCuradoria({
        caseId: id,
        ticketOriginal: this.ticketOriginal()!,
        ticketCuradoria: this.ticketCuradoria()!,
        anexos: this.anexos(),
        imagens: this.imagens(),
        enviarImagens: this.enviarImagens(),
        observacoes: this.observacoes().trim() || undefined,
        pontos: this.pontos().trim() || undefined,
        config: this.config(),
      })
      .subscribe({
        next: (resp) => {
          if (resp.modo === 'sincrono' && resp.parecer) {
            // replay/llm: parecer ja pronto
            this.parecer.set(resp.parecer);
            this.estado.set('resultado');
          } else if (resp.modo === 'assincrono' && resp.caseId) {
            // fila: aguardar o agente processar e fazer polling
            this.caseIdAtual.set(resp.caseId);
            this.estado.set('aguardando');
            this.iniciarPolling(resp.caseId);
          } else {
            this.erro.set(resp.erro || 'Resposta inesperada do servidor.');
            this.estado.set('form');
          }
        },
        error: (err) => {
          this.erro.set(err?.error?.erro || 'Falha ao executar a analise.');
          this.estado.set('form');
        },
      });
  }

  /** No modo fila, consulta o status a cada 4s ate ficar pronto. */
  private iniciarPolling(caseId: string): void {
    this.pollingId = setInterval(() => {
      this.api.consultarStatus(caseId).subscribe({
        next: (st) => {
          if (st.status === 'pronto' && st.parecer) {
            this.pararPolling();
            this.parecer.set(st.parecer);
            this.estado.set('resultado');
          } else if (st.status === 'erro') {
            this.pararPolling();
            this.erro.set(st.erro || 'O agente registrou um erro ao processar.');
            this.estado.set('form');
          }
          // 'pendente'/'processando': continua aguardando
        },
        error: () => {
          // erro de rede transitorio: mantem o polling
        },
      });
    }, 4000);
  }

  private pararPolling(): void {
    if (this.pollingId) {
      clearInterval(this.pollingId);
      this.pollingId = null;
    }
  }

  cancelarAguardo(): void {
    this.pararPolling();
    this.estado.set('form');
  }

  novaAnalise(): void {
    this.pararPolling();
    this.parecer.set(null);
    this.caseIdAtual.set(null);
    this.feedbackEnviado.set(null);
    this.estado.set('form');
  }

  ngOnDestroy(): void {
    this.pararPolling();
  }

  // ------------------------- exportacao -------------------------

  copiarParecer(): void {
    const p = this.parecer();
    if (p) copiarTexto(this.montarMarkdown(p));
  }

  baixarMarkdown(): void {
    const p = this.parecer();
    if (!p) return;
    this.baixar(`parecer-${p.caseId}.md`, this.montarMarkdown(p), 'text/markdown');
  }

  baixarJson(): void {
    const p = this.parecer();
    if (!p) return;
    this.baixar(`parecer-${p.caseId}.json`, JSON.stringify(p, null, 2), 'application/json');
  }

  copiarOrientacao(): void {
    const p = this.parecer();
    if (p) copiarTexto(p.secoes.orientacaoAvaliador);
  }

  copiarNovaConsulta(): void {
    const p = this.parecer();
    if (p) copiarTexto(this.txt(p.secoes.novaConsultaSugerida));
  }

  // ------------------------- feedback -------------------------

  feedbackEnviado = signal<boolean | null>(null); // null=nao enviado, true=util, false=nao util

  darFeedback(util: boolean): void {
    const p = this.parecer();
    if (!p) return;
    this.feedbackEnviado.set(util);
    this.api.enviarFeedback(p.caseId, util).subscribe({
      // otimista: ja marcamos na tela; se falhar, apenas reverte a marca
      error: () => this.feedbackEnviado.set(null),
    });
  }

  // ------------------------- helpers -------------------------

  /** Gera um identificador curto para o caso (8 hex). */
  private gerarId(): string {
    const c = globalThis.crypto;
    if (c?.randomUUID) return c.randomUUID().slice(0, 8);
    return Math.random().toString(16).slice(2, 10);
  }

  private primeiroArquivo(e: Event): File | null {
    const input = e.target as HTMLInputElement;
    return input.files && input.files.length ? input.files[0] : null;
  }

  private baixar(nome: string, conteudo: string, mime: string): void {
    const blob = new Blob([conteudo], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  }

  private montarMarkdown(p: Parecer): string {
    const s = p.secoes;
    const refs = s.referencias
      .map(
        (r) =>
          `- **${r.titulo}** (${r.tipo}) — ${r.aderencia}` +
          (r.observacao ? `\n  - ${r.observacao}` : ''),
      )
      .join('\n');

    const linhas: (string | undefined)[] = [
      `# Parecer de Curadoria — Caso ${p.caseId}`,
      '',
      `- Classificacao: ${p.classificacao}`,
      `- Confianca: ${p.confianca}`,
      `- Necessidade de KCS: ${p.necessidadeKcs}`,
      `- Data da analise: ${p.identificacao.dataAnalise}`,
      '',
      '## Resumo executivo',
      s.resumoExecutivo,
      '',
      '## Comparacao problema x consulta',
      s.comparacaoProblemaConsulta,
      '',
      '## Referencias analisadas',
      refs || '- (nenhuma)',
      '',
      '## Causa provavel',
      s.causaProvavel,
      '',
      '## Acao recomendada',
      s.acaoRecomendada,
      '',
      '## Orientacao ao avaliador',
      s.orientacaoAvaliador,
      '',
      '## Nova consulta sugerida',
      s.novaConsultaSugerida,
      '',
      '## Proxima validacao minima',
      s.proximaValidacao,
    ];

    if (s.analiseDocumentacao) {
      linhas.push('', '## Analise da documentacao', s.analiseDocumentacao.texto);
      for (const d of s.analiseDocumentacao.documentos) {
        linhas.push(`- **${d.titulo}** (${d.tipo}) — ${d.aderencia}${d.linkOuArquivo ? ` — ${d.linkOuArquivo}` : ''}`);
      }
    }

    if (s.analiseCodigo) {
      linhas.push('', '## Analise do codigo', s.analiseCodigo.texto);
      for (const t of s.analiseCodigo.trechos) {
        linhas.push(`- \`${t.caminho}${t.linha ? ':' + t.linha : ''}\` — ${t.observacao}`);
      }
    }

    if (s.deParaCodigoDocumentacao) {
      linhas.push('', '## De-para codigo x documentacao', s.deParaCodigoDocumentacao.texto);
    }

    if (s.propostaKcs) {
      linhas.push(
        '',
        '## Proposta de KCS',
        `- Tipo: ${s.propostaKcs.tipo}`,
        s.propostaKcs.titulo ? `- Titulo: ${s.propostaKcs.titulo}` : '',
        `- Justificativa: ${s.propostaKcs.justificativa}`,
      );
      if (s.propostaKcs.rascunho) {
        linhas.push('', '### Rascunho', s.propostaKcs.rascunho);
      }
    }

    linhas.push(
      '',
      '## Conclusao final',
      s.conclusaoFinal,
      '',
      `> Origem: ${p.origem.adaptador} — ${p.origem.observacao}`,
    );
    return linhas.filter((l) => l !== undefined).join('\n');
  }
}
