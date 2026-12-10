import { spawn, execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type {
  AgentAdapter,
  AgenteRequest,
  AgenteResultado,
  CuradoriaRequest,
  StatusResultado,
} from './agent-adapter.js';
import type { Parecer } from '../domain/parecer.js';
import { montarPromptCuradoria } from '../services/prompt-curadoria.js';
import { log } from '../services/log.js';
import { catalogoParaLacunas, priorizarRepoPorCaminho } from '../indexacao.js';
import { detectarLacunaCodigo, gravarLacuna, removerLinhaLacuna } from '../services/lacuna-codigo.js';
import { removerCaminhoLocal } from '../services/filtro-resposta.js';
import { AVISO_PARCIAL, extrairParcial, resumirPesquisa } from '../services/resposta-parcial.js';

/**
 * KiroCliAdapter — INTEGRACAO HEADLESS REAL VIA kiro-cli.
 *
 * ============================ VALIDADO ============================
 * Executa o agente Sara curadoria de forma programatica usando o Kiro CLI
 * (kiro-cli) em modo headless. Autenticacao por API key (env KIRO_API_KEY).
 *
 * Receita confirmada na maquina:
 *   kiro-cli chat --no-interactive --trust-all-tools --output-format stream-json
 *   (prompt enviado por stdin; resposta em JSON Lines no stdout; o texto final
 *    vem no evento {"type":"runFinished", "data":{"finalText": "..."}})
 * =================================================================
 *
 * Config (.env):
 *   AGENT_ADAPTER=kirocli
 *   KIRO_CLI_BIN=C:\\Users\\<voce>\\AppData\\Local\\Kiro-Cli\\kiro-cli.exe
 *   KIRO_API_KEY=ksk_...      (NUNCA commitar; lida do ambiente)
 *   KIRO_AGENT=sara-curadoria (opcional; nome do custom agent)
 */

// 10 min para analises complexas como avaliacoes por competencias com consenso.
// Teto de tempo por analise. Default 180s (3 min): passou disso, aborta e devolve
// timeout em tela. Ajustavel por KIRO_TIMEOUT_MS (ms) no .env.
// ATENCAO (09/11): ler o .env NA HORA DE USAR. Constantes no topo do modulo sao avaliadas
// ANTES de o server.ts carregar o .env (imports ESM rodam primeiro), entao o valor do .env
// era ignorado e sempre valia o padrao.
const TIMEOUT_MS = (): number => Number(process.env.KIRO_TIMEOUT_MS || 180_000);

// O investigador de logs cruza log + codigo + documentacao (varias ferramentas e
// buscas), entao precisa de mais folga. Default 300s (5 min); ajustavel por
// KIRO_TIMEOUT_LOGS_MS. Os demais agentes seguem o TIMEOUT_MS.
const TIMEOUT_LOGS_MS = (): number => Number(process.env.KIRO_TIMEOUT_LOGS_MS || 300_000);

/** Timeout em ms conforme o agente (investigador-logs tem folga maior). */
function timeoutDoAgente(agenteId?: string): number {
  return agenteId === 'investigador-logs' ? TIMEOUT_LOGS_MS() : TIMEOUT_MS();
}

/** Marca de erro por estouro de tempo, para a rota responder 504 com mensagem clara. */
export const TIMEOUT_TAG = 'KIRO_TIMEOUT';

/**
 * Erro de timeout com o que o front precisa para o analista continuar: o sessionId da sessao
 * cortada (para "Continuar de onde parou") e o resumo do que o agente ja tinha consultado.
 * A mensagem continua comecando por TIMEOUT_TAG (as rotas detectam por ela).
 */
export class TimeoutKiroError extends Error {
  sessionId?: string;
  pesquisa?: string;
  constructor(message: string, extra?: { sessionId?: string; pesquisa?: string }) {
    super(message);
    this.name = 'TimeoutKiroError';
    this.sessionId = extra?.sessionId;
    this.pesquisa = extra?.pesquisa;
  }
}

/**
 * Agentes de TEXTO (Markdown), que aceitam resposta parcial no corte do teto. Os que devolvem
 * JSON (criador-tarefas, curadoria) ficam de fora: um JSON cortado quebraria o parse.
 */
const AGENTES_COM_RESPOSTA_PARCIAL = new Set([
  'codigo-x-documentacao',
  'consulta-codigo',
  'consulta-documentacao',
  'consulta-kcs',
  'investigador-logs',
]);

/** Espera pelo 'close' do processo depois do runFinished (ms). Lido na hora de usar. */
const runFinishedGracaMs = (): number => {
  const n = Number(process.env.KIRO_RUNFINISHED_GRACA_MS || 5000);
  return Number.isFinite(n) && n >= 0 ? n : 5000;
};

/** Minimo de caracteres para aceitar uma resposta parcial. Lido na hora de usar. */
const parcialMinChars = (): number => {
  const n = Number(process.env.KIRO_PARCIAL_MIN_CHARS || 600);
  return Number.isFinite(n) && n > 0 ? n : 600;
};

/**
 * Mata a ARVORE de processos (kiro-cli + o MCP que ele spawna).
 * No Windows, ChildProcess.kill() sinaliza so o processo direto e deixa os filhos
 * (kiro-cli, codebase-memory-mcp) orfaos, comendo RAM e degradando as execucoes
 * seguintes. taskkill /T /F encerra a arvore inteira pelo PID.
 */
function matarArvore(pid: number | undefined): void {
  if (!pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => {});
  } else {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      /* ignora */
    }
  }
}

/**
 * Agentes que so comecam com TODOS os MCPs prontos (--require-mcp-startup):
 * a extracao de logs (MCPs de log) e os agentes que usam o indice de codigo.
 */
const AGENTES_ESPERAM_MCP = new Set([
  'investigador-logs-extracao',
  'investigador-logs',
  'codigo-x-documentacao',
  'consulta-codigo',
  // 11/11: os demais agentes com o indice de codigo (consistencia). Se o indice nao subir,
  // ha a 2a tentativa sem exigi-lo (executarAgente e curadoria), entao nunca derruba a analise.
  'consulta-documentacao',
  'consulta-kcs',
  'sara-curadoria',
]);

/**
 * Consumo OFICIAL de uma execucao: o kiro-cli grava em cada sessao um `usage_summary` com os
 * creditos de cada turno (fonte 1 para 1, informada pelo Kiro). Fica no perfil de quem roda o
 * kiro-cli (o servico do Hub): <home>/.kiro/sessions/<bucket>/<sessionId>/messages.jsonl.
 * So soma os turnos desta execucao (timestamp >= inicio), pois a conversa continuada reusa a sessao.
 */
