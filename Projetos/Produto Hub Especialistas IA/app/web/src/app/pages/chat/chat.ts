import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { HubApiService } from '../../core/hub-api.service';
import { ACCEPT_ANEXOS, separarAnexos } from '../../shared/anexos-caso/anexos-caso';
import { AgenteCatalogo, FonteAnalise } from '../../core/models';
import { markdownParaHtml, copiarTexto, limparReferenciasLocais } from '../../core/markdown';
import { textoAlertaObrigatorios } from '../../core/obrigatorios';

/** Uma mensagem na conversa (bolha). */
interface Mensagem {
  autor: 'voce' | 'agente';
  /** Texto cru (markdown no caso do agente); usado para copiar. */
  texto: string;
  /** HTML seguro renderizado (so para o agente). */
  html?: SafeHtml;
  /** Nome dos anexos enviados (so para o usuario). */
  anexos?: string[];
  /** Codigo da requisicao (caseId) — mostrado na bolha do agente para suporte. */
  caseId?: string;
  /** Marca bolha de timeout/erro para destaque visual. */
  falha?: boolean;
  /** True quando a resposta oferece a etapa 2 (analisar codigo) — mostra o botao. */
  ofereceEtapa2?: boolean;
  /** True quando o perfil do usuario e explicativo (resposta sem codigo) — mostra a etiqueta. */
  explicativa?: boolean;
}

const ROTULO_FONTE: Record<FonteAnalise, string> = {
  codigo: 'Código-fonte',
  documentacao: 'Documentação oficial',
  kcs: 'Base de conhecimento (KCS)',
};

/**
 * Tela de CHAT (Leva 2) dos agentes de texto: consulta de rotina de produto e
 * investigador de logs. Conversa continua mantendo o contexto (sessionId) entre
 * mensagens, no lugar do formulario + "Nova analise".
 */
@Component({
  selector: 'app-chat',
  imports: [FormsModule, RouterLink],
  templateUrl: './chat.html',
  styleUrl: './chat.scss',
})
export class Chat implements OnInit {
  private route = inject(ActivatedRoute);
  private api = inject(HubApiService);
  private sanitizer = inject(DomSanitizer);
  /** Posicao na fila de analises (mostrada na bolha "analisando"). */
  readonly fila = this.api.fila;

  readonly todasFontes: FonteAnalise[] = ['codigo', 'documentacao', 'kcs'];
  readonly rotuloFonte = ROTULO_FONTE;

  agenteId = signal<string>('');
  agente = signal<AgenteCatalogo | null>(null);

  mensagens = signal<Mensagem[]>([]);
  entrada = signal('');
  anexos = signal<File[]>([]);
  processando = signal(false);
  erro = signal<string | null>(null);
  copiado = signal<number | null>(null);
  casoCopiado = signal<string | null>(null);

  /** sessionId da conversa (vazio = ainda nao iniciada). */
  sessionId = signal<string | null>(null);

  /** Fontes marcadas (so para o card unificado de consulta). */
  fontes = signal<Record<FonteAnalise, boolean>>({ codigo: false, documentacao: false, kcs: false });

  /**
   * Campos do Investigador (como no Kibana: periodo + tenant + primitiva + mensagem). O Hub monta
   * com eles a 1a busca pronta: a IA nao gasta rodadas descobrindo tenant/janela de tempo.
   */
  logId = signal('');
  logTenant = signal('');
  logPrimitiva = signal('');
  logMensagem = signal('');
  logUsuario = signal('');
  /** 'now-15m' | 'now-1h' | 'now-24h' | 'now-7d' | 'intervalo' | '' (o agente decide). */
  logPeriodo = signal('');
  logInicio = signal('');
  logFim = signal('');
  /** '' = nao sei (Plataforma primeiro) | 'opensearch' | 'elastic'. */
  logKibana = signal('');

  temCamposLog = computed(
    () => !!(this.logId().trim() || this.logTenant().trim() || this.logPrimitiva().trim() || this.logMensagem().trim() || this.logUsuario().trim()),
  );

  /** Periodo no formato aceito pelo servidor de logs (horario de Brasilia; ele converte p/ UTC). */
  private periodoLog(): string {
    const p = this.logPeriodo();
    if (p !== 'intervalo') return p;
    const ini = this.logInicio();
    const fim = this.logFim();
    // Periodo completo: inicio E fim obrigatorios.
    if (!ini || !fim) return '';
    return `${ini}:00 até ${fim}:00`;
  }

