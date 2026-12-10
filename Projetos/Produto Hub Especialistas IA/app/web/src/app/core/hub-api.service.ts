import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, filter, map, of, switchMap, take, tap, timer } from 'rxjs';

/** Pasta de estrutura de Repositorios (produto, modulo, submodulo), na ordem da arvore. */
export interface ResultadoMover {
  repo: string;
  status: 'ok' | 'erro' | 'ignorado';
  de?: string;
  para?: string;
  motivo?: string;
}

export interface RespostaMover {
  ok: boolean;
  destino: string;
  movidos: number;
  erros: number;
  ignorados: number;
  resultados: ResultadoMover[];
  aviso: string;
}

export interface PastaEstrutura {
  rel: string;
  nome: string;
  nivel: number;
  repos: number;
  reposTotal: number;
  /** Ex.: "Gestao de pessoas HCM X > Folha X". */
  rotulo: string;
}

/** Andamento na fila de analises (GET /api/fila/:id). */
export interface ProgressoFila {
  filaId: string;
  situacao: 'fila' | 'rodando' | 'concluido' | 'erro';
  posicao: number;
  aFrente: number;
  rodando: number;
  vagas: number;
  esperaSeg: number;
}
import { environment } from '../../environments/environment';
import { HttpHeaders } from '@angular/common/http';
import { AgenteCatalogo, CuradoriaConfig, LimiteUso, Metricas, MonitorCaso, MonitorDados, MonitorEvento, PerfilResposta, RespostaAgente, RespostaAnalise, RespostaChat, RespostaTarefa, StatusResposta, UsuarioAdmin, VisaoAdmin } from './models';

/** Dados de entrada da analise do Curador Sara, vindos da tela. */
export interface CuradoriaInput {
  caseId?: string;
  ticketOriginal: File;
  ticketCuradoria: File;
  anexos: File[];
  /** Prints avulsos (selecionados ou colados). */
  imagens: File[];
  /** Liberar a leitura visual das imagens pelo agente (consome creditos). */
  enviarImagens: boolean;
  observacoes?: string;
  /** Dicas do analista: o que o parecer precisa cobrir. */
  pontos?: string;
  config: CuradoriaConfig;
}