function lerConsumoDaSessao(sessionId: string | undefined, inicioMs: number): number | undefined {
  if (!sessionId || !/^[A-Za-z0-9_-]{6,80}$/.test(sessionId)) return undefined;
  const raiz = join(homedir(), '.kiro', 'sessions');
  if (!existsSync(raiz)) return undefined;
  try {
    for (const bucket of readdirSync(raiz)) {
      const arq = join(raiz, bucket, sessionId, 'messages.jsonl');
      if (!existsSync(arq)) continue;
      let total = 0;
      let achou = false;
      for (const linha of readFileSync(arq, 'utf-8').split(/\r?\n/)) {
        if (!linha.includes('"usage_summary"')) continue;
        try {
          const ev = JSON.parse(linha);
          if (new Date(ev.timestamp).getTime() < inicioMs - 5_000) continue;
          for (const t of ev.payload?.promptTurnSummaries ?? []) {
            if (t?.unit === 'credit' && typeof t.usage === 'number') {
              total += t.usage;
              achou = true;
            }
          }
        } catch {
          /* linha invalida: ignora */
        }
      }
      return achou ? total : undefined;
    }
  } catch {
    /* sem acesso ao perfil: cai no fallback */
  }
  return undefined;
}

/**
 * Espera de encerramento educado no timeout (ms). TESTADO em 10/11 (caso c0203388): o kiro-cli
 * NAO grava o usage_summary quando e cortado, nem com encerramento educado — o consumo de
 * execucao cortada nao e informado pelo Kiro. Padrao 0 (corta direto, como antes); fica
 * configuravel caso uma versao futura do kiro-cli passe a gravar o consumo ao ser encerrada.
 */
const encerramentoGraciosoMs = (): number => Number(process.env.KIRO_ENCERRAMENTO_GRACIOSO_MS || 0);

/** Estado por execucao (escrita do modelo, resposta final e marcos da partida). */
interface EstadoExecucao {
  fase?: string;
  inicioFase?: number;
  textoChars: number;
  pensamentoChars: number;
  /** Texto de agent_message_chunk desde o ultimo tool_call (limite 80 mil chars). */
  textoRodada: string;
  /** runFinished.data.finalText, quando chegou. */
  finalTexto?: string;
  /** Instante do spawn. */
  t0?: number;
  /** Instante do 1o dado no stdout. */
  primeiroByteEm?: number;
  /** Instante do 1o sinal do modelo (chunk ou tool_call). */
  partidaEm?: number;
  agenteKiro?: string;
}

const TEXTO_RODADA_MAX = 80_000;

/** Retorno de uma execucao do kiro-cli. `parcial` = resposta cortada pelo teto de tempo. */
interface ResultadoKiro {
  finalText: string;
  creditos?: number;
  contextoPct?: number;
  sessionId?: string;
  parcial?: boolean;
}

/** Ferramentas acompanhadas ao vivo numa execucao (toolCallId -> estado). */
type MapaFerramentas = Map<
  string,
  { nome: string; inicio: number; fim?: number; descricao: string; temArgs: boolean; ok?: boolean }
>;

/**
 * Traduz ferramenta + parametros numa frase legivel (portugues) para o monitor.
 * So usa nome, caminho e termo buscado — nunca o conteudo lido.
 */
function descreverFerramenta(nome: string, args?: Record<string, unknown>): string {
  const a = args || {};
  const txt = (k: string): string => (typeof a[k] === 'string' ? String(a[k]).slice(0, 400) : '');
  const lista = (k: string): string =>
    Array.isArray(a[k]) ? (a[k] as unknown[]).map(String).slice(0, 3).join(', ').slice(0, 200) : '';
  const caminho = txt('path') || txt('includePattern') || txt('directory') || txt('dir') || lista('paths');
  const termo = txt('query') || txt('regex') || txt('pattern') || txt('name_pattern') || txt('search');
  const amplo = 'TODO o workspace (busca ampla, pode ser lenta)';
  const n = nome.toLowerCase().replace(/[\s-]+/g, '_');

  if (n.includes('grep')) return `Buscou o texto "${termo || '?'}" em ${caminho || amplo}`;
  if (n.includes('file_search')) return `Procurou arquivos com o nome "${termo || '?'}" em ${caminho || amplo}`;
  if (/(search_graph|query_graph|get_code_snippet|trace_path|index_repository|list_projects)/.test(n)) {
    const proj = txt('project') || txt('repo_path');
    return `Consultou o indice de codigo (${nome})${proj ? ` no projeto ${proj}` : ''}${termo || txt('name') ? ` por "${termo || txt('name')}"` : ''}`;
  }
  if (n.includes('platform_') || n.includes('legacy_') || n.includes('logs')) {
    return `Consultou os logs (${nome})${termo ? ` por "${termo}"` : ''}`;
  }
  if (n.includes('web_search')) return `Pesquisou na web: "${termo || '?'}"`;
  if (n.includes('fetch')) return `Abriu a pagina ${txt('url') || '?'}`;
  if (n.includes('list') || n.includes('directory')) return `Listou a pasta ${caminho || 'raiz do workspace'}`;
  if (n.includes('read')) return `Leu o arquivo ${caminho || txt('file') || '?'}`;
  return `Usou a ferramenta ${nome}`;
}

interface OpcoesKiroCli {
  bin: string;
  apiKey: string;
  /** Nome do custom agent (--agent). Opcional. */
  agente?: string;
  /**
   * Diretorio de trabalho do kiro-cli. Deve apontar para a RAIZ que contem os
   * fontes dos produtos (ex.: a pasta que tem "Projetos Plataforma SeniorX"),
   * senao os agentes de codigo so enxergam o proprio Hub. Opcional; se ausente,
   * herda o cwd do processo do backend.
   */
  cwd?: string;
  /** Modelo (--model). Vazio = padrao da conta ("auto"). Ver `kiro-cli chat --list-models`. */
  modelo?: string;
}

export class KiroCliAdapter implements AgentAdapter {
  readonly nome = 'kirocli' as const;
  readonly assincrono = false;
  // O kiro-cli abre PNG/JPG com fs_read (modo Image) e envia ao modelo (validado).
  readonly leImagens = true;

  constructor(private readonly opts: OpcoesKiroCli) {}

