import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { HubApiService } from '../../core/hub-api.service';
import { AgenteCatalogo, FonteAnalise } from '../../core/models';
import { copiarTexto, dividirEmSecoes, limparReferenciasLocais } from '../../core/markdown';
import { AnexosCaso, separarAnexos } from '../../shared/anexos-caso/anexos-caso';

type Estado = 'form' | 'processando' | 'resultado';

interface SecaoUI {
  titulo: string;
  html: SafeHtml;
}

/** Rotulos das fontes na tela. */
const ROTULO_FONTE: Record<FonteAnalise, string> = {
  codigo: 'Código-fonte',
  documentacao: 'Documentação oficial',
  kcs: 'Base de conhecimento (KCS)',
};

/**
 * Tela GENERICA dos agentes de texto (Markdown).
 *
 * - Agentes de consulta (codigo, documentacao, kcs, codigo x documentacao):
 *   mesmo formulario; as fontes fixas vem marcadas e travadas e as opcionais
 *   podem ser ligadas pelo analista (conforme o catalogo do backend).
 * - Investigador de Logs: formulario proprio (fonte de log, modo, tenant...).
 */
@Component({
  selector: 'app-agente',
  imports: [FormsModule, RouterLink, AnexosCaso],
  templateUrl: './agente.html',
  styleUrl: './agente.scss',
})
export class Agente implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(HubApiService);
  private sanitizer = inject(DomSanitizer);

  readonly todasFontes: FonteAnalise[] = ['codigo', 'documentacao', 'kcs'];
  readonly rotuloFonte = ROTULO_FONTE;

  agenteId = signal<string>('');
  agente = signal<AgenteCatalogo | null>(null);

  estado = signal<Estado>('form');
  erro = signal<string | null>(null);
  texto = signal<string>('');
  caseIdAtual = signal<string | null>(null);
  /** Perfil do usuario removeu os trechos de codigo desta resposta. */
  explicativa = signal(false);
  copiado = signal(false);

  /** Quais secoes estao abertas (por indice). A primeira abre por padrao. */
  abertos = signal<Record<number, boolean>>({ 0: true });

  /** Resultado quebrado em secoes formatadas (Markdown -> HTML seguro). */
  secoes = computed<SecaoUI[]>(() =>
    dividirEmSecoes(this.texto()).map((s) => ({
      titulo: s.titulo,
      html: this.sanitizer.bypassSecurityTrustHtml(s.html),
    })),
  );

  ehLogs = computed(() => this.agenteId() === 'investigador-logs');
  /** Card unificado de consulta: fontes todas opcionais, resolve o agente no backend. */
  ehConsultaProduto = computed(() => this.agenteId() === 'consulta-rotina-produto');
  /** Mostra opcoes de KCS (verificar/gerar) quando KCS participa da analise. */
  mostraOpcoesKcs = computed(
    () => this.agenteId() === 'consulta-kcs' || (this.ehConsultaProduto() && this.fontesSel().kcs),
  );

  // ---- Investigador de Logs ----
  fonte = signal<'opensearch' | 'elastic'>('opensearch');
  indexPattern = signal('');
  modo = signal<'id' | 'lucene'>('id');
  correlationId = signal('');
  tenant = signal('');
  mensagemErro = signal('');
  periodo = signal('now-24h');

  // ---- Agentes de consulta ----
  pergunta = signal('');
  produtoModulo = signal('');
  paginaDoc = signal('');
  acaoKcs = signal<'verificar' | 'verificar_gerar'>('verificar');
  tipoKcs = signal<'auto' | 'duvida' | 'incidente'>('auto');
  /** Fontes marcadas (fixas sempre true). */
  fontesSel = signal<Record<FonteAnalise, boolean>>({ codigo: false, documentacao: false, kcs: false });

  // ---- Comuns ----
  ticket = signal<File | null>(null);
  observacoes = signal('');
  /** Dicas do analista: o que a resposta precisa cobrir (opcional). */
  pontos = signal('');
  /** Anexos adicionais (arquivos e prints selecionados ou colados) e envio visual ao agente. */
  anexos = signal<File[]>([]);
  enviarImagens = signal(false);

  /** Mostra campo "pagina da documentacao" quando a documentacao entra na analise. */
  mostraPaginaDoc = computed(() => !this.ehLogs() && this.fontesSel().documentacao);

  /** Index patterns por fonte (espelha o backend/investigador-logs.md). */
  readonly indexOpensearch = ['logstash-*', 'logstash-agro-*', 'logstash-crm-*', 'kong-*', 'kongflex*', 'kongtemp*', 'kongxt*'];
  readonly indexElastic = ['hcm-wildfly-*', 'hcm-wildfly-cloudsearch-*', 'hcm-wildfly-frontend-*', 'hcm-wildfly-hcm-*', 'hcm-wildfly-homologation-*', 'auto-postgres-*'];

  indexDisponiveis = computed(() => (this.fonte() === 'opensearch' ? this.indexOpensearch : this.indexElastic));
  campoMensagem = computed(() => (this.fonte() === 'opensearch' ? 'log' : 'message'));
  idLabel = computed(() => (this.fonte() === 'opensearch' ? 'contextId' : 'requestId'));

  /** Ao menos uma fonte marcada (so exigido no card unificado de consulta). */
  temFonte = computed(() => {
    const f = this.fontesSel();
    return f.codigo || f.documentacao || f.kcs;
  });

  podeAnalisar = computed(() => {
    if (this.ehLogs()) {
      return this.modo() === 'id' ? !!this.correlationId().trim() : !!this.mensagemErro().trim();
    }
    const temEntrada = !!this.pergunta().trim() || !!this.ticket() || this.anexos().length > 0;
    // No card unificado, exige escolher ao menos uma fonte (senao o backend recusa).
    if (this.ehConsultaProduto()) return temEntrada && this.temFonte();
    return temEntrada;
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') || '';
    this.agenteId.set(id);
    this.api.listarAgentes().subscribe((lista) => {
      const ag = lista.find((a) => a.id === id) ?? null;
      this.agente.set(ag);
      this.reiniciarFontes();
    });
  }

  /** Fixas marcadas; opcionais desmarcadas. */
  private reiniciarFontes(): void {
    const fixas = this.agente()?.fontesFixas ?? [];
    this.fontesSel.set({
      codigo: fixas.includes('codigo') || this.ehConsultaProduto(),
      documentacao: fixas.includes('documentacao'),
      kcs: fixas.includes('kcs'),
    });
  }

  fonteFixa(f: FonteAnalise): boolean {
    // No card de consulta, Codigo-fonte e obrigatorio (marcado e travado).
    if (f === 'codigo' && this.ehConsultaProduto()) return true;
    return (this.agente()?.fontesFixas ?? []).includes(f);
  }

  fonteVisivel(f: FonteAnalise): boolean {
    return this.fonteFixa(f) || (this.agente()?.fontesOpcionais ?? []).includes(f);
  }

  alternarFonte(f: FonteAnalise, valor: boolean): void {
    if (this.fonteFixa(f)) return;
    this.fontesSel.set({ ...this.fontesSel(), [f]: valor });
  }

  setFonte(f: 'opensearch' | 'elastic'): void {
    this.fonte.set(f);
    this.indexPattern.set(''); // volta ao padrao da fonte
  }

  onTicket(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.ticket.set(input.files && input.files.length ? input.files[0] : null);
  }

  /** Monta o payload conforme o agente e dispara a analise. */
  analisar(): void {
    if (!this.podeAnalisar()) return;
    this.erro.set(null);
    this.copiado.set(false);
    this.estado.set('processando');

    const sep = separarAnexos(this.anexos());
    this.api.analisarAgente(this.agenteId(), this.montarPayload(), this.ticket(), sep.imagens, sep.outros).subscribe({
      next: (resp) => {
        this.texto.set(limparReferenciasLocais(resp.texto));
        this.explicativa.set(resp.perfilResposta === 'explicativa');
        this.caseIdAtual.set(resp.caseId);
        this.abertos.set({ 0: true });
        this.estado.set('resultado');
      },
      error: (err) => {
        const ehTimeout = err?.status === 504 || err?.error?.timeout === true;
        this.erro.set(
          (ehTimeout ? '⏱️ ' : '') +
            (err?.error?.erro || 'Falha ao executar a analise.') +
            (err?.error?.caseId ? ` (código da requisição: ${err.error.caseId})` : ''),
        );
        this.estado.set('form');
      },
    });
  }

  private montarPayload(): Record<string, unknown> {
    if (this.ehLogs()) {
      return {
        fonte: this.fonte(),
        indexPattern: this.indexPattern().trim() || undefined,
        modo: this.modo(),
        correlationId: this.correlationId().trim() || undefined,
        tenant: this.tenant().trim() || undefined,
        mensagemErro: this.mensagemErro().trim() || undefined,
        periodo: this.periodo().trim() || undefined,
        observacoes: this.observacoes().trim() || undefined,
        pontos: this.pontos().trim() || undefined,
        enviarImagens: this.enviarImagens(),
      };
    }
    const f = this.fontesSel();
    return {
      pergunta: this.pergunta().trim() || undefined,
      produtoModulo: this.produtoModulo().trim() || undefined,
      paginaDoc: this.mostraPaginaDoc() ? this.paginaDoc().trim() || undefined : undefined,
      consultarCodigo: f.codigo,
      consultarDocumentacao: f.documentacao,
      consultarKcs: f.kcs,
      acaoKcs: this.mostraOpcoesKcs() ? this.acaoKcs() : undefined,
      tipoKcs: this.mostraOpcoesKcs() ? this.tipoKcs() : undefined,
      observacoes: this.observacoes().trim() || undefined,
      pontos: this.pontos().trim() || undefined,
      enviarImagens: this.enviarImagens(),
    };
  }

  novaAnalise(): void {
    this.texto.set('');
    this.explicativa.set(false);
    this.caseIdAtual.set(null);
    this.copiado.set(false);
    this.ticket.set(null);
    this.anexos.set([]);
    this.estado.set('form');
  }

  /** Abre/fecha uma secao do resultado. */
  toggleSecao(idx: number): void {
    const atual = this.abertos();
    this.abertos.set({ ...atual, [idx]: !atual[idx] });
  }

  async copiar(): Promise<void> {
    const ok = await copiarTexto(this.texto());
    this.copiado.set(ok);
    if (ok) setTimeout(() => this.copiado.set(false), 2000);
  }

  baixar(): void {
    const nome = `${this.agenteId()}-${this.caseIdAtual() || 'resultado'}.md`;
    const blob = new Blob([this.texto()], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  }
}