@Injectable({ providedIn: 'root' })
export class HubApiService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  /** Andamento da analise atual na fila (as telas mostram a posicao). null = nada na fila. */
  readonly fila = signal<ProgressoFila | null>(null);

  /**
   * Envia a analise pela FILA (11/11): o Hub responde na hora (202, posicao) e a tela
   * consulta /fila/:id a cada 2 s ate terminar. A resposta final e a mesma de antes; erros
   * (504 timeout, 409 "ja tem uma em andamento"...) chegam como HttpErrorResponse.
   */
  private naFila<T>(url: string, form: FormData): Observable<T> {
    form.append('assincrono', 'true');
    this.fila.set(null);
    return this.http.post<any>(url, form).pipe(
      switchMap((r) => {
        if (!r?.filaId) return of(r as T); // Hub antigo/sincrono
        this.fila.set(r);
        return timer(1500, 2000).pipe(
          switchMap(() => this.http.get<any>(`${this.base}/fila/${r.filaId}`)),
          tap((s) => this.fila.set(s)),
          filter((s) => s.situacao === 'concluido' || s.situacao === 'erro'),
          take(1),
          map((s) => {
            this.fila.set(null);
            const st = Number(s.resultado?.status ?? 200);
            if (st >= 400) throw new HttpErrorResponse({ status: st, error: s.resultado?.corpo, url });
            return s.resultado?.corpo as T;
          }),
        );
      }),
      tap({ error: () => this.fila.set(null) }),
    );
  }

  listarAgentes(): Observable<AgenteCatalogo[]> {
    return this.http.get<AgenteCatalogo[]>(`${this.base}/agentes`);
  }

  analisarCuradoria(input: CuradoriaInput): Observable<RespostaAnalise> {
    const form = new FormData();
    if (input.caseId) form.append('caseId', input.caseId);
    form.append('ticketOriginal', input.ticketOriginal);
    form.append('ticketCuradoria', input.ticketCuradoria);
    input.anexos.forEach((a) => form.append('anexos', a));
    input.imagens.forEach((img) => form.append('imagens', img));
    form.append('enviarImagens', String(input.enviarImagens));
    if (input.observacoes) form.append('observacoes', input.observacoes);
    if (input.pontos) form.append('pontos', input.pontos);
    form.append('permitirDocumentacao', String(input.config.permitirDocumentacao));
    form.append('permitirBaseConhecimento', String(input.config.permitirBaseConhecimento));
    form.append('permitirLogs', String(input.config.permitirLogs));
    form.append('permitirCodigo', String(input.config.permitirCodigo));
    form.append('permitirDeParaCodigoDoc', String(input.config.permitirDeParaCodigoDoc));
    form.append('resultado', input.config.resultado);

    return this.naFila<RespostaAnalise>(`${this.base}/curadoria/analisar`, form);
  }

  /** Consulta o status de um caso (modo fila/assincrono). */
  consultarStatus(caseId: string): Observable<StatusResposta> {
    return this.http.get<StatusResposta>(`${this.base}/curadoria/status/${caseId}`);
  }

  /**
   * Executa um agente GENERICO (todos que nao sao a curadoria estruturada).
   * Envia multipart (FormData) para suportar anexo opcional de ticket.
   * payload = entradas de texto do agente; ticket = arquivo opcional.
   */
  analisarAgente(
    agenteId: string,
    payload: Record<string, unknown>,
    ticket?: File | null,
    imagens: File[] = [],
    anexos: File[] = [],
  ): Observable<RespostaAgente> {
    const form = new FormData();
    for (const [chave, valor] of Object.entries(payload)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        form.append(chave, String(valor));
      }
    }
    if (ticket) form.append('ticket', ticket);
    imagens.forEach((img) => form.append('imagens', img));
    anexos.forEach((a) => form.append('anexos', a));
    return this.naFila<RespostaAgente>(`${this.base}/agente/${agenteId}/analisar`, form);
  }

  /**
   * CHAT (conversa continua) dos agentes de texto. Envia uma mensagem; se sessionId
   * vier preenchido, continua a conversa anterior (mantem contexto). payload traz o
   * texto, as fontes marcadas e campos opcionais; ticket/imagens sao anexos da mensagem.
   */
  enviarMensagemChat(
    agenteId: string,
    payload: Record<string, unknown>,
    ticket?: File | null,
    imagens: File[] = [],
    anexos: File[] = [],
  ): Observable<RespostaChat> {
    const form = new FormData();
    for (const [chave, valor] of Object.entries(payload)) {
      if (valor !== undefined && valor !== null && valor !== '') {
        form.append(chave, String(valor));
      }
    }
    if (ticket) form.append('ticket', ticket);
    imagens.forEach((img) => form.append('imagens', img));
    anexos.forEach((a) => form.append('anexos', a));
    return this.naFila<RespostaChat>(`${this.base}/conversa/${agenteId}/mensagem`, form);
  }

  /**
   * Criador de Tarefas: gera o rascunho (uma chamada por tarefa, sem rodadas).
   * campos = textos do formulario; har = arquivo .har do F12 (lido pelo Hub, sem IA).
   */
  gerarTarefa(
    campos: Record<string, string | boolean | object | undefined>,
    ticket: File | null,
    imagens: File[],
    har: File | null = null,
    anexos: File[] = [],
  ): Observable<RespostaTarefa> {
    const form = new FormData();
    for (const [chave, valor] of Object.entries(campos)) {
      if (valor === undefined || valor === null || valor === '') continue;
      form.append(chave, typeof valor === 'object' ? JSON.stringify(valor) : String(valor));
    }
    if (ticket) form.append('ticket', ticket);
    if (har) form.append('har', har);
    imagens.forEach((img) => form.append('imagens', img));
    anexos.forEach((a) => form.append('anexos', a));
    return this.naFila<RespostaTarefa>(`${this.base}/tarefa/gerar`, form);
  }

  /** Consumo diario do usuario logado (quantas analises restam hoje). */
  limite(): Observable<LimiteUso> {
    return this.http.get<LimiteUso>(`${this.base}/limite`);
  }

  /** Envia o feedback do curador sobre o parecer (mede qualidade). */
  enviarFeedback(caseId: string, util: boolean, comentario?: string): Observable<unknown> {
    return this.http.post(`${this.base}/curadoria/feedback`, { caseId, util, comentario });
  }

  /** Busca as metricas agregadas (dashboard Admin). */
  metricas(): Observable<Metricas> {
    return this.http.get<Metricas>(`${this.base}/metricas`);
  }

  // ---------------- Gestao de usuarios (admin) ----------------
  // Todas exigem o segredo de admin no header x-admin-secret.

  private adminHeaders(segredo: string): HttpHeaders {
    return new HttpHeaders({ 'x-admin-secret': segredo });
  }

  listarUsuarios(segredoAdmin: string): Observable<UsuarioAdmin[]> {
    return this.http.get<UsuarioAdmin[]>(`${this.base}/admin/usuarios`, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Lanca o total do mes da conta Kiro (lido no console/IDE) para a conferencia com o Hub. */
  salvarContaKiro(segredoAdmin: string, dado: { mes: string; consumidoConta: number; limiteConta?: number }): Observable<unknown> {
    return this.http.post(`${this.base}/admin/conta-kiro`, dado, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Visao consolidada do console admin (usuarios + uso + consumo). */
  visaoAdmin(segredoAdmin: string): Observable<VisaoAdmin> {
    return this.http.get<VisaoAdmin>(`${this.base}/admin/visao`, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Login de admin: valida o segredo e devolve um token de sessao full. */
  adminLogin(segredoAdmin: string): Observable<{ token: string }> {
    return this.http.post<{ token: string }>(`${this.base}/auth/admin-login`, {}, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  aprovarUsuario(segredoAdmin: string, id: string): Observable<unknown> {
    return this.http.post(`${this.base}/admin/usuarios/${id}/aprovar`, {}, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  bloquearUsuario(segredoAdmin: string, id: string): Observable<unknown> {
    return this.http.post(`${this.base}/admin/usuarios/${id}/bloquear`, {}, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Perfil de resposta do usuario: 'completa' (com codigo) ou 'explicativa' (sem codigo). */
  definirPerfilResposta(segredoAdmin: string, id: string, perfil: PerfilResposta): Observable<{ ok: boolean; perfilResposta: PerfilResposta }> {
    return this.http.post<{ ok: boolean; perfilResposta: PerfilResposta }>(
      `${this.base}/admin/usuarios/${id}/perfil-resposta`,
      { perfil },
      { headers: this.adminHeaders(segredoAdmin) },
    );
  }

  /** Exclui UM usuario; o nome digitado confirma a acao. O historico de analises e consumo e mantido. */
  excluirUsuario(segredoAdmin: string, id: string, confirmarNome: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(
      `${this.base}/admin/usuarios/${id}/excluir`,
      { confirmarNome },
      { headers: this.adminHeaders(segredoAdmin) },
    );
  }

  /** Redefine a senha do usuario. Sem `senha`, o backend gera uma temporaria (devolvida uma vez). */
  redefinirSenhaUsuario(
    segredoAdmin: string,
    id: string,
    senha?: string,
  ): Observable<{ ok: boolean; trocaObrigatoria: boolean; senhaTemporaria?: string }> {
    return this.http.post<{ ok: boolean; trocaObrigatoria: boolean; senhaTemporaria?: string }>(
      `${this.base}/admin/usuarios/${id}/redefinir-senha`,
      senha ? { senha } : {},
      { headers: this.adminHeaders(segredoAdmin) },
    );
  }

  // ---------------- Monitor de execucoes (admin) ----------------

  /** Snapshot: casos recentes + contadores. Exige o segredo de admin. */
  monitorDados(segredoAdmin: string): Observable<MonitorDados> {
    return this.http.get<MonitorDados>(`${this.base}/monitor/dados`, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  // ---------------- Indice de codigo do Hub (admin) ----------------

  /** Progresso da indexacao do codigo feita pelo proprio Hub. */
  indiceStatus(segredoAdmin: string): Observable<any> {
    return this.http.get<any>(`${this.base}/indice/status`, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Inicia (em segundo plano) a indexacao do que ainda nao tem indice. */
  indiceReindexar(segredoAdmin: string, corpo: { grupos?: string[]; repos?: string[]; forcar?: boolean } = {}): Observable<any> {
    return this.http.post<any>(`${this.base}/indice/reindexar`, corpo, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Pedidos pela tela: clonar/atualizar (tarefa da conta do Evan) e reindexar (o Hub). */
  indiceSolicitar(
    segredoAdmin: string,
    itens: { acao: 'clonar' | 'atualizar' | 'reindexar'; repo: string; pasta?: string; grupo?: string }[],
  ): Observable<{ ok: boolean; mensagem: string; recusados: string[]; aviso?: string }> {
    return this.http.post<{ ok: boolean; mensagem: string; recusados: string[]; aviso?: string }>(`${this.base}/indice/solicitar`, { itens }, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Catalogo completo: todos do GitHub + equipes + clonado + indexado (+ lista achatada das pastas de estrutura). */
  indiceCatalogo(segredoAdmin: string): Observable<{ geradoEquipesEm: string | null; validadoGitHubEm?: string | null; grupos?: string[]; pastas?: PastaEstrutura[]; linhas: any[] }> {
    return this.http.get<{ geradoEquipesEm: string | null; validadoGitHubEm?: string | null; grupos?: string[]; pastas?: PastaEstrutura[]; linhas: any[] }>(`${this.base}/indice/catalogo`, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Arvore completa de pastas de estrutura (produto > modulo > ...), para o seletor de destino do clone. */
  indiceEstrutura(segredoAdmin: string): Observable<{ raiz: string; totalRepos: number; pastas: PastaEstrutura[]; arvore: any[]; duplicados: any[] }> {
    return this.http.get<{ raiz: string; totalRepos: number; pastas: PastaEstrutura[]; arvore: any[]; duplicados: any[] }>(`${this.base}/indice/estrutura`, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Move repos ja clonados para outra pasta da estrutura (renomeia a pasta; nao copia nem apaga). */
  indiceMover(segredoAdmin: string, repos: string[], destino: string): Observable<RespostaMover> {
    return this.http.post<RespostaMover>(`${this.base}/indice/mover`, { repos, destino }, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Cria uma subpasta de estrutura dentro de uma pasta existente. */
  indiceNovaPasta(segredoAdmin: string, pai: string, nome: string): Observable<{ ok: boolean; rel: string }> {
    return this.http.post<{ ok: boolean; rel: string }>(`${this.base}/indice/pasta`, { pai, nome }, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Liga/desliga a indexacao AUTOMATICA (persistente no servidor). A reindexacao manual continua valendo. */
  indiceAutoAlternar(segredoAdmin: string, pausar: boolean, motivo?: string): Observable<{ ok: boolean; pausada: boolean; motivo?: string; desde?: string }> {
    return this.http.post<{ ok: boolean; pausada: boolean; motivo?: string; desde?: string }>(`${this.base}/indice/auto`, { pausar, motivo }, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Repositorios que os agentes nao encontraram (REPO_NAO_ENCONTRADO) e a situacao de cada um. */
  indicePedidos(segredoAdmin: string): Observable<{ pedidos: any[]; informativos?: any[]; lacunas?: any[] }> {
    return this.http.get<{ pedidos: any[]; informativos?: any[]; lacunas?: any[] }>(`${this.base}/indice/pedidos`, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Descarta um pedido de repositorio (append-only no servidor; nada e apagado). */
  indicePedidoDescartar(segredoAdmin: string, pedido: string, motivo?: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/indice/pedidos/descartar`, { pedido, motivo: motivo || '' }, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Marca uma lacuna de codigo como tratada (so acrescenta registro no log; nada e apagado). */
  indiceLacunaTratar(segredoAdmin: string, id: string, motivo?: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(
      `${this.base}/indice/lacunas/${encodeURIComponent(id)}/tratar`,
      { motivo: motivo || '' },
      { headers: this.adminHeaders(segredoAdmin) },
    );
  }

  /** Pede para parar a indexacao apos o repositorio atual. */
  indiceParar(segredoAdmin: string): Observable<any> {
    return this.http.post<any>(`${this.base}/indice/parar`, {}, { headers: this.adminHeaders(segredoAdmin) });
  }

  /** Encerra manualmente um caso preso (so acrescenta um evento ao log; auditavel). */
  monitorEncerrar(segredoAdmin: string, caseId: string, motivo: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/monitor/caso/${caseId}/encerrar`, { motivo }, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** Linha do tempo completa de um caso. */
  monitorCaso(segredoAdmin: string, caseId: string): Observable<{ caso: string; eventos: MonitorEvento[] }> {
    return this.http.get<{ caso: string; eventos: MonitorEvento[] }>(`${this.base}/monitor/caso/${caseId}`, {
      headers: this.adminHeaders(segredoAdmin),
    });
  }

  /** URL do stream SSE (o segredo vai por query: EventSource nao envia header). */
  monitorStreamUrl(segredoAdmin: string): string {
    return `${this.base}/monitor/stream?k=${encodeURIComponent(segredoAdmin)}`;
  }
}

/** Reexport para quem importa tipos do monitor junto com o service. */
export type { MonitorCaso, MonitorDados, MonitorEvento };