  async executarCuradoria(req: CuradoriaRequest): Promise<StatusResultado> {
    if (!this.opts.bin) {
      throw new Error('KIRO_CLI_BIN nao configurado no .env.');
    }
    if (!this.opts.apiKey) {
      throw new Error('KIRO_API_KEY nao configurado no .env (necessario para o modo headless).');
    }

    const inicio = Date.now();
    const opcoes = [
      `doc=${req.config.permitirDocumentacao}`,
      `codigo=${req.config.permitirCodigo}`,
      `logs=${req.config.permitirLogs}`,
      `kcs=${req.config.permitirBaseConhecimento}`,
      `depara=${req.config.permitirDeParaCodigoDoc}`,
      `resultado=${req.config.resultado}`,
    ].join(',');
    log({ caso: req.caseId, status: 'recebido', adaptador: 'kirocli', opcoes });

    const prompt = montarPromptCuradoria(req);
    log({ caso: req.caseId, status: 'enviando_ao_agente', promptChars: prompt.length });

    // Mesma 2a tentativa do executarAgente: se o indice nao subiu a tempo (exit 3),
    // roda de novo sem exigi-lo, em vez de perder a curadoria.
    const rodarCuradoria = (exigirMcp: boolean) =>
      // Agente proprio da curadoria (antes ia vazio = agente padrao do Kiro, com TODAS as
      // ferramentas, inclusive busca de arquivos no workspace inteiro). KIRO_AGENT sobrescreve.
      this.rodarKiroCli(prompt, req.caseId, this.opts.agente || 'sara-curadoria', req.modeloKiro, undefined, undefined, exigirMcp);
    let rc: Awaited<ReturnType<typeof rodarCuradoria>>;
    try {
      rc = await rodarCuradoria(true);
    } catch (e) {
      if ((e as { codigo?: string })?.codigo !== 'MCP_STARTUP') throw e;
      log({
        caso: req.caseId,
        status: 'retentativa_sem_indice',
        resumo: 'O indice de codigo nao subiu a tempo; tentando de novo sem esperar por ele (o agente le os arquivos direto).',
      });
      rc = await rodarCuradoria(false);
    }
    const { finalText, creditos, contextoPct } = rc;
    log({ caso: req.caseId, status: 'resposta_recebida', chars: finalText.length });
    this.registrarReposNaoEncontrados(req.caseId, finalText);
    this.registrarLacunaCodigo(req.caseId, finalText, 'curadoria');

    const parecer = this.extrairParecer(finalText, req);
    const tempo = ((Date.now() - inicio) / 1000).toFixed(1);
    log({
      caso: req.caseId,
      status: 'concluido',
      tempo: `${tempo}s`,
      classificacao: parecer.classificacao,
      confianca: parecer.confianca,
      necessidadeKcs: parecer.necessidadeKcs,
      creditos: creditos !== undefined ? creditos.toFixed(4) : undefined,
      contextoPct: contextoPct !== undefined ? contextoPct.toFixed(1) : undefined,
      promptChars: prompt.length,
    });

    return { status: 'pronto', parecer };
  }

  /**
   * Execucao GENERICA de agente: envia o prompt ja montado, devolve o texto
   * (Markdown) do agente. Reusa o mesmo pipeline (rodarKiroCli/log/creditos) da
   * curadoria, mas SEM exigir/parsear o JSON de Parecer.
   */
  async executarAgente(req: AgenteRequest): Promise<AgenteResultado> {
    if (!this.opts.bin) {
      throw new Error('KIRO_CLI_BIN nao configurado no .env.');
    }
    if (!this.opts.apiKey) {
      throw new Error('KIRO_API_KEY nao configurado no .env (necessario para o modo headless).');
    }

    const inicio = Date.now();
    log({ caso: req.caseId, status: 'recebido', adaptador: 'kirocli', agente: req.agenteId });
    log({
      caso: req.caseId,
      status: 'enviando_ao_agente',
      agente: req.agenteId,
      modelo: req.modeloKiro || this.opts.modelo || 'auto',
      promptChars: req.prompt.length,
    });

    // Cada agente pode ter seu proprio custom agent no Kiro (--agent).
    const agenteKiro = req.agenteKiro || this.opts.agente;
    const rodar = (exigirMcp: boolean) =>
      this.rodarKiroCli(req.prompt, req.caseId, agenteKiro, req.modeloKiro, req.resumeId, req.agenteId, exigirMcp);
    let r: Awaited<ReturnType<typeof rodar>>;
    try {
      r = await rodar(true);
    } catch (e) {
      // Indice de codigo nao subiu a tempo (exit 3): em vez de perder a analise, tenta de novo
      // UMA vez sem exigir o indice — o agente segue lendo os arquivos direto (mais lento, mas
      // responde). NAO vale para a extracao de logs: ela depende dos conectores de logs.
      const codigo = (e as { codigo?: string })?.codigo;
      if (codigo !== 'MCP_STARTUP' || agenteKiro === 'investigador-logs-extracao') throw e;
      log({
        caso: req.caseId,
        status: 'retentativa_sem_indice',
        resumo: 'O indice de codigo nao subiu a tempo; tentando de novo sem esperar por ele (o agente le os arquivos direto).',
      });
      r = await rodar(false);
    }
    const { finalText, creditos, contextoPct, sessionId } = r;
    const parcial = r.parcial === true;
    const textoBruto = this.limparPreambulo(finalText.trim());
    this.registrarReposNaoEncontrados(req.caseId, textoBruto);
    // Lacuna de codigo: detecta com o texto original (ainda com a linha LACUNA_CODIGO) e so entao
    // tira a linha tecnica do que o analista le. O Criador de Tarefas (JSON) nao e tocado.
    // Resposta parcial nao entra: o texto cortado geraria falso "nao localizado".
    if (!parcial) this.registrarLacunaCodigo(req.caseId, textoBruto, req.agenteId, agenteKiro);
    const semLinha = req.agenteId === 'criador-tarefas' ? textoBruto : removerLinhaLacuna(textoBruto);
    const semLacuna = semLinha || textoBruto;
    // Defesa para qualquer rota: nenhum link vscode:/file: nem caminho da maquina sai do adaptador
    // (idempotente; nunca lanca). O Criador de Tarefas (JSON) passa pelo filtro profundo na rota.
    const filtrado = req.agenteId === 'criador-tarefas' ? semLacuna : removerCaminhoLocal(semLacuna).texto || semLacuna;
    // O aviso entra DEPOIS dos filtros (texto fixo do Hub, nao do modelo).
    const texto = parcial && filtrado ? `${filtrado}\n\n---\n\n${AVISO_PARCIAL}` : filtrado;
    const tempo = ((Date.now() - inicio) / 1000).toFixed(1);
    log({
      caso: req.caseId,
      status: 'concluido',
      agente: req.agenteId,
      modelo: req.modeloKiro || this.opts.modelo || 'auto',
      tempo: `${tempo}s`,
      chars: texto.length,
      creditos: creditos !== undefined ? creditos.toFixed(4) : undefined,
      contextoPct: contextoPct !== undefined ? contextoPct.toFixed(1) : undefined,
      promptChars: req.prompt.length,
      sessionId: sessionId || undefined,
      parcial: parcial ? 'sim' : undefined,
    });

    if (!texto) {
      throw new Error('O agente nao retornou conteudo.');
    }
    return parcial ? { texto, sessionId, parcial: true } : { texto, sessionId };
  }

