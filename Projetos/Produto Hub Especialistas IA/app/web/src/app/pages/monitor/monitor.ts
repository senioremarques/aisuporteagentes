import { Component, Input, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HubApiService } from '../../core/hub-api.service';
import { MonitorCaso, MonitorEvento } from '../../core/models';
import { copiarTexto } from '../../core/markdown';

/** Mesma chave usada pelo console de admin (admin-usuarios). */
const CHAVE_ADMIN = 'hub_admin_secret';

/** Campos que NAO repetimos na coluna "detalhes" da linha do tempo. */
const CAMPOS_BASE = new Set(['ts', 'data', 'hora', 'caso', 'status', 'agente', 'resumo']);

/**
 * Monitor de execucoes — pagina do admin (autenticada pelo ADMIN_SECRET, igual
 * ao console de usuarios). Mostra casos recentes, a linha do tempo de cada um
 * (com DATA e hora) e um stream ao vivo dos eventos.
 */
@Component({
  selector: 'app-monitor',
  imports: [FormsModule, RouterLink],
  templateUrl: './monitor.html',
  styleUrl: './monitor.scss',
})
export class Monitor implements OnInit, OnDestroy {
  private api = inject(HubApiService);

  /**
   * Quando embutido no console admin (aba Monitor), o pai ja esta autenticado e
   * passa o segredo por aqui: o componente nao mostra a propria tela de login nem
   * o link "voltar ao painel". Vazio = pagina autonoma (rota /monitor).
   */
  @Input() segredoExterno?: string;
  @Input() embutido = false;
  /** Caso a abrir ao entrar (vem do link "Ver no Monitor" da aba Indice). */
  @Input() casoInicial?: string | null;

  segredo = signal<string>(sessionStorage.getItem(CHAVE_ADMIN) || '');
  logado = signal(false);
  erro = signal<string | null>(null);

  casos = signal<MonitorCaso[]>([]);
  contadores = signal<{ emAndamento: number; concluidos: number; erros: number; recusados: number; interrompidas?: number }>({ emAndamento: 0, concluidos: 0, erros: 0, recusados: 0, interrompidas: 0 });

  // ---------------- Filtros da lista de casos ----------------
  fStatus = signal<string>('');
  fAgente = signal<string>('');
  fUsuario = signal<string>('');
  fPeriodo = signal<'hoje' | '7d' | '30d' | 'todos'>('7d');
  fBusca = signal<string>('');

  /** Opcoes dos filtros, tiradas dos proprios casos. */
  agentesDisponiveis = computed(() => [...new Set(this.casos().map((c) => c.agente).filter((a): a is string => !!a))].sort());
  usuariosDisponiveis = computed(() => [...new Set(this.casos().map((c) => c.usuario).filter((u): u is string => !!u))].sort());

  casosFiltrados = computed(() => {
    const agora = Date.now();
    const limite =
      this.fPeriodo() === 'hoje' ? new Date(new Date().setHours(0, 0, 0, 0)).getTime()
      : this.fPeriodo() === '7d' ? agora - 7 * 86_400_000
      : this.fPeriodo() === '30d' ? agora - 30 * 86_400_000
      : 0;
    // Busca aproximada (como ILIKE '%texto%'): ignora maiusculas e acentos.
    const norm = (s: string | null | undefined) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const busca = norm(this.fBusca());
    const ag = norm(this.fAgente());
    const us = norm(this.fUsuario());
    return this.casos().filter((c) => {
      if (this.fStatus() && c.statusAtual !== this.fStatus()) return false;
      if (ag && !norm(c.agente).includes(ag)) return false;
      if (us && !norm(c.usuario).includes(us)) return false;
      if (limite && new Date(c.inicio || 0).getTime() < limite) return false;
      if (busca && !norm(`${c.caso} ${c.erro ?? ''} ${c.agente ?? ''} ${c.usuario ?? ''}`).includes(busca)) return false;
      return true;
    });
  });

  limparFiltros(): void {
    this.fStatus.set('');
    this.fAgente.set('');
    this.fUsuario.set('');
    this.fPeriodo.set('todos');
    this.fBusca.set('');
  }

  /** Resumo (linha da tabela) do caso aberto. */
  casoSelecionado = computed(() => this.casos().find((c) => c.caso === this.selecionado()) || null);

  /** Pode encerrar manualmente: so o que nao tem desfecho (em andamento / interrompida). */
  podeEncerrar = computed(() => {
    const c = this.casoSelecionado();
    return !!c && (c.statusAtual === 'em_andamento' || c.statusAtual === 'interrompida');
  });

  msgAcao = signal<string | null>(null);