  /** True depois do 1o clique em Enviar com obrigatorio faltando (liga as mensagens por campo). */
  tentouEnviar = signal(false);

  /** Obrigatorios da ETAPA 1 do Investigador: Kibana, Periodo (atalho ou inicio+fim) e Primitiva. */
  faltandoLogs = computed<{ chave: string; rotulo: string }[]>(() => {
    if (!this.ehLogs() || this.iniciada()) return [];
    const falta: { chave: string; rotulo: string }[] = [];
    if (!this.logKibana()) falta.push({ chave: 'kibana', rotulo: 'Kibana' });
    const p = this.logPeriodo();
    if (!p) {
      falta.push({ chave: 'periodo', rotulo: 'Período' });
    } else if (p === 'intervalo') {
      const ini = this.logInicio();
      const fim = this.logFim();
      if (!ini) falta.push({ chave: 'inicio', rotulo: 'Período (início)' });
      if (!fim) falta.push({ chave: 'fim', rotulo: 'Período (fim)' });
      if (ini && fim && fim < ini) falta.push({ chave: 'fim', rotulo: 'Período (o fim deve ser depois do início)' });
    }
    if (!this.logPrimitiva().trim()) falta.push({ chave: 'primitiva', rotulo: 'Primitiva' });
    return falta;
  });

  /** Aviso de topo; some sozinho quando o analista completa os campos. */
  alertaObrigatorios = computed<string | null>(() =>
    this.tentouEnviar() && this.faltandoLogs().length
      ? textoAlertaObrigatorios(this.faltandoLogs().map((f) => f.rotulo))
      : null,
  );

  /** True quando o campo deve mostrar "Campo obrigatório." */
  invalido(chave: string): boolean {
    return this.tentouEnviar() && this.faltandoLogs().some((f) => f.chave === chave);
  }

  camposLogPayload(): Record<string, unknown> {
    const id = this.logId().trim();
    return {
      correlationId: id || undefined,
      tenant: this.logTenant().trim() || undefined,
      primitiva: this.logPrimitiva().trim() || undefined,
      mensagemErro: this.logMensagem().trim() || undefined,
      usuarioLog: this.logUsuario().trim() || undefined,
      periodo: this.periodoLog() || undefined,
      fonte: this.logKibana() || undefined,
      modo: id ? 'id' : 'lucene',
    };
  }