  /**
   * Registra no log do caso os repos que o agente marcou como ausentes
   * ("REPO_NAO_ENCONTRADO: <nome>"). Grava SO o nome (nada do ticket). O script
   * Repositorios/scripts/validar-e-clonar-repos.ps1 (tarefa agendada) le essas
   * linhas, clona e indexa. Limite de 5 por resposta.
   */
  private registrarReposNaoEncontrados(caseId: string, texto: string): void {
    const nomes = new Set<string>();
    for (const m of texto.matchAll(/REPO_NAO_ENCONTRADO:\s*`?([A-Za-z0-9._-]{3,100})/g)) {
      nomes.add(m[1]);
      if (nomes.size >= 5) break;
    }
    for (const nome of nomes) {
      log({ caso: caseId, status: 'repo_nao_encontrado', marca: `REPO_NAO_ENCONTRADO: ${nome}` });
    }
  }

  /**
   * Lacuna de codigo (achou o repo-base, nao a regra): deteccao sem IA, DEPOIS da resposta pronta.
   * Tudo em try/catch: qualquer falha aqui NUNCA afeta a resposta ao analista. Grava o evento
   * `lacuna_codigo` no log do caso e em logs/lacunas.jsonl (sem caminho local nem segredo).
   */
  private registrarLacunaCodigo(caseId: string, texto: string, agenteId?: string, agenteKiro?: string): void {
    try {
      const agente = agenteId || 'desconhecido';
      const lacuna = detectarLacunaCodigo(texto, { agenteId: agente, agenteKiro }, catalogoParaLacunas());
      if (!lacuna) return;
      log({
        caso: caseId,
        status: 'lacuna_codigo',
        agente,
        origem: lacuna.origem,
        analisado: lacuna.analisado.join(','),
        candidatos: lacuna.candidatos.join(','),
        faltando: lacuna.candidatosFaltando.join(','),
        trecho: lacuna.trecho,
      });
      gravarLacuna(caseId, agente, lacuna);
    } catch {
      /* nunca afeta a resposta */
    }
  }

  /**
   * Remove a narracao/preambulo que o modelo as vezes emite ANTES do resultado
   * (falas entre chamadas de ferramenta, ex.: "Vou investigar...", "I'll search...").
   * Como o resultado dos agentes genericos comeca sempre num titulo Markdown (##),
   * cortamos tudo que vier antes do primeiro heading. Se nao houver heading (caso
   * raro), devolve o texto original.
   */
  private limparPreambulo(texto: string): string {
    const linhas = texto.split(/\r?\n/);
    const idx = linhas.findIndex((l) => /^#{1,6}\s+\S/.test(l.trim()));
    if (idx > 0) {
      return linhas.slice(idx).join('\n').trim();
    }
    return texto;
  }

  /**
   * Spawna o kiro-cli, envia o prompt por stdin e coleta o finalText + metricas.
   * resumeId: quando presente, retoma a conversa existente (--resume-id) para manter
   * o CONTEXTO entre mensagens (chat). O sessionId da sessao e devolvido no retorno
   * para o chamador guardar e reusar nas mensagens seguintes.
   */
  private rodarKiroCli(
    prompt: string,
    caseId: string,
    agenteKiro?: string,
    modeloKiro?: string,
    resumeId?: string,
    agenteId?: string,
    /** false = nao exige os conectores prontos (segunda tentativa apos exit 3). */
    exigirMcp = true,
  ): Promise<ResultadoKiro> {
    const agente = agenteKiro ?? this.opts.agente;
    return new Promise((resolve, reject) => {
      const args = ['chat', '--no-interactive', '--trust-all-tools', '--output-format', 'stream-json'];
      // --require-mcp-startup SO para agentes cujos MCPs sao todos confiaveis e
      // rapidos (os de logs). Resolve a condicao de corrida da etapa 1 (o modelo
      // comecava antes dos MCPs de log conectarem e "nao via" as ferramentas).
      // NAO aplicar aos agentes que usam o codebase-memory: ele pode falhar no
      // startup (indice bloqueado por permissao) e a flag derrubaria a analise
      // inteira — melhor deixar o agente seguir por leitura direta.
      // ATUALIZACAO (09/11): os agentes de CODIGO tambem precisam esperar. Comprovado no
      // caso 061f0d0d: o modelo pediu search_graph aos 20s ("Item not found",
      // availableNames vazio) e o codebase-memory so conectou aos 56s (sobe em ~50s sob o
      // servico). Sem esperar, o agente desistia do indice e navegava pasta por pasta ate
      // estourar o tempo. Agora o indice do Hub existe (criado por /api/indice/reindexar),
      // entao vale esperar ~50s para ter buscas instantaneas no codigo.
      if (agente && AGENTES_ESPERAM_MCP.has(agente) && exigirMcp) {
        args.push('--require-mcp-startup');
      }
      if (agente) {
        args.push('--agent', agente);
      }
      // Modelo por execucao (resolvido por agente/fontes) tem prioridade sobre o
      // KIRO_MODEL global do .env. Vazio nos dois = "auto" da conta.
      const modelo = modeloKiro || this.opts.modelo;
      if (modelo) {
        args.push('--model', modelo);
      }
      // Esforco de raciocinio (low|medium|high|xhigh|max). Sem valor = padrao do modelo, que
      // pensava 80 s+ antes de escrever (caso d11dc039) e estourava o teto de 180 s.
      // Lido na hora (nunca no topo do modulo: o dotenv carrega depois).
      const esforco = (process.env.KIRO_EFFORT || '').trim().toLowerCase();
      if (/^(low|medium|high|xhigh|max)$/.test(esforco)) {
        args.push('--effort', esforco);
      }
      // Continuidade de contexto: retoma a conversa anterior pelo sessionId.
      if (resumeId) {
        args.push('--resume-id', resumeId);
      }

      log({ caso: caseId, status: 'spawn_kirocli', agente: agenteKiro, resumo: 'Iniciando o processo do kiro-cli' });
      const filho = spawn(this.opts.bin, args, {
        env: { ...process.env, KIRO_API_KEY: this.opts.apiKey },
        // cwd = raiz dos fontes, para os agentes enxergarem os projetos.
        cwd: this.opts.cwd || undefined,
        windowsHide: true,
      });

      let stdout = '';
      let stderr = '';
      // Consumo de TODA execucao (concluida, erro ou timeout) e registrado no 'close'.
      const inicioExec = Date.now();
      let forcado: ReturnType<typeof setTimeout> | null = null;
      let consumoRegistrado = false;
      // Entrega unica: a promessa e resolvida/rejeitada UMA vez (timer, runFinished, close ou error),
      // e nunca depende de o processo sair (o 'close' chegou a demorar 125 s apos o corte).
      let resolvido = false;
      let desfechoFinal: 'concluido' | 'timeout' = 'concluido';
      let graca: ReturnType<typeof setTimeout> | null = null;
      let seguranca: ReturnType<typeof setTimeout> | null = null;
      const ferramentas: MapaFerramentas = new Map();
      const estado = this.estadoEscrita(ferramentas);
      estado.t0 = inicioExec;
      estado.agenteKiro = agenteKiro;
      const registrarConsumo = (desfecho: 'concluido' | 'erro' | 'timeout'): number | undefined => {
        if (consumoRegistrado) return undefined;
        consumoRegistrado = true;
        const sessionId = this.extrairSessionId(stdout);
        const daSessao = lerConsumoDaSessao(sessionId, inicioExec);
        const doStream = this.extrairConsumo(stdout).creditos;
        const creditos = daSessao ?? doStream;
        log({
          caso: caseId,
          status: 'consumo',
          desfecho,
          creditos: creditos !== undefined ? creditos.toFixed(4) : undefined,
          medido: creditos !== undefined ? 'sim' : 'nao',
          fonte: daSessao !== undefined ? 'sessao_kiro' : doStream !== undefined ? 'stream' : 'nao_informado',
          sessionId,
          agenteKiro: agente,
          resumo:
            creditos !== undefined
              ? `Consumo desta execucao: ${creditos.toFixed(4)} credito(s) (${desfecho}).`
              : `Execucao ${desfecho}: o Kiro nao informou o consumo (contado como "nao medido").`,
        });
        return creditos;
      };
      // Acompanhamento AO VIVO das ferramentas (para o monitor do admin): cada
      // linha do stream-json e lida assim que chega, e cada ferramenta vira um
      // evento legivel no log do caso (o que fez, onde, quanto tempo levou).
      let linhaPendente = '';
      const limiteMs = timeoutDoAgente(agenteId);

      const montarResultado = (finalText: string, extra?: { parcial?: boolean }) => {
        const consumo = this.extrairConsumo(stdout);
        return {
          finalText,
          creditos: consumo.creditos,
          contextoPct: consumo.contextoPct,
          sessionId: this.extrairSessionId(stdout),
          ...(extra?.parcial ? { parcial: true } : {}),
        };
      };
      const limparTimers = () => {
        clearTimeout(timer);
        if (graca) clearTimeout(graca);
      };
      const entregar = (r: ResultadoKiro) => {
        if (resolvido) return;
        resolvido = true;
        limparTimers();
        resolve(r);
        // Rede de seguranca: se o 'close' nunca vier, o consumo ainda e registrado.
        if (!consumoRegistrado) {
          seguranca = setTimeout(() => {
            registrarConsumo(desfechoFinal);
            this.encerrarArvore(caseId, filho, false);
          }, 20_000);
          seguranca.unref();
        }
      };
      const falhar = (e: Error) => {
        if (resolvido) return;
        resolvido = true;
        limparTimers();
        reject(e);
      };

      const timer = setTimeout(() => {
        if (resolvido) return;
        // Antes de matar, descobre O QUE o agente estava fazendo (ultima ferramenta
        // em andamento) e quantas chamadas ja fez — para o log explicar o travamento.
        const diag = this.diagnosticarTravamento(stdout);
        const emAberto = [...ferramentas.values()]
          .filter((f) => !f.fim)
          .map((f) => `"${f.descricao}" (rodando ha ${Math.round((Date.now() - f.inicio) / 1000)}s)`);
        log({
          caso: caseId,
          status: 'diagnostico_timeout',
          resumo:
            `Tempo esgotado (${limiteMs / 1000}s). ` +
            (emAberto.length
              ? `Travou em: ${emAberto.join('; ')}.`
              : `Nenhuma ferramenta em aberto; ${diag.ultimaAcao}.`) +
            ` Total de ferramentas usadas: ${ferramentas.size}.` +
            (() => {
              const e = this.estadoEscrita(ferramentas);
              return ` Desde a ultima ferramenta: ${e.textoChars} caracteres de resposta escritos e ` +
                `${e.pensamentoChars} de pensamento interno.`;
            })(),
          textoChars: this.estadoEscrita(ferramentas).textoChars,
          pensamentoChars: this.estadoEscrita(ferramentas).pensamentoChars,
        });
        const est = this.estadoEscrita(ferramentas);
        // O runFinished ja chegou (o processo so nao saiu): a resposta esta completa. Entrega.
        if (est.finalTexto) {
          log({
            caso: caseId,
            status: 'timeout_ignorado',
            limiteSeg: limiteMs / 1000,
            resumo: 'O tempo limite acabou, mas a resposta completa ja tinha sido gerada; entregue normalmente.',
          });
          entregar(montarResultado(est.finalTexto));
          this.encerrarArvore(caseId, filho, true);
          return;
        }
        log({
          caso: caseId,
          status: 'timeout',
          limiteSeg: limiteMs / 1000,
          ultimaAcao: diag.ultimaAcao,
          ferramentas: diag.totalFerramentas,
          partidaSeg: est.partidaEm !== undefined ? Math.round((est.partidaEm - inicioExec) / 100) / 10 : undefined,
        });
        desfechoFinal = 'timeout';
        // Mata a arvore (kiro-cli + MCP) SEM esperar o 'close': a promessa e decidida aqui.
        // (Encerramento educado opcional: KIRO_ENCERRAMENTO_GRACIOSO_MS > 0, padrao 0.)
        if (encerramentoGraciosoMs() > 0 && filho.pid) {
          try {
            execFile('taskkill', ['/PID', String(filho.pid), '/T'], { windowsHide: true }, () => undefined);
          } catch {
            /* segue para o forcado */
          }
          forcado = setTimeout(() => this.encerrarArvore(caseId, filho, true), encerramentoGraciosoMs());
        } else {
          this.encerrarArvore(caseId, filho, true);
        }
        const sessionId = this.extrairSessionId(stdout);
        // Agentes de texto: entrega o que ja foi escrito depois da ultima ferramenta (com aviso).
        if (agenteId && AGENTES_COM_RESPOSTA_PARCIAL.has(agenteId)) {
          const parcial = extrairParcial(est.textoRodada, parcialMinChars());
          if (parcial) {
            log({
              caso: caseId,
              status: 'resposta_parcial',
              chars: parcial.length,
              resumo: `Tempo limite atingido: entregue a resposta parcial (${parcial.length} caracteres ja escritos).`,
            });
            entregar({ ...montarResultado(parcial, { parcial: true }), sessionId });
            return;
          }
        }
        falhar(
          new TimeoutKiroError(
            `${TIMEOUT_TAG}: tempo limite de ${limiteMs / 1000}s atingido (caso ${caseId}). ` +
              `Ultima acao: ${diag.ultimaAcao}. Ferramentas executadas: ${diag.totalFerramentas}.`,
            {
              sessionId,
              pesquisa: resumirPesquisa(
                [...ferramentas.values()].map((f) => ({ nome: f.nome, descricao: f.descricao, ok: f.ok })),
              ),
            },
          ),
        );
      }, limiteMs);

      // runFinished chegou: espera um pouco pelo 'close' (consumo e saida limpa) e, passado o prazo,
      // entrega e encerra a arvore. Antes, o 'close' chegou a demorar 2 minutos (caso 1d0fd589).
      const aoRunFinished = () => {
        if (resolvido || graca) return;
        graca = setTimeout(() => {
          const texto = this.estadoEscrita(ferramentas).finalTexto;
          if (resolvido || !texto) return;
          log({
            caso: caseId,
            status: 'runfinished_sem_close',
            gracaMs: runFinishedGracaMs(),
            resumo: 'A resposta ja estava pronta, mas o processo do kiro-cli nao saiu a tempo; entregue sem esperar por ele.',
          });
          entregar(montarResultado(texto));
          this.encerrarArvore(caseId, filho, true);
        }, runFinishedGracaMs());
      };

      filho.stdout.on('data', (d) => {
        const pedaco = d.toString();
        if (estado.primeiroByteEm === undefined) estado.primeiroByteEm = Date.now();
        stdout += pedaco;
        // Le linha a linha (o ultimo pedaco pode estar incompleto: guarda para o proximo).
        linhaPendente += pedaco;
        const linhas = linhaPendente.split(/\r?\n/);
        linhaPendente = linhas.pop() ?? '';
        for (const linha of linhas) {
          try {
            this.acompanharFerramenta(caseId, linha, ferramentas, aoRunFinished);
          } catch {
            /* acompanhamento nunca pode derrubar a analise */
          }
        }
      });
      filho.stderr.on('data', (d) => (stderr += d.toString()));

      filho.on('error', (err) => {
        if (resolvido) {
          registrarConsumo(desfechoFinal);
          return;
        }
        if (forcado) clearTimeout(forcado);
        registrarConsumo('erro');
        falhar(new Error(`Falha ao executar kiro-cli: ${err.message}`));
      });

      filho.on('close', (code) => {
        limparTimers();
        if (forcado) clearTimeout(forcado);
        if (seguranca) clearTimeout(seguranca);
        // Ja entregue (timeout, resposta parcial ou runFinished): so fecha as pontas soltas.
        // O consumo de execucao cortada costuma vir "nao medido" (limitacao do Kiro).
        if (resolvido) {
          registrarConsumo(desfechoFinal);
          matarArvore(filho.pid); // garante que nenhum MCP filho ficou orfao
          return;
        }
        // runFinished ja trouxe a resposta completa e o processo saiu com codigo != 0 (ex.: encerramento
        // sujo): a resposta esta pronta, entrega em vez de descartar. Sem texto, segue o erro de sempre.
        if (code !== 0) {
          const prontoTexto = this.estadoEscrita(ferramentas).finalTexto;
          if (prontoTexto) {
            const consumoPronto = this.extrairConsumo(stdout);
            const creditosPronto = registrarConsumo('concluido');
            log({
              caso: caseId,
              status: 'runfinished_exit_erro',
              exit: String(code),
              resumo: `A resposta ja estava completa, mas o kiro-cli saiu com codigo ${code}; entregue a resposta pronta.`,
            });
            entregar({
              finalText: prontoTexto,
              creditos: creditosPronto ?? consumoPronto.creditos,
              contextoPct: consumoPronto.contextoPct,
              sessionId: this.extrairSessionId(stdout),
            });
            return;
          }
        }
        if (code !== 0) {
          registrarConsumo('erro');
          log({ caso: caseId, status: 'erro', exit: String(code) });
          // Exit 3 = --require-mcp-startup: algum MCP (logs ou codebase-memory) nao
          // subiu. Mensagem clara em vez de erro generico.
          if (code === 3) {
            const erroMcp = new Error(
              'Falha ao iniciar os conectores (MCP) desta analise — um ou mais nao subiram ' +
                '(ex.: Kibana de logs ou indice de codigo). Tente de novo em instantes; se persistir, ' +
                `avise o administrador. ${stderr.slice(0, 300)}`,
            );
            // Marca para o executarAgente tentar de novo sem exigir o indice.
            (erroMcp as Error & { codigo?: string }).codigo = 'MCP_STARTUP';
            falhar(erroMcp);
            return;
          }
          falhar(new Error(`kiro-cli saiu com codigo ${code}. ${stderr.slice(0, 500)}`));
          return;
        }
        const texto = this.extrairFinalText(stdout);
        if (!texto) {
          registrarConsumo('erro');
          falhar(new Error('Nao foi possivel extrair finalText do stream-json do kiro-cli.'));
          return;
        }
        const consumo = this.extrairConsumo(stdout);
        const sessionId = this.extrairSessionId(stdout);
        const creditos = registrarConsumo('concluido');
        entregar({ finalText: texto, creditos: creditos ?? consumo.creditos, contextoPct: consumo.contextoPct, sessionId });
      });

      // Envia o prompt e fecha o stdin para o agente processar.
      filho.stdin.write(prompt);
      filho.stdin.end();
    });
  }

  /**
   * Le UMA linha do stream-json e, se for evento de ferramenta, grava no log do
   * caso um evento legivel (campo `resumo`, em portugues) para o monitor do admin:
   *  - ferramenta_inicio: o que o agente comecou a fazer e onde;
   *  - ferramenta_fim: se concluiu/falhou e quanto tempo levou (marca LENTA > 20s).
   * Registra so nome da ferramenta, caminho e termo buscado (nunca conteudo).
   */
  /** Estado de escrita/pensamento por execucao (chave = mapa de ferramentas da execucao). */
  private escrita = new WeakMap<MapaFerramentas, EstadoExecucao>();

  private estadoEscrita(mapa: MapaFerramentas): EstadoExecucao {
    let e = this.escrita.get(mapa);
    if (!e) {
      e = { textoChars: 0, pensamentoChars: 0, textoRodada: '' };
      this.escrita.set(mapa, e);
    }
    return e;
  }

  /**
   * Mata a arvore de processos do kiro-cli e registra o resultado (evento `timeout_kill`: ok, codigo
   * de saida e stderr resumido do taskkill). Reconfere apos 3 s e repete UMA vez se o processo
   * continuar vivo. So olha o `filho` desta execucao (exitCode/signalCode), para nunca atingir um
   * PID reaproveitado por outro processo. Nunca lanca e nao bloqueia a entrega.
   */
  private encerrarArvore(caseId: string, filho: ReturnType<typeof spawn>, registrar: boolean): void {
    const pid = filho.pid;
    if (!pid) return;
    const vivo = (): boolean => {
      if (filho.exitCode !== null || filho.signalCode !== null) return false;
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const tentar = (tentativa: number): void => {
      try {
        if (process.platform === 'win32') {
          execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, (err, _out, errOut) => {
            if (!registrar) return;
            const codigo = err ? (err as NodeJS.ErrnoException & { code?: number | string }).code : 0;
            log({
              caso: caseId,
              status: 'timeout_kill',
              tentativa,
              ok: err ? 'nao' : 'sim',
              exit: codigo === undefined ? 'desconhecido' : String(codigo),
              stderr: String(errOut || '').trim().replace(/\s+/g, ' ').slice(0, 200) || undefined,
            });
          });
        } else {
          try {
            process.kill(-pid, 'SIGKILL');
          } catch {
            filho.kill('SIGKILL');
          }
          if (registrar) log({ caso: caseId, status: 'timeout_kill', tentativa, ok: 'sim', exit: '0' });
        }
      } catch {
        /* nunca derruba a entrega */
      }
    };
    tentar(1);
    const conferir = setTimeout(() => {
      const aindaVivo = vivo();
      if (registrar) log({ caso: caseId, status: 'timeout_kill', fase: 'conferencia', vivo: aindaVivo ? 'sim' : 'nao' });
      if (aindaVivo) tentar(2);
    }, 3_000);
    conferir.unref();
  }

  private acompanharFerramenta(
    caseId: string,
    linha: string,
    mapa: MapaFerramentas,
    aoRunFinished?: () => void,
  ): void {
    const t = linha.trim();
    if (!t.startsWith('{')) return;
    let ev: any;
    try {
      ev = JSON.parse(t);
    } catch {
      return;
    }
    // Resposta final pronta: o processo ainda pode demorar a sair (ver rodarKiroCli).
    if (ev?.type === 'runFinished') {
      const final = ev?.data?.finalText;
      if (typeof final === 'string' && final.trim()) {
        this.estadoEscrita(mapa).finalTexto = final;
        aoRunFinished?.();
      }
      return;
    }
    const upd = ev?.data?.update;
    const tipoUpd = upd?.sessionUpdate as string | undefined;
    // Partida: tempo do spawn ate o 1o sinal do modelo (chunk ou tool_call). Registrada UMA vez.
    if (tipoUpd === 'agent_message_chunk' || tipoUpd === 'agent_thought_chunk' || tipoUpd === 'tool_call') {
      const est0 = this.estadoEscrita(mapa);
      if (est0.partidaEm === undefined && est0.t0 !== undefined) {
        est0.partidaEm = Date.now();
        const seg = Math.round((est0.partidaEm - est0.t0) / 100) / 10;
        const primeiroByteSeg =
          est0.primeiroByteEm !== undefined ? Math.round((est0.primeiroByteEm - est0.t0) / 100) / 10 : undefined;
        log({
          caso: caseId,
          status: 'partida',
          seg,
          primeiroByteSeg,
          agenteKiro: est0.agenteKiro,
          resumo: `Partida: ${seg}s do inicio do processo ate o primeiro sinal do modelo.`,
        });
      }
    }
    // Texto/pensamento do modelo: contagem (nunca vai ao log) e, para os agentes de texto, o texto da
    // rodada atual fica em memoria so para a resposta parcial.
    if (tipoUpd === 'agent_message_chunk' || tipoUpd === 'agent_thought_chunk') {
      const est = this.estadoEscrita(mapa);
      const textoChunk = String(upd.content?.text ?? '');
      const n = textoChunk.length;
      const pensando = tipoUpd === 'agent_thought_chunk';
      if (pensando) est.pensamentoChars += n;
      else {
        est.textoChars += n;
        if (est.textoRodada.length < TEXTO_RODADA_MAX) {
          est.textoRodada = (est.textoRodada + textoChunk).slice(0, TEXTO_RODADA_MAX);
        }
      }
      const fase = pensando ? 'pensando' : 'escrevendo_resposta';
      if (est.fase !== fase) {
        est.fase = fase;
        est.inicioFase = Date.now();
        const ultimaFerr = Math.max(0, ...[...mapa.values()].map((f) => f.fim ?? f.inicio));
        const espera = ultimaFerr ? ` (${Math.round((Date.now() - ultimaFerr) / 1000)}s apos a ultima ferramenta)` : '';
        log({
          caso: caseId,
          status: fase,
          resumo: pensando ? `… modelo pensando${espera}` : `✎ modelo comecou a escrever a resposta${espera}`,
        });
      }
      return;
    }
    const id = upd?.toolCallId as string | undefined;
    if (!upd || !id) return;
    if (upd.sessionUpdate !== 'tool_call' && upd.sessionUpdate !== 'tool_call_update') return;
    if (upd.sessionUpdate === 'tool_call') {
      const est = this.estadoEscrita(mapa);
      est.fase = undefined;
      est.textoChars = 0;
      est.pensamentoChars = 0;
      est.textoRodada = '';
    }

    const nome =
      (upd._meta?.kiro?.toolName as string) ||
      (upd.title ? String(upd.title).replace(/^Running:\s*/, '') : '') ||
      '';
    const args = (upd.rawInput ?? upd.input ?? upd._meta?.kiro?.args) as Record<string, unknown> | undefined;
    const temArgs = !!args && typeof args === 'object' && Object.keys(args).length > 0;

    // Agente leu/listou algo dentro de um repo: se o repo nao tem indice, vai para a
    // frente da fila de indexacao (a proxima analise ja encontra pelo indice).
    if (temArgs) {
      const alvo = [args!['path'], args!['directory'], ...(Array.isArray(args!['paths']) ? (args!['paths'] as unknown[]) : [])]
        .filter((x): x is string => typeof x === 'string');
      for (const p of alvo) priorizarRepoPorCaminho(p);
    }

    let reg = mapa.get(id);
    if (!reg) {
      reg = { nome: nome || 'ferramenta', inicio: Date.now(), descricao: '', temArgs };
      reg.descricao = descreverFerramenta(reg.nome, args);
      mapa.set(id, reg);
      log({ caso: caseId, status: 'ferramenta_inicio', ferramenta: reg.nome, resumo: `▶ ${reg.descricao}` });
    } else if (!reg.temArgs && temArgs) {
      // Parametros chegaram depois do inicio: atualiza a descricao.
      if (nome) reg.nome = nome;
      reg.temArgs = true;
      reg.descricao = descreverFerramenta(reg.nome, args);
      log({ caso: caseId, status: 'ferramenta_detalhe', ferramenta: reg.nome, resumo: `… ${reg.descricao}` });
    }

    const st = upd.status as string | undefined;
    if (!reg.fim && (st === 'completed' || st === 'failed')) {
      reg.fim = Date.now();
      reg.ok = st === 'completed';
      const seg = Math.round((reg.fim - reg.inicio) / 100) / 10;
      const lenta = seg > 20 ? ' — LENTA' : '';
      log({
        caso: caseId,
        status: 'ferramenta_fim',
        ferramenta: reg.nome,
        seg,
        resumo: `${st === 'completed' ? '✔ concluiu' : '✖ falhou'} em ${seg}s${lenta}: ${reg.descricao}`,
      });
    }
  }

  /**
   * No timeout, varre o stream-json parcial para descobrir o que o agente estava
   * fazendo quando travou: a ultima ferramenta chamada (e se ela nao concluiu) e
   * quantas chamadas fez no total. Isso vira a explicacao do erro no log/tela.
   */
  private diagnosticarTravamento(stdout: string): { ultimaAcao: string; totalFerramentas: number } {
    const linhas = stdout.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
    const iniciadas: string[] = []; // toolCallId na ordem de inicio
    const concluidas = new Set<string>();
    const nomePorId = new Map<string, string>();
    for (const linha of linhas) {
      try {
        const ev = JSON.parse(linha);
        const upd = ev?.data?.update;
        if (!upd) continue;
        const id = upd.toolCallId as string | undefined;
        const nome =
          (upd._meta?.kiro?.toolName as string) ||
          (upd.title ? String(upd.title).replace(/^Running:\s*/, '') : undefined);
        if (upd.sessionUpdate === 'tool_call' && id) {
          iniciadas.push(id);
          if (nome) nomePorId.set(id, nome);
        }
        if (upd.sessionUpdate === 'tool_call_update' && id && upd.status === 'completed') {
          concluidas.add(id);
        }
      } catch {
        /* linha nao-JSON: ignora */
      }
    }
    const total = iniciadas.length;
    // A ultima ferramenta ainda nao concluida e, provavelmente, onde travou.
    const pendente = [...iniciadas].reverse().find((id) => !concluidas.has(id));
    if (pendente) {
      return { ultimaAcao: `executando "${nomePorId.get(pendente) || 'ferramenta desconhecida'}"`, totalFerramentas: total };
    }
    if (total > 0) {
      const ultimaConcluida = [...iniciadas].reverse().find((id) => concluidas.has(id));
      const nomeUltima = (ultimaConcluida && nomePorId.get(ultimaConcluida)) || 'desconhecida';
      return {
        ultimaAcao: `processando resposta do modelo (sem ferramenta em aberto; ultima ferramenta concluida: "${nomeUltima}", pode ter consumido o tempo)`,
        totalFerramentas: total,
      };
    }
    return { ultimaAcao: 'aguardando a primeira resposta do modelo', totalFerramentas: 0 };
  }

  /** Le o JSON Lines e retorna o campo finalText do evento runFinished. */
  private extrairFinalText(stdout: string): string | null {
    const linhas = stdout.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
    // Preferimos o runFinished; se nao houver, concatenamos os agent_message_chunk.
    let acumulado = '';
    for (const linha of linhas) {
      try {
        const ev = JSON.parse(linha);
        if (ev.type === 'runFinished' && ev.data?.finalText) {
          return String(ev.data.finalText);
        }
        if (
          ev.type === 'sessionUpdate' &&
          ev.data?.update?.sessionUpdate === 'agent_message_chunk' &&
          ev.data.update.content?.text
        ) {
          acumulado += ev.data.update.content.text;
        }
      } catch {
        // linha nao-JSON: ignora
      }
    }
    return acumulado || null;
  }

  /**
   * Extrai o sessionId do stream-json. Aparece em varios eventos (runStarted,
   * metadata, sessionUpdate, runFinished) no campo data.sessionId. Pega o primeiro
   * que encontrar. Usado para RETOMAR a conversa (--resume-id) nas mensagens seguintes.
   */
  private extrairSessionId(stdout: string): string | undefined {
    const linhas = stdout.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
    for (const linha of linhas) {
      try {
        const ev = JSON.parse(linha);
        if (ev.data?.sessionId) return String(ev.data.sessionId);
      } catch {
        // linha nao-JSON: ignora
      }
    }
    return undefined;
  }

  /**
   * Soma o consumo (creditos) reportado nos eventos metadata/runFinished do
   * stream-json. Retorna undefined se o CLI nao reportar metering.
   */
  /**
   * Extrai o consumo reportado pelo kiro-cli no stream-json.
   * O CLI headless reporta apenas 'credit' (unidade de billing do Kiro) e o
   * percentual de uso do contexto. Nao ha contagem de tokens no headless.
   */
  private extrairConsumo(stdout: string): { creditos?: number; contextoPct?: number } {
    const linhas = stdout.split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
    let total = 0;
    let achouCred = false;
    let contextoMax = 0;
    for (const linha of linhas) {
      try {
        const ev = JSON.parse(linha);
        const usos = ev.data?.meteringUsage;
        if (Array.isArray(usos)) {
          for (const u of usos) {
            if (u?.unit === 'credit' && typeof u.value === 'number') {
              total += u.value;
              achouCred = true;
            }
          }
        }
        const ctx = ev.data?.contextUsagePercentage;
        if (typeof ctx === 'number' && ctx > contextoMax) contextoMax = ctx;
      } catch {
        // ignora
      }
    }
    return {
      creditos: achouCred ? total : undefined,
      contextoPct: contextoMax > 0 ? contextoMax : undefined,
    };
  }

  /** Converte o texto final (JSON do Parecer) num objeto Parecer validado. */
  private extrairParecer(finalText: string, req: CuradoriaRequest): Parecer {
    const json = this.isolarJson(finalText);
    let obj: any;
    try {
      obj = JSON.parse(json);
    } catch (err) {
      throw new Error(
        `A resposta do agente nao e um JSON valido de Parecer. Trecho: ${finalText.slice(0, 300)}`,
      );
    }

    // Garante coerencia minima e a marcacao de origem.
    obj.caseId = req.caseId;
    obj.origem = {
      adaptador: 'kirocli',
      observacao: 'Parecer produzido pelo agente Sara curadoria via kiro-cli (headless).',
    };
    if (!obj.identificacao) obj.identificacao = {};
    if (!obj.identificacao.dataAnalise) {
      obj.identificacao.dataAnalise = new Date().toISOString().slice(0, 10);
    }
    if (!obj.secoes) {
      throw new Error('Parecer sem a secao "secoes".');
    }

    // Blindagem contra o bug "[object Object]": o modelo as vezes devolve uma
    // secao de TEXTO como objeto estruturado. Normalizamos para string.
    this.normalizarSecoesTexto(obj.secoes);

    return obj as Parecer;
  }

  /** Garante que as secoes que devem ser texto sejam string (nunca objeto). */
  private normalizarSecoesTexto(secoes: any): void {
    const camposTexto = [
      'resumoExecutivo',
      'comparacaoProblemaConsulta',
      'causaProvavel',
      'acaoRecomendada',
      'orientacaoAvaliador',
      'novaConsultaSugerida',
      'proximaValidacao',
      'conclusaoFinal',
    ];
    for (const campo of camposTexto) {
      secoes[campo] = this.paraTexto(secoes[campo]);
    }
    // analiseDocumentacao.texto e analiseCodigo.texto tambem sao texto.
    if (secoes.analiseDocumentacao) {
      secoes.analiseDocumentacao.texto = this.paraTexto(secoes.analiseDocumentacao.texto);
    }
    if (secoes.analiseCodigo) {
      secoes.analiseCodigo.texto = this.paraTexto(secoes.analiseCodigo.texto);
    }
    if (secoes.deParaCodigoDocumentacao) {
      secoes.deParaCodigoDocumentacao.texto = this.paraTexto(secoes.deParaCodigoDocumentacao.texto);
    }
    if (secoes.propostaKcs) {
      secoes.propostaKcs.justificativa = this.paraTexto(secoes.propostaKcs.justificativa);
      if (secoes.propostaKcs.rascunho !== undefined) {
        secoes.propostaKcs.rascunho = this.paraTexto(secoes.propostaKcs.rascunho);
      }
    }
  }

  /**
   * Converte qualquer valor em texto legivel:
   * - string -> ela mesma
   * - objeto -> pares "Chave: valor" por linha (em vez de "[object Object]")
   * - array  -> itens com marcador
   */
  private paraTexto(valor: unknown): string {
    if (valor === null || valor === undefined) return '';
    if (typeof valor === 'string') return valor;
    if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
    if (Array.isArray(valor)) {
      return valor.map((v) => `- ${this.paraTexto(v)}`).join('\n');
    }
    if (typeof valor === 'object') {
      return Object.entries(valor as Record<string, unknown>)
        .map(([k, v]) => `${this.rotulo(k)}: ${this.paraTexto(v)}`)
        .join('\n\n');
    }
    return String(valor);
  }

  /** Deixa a chave mais legivel (primeira letra maiuscula). */
  private rotulo(chave: string): string {
    const s = chave.replace(/([A-Z])/g, ' $1').trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** Remove eventuais cercas de codigo e isola o objeto JSON da resposta. */
  private isolarJson(texto: string): string {
    let t = texto.trim();
    // Remove cercas ```json ... ```
    const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) t = fence[1].trim();
    // Isola do primeiro { ao ultimo }
    const ini = t.indexOf('{');
    const fim = t.lastIndexOf('}');
    if (ini >= 0 && fim > ini) t = t.slice(ini, fim + 1);
    return t;
  }
}