  encerrarSelecionado(): void {
    const c = this.casoSelecionado();
    if (!c) return;
    const motivo = window.prompt(
      `Marcar o caso ${c.caso} como ENCERRADO?\nIsso so acrescenta um registro no log (nao apaga nada).\nMotivo (opcional):`,
      'ja estava ok',
    );
    if (motivo === null) return; // cancelou
    this.api.monitorEncerrar(this.segredo(), c.caso, motivo).subscribe({
      next: () => {
        this.msgAcao.set(`Caso ${c.caso} marcado como encerrado.`);
        setTimeout(() => this.msgAcao.set(null), 3000);
        this.recarregar();
      },
      error: () => this.msgAcao.set('Nao consegui encerrar o caso.'),
    });
  }

  /** Copia a linha do tempo do caso aberto em Markdown (para colar em ticket/chamado). */
  async copiarMd(): Promise<void> {
    const c = this.casoSelecionado();
    const evs = this.eventos();
    if (!evs.length) return;
    const l: string[] = [];
    l.push(`## Caso ${this.selecionado()}`, '');
    if (c) {
      l.push(
        `- **Agente:** ${c.agente || '—'}`,
        `- **Usuário:** ${c.usuario || '—'}`,
        `- **Modelo:** ${c.modelo || '—'}`,
        `- **Início:** ${this.dataHora(c.inicio)}`,
        `- **Situação:** ${this.rotuloStatus(c.statusAtual)}${c.tempo ? ` (${c.tempo})` : ''}`,
      );
      if (c.erro) l.push(`- **Erro:** ${c.erro}`);
      l.push('');
    }
    l.push('### Linha do tempo', '', '| Data e hora | Etapa | O que aconteceu |', '|---|---|---|');
    for (const e of evs) {
      const frase = (this.resumoEvento(e) || this.detalhes(e) || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      l.push(`| ${this.dataHora(e.ts)} | ${this.rotuloPasso(e.status)} | ${frase} |`);
    }
    // copiarTexto tem fallback (execCommand) para o Hub aberto por IP em HTTP, onde o
    // navigator.clipboard nao existe (contexto inseguro) — era por isso que nao copiava.
    const ok = await copiarTexto(l.join('\n'));
    this.msgAcao.set(ok ? 'Linha do tempo copiada em Markdown.' : 'Nao consegui copiar (permissao do navegador).');
    setTimeout(() => this.msgAcao.set(null), 2500);
  }
  selecionado = signal<string | null>(null);
  eventos = signal<MonitorEvento[]>([]);
  conectado = signal(false);

  /** Feedback do botao Atualizar. */
  carregando = signal(false);
  atualizadoEm = signal<Date | null>(null);
  erroAtualizar = signal<string | null>(null);

  /** Ordem da linha do tempo. Padrao 'desc' = ultimo evento (o desfecho) no topo. */
  ordem = signal<'asc' | 'desc'>('desc');

  /** Eventos do caso ja na ordem escolhida (nao muta o signal original). */
  eventosOrdenados = computed(() => {
    const evs = [...this.eventos()];
    return this.ordem() === 'desc' ? evs.reverse() : evs;
  });

  private es: EventSource | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Throttle (~1s) da recarga da linha do tempo disparada por eventos de indexacao. */
  private tIndexacao: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    // Embutido: usa o segredo que o console admin passou e entra direto.
    if (this.embutido && this.segredoExterno) {
      this.segredo.set(this.segredoExterno);
    }
    if (this.segredo()) this.entrar();
    if (this.casoInicial && /^[A-Za-z0-9_-]{1,64}$/.test(this.casoInicial)) this.abrir(this.casoInicial);
  }

  ngOnDestroy(): void {
    this.desconectar();
  }

  entrar(): void {
    const s = this.segredo().trim();
    this.erro.set(null);
    if (!s) {
      this.erro.set('Informe o segredo de administrador.');
      return;
    }
    this.api.monitorDados(s).subscribe({
      next: (d) => {
        this.logado.set(true);
        sessionStorage.setItem(CHAVE_ADMIN, s);
        this.contadores.set(d.contadores);
        this.casos.set(d.casos);
        this.conectarStream();
        if (this.timer) clearInterval(this.timer);
        this.timer = setInterval(() => this.recarregar(), 8000);
      },
      error: (e) => {
        this.logado.set(false);
        this.erro.set(e?.status === 401 ? 'Segredo de administrador invalido.' : 'Falha ao acessar o monitor.');
      },
    });
  }