  /** Texto da bolha quando o analista so preencheu os campos. */
  private resumoCamposLog(): string {
    const p = this.camposLogPayload();
    return [
      'Investigar logs com os campos informados:',
      p['correlationId'] && `ID: ${p['correlationId']}`,
      p['tenant'] && `tenant: ${p['tenant']}`,
      p['primitiva'] && `primitiva: ${p['primitiva']}`,
      p['usuarioLog'] && `usuário: ${p['usuarioLog']}`,
      p['mensagemErro'] && `mensagem: ${p['mensagemErro']}`,
      p['periodo'] && `período: ${p['periodo']}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  ehLogs = computed(() => this.agenteId() === 'investigador-logs');
  ehConsultaProduto = computed(() => this.agenteId() === 'consulta-rotina-produto');
  temFonte = computed(() => {
    const f = this.fontes();
    return f.codigo || f.documentacao || f.kcs;
  });
  iniciada = computed(() => this.mensagens().length > 0);

  /** Modelo mostrado no badge, conforme as fontes (espelha services/modelo.ts). */
  modeloBadge = computed(() => {
    if (this.ehLogs()) return 'sonnet-5 (robusto)';
    return this.fontes().codigo ? 'sonnet-5 (código)' : 'haiku-4.5 (econômico)';
  });

  podeEnviar = computed(() => {
    if (this.processando()) return false;
    const temTexto = !!this.entrada().trim() || this.anexos().length > 0;
    // No card de consulta, o codigo-fonte ja vem marcado e travado (obrigatorio).
    // Investigador, 1a mensagem: o botao fica clicavel; os obrigatorios sao validados em enviar()
    // (com alerta explicando o que falta).
    if (this.ehLogs() && !this.iniciada()) return true;
    return temTexto;
  });

  /** Mostra os checkboxes de fonte: card de consulta E investigador de logs. */
  mostraFontes = computed(() => this.ehConsultaProduto() || this.ehLogs());

  /**
   * Placeholder de ORIENTACAO no campo de input, com os dados que ajudam a
   * analise, por agente. Muda apos iniciar a conversa (ja ha contexto).
   */
  placeholderInput = computed(() => {
    if (this.iniciada()) {
      return 'Continue a conversa... (ex.: "e sobre o cálculo que você citou?") — Enter envia, Shift+Enter quebra linha';
    }
    if (this.ehLogs()) {
      return 'ex.: contextId 3215e33f-... no tenant acme; ou "erro NullPointerException no tenant acme nas últimas 24h". Informe o ID de correlação OU tenant + mensagem de erro.';
    }
    // Consulta de rotina de produto.
    return 'ex.: O que a rotina de fechamento do ciclo de desempenho faz quando o colaborador é transferido? Produto: HCM / Gestão de Desempenho. (anexe o ticket ou prints pelo clipe)';
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') || '';
    this.agenteId.set(id);
    this.api.listarAgentes().subscribe((lista) => {
      this.agente.set(lista.find((a) => a.id === id) ?? null);
    });
    // Investigador de logs cruza codigo + documentacao por padrao (o analista pode
    // ajustar). Consulta de produto comeca sem nada marcado (o analista escolhe).
    if (this.ehLogs()) {
      this.fontes.set({ codigo: true, documentacao: true, kcs: false });
    }
    // Consulta de produto: Codigo-fonte e obrigatorio (sempre marcado e travado).
    if (this.ehConsultaProduto()) {
      this.fontes.set({ codigo: true, documentacao: false, kcs: false });
    }
  }

  alternarFonte(f: FonteAnalise, valor: boolean): void {
    // Fontes so podem mudar antes de iniciar a conversa (depois o contexto esta travado).
    if (this.iniciada()) return;
    if (f === 'codigo' && this.ehConsultaProduto()) return;
    this.fontes.set({ ...this.fontes(), [f]: valor });
  }

  /** Tipos aceitos no clipe (mesmos do componente de anexos e do backend). */
  readonly acceptAnexos = ACCEPT_ANEXOS;

  onAnexo(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files) {
      const validos = Array.from(input.files).filter((f) => ACCEPT_ANEXOS.split(',').some((x) => f.name.toLowerCase().endsWith(x)));
      const recusados = input.files.length - validos.length;
      this.erro.set(recusados ? `${recusados} arquivo(s) não incluído(s): tipo não permitido (.doc e .xls: salve como .docx/.xlsx).` : null);
      this.anexos.set([...this.anexos(), ...validos].slice(0, 20));
    }
    input.value = '';
  }

  removerAnexo(i: number): void {
    this.anexos.set(this.anexos().filter((_, idx) => idx !== i));
  }

  /** Ultima mensagem enviada (texto + anexos), para o botao "Tentar de novo". */
  private ultimoEnvio: { texto: string; anexos: File[] } | null = null;
  /** True depois de um erro/timeout: mostra o botao "Tentar de novo". */
  podeRetentar = signal(false);

  /**
   * Preenchido quando o 504 trouxe sessionId (sessao cortada que pode ser retomada).
   * Mostra o botao "Continuar de onde parou". Nao altera o signal sessionId().
   */
  retomada = signal<{ sessionId: string } | null>(null);

  /** Texto fixo enviado ao retomar a sessao cortada. */
  private readonly TEXTO_CONTINUAR =
    'Conclua a análise agora: escreva a resposta final com o que você já pesquisou, com no máximo 2 consultas novas, e marque como Não confirmado o que faltar.';

  /** Reenvia a ultima mensagem que falhou (mesmo texto e anexos), sem redigitar. */
  tentarDeNovo(): void {
    const u = this.ultimoEnvio;
    if (!u || this.processando()) return;
    this.retomada.set(null);
    // Tira da conversa a bolha de falha e a pergunta repetida (ela volta no reenvio).
    const msgs = this.mensagens().filter((m) => !m.falha);
    const ultimaVoce = [...msgs].reverse().find((m) => m.autor === 'voce');
    if (!this.sessionId()) {
      // Conversa que nunca teve resposta: o reenvio e a 1a mensagem de novo.
      this.mensagens.set([]);
    } else {
      this.mensagens.set(ultimaVoce && ultimaVoce.texto === u.texto ? msgs.filter((m) => m !== ultimaVoce) : msgs);
    }
    this.entrada.set(u.texto);
    this.anexos.set(u.anexos);
    this.podeRetentar.set(false);
    this.enviar();
  }

  /**
   * Retoma a sessao cortada por timeout (sessionId vindo do 504) e pede a resposta final.
   * O sessionId vale so para esta chamada; "Tentar de novo" segue reenviando a mensagem original.
   */
  continuarDeOndeParou(): void {
    const r = this.retomada();
    if (!r || this.processando()) return;
    this.enviar({ texto: this.TEXTO_CONTINUAR, sessionId: r.sessionId });
  }

  enviar(retomar?: { texto: string; sessionId: string }): void {
    if (!retomar && !this.podeEnviar()) return;
    if (retomar && this.processando()) return;
    // Investigador, 1a mensagem (etapa 1): Kibana, Periodo e Primitiva sao obrigatorios.
    // Etapa 2 e "Tentar de novo" nao caem aqui (iniciada() ou campos ja preenchidos).
    if (!retomar && this.ehLogs() && !this.iniciada()) {
      if (this.faltandoLogs().length) {
        this.tentouEnviar.set(true);
        setTimeout(() => document.getElementById('alerta-obrig')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        return;
      }
    }
    this.tentouEnviar.set(false);
    // Investigador so com campos: a bolha mostra o resumo do que foi pedido.
    const texto = retomar
      ? retomar.texto
      : this.entrada().trim() ||
        (this.ehLogs() && !this.iniciada() ? this.resumoCamposLog() : '');
    const anexos = retomar ? [] : this.anexos();
    const primeira = !this.iniciada();
    // A continuacao NAO substitui o ultimo envio: "Tentar de novo" reenvia a mensagem original.
    if (!retomar) this.ultimoEnvio = { texto, anexos: [...anexos] };
    this.podeRetentar.set(false);
    this.retomada.set(null);

    // Bolha do usuario.
    this.mensagens.set([
      ...this.mensagens(),
      { autor: 'voce', texto, anexos: anexos.map((a) => a.name) },
    ]);
    if (!retomar) {
      this.entrada.set('');
      this.anexos.set([]);
    }
    this.erro.set(null);
    this.processando.set(true);

    // Payload: texto + sessionId (continuacao) + fontes (so importam na 1a msg).
    const f = this.fontes();
    const payload: Record<string, unknown> = {
      texto,
      sessionId: retomar?.sessionId ?? this.sessionId() ?? undefined,
      consultarCodigo: f.codigo,
      consultarDocumentacao: f.documentacao,
      consultarKcs: f.kcs,
    };
    // Investigador, continuacao (etapa 2): reenvia a resposta da etapa 1 para o Hub resolver,
    // sem IA, o servico/primitiva -> repositorio (caso f1a13456).
    if (this.ehLogs() && !primeira) {
      const ultimaIa = [...this.mensagens()].reverse().find((m) => m.autor === 'agente' && !m.falha);
      if (ultimaIa?.texto) payload['evidencias'] = ultimaIa.texto.slice(0, 12_000);
    }
    // Investigador, 1a mensagem: campos estruturados (como no Kibana) vao junto do texto.
    if (this.ehLogs() && primeira) Object.assign(payload, this.camposLogPayload());

    // Imagens vao em 'imagens'; o 1o PDF/TXT/MD e o ticket; os demais (docx, xlsx, csv, har...)
    // vao em 'anexos' (nada e descartado).
    const sep = separarAnexos(anexos);
    const ticket = sep.outros.find((a) => /\.(pdf|txt|md)$/i.test(a.name)) || null;
    const demais = sep.outros.filter((a) => a !== ticket);

    this.api.enviarMensagemChat(this.agenteId(), payload, ticket, sep.imagens, demais).subscribe({
      next: (resp) => {
        this.sessionId.set(resp.sessionId ?? this.sessionId());
        // Investigador: a 1a resposta (etapa 1) oferece analisar o codigo. Detecta a
        // oferta para exibir um botao "Sim, analisar o codigo" em vez de digitar.
        const ofereceEtapa2 =
          this.ehLogs() &&
          this.mensagens().filter((m) => m.autor === 'agente').length === 0 &&
          /analise?\s+o\s+c[óo]digo|analisar\s+o\s+c[óo]digo|responda\s+"?sim"?/i.test(resp.texto);
        // Defesa: nenhum link/caminho local aparece nem entra na copia (o backend ja filtra).
        const textoLimpo = limparReferenciasLocais(resp.texto);
        this.mensagens.set([
          ...this.mensagens(),
          {
            autor: 'agente',
            texto: textoLimpo,
            html: this.sanitizer.bypassSecurityTrustHtml(markdownParaHtml(textoLimpo)),
            caseId: resp.caseId,
            ofereceEtapa2,
            explicativa: resp.perfilResposta === 'explicativa',
          },
        ]);
        this.processando.set(false);
      },
      error: (err) => {
        // Timeout (504): mostra a mensagem como bolha do agente, bem visivel, e
        // registra tambem no aviso de erro do topo.
        const ehTimeout = err?.status === 504 || err?.error?.timeout === true;
        const msg = err?.error?.erro || 'Falha ao enviar a mensagem.';
        const caseId = err?.error?.caseId as string | undefined;
        // Investigador, etapa 1 (so logs): retomar iria para a etapa 2 (codigo) com outro agente; nao oferece
        // o botao e mantem o comportamento anterior ("Tentar de novo").
        const sessaoCortada =
          ehTimeout && !(this.ehLogs() && primeira) && typeof err?.error?.sessionId === 'string' && err.error.sessionId
            ? (err.error.sessionId as string)
            : null;
        const pesquisa =
          sessaoCortada && typeof err?.error?.pesquisa === 'string' ? limparReferenciasLocais(err.error.pesquisa as string).trim() : '';
        if (ehTimeout) {
          const extra = pesquisa ? '\n\n' + pesquisa : '';
          this.mensagens.set([
            ...this.mensagens(),
            {
              autor: 'agente',
              texto: '⏱️ ' + msg + extra,
              html: this.sanitizer.bypassSecurityTrustHtml(markdownParaHtml('⏱️ **Tempo limite atingido.** ' + msg + extra)),
              caseId,
              falha: true,
            },
          ]);
        }
        this.erro.set(msg);
        this.processando.set(false);
        this.podeRetentar.set(true);
        // Com sessionId (504 retomavel): guarda para o botao e mantem a pergunta do usuario na tela.
        if (sessaoCortada) this.retomada.set({ sessionId: sessaoCortada });
        // Primeira mensagem falhou: permite remarcar fontes (desfaz o "iniciada").
        if (primeira && !sessaoCortada) this.mensagens.set(this.mensagens().filter((m) => m.autor !== 'voce' || this.mensagens().indexOf(m) !== this.mensagens().length - 1));
      },
    });
  }

  novaConversa(): void {
    this.mensagens.set([]);
    this.sessionId.set(null);
    this.retomada.set(null);
    this.entrada.set('');
    this.anexos.set([]);
    this.erro.set(null);
    this.tentouEnviar.set(false);
    this.copiado.set(null);
  }

  async copiar(i: number): Promise<void> {
    const m = this.mensagens()[i];
    if (!m) return;
    const ok = await copiarTexto(m.texto);
    if (ok) {
      this.copiado.set(i);
      setTimeout(() => this.copiado.set(null), 2000);
    }
  }

  /** Botao "Sim, analisar o codigo": dispara a etapa 2 sem o analista digitar. */
  confirmarEtapa2(): void {
    if (this.processando()) return;
    // Remove a oferta das bolhas (ja foi acionada) e envia a continuacao.
    this.mensagens.set(this.mensagens().map((m) => ({ ...m, ofereceEtapa2: false })));
    this.entrada.set('Sim, analise o código-fonte agora com os dados extraídos dos logs.');
    this.enviar();
  }

  /** Copia o codigo da requisicao (caseId) para a pessoa reportar ao suporte. */
  async copiarCaso(caseId: string): Promise<void> {
    const ok = await copiarTexto(caseId);
    if (ok) {
      this.casoCopiado.set(caseId);
      setTimeout(() => this.casoCopiado.set(null), 2000);
    }
  }

  onEnterKey(e: Event): void {
    const ke = e as KeyboardEvent;
    if (ke.key === 'Enter' && !ke.shiftKey) {
      e.preventDefault();
      this.enviar();
    }
  }

  /**
   * Auto-resize do campo de texto: cresce com o conteudo ate ~4 linhas, depois rola.
   * Chamado no input; mede o scrollHeight e ajusta a altura ate o maximo.
   */
  autoResize(e: Event): void {
    const ta = e.target as HTMLTextAreaElement;
    ta.style.height = 'auto';
    const maxPx = 140; // ~4-5 linhas; acima disso, scroll interno
    ta.style.height = Math.min(ta.scrollHeight, maxPx) + 'px';
  }
}