  recarregar(): void {
    this.carregando.set(true);
    this.erroAtualizar.set(null);
    this.api.monitorDados(this.segredo()).subscribe({
      next: (d) => {
        this.contadores.set(d.contadores);
        this.casos.set(d.casos);
        this.atualizadoEm.set(new Date());
        this.carregando.set(false);
        // Recarrega tambem a linha do tempo do caso aberto.
        const sel = this.selecionado();
        if (sel) this.abrir(sel);
      },
      error: (e) => {
        this.carregando.set(false);
        this.erroAtualizar.set(e?.status === 401 ? 'Segredo invalido.' : 'Falha ao atualizar.');
      },
    });
  }

  abrir(caseId: string): void {
    this.selecionado.set(caseId);
    this.api.monitorCaso(this.segredo(), caseId).subscribe({
      next: (r) => this.eventos.set(r.eventos),
      error: () => this.eventos.set([]),
    });
  }

  // O SSE continua ativo, mas agora so serve para ATUALIZAR a lista/linha do tempo
  // em tempo real (sem terminal visivel). Quando chega um evento relevante, recarrega
  // os dados e, se o caso aberto for o afetado, recarrega a linha do tempo dele.
  private conectarStream(): void {
    this.desconectarStream();
    this.es = new EventSource(this.api.monitorStreamUrl(this.segredo()));
    this.es.addEventListener('hello', () => this.conectado.set(true));
    this.es.onmessage = (ev) => {
      try {
        const o = JSON.parse(ev.data);
        const linha: string = o?.linha || '';
        if (/status=indexacao_\w+/.test(linha)) {
          // Eventos de indexacao chegam em enxurrada: throttle de ~1s.
          if (!this.tIndexacao) {
            this.tIndexacao = setTimeout(() => {
              this.tIndexacao = null;
              this.recarregar();
            }, 1000);
          }
          return;
        }
        if (/status=(concluido|erro|timeout|recusado_ocupado|recebido|enviando_ao_agente|requisicao|pistas_codigo)/.test(linha)) {
          this.recarregar();
          const sel = this.selecionado();
          if (sel && linha.includes(`caso=${sel}`)) this.abrir(sel);
        }
      } catch {
        /* ignora */
      }
    };
    this.es.onerror = () => this.conectado.set(false);
  }

  private desconectarStream(): void {
    this.es?.close();
    this.es = null;
  }

  private desconectar(): void {
    this.desconectarStream();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.tIndexacao) clearTimeout(this.tIndexacao);
    this.tIndexacao = null;
  }

  sair(): void {
    this.desconectar();
    this.logado.set(false);
    // Nao apaga o segredo: o console de admin compartilha a mesma chave.
  }

  // ---- Formatacao ----

  /** Data + hora a partir do ISO (ex.: "04/11/2026 22:35:48"). */
  dataHora(ts?: string): string {
    if (!ts) return '';
    const d = new Date(ts);
    return isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR');
  }

  /** So a data (para agrupar na coluna). */
  soData(ts?: string): string {
    if (!ts) return '';
    const d = new Date(ts);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
  }

  rotuloStatus(s: string): string {
    switch (s) {
      case 'em_andamento': return 'em andamento';
      case 'concluido': return 'concluído';
      case 'erro': return 'erro';
      case 'recusado_ocupado': return 'recusada';
      case 'interrompida': return 'interrompida';
      case 'encerrado_manual': return 'encerrada (manual)';
      default: return s;
    }
  }

  classeStatus(s: string): string {
    switch (s) {
      case 'em_andamento': return 'b-run';
      case 'concluido': return 'b-ok';
      case 'erro': return 'b-err';
      case 'recusado_ocupado': return 'b-rec';
      case 'interrompida': return 'b-int';
      case 'encerrado_manual': return 'b-man';
      default: return '';
    }
  }

  /** Detalhes extras de um evento (tudo que nao e campo base), como "k=v". */
  detalhes(e: MonitorEvento): string {
    return Object.entries(e)
      .filter(([k, v]) => !CAMPOS_BASE.has(k) && v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${v}`)
      .join('  ');
  }

  alternarOrdem(): void {
    this.ordem.set(this.ordem() === 'desc' ? 'asc' : 'desc');
  }

  /**
   * Codigo HTTP equivalente de um evento, para leitura rapida do desfecho.
   * O backend marca o detalhe do erro; aqui traduzimos os status conhecidos.
   */
  codigoHttp(e: MonitorEvento): string | null {
    const s = e.status;
    if (s === 'concluido') return '200';
    if (s === 'recusado_ocupado') return '503';
    if (s === 'timeout') return '504';
    if (s === 'bloqueado_limite') return '429';
    if (s === 'erro') {
      // tenta extrair um codigo do detalhe (ex.: "...status 401...", "exit=...").
      const d = String(e['detalhe'] ?? '');
      const m = d.match(/\b(4\d\d|5\d\d)\b/);
      if (m) return m[1];
      if (/KIRO_TIMEOUT/.test(d)) return '504';
      return '500';
    }
    return null;
  }

  /** Classe de realce do passo: desfecho de sucesso, erro, lentidao ou etapa em curso. */
  classeStep(e: MonitorEvento): string {
    if (e.status === 'concluido') return 's-ok';
    if (e.status === 'erro' || e.status === 'timeout' || e.status === 'recusado_ocupado' || e.status === 'diagnostico_timeout') return 's-err';
    if (e.status === 'ferramenta_fim' && Number(e['seg']) > 20) return 's-warn';
    return '';
  }

  /** Nome da etapa em portugues (coluna do meio da linha do tempo). */
  rotuloPasso(s: string): string {
    const mapa: Record<string, string> = {
      requisicao: 'Pedido recebido',
      recebido: 'Pedido recebido',
      pistas_codigo: 'Preparou pistas de codigo',
      enviando_ao_agente: 'Enviado ao agente',
      ferramenta_inicio: 'Agente: acao',
      ferramenta_detalhe: 'Agente: acao',
      ferramenta_fim: 'Agente: resultado',
      diagnostico_timeout: 'Onde travou',
      timeout: 'Tempo esgotado',
      erro: 'Erro',
      concluido: 'Concluido',
      recusado_ocupado: 'Recusado (Hub ocupado)',
      bloqueado_limite: 'Bloqueado (limite diario)',
      repo_nao_encontrado: 'Repositorio nao encontrado',
      encerrado_manual: 'Encerrado manualmente',
      lacuna_codigo: 'Lacuna de código',
      lacuna_tratada: 'Lacuna tratada',
      filtro_resposta: 'Resposta filtrada',
    };
    return mapa[s] || s;
  }

  /**
   * Frase legivel do evento. Usa o `resumo` gravado pelo backend quando existe
   * (acoes do agente, diagnostico do timeout); senao monta a partir do status.
   */
  resumoEvento(e: MonitorEvento): string {
    const r = e['resumo'];
    if (typeof r === 'string' && r) return r;
    switch (e.status) {
      case 'requisicao': {
        const perfil = e['perfil_resposta']
          ? ` Perfil de resposta: ${e['perfil_resposta'] === 'explicativa' ? 'explicativa (sem código)' : 'completa (com código)'}.`
          : '';
        return `Pedido de ${e['usuarioEmail'] || 'usuario'} pela tela (${e['origem'] || 'chat'}).${perfil}`;
      }
      case 'filtro_resposta':
        return `Filtro sem IA na resposta: ${e['caminhos'] ?? 0} caminho(s) local(is) limpo(s), ${e['blocos'] ?? 0} bloco(s) de código e ${e['referencias'] ?? 0} referência(s) de arquivo removidos (perfil ${e['perfil_resposta'] || 'completa'}).`;
      case 'pistas_codigo':
        return `Pistas de codigo preparadas: ${e['ancoras'] ?? 0} termo(s), ${e['achados'] ?? 0} achado(s).`;
      case 'recebido':
        return 'Hub aceitou o pedido e reservou uma vaga de execucao.';
      case 'enviando_ao_agente':
        return `Enviado ao agente ${e['agente'] || ''} com o modelo ${e['modelo'] || 'padrao'} (prompt de ${e['promptChars'] ?? '?'} caracteres).`;
      case 'timeout':
        return `Analise interrompida apos ${e['limiteSeg'] ?? '?'}s. ${e['ultimaAcao'] ? 'Ultima situacao: ' + e['ultimaAcao'] + '.' : ''}`;
      case 'erro':
        return `Falhou: ${String(e['detalhe'] ?? (e['exit'] ? 'processo encerrado (exit ' + e['exit'] + ')' : 'erro sem detalhe'))}`;
      case 'concluido':
        return `Concluido${e['tempo'] ? ' em ' + e['tempo'] : ''}${e['creditos'] ? ', ' + e['creditos'] + ' creditos' : ''}.`;
      case 'recusado_ocupado':
        return 'Recusado: ja havia o numero maximo de analises rodando ao mesmo tempo.';
      case 'repo_nao_encontrado':
        return `O agente nao achou o repositorio: ${e['marca'] || ''}`;
      case 'lacuna_codigo':
        return `O agente achou o repositório-base mas não a regra: ${e['trecho'] || ''}`;
      case 'lacuna_tratada':
        return 'Lacuna marcada como tratada no console.';
      default:
        return '';
    }
  }
}
