/**
 * Indexacao do codigo-fonte PELO PROPRIO HUB.
 *
 * Por que existe: o Hub roda como servico (LocalSystem) e o codebase-memory dele
 * guarda o indice no perfil do servico (os.homedir()/.cache/codebase-memory-mcp).
 * O indice criado pela conta do usuario (C:\Users\<user>\.cache\...) NAO serve ao
 * Hub: apontar CBM_CACHE_DIR para a pasta do usuario faz o codebase-memory recusar
 * iniciar (checagem de seguranca de pasta com mais de uma conta com escrita).
 * Entao o Hub cria e mantem o PROPRIO indice, usando o mesmo executavel que ja roda
 * em toda analise. Nao cria tarefa agendada nem altera permissoes.
 *
 * Como chama o codebase-memory 0.11 (regras ja comprovadas):
 *  - `codebase-memory-mcp cli --quiet --json index_repository`
 *  - JSON de entrada por STDIN, UTF-8 sem BOM;
 *  - saida gravada em ARQUIVO (por pipe o CLI pode travar aguardando o daemon).
 *
 * Endpoints (exigem ADMIN_SECRET no header x-admin-secret):
 *   GET  /api/indice/status     -> progresso legivel (fila, feitos, erros, atual)
 *   POST /api/indice/reindexar  -> { repos?: string[], grupos?: string[], forcar?: boolean, modo?: 'fast'|'moderate'|'full' }
 *   POST /api/indice/parar      -> interrompe apos o repo atual
 */
import { Router } from 'express';
import { spawn } from 'node:child_process';
import { existsSync, statSync, openSync, closeSync, readFileSync, writeFileSync, unlinkSync, mkdirSync, appendFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import * as os from 'node:os';
import { deveReenfileirarAuto, listarSuspensos, registrarFalha, registrarSucesso } from './services/indexacao-falhas.js';
import { join, resolve } from 'node:path';
import { CAMINHOS_LOG, log } from './services/log.js';
import { segredoConfere } from './monitor.js';
import { analisesEmExecucao } from './services/concorrencia.js';
import { gravarLacunaTratada, listarLacunasPendentes, type CatalogoLacunas } from './services/lacuna-codigo.js';
import { gravarDescarte, lerDescartes, sugerirRepos, type RepoCatalogo } from './services/sugestao-repos.js';
import { criarPasta, moverRepos } from './services/mover-repos.js';
import { atualizarMapaArquivos } from './services/mapa-arquivos.js';
import { caminhoRg } from './services/pistas-codigo.js';

import {
  arvoreEstrutura,
  descobrirRepos as descobrirReposEstrutura,
  invalidarEstrutura,
  localizarRepo,
  nomeProjeto,
  raizRepositorios,
  repoDoCaminho,
  sugerirPastaPadrao,
  validarPastaDestino,
} from './services/estrutura-repos.js';

export { nomeProjeto };

const CBM_BIN =
  process.env.CBM_BIN || 'C:/Users/Evan.Marques/AppData/Local/Programs/codebase-memory-mcp/codebase-memory-mcp.exe';

/** Arquivo do interruptor da indexacao automatica (existe = pausada). Sobrevive a restart. */
function arqPausaAuto(): string {
  return resolve(process.env.HUB_DATA_DIR || join(process.cwd(), 'data'), 'indexacao-auto-pausada.json');
}

/** Teto por repositorio (repo gigante nao pode prender a fila para sempre). */
// Lido na hora de usar (o .env so e carregado depois dos imports).
const timeoutRepoMs = (repo?: string) => {
  // Repos gigantes (varios produtos dentro) tem teto proprio: CBM_REPOS_GIGANTES (lista por virgula) e CBM_TIMEOUT_GIGANTE_MS (padrao 6 h).
  const gigantes = (process.env.CBM_REPOS_GIGANTES || 'snr-gestao-pessoas-fontes').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (repo && gigantes.includes(repo.toLowerCase())) return Number(process.env.CBM_TIMEOUT_GIGANTE_MS || 6 * 60 * 60_000);
  return Number(process.env.CBM_TIMEOUT_REPO_MS || 20 * 60_000);
};

const ARQ_ESTADO = join(CAMINHOS_LOG.dirLogs, 'indexacao.json');

type Modo = 'fast' | 'moderate' | 'full';

interface ItemFila {
  repo: string; // nome da pasta (snr-...)
  grupo: string; // produto (1o nivel)
  caminho: string; // absoluto
  pasta?: string; // pasta que contem o repo (rel a Repositorios, com "/")
  rel?: string; // caminho do repo (rel a Repositorios)
}

interface Resultado {
  repo: string;
  grupo: string;
  pasta?: string;
  status: 'ok' | 'erro' | 'pulado';
  seg: number;
  detalhe: string;
  quando: string;
}

interface Estado {
  rodando: boolean;
  pedidoParar: boolean;
  /** Fila esperando uma analise terminar (nao disputa CPU com o agente). */
  pausada?: boolean;
  /** Ultima verificacao automatica (temporizador de 15 min). */
  ultimaVerificacao?: string;
  ultimaVerificacaoResumo?: string;
  modo: Modo;
  inicio?: string;
  fim?: string;
  total: number;
  atual?: { repo: string; grupo: string; pasta?: string; caminho?: string; desde: string };
  fila: ItemFila[];
  resultados: Resultado[];
  pastaIndice: string;
}

const estado: Estado = {
  rodando: false,
  pedidoParar: false,
  modo: 'moderate',
  total: 0,
  fila: [],
  resultados: [],
  pastaIndice: pastaIndiceHub(),
};

/** Pasta onde o codebase-memory DO HUB guarda o indice (perfil do servico). */
export function pastaIndiceHub(): string {
  return process.env.CBM_CACHE_DIR || join(homedir(), '.cache', 'codebase-memory-mcp');
}

/** Ja existe indice deste repo na pasta do Hub? Devolve a data, se existir. */
function indiceExistente(caminho: string): Date | null {
  const arq = join(pastaIndiceHub(), `${nomeProjeto(caminho)}.db`);
  return existsSync(arq) ? statSync(arq).mtime : null;
}

/**
 * O repo mudou DEPOIS do indice? (pull/checkout atualizam esses arquivos do .git).
 * Margem de 2 min para nao reindexar por diferenca de relogio.
 */
function indiceDesatualizado(caminho: string): boolean {
  const idx = indiceExistente(caminho);
  if (!idx) return false;
  let ultimaMudanca = 0;
  for (const f of ['index', 'FETCH_HEAD', 'ORIG_HEAD', 'HEAD']) {
    const arq = join(caminho, '.git', f);
    if (existsSync(arq)) ultimaMudanca = Math.max(ultimaMudanca, statSync(arq).mtimeMs);
  }
  return ultimaMudanca > idx.getTime() + 120_000;
}

/**
 * Descobre os repos (pastas com .git, em qualquer profundidade de Repositorios).
 * `grupo` = produto (1o nivel); `pasta` = pasta real que contem o repo.
 */
export function descobrirRepos(): ItemFila[] {
  return descobrirReposEstrutura().map((r) => ({ repo: r.repo, grupo: r.produto, caminho: r.caminho, pasta: r.pasta, rel: r.rel }));
}

// ===================== INTERRUPTOR DA INDEXACAO AUTOMATICA =====================

export interface PausaAuto {
  pausada: boolean;
  motivo?: string;
  desde?: string;
}

/** Le o interruptor a cada chamada (sem cache). Arquivo ilegivel = pausada (fail-safe). */
export function indexacaoAutoPausada(): PausaAuto {
  const arq = arqPausaAuto();
  if (!existsSync(arq)) return { pausada: false };
  try {
    const j = JSON.parse(readFileSync(arq, 'utf-8').replace(/^\uFEFF/, '')) as { motivo?: string; desde?: string };
    return { pausada: true, motivo: j.motivo, desde: j.desde };
  } catch {
    return { pausada: true, motivo: 'arquivo de pausa ilegivel (tratado como pausada)' };
  }
}

/** Liga/desliga a pausa (grava ou remove o arquivo). So afeta a indexacao AUTOMATICA. */
export function definirIndexacaoAuto(pausar: boolean, motivo?: string): PausaAuto {
  const arq = arqPausaAuto();
  if (pausar) {
    const m = String(motivo || 'Pausada pelo administrador').replace(/[\r\n]+/g, ' ').slice(0, 200);
    mkdirSync(resolve(arq, '..'), { recursive: true });
    writeFileSync(arq, JSON.stringify({ motivo: m, desde: new Date().toISOString() }, null, 2), 'utf-8');
    log({ caso: 'indexacao', status: 'indexacao_auto_pausada', resumo: `Indexacao automatica PAUSADA: ${m}` });
  } else if (existsSync(arq)) {
    unlinkSync(arq);
    log({ caso: 'indexacao', status: 'indexacao_auto_retomada', resumo: 'Indexacao automatica RETOMADA (volta no proximo ciclo de 15 min).' });
  }
  salvarEstado();
  return indexacaoAutoPausada();
}

/**
 * Catalogo COMPACTO para os agentes (Agentes/catalogo-compacto.md): so os nomes dos
 * repos por grupo + marca [I] dos que tem indice NO HUB. O catalogo antigo (74 KB)
 * entrava inteiro no contexto e deixava cada passo do modelo mais lento e caro.
 * Caminho e "project" do indice saem de uma formula (no topo do arquivo).
 */
export function gerarCatalogoCompacto(): void {
  try {
    const base = (process.env.KIRO_CWD || 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos').replace(/\\/g, '/');
    const repos = descobrirRepos();
    const porGrupo = new Map<string, string[]>();
    let comIndice = 0;
    for (const r of repos) {
      // [I] so se o indice existe para o CAMINHO REAL atual (repo movido de pasta = sem [I] ate reindexar).
      const tem = !!indiceExistente(r.caminho);
      if (tem) comIndice++;
      const chave = r.pasta ?? r.grupo;
      const lista = porGrupo.get(chave) ?? [];
      lista.push(tem ? `${r.repo}[I]` : r.repo);
      porGrupo.set(chave, lista);
    }
    const linhas = [
      '# Catalogo compacto de repositorios (gerado pelo Hub)',
      `Gerado em ${new Date().toLocaleString('pt-BR')}. ${repos.length} repositorios em ${porGrupo.size} pastas; ${comIndice} com indice no Hub (marca [I]).`,
      `CAMINHO de um repo: ${base}/Repositorios/<pasta do titulo ##>/<repo>`,
      `PROJECT no indice (search_code/search_graph/get_code_snippet): o caminho acima sem ":" e com "/", "\\" e espacos trocados por "-".`,
      `  Ex.: ${nomeProjeto(`${base}/Repositorios/Gestao de pessoas HCM X/snr-remuneracao-backend`)}`,
      'Repo sem [I] ainda nao tem indice: use fs_list/fs_read no caminho (no maximo 5 listagens).',
      'Nao achou o repo aqui? Teste variacoes (remuneration/remuneracao, com/sem "hcm-"); se nao existir,',
      'escreva "REPO_NAO_ENCONTRADO: <nome>" no fim da resposta.',
      '',
    ];
    for (const [pasta, lista] of porGrupo) {
      linhas.push(`## ${pasta} (${lista.length})`, lista.join(', '), '');
    }
    const destino = join(base, 'Produto Hub Especialistas IA', 'Agentes', 'catalogo-compacto.md');
    writeFileSync(destino, linhas.join('\n'), 'utf-8');
  } catch (e) {
    log({ caso: 'indexacao', status: 'catalogo_erro', resumo: `Nao consegui gerar o catalogo compacto: ${e instanceof Error ? e.message : e}` });
  }
}

function salvarEstado(): void {
  try {
    writeFileSync(ARQ_ESTADO, JSON.stringify({ ...estado, fila: estado.fila.map((f) => f.repo) }, null, 2), 'utf-8');
  } catch {
    /* estado em disco e so para consulta; nunca derruba a fila */
  }
}

/** Indexa UM repositorio pelo CLI do codebase-memory. */
function indexarUm(item: ItemFila, modo: Modo): Promise<{ ok: boolean; detalhe: string }> {
  return new Promise((resolve) => {
    const id = `${process.pid}_${Date.now()}`;
    const arqOut = join(tmpdir(), `hub_cbm_idx_${id}.json`);
    const arqErr = join(tmpdir(), `hub_cbm_idx_${id}.err`);
    const fdOut = openSync(arqOut, 'w');
    const fdErr = openSync(arqErr, 'w');
    const payload = JSON.stringify({ repo_path: item.caminho.replace(/\\/g, '/'), mode: modo });

    const filho = spawn(CBM_BIN, ['cli', '--quiet', '--json', 'index_repository'], {
      stdio: ['pipe', fdOut, fdErr],
      windowsHide: true,
    });
    // Prioridade abaixo do normal no filho que o proprio Hub criou (sem privilegio novo); falha e ignorada.
    // Efeito sobre a partida do agente e HIPOTESE (nao provado): a indexacao disputa CPU com o kiro-cli.
    let prioridadeOk = false;
    try {
      if (filho.pid) {
        os.setPriority(filho.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
        prioridadeOk = true;
      }
    } catch {
      /* segue com a prioridade normal */
    }
    log({ caso: 'indexacao', status: 'indexacao_prioridade', repo: item.repo, ok: prioridadeOk ? 'sim' : 'nao', resumo: prioridadeOk ? `Indexacao de ${item.repo} iniciada com prioridade abaixo do normal.` : `Nao foi possivel baixar a prioridade da indexacao de ${item.repo}; segue com a prioridade normal.` });
    let encerrado = false;
    let finalizado = false;
    let timerPreso: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      encerrado = true;
      try {
        const k = spawn('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { windowsHide: true });
        k.on('error', () => { /* ignora: o temporizador abaixo libera a fila */ });
      } catch {
        /* ignora */
      }
      // Se o processo nao fechar apos o encerramento, libera a fila mesmo assim (antes ficava presa no await).
      timerPreso = setTimeout(() => {
        log({ caso: 'indexacao', status: 'indexacao_processo_preso', repo: item.repo, resumo: `Processo de indexacao de ${item.repo} (pid ${filho.pid}) nao respondeu ao encerramento; fila liberada.` });
        finalizar(false, `passou de ${timeoutRepoMs(item.repo) / 60000} min; o processo nao respondeu ao encerramento (fila liberada)`);
      }, 60_000);
    }, timeoutRepoMs(item.repo));

    const finalizar = (ok: boolean, detalhe: string) => {
      if (finalizado) return;
      finalizado = true;
      clearTimeout(timer);
      if (timerPreso) clearTimeout(timerPreso);
      try {
        closeSync(fdOut);
        closeSync(fdErr);
      } catch {
        /* ja fechado */
      }
      for (const a of [arqOut, arqErr]) {
        try {
          unlinkSync(a);
        } catch {
          /* ignora */
        }
      }
      if (ok) registrarSucesso(item.repo);
      else registrarFalha(item.repo, detalhe);
      resolve({ ok, detalhe });
    };

    filho.on('error', (e) => finalizar(false, `nao consegui executar o codebase-memory: ${e.message}`));
    filho.on('close', (code) => {
      if (encerrado) return finalizar(false, `passou de ${timeoutRepoMs(item.repo) / 60000} min e foi interrompido`);
      let texto = '';
      let erro = '';
      try {
        texto = readFileSync(arqOut, 'utf-8');
        erro = readFileSync(arqErr, 'utf-8');
      } catch {
        /* ignora */
      }
      try {
        const env = JSON.parse(texto);
        const r = env.structuredContent ?? env;
        if (r.status === 'indexed') {
          return finalizar(true, `${r.nodes ?? '?'} simbolos, ${r.edges ?? '?'} ligacoes`);
        }
        const msg = [r.error, r.hint, env.content?.[0]?.text].filter(Boolean).join(' ').slice(0, 300);
        return finalizar(false, msg || `saida inesperada (exit ${code})`);
      } catch {
        return finalizar(false, (erro || texto || `sem saida (exit ${code})`).trim().slice(0, 300));
      }
    });

    filho.stdin?.write(Buffer.from(payload, 'utf-8')); // Buffer = sem BOM
    filho.stdin?.end();
  });
}

async function processarFila(): Promise<void> {
  estado.rodando = true;
  estado.inicio = new Date().toISOString();
  estado.fim = undefined;
  salvarEstado();
  log({ caso: 'indexacao', status: 'indexacao_inicio', resumo: `Indexacao iniciada: ${estado.fila.length} repositorio(s), modo ${estado.modo}.` });

  while (estado.fila.length && !estado.pedidoParar) {
    // Nao disputa CPU com analise: espera as analises em andamento terminarem.
    if (analisesEmExecucao() > 0) {
      if (!estado.pausada) {
        estado.pausada = true;
        estado.atual = undefined;
        salvarEstado();
        log({ caso: 'indexacao', status: 'indexacao_pausa', resumo: 'Indexacao pausada: ha analise em andamento (retoma sozinha ao terminar).' });
      }
      await new Promise((r) => setTimeout(r, 10_000));
      continue;
    }
    if (estado.pausada) {
      estado.pausada = false;
      log({ caso: 'indexacao', status: 'indexacao_retomada', resumo: 'Indexacao retomada (nenhuma analise em andamento).' });
    }
    const item = estado.fila.shift()!;
    estado.atual = { repo: item.repo, grupo: item.grupo, pasta: item.pasta, caminho: item.caminho, desde: new Date().toISOString() };
    salvarEstado();
    const t0 = Date.now();
    const r = await indexarUm(item, estado.modo);
    const seg = Math.round((Date.now() - t0) / 100) / 10;
    estado.resultados.push({
      repo: item.repo,
      grupo: item.grupo,
      pasta: item.pasta,
      status: r.ok ? 'ok' : 'erro',
      seg,
      detalhe: r.detalhe,
      quando: new Date().toISOString(),
    });
    log({
      caso: 'indexacao',
      status: r.ok ? 'indexacao_ok' : 'indexacao_erro',
      repo: item.repo,
      seg,
      resumo: `${r.ok ? '✔ Indexado' : '✖ Falhou'} ${item.repo} (${item.pasta ?? item.grupo}) em ${seg}s: ${r.detalhe}`,
    });
    if (estado.resultados.length > 500) estado.resultados.splice(0, estado.resultados.length - 500);
    // Atualiza a marca [I] do catalogo a cada 10 repos (barato: so le o disco).
    if (estado.resultados.length % 10 === 0) gerarCatalogoCompacto();
  }
  estado.pausada = false;

  const ok = estado.resultados.filter((r) => r.status === 'ok').length;
  const err = estado.resultados.filter((r) => r.status === 'erro').length;
  gerarCatalogoCompacto();
  log({
    caso: 'indexacao',
    status: 'indexacao_fim',
    resumo: `Indexacao ${estado.pedidoParar ? 'interrompida' : 'concluida'}: ${ok} ok, ${err} com erro, ${estado.fila.length} na fila.`,
  });
  estado.rodando = false;
  estado.pedidoParar = false;
  estado.atual = undefined;
  estado.fim = new Date().toISOString();
  salvarEstado();
}

// ===================== FILA AUTOMATICA (sem tarefa do Windows) =====================

/** Poe itens na fila (no fim ou na FRENTE) sem duplicar, e liga a fila se parada. */
function enfileirar(itens: ItemFila[], naFrente: boolean, origem: string): number {
  const naFila = new Set(estado.fila.map((f) => f.caminho.toLowerCase()));
  if (estado.atual?.caminho) naFila.add(estado.atual.caminho.toLowerCase());
  const novos = itens.filter((i) => !naFila.has(i.caminho.toLowerCase()));
  if (naFrente) {
    // Remove da fila (se ja estava atras) e poe na frente.
    const set = new Set(itens.map((i) => i.caminho.toLowerCase()));
    estado.fila = [...itens, ...estado.fila.filter((f) => !set.has(f.caminho.toLowerCase()))];
  } else {
    estado.fila.push(...novos);
  }
  if (!estado.rodando && estado.fila.length) {
    estado.total = estado.fila.length;
    estado.pedidoParar = false;
    void processarFila();
  }
  if (novos.length || naFrente) {
    log({
      caso: 'indexacao',
      status: 'indexacao_enfileirado',
      resumo: `${origem}: ${itens.map((i) => i.repo).slice(0, 5).join(', ')}${itens.length > 5 ? ` e mais ${itens.length - 5}` : ''} ${naFrente ? 'na FRENTE da fila' : 'na fila'}.`,
    });
  }
  return novos.length;
}

/**
 * Verificacao automatica (a cada 15 min, dentro do servico): repos NOVOS no disco
 * (clone) sem indice entram primeiro; depois os que mudaram desde o indice (pull).
 */
const suspensosAvisados = new Set<string>();
function avisarSuspenso(repo: string): void {
  const k = repo.toLowerCase();
  if (suspensosAvisados.has(k)) return;
  suspensosAvisados.add(k);
  const s = listarSuspensos().find((x) => x.repo === k);
  log({
    caso: 'indexacao',
    status: 'indexacao_suspensa',
    repo,
    falhas: s?.falhas,
    resumo: `Verificacao automatica nao enfileira mais ${repo}: ${s?.falhas ?? '?'} falha(s) seguida(s) de indexacao. Para tentar de novo, use "Reindexar agora" na tela.`,
  });
}

export function verificacaoAutomatica(): void {
  try {
    const pausa = indexacaoAutoPausada();
    if (pausa.pausada) {
      estado.ultimaVerificacao = new Date().toISOString();
      estado.ultimaVerificacaoResumo = `Pausada pelo Evan: ${pausa.motivo ?? 'sem motivo informado'}. Nada foi enfileirado.`;
      salvarEstado();
      return;
    }
    const repos = descobrirRepos();
    // Repo cujo indexador caiu (crash) nas ultimas 24 h nao volta sozinho para a fila (cada tentativa gasta horas de CPU).
    // Para tentar de novo: "Reindexar agora" na tela. Depois de 24 h a verificacao tenta de novo.
    const limite = Date.now() - 24 * 3600_000;
    const caiu = new Set<string>();
    for (const x of estado.resultados) {
      if (new Date(x.quando).getTime() < limite) continue;
      if (x.status === 'erro' && /crash/i.test(x.detalhe)) caiu.add(x.repo.toLowerCase());
      else if (x.status === 'ok') caiu.delete(x.repo.toLowerCase());
    }
    // Circuit breaker: repo com falhas seguidas (CBM_MAX_FALHAS_AUTO, padrao 2) nao volta sozinho; so por pedido manual.
    const elegivel = (r: { repo: string }) => {
      if (caiu.has(r.repo.toLowerCase())) return false;
      if (deveReenfileirarAuto(r.repo)) return true;
      avisarSuspenso(r.repo);
      return false;
    };
    const semIndice = repos.filter((r) => !indiceExistente(r.caminho) && elegivel(r));
    const desatualizados = repos.filter((r) => indiceDesatualizado(r.caminho) && elegivel(r));
    const n1 = semIndice.length ? enfileirar(semIndice, false, 'Verificacao automatica (sem indice)') : 0;
    const n2 = desatualizados.length ? enfileirar(desatualizados, false, 'Verificacao automatica (repo atualizado)') : 0;
    estado.ultimaVerificacao = new Date().toISOString();
    estado.ultimaVerificacaoResumo =
      `${semIndice.length} sem indice, ${desatualizados.length} atualizados desde o indice; ` +
      `${n1 + n2} novo(s) na fila.`;
    salvarEstado();
  } catch (e) {
    log({ caso: 'indexacao', status: 'indexacao_erro', resumo: `Falha na verificacao automatica: ${e instanceof Error ? e.message : e}` });
  }
}

/**
 * Chamado pelo adaptador quando o agente le/lista um arquivo de um repo: se o repo
 * ainda nao tem indice, vai para a FRENTE da fila (a proxima analise ja acha).
 */
const jaPriorizados = new Set<string>();
export function priorizarRepoPorCaminho(caminhoQualquer: string): void {
  try {
    if (indexacaoAutoPausada().pausada) return; // pausa vale tambem para o enfileiramento pelo uso do agente
    const r = repoDoCaminho(caminhoQualquer);
    if (!r) return;
    const chave = r.caminho.toLowerCase();
    if (jaPriorizados.has(chave) || indiceExistente(r.caminho)) return;
    jaPriorizados.add(chave);
    enfileirar([{ repo: r.repo, grupo: r.produto, caminho: r.caminho, pasta: r.pasta, rel: r.rel }], true, 'Agente usou repo sem indice');
  } catch {
    /* nunca atrapalha a analise */
  }
}

// ============================ AQUECEDOR DO INDICE ============================
// Problema medido (09/11): sob o servico, o codebase-memory leva 40-53s para conectar
// em CADA analise; o modelo pede a ferramenta do indice antes disso ("Item not found")
// e cai em navegacao manual ate estourar o tempo. Aqui o Hub (1) MEDE quanto o
// codebase-memory leva para responder ao "initialize" do MCP, com cwd neutro e com
// cwd = KIRO_CWD (a mesma pasta que o kiro-cli usa), e (2) mantem UMA sessao MCP
// aberta para o daemon compartilhado do codebase-memory nunca esfriar.

const estadoAquecedor: { medicoes: { cwd: string; ms: number | null; erro?: string; quando: string }[]; ativo: boolean } = {
  medicoes: [],
  ativo: false,
};

/** Abre uma sessao MCP (stdio), manda initialize e mede o tempo ate a resposta. */
function abrirSessaoMcp(cwd: string, manterAberta: boolean): Promise<{ ms: number | null; erro?: string; filho?: ReturnType<typeof spawn> }> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let respondeu = false;
    let buffer = '';
    const filho = spawn(CBM_BIN, [], { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const limite = setTimeout(() => {
      if (respondeu) return;
      respondeu = true;
      try { filho.kill(); } catch { /* ignora */ }
      resolve({ ms: null, erro: 'sem resposta em 120s' });
    }, 120_000);
    filho.on('error', (e) => {
      if (respondeu) return;
      respondeu = true;
      clearTimeout(limite);
      resolve({ ms: null, erro: e.message });
    });
    filho.on('exit', (code) => {
      if (respondeu) return;
      respondeu = true;
      clearTimeout(limite);
      resolve({ ms: null, erro: `encerrou antes de responder (exit ${code})` });
    });
    filho.stderr?.on('data', () => { /* descarta: so diagnostico do proprio CBM */ });
    filho.stdout?.on('data', (d) => {
      if (respondeu) return;
      buffer += d.toString();
      if (/"id"\s*:\s*1\b/.test(buffer)) {
        respondeu = true;
        clearTimeout(limite);
        const ms = Date.now() - t0;
        filho.stdin?.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
        if (!manterAberta) {
          try { filho.stdin?.end(); filho.kill(); } catch { /* ignora */ }
          resolve({ ms });
        } else {
          resolve({ ms, filho });
        }
      }
    });
    const init = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'hub-aquecedor', version: '1' } },
    };
    filho.stdin?.write(JSON.stringify(init) + '\n');
  });
}

/** Mede os dois cenarios e depois mantem uma sessao aberta (reabre se cair). */
export async function iniciarAquecedorIndice(): Promise<void> {
  gerarCatalogoCompacto();
  const cwdHub = process.env.KIRO_CWD || 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos';
  for (const cwd of [tmpdir(), cwdHub]) {
    const r = await abrirSessaoMcp(cwd, false);
    estadoAquecedor.medicoes.push({ cwd, ms: r.ms, erro: r.erro, quando: new Date().toISOString() });
    log({
      caso: 'indexacao',
      status: 'indice_medicao',
      cwd,
      ms: r.ms ?? undefined,
      resumo:
        r.ms != null
          ? `Indice respondeu em ${(r.ms / 1000).toFixed(1)}s (pasta de trabalho: ${cwd}).`
          : `Indice NAO respondeu (pasta de trabalho: ${cwd}): ${r.erro}.`,
    });
  }
  const manter = async (): Promise<void> => {
    const r = await abrirSessaoMcp(tmpdir(), true);
    if (!r.filho) {
      estadoAquecedor.ativo = false;
      log({ caso: 'indexacao', status: 'indice_aquecedor_erro', resumo: `Aquecedor do indice nao subiu: ${r.erro}. Nova tentativa em 60s.` });
      setTimeout(() => void manter(), 60_000);
      return;
    }
    estadoAquecedor.ativo = true;
    log({ caso: 'indexacao', status: 'indice_aquecedor', ms: r.ms ?? undefined, resumo: `Aquecedor do indice ativo (subiu em ${((r.ms ?? 0) / 1000).toFixed(1)}s).` });
    r.filho.on('exit', () => {
      estadoAquecedor.ativo = false;
      log({ caso: 'indexacao', status: 'indice_aquecedor_caiu', resumo: 'Aquecedor do indice caiu; reabrindo em 10s.' });
      setTimeout(() => void manter(), 10_000);
    });
  };
  void manter();
}

// ============================ PEDIDOS DOS AGENTES ============================

let cacheGithub: { mtime: number; nomes: Map<string, string>; lista: RepoCatalogo[] } | null = null;

function carregarGithub(): { nomes: Map<string, string>; lista: RepoCatalogo[] } {
  const arq = join(raizRepositorios(), 'github-repos-cache.json');
  if (!existsSync(arq)) return { nomes: new Map(), lista: [] };
  const mtime = statSync(arq).mtimeMs;
  if (cacheGithub && cacheGithub.mtime === mtime) return cacheGithub;
  const nomes = new Map<string, string>();
  const lista: RepoCatalogo[] = [];
  try {
    const bruto = readFileSync(arq, 'utf-8').replace(/^\uFEFF/, '');
    const itens = JSON.parse(bruto) as { name?: string; description?: string; isArchived?: boolean }[];
    for (const r of itens) {
      if (!r?.name) continue;
      nomes.set(r.name.toLowerCase(), r.name);
      lista.push({ name: r.name, description: r.description, isArchived: r.isArchived });
    }
  } catch {
    /* catalogo ilegivel: segue sem resolver nomes */
  }
  cacheGithub = { mtime, nomes, lista };
  return cacheGithub;
}

/** Nomes do catalogo do GitHub (Repositorios/github-repos-cache.json), em minusculo -> nome real. */
function nomesGithub(): Map<string, string> {
  return carregarGithub().nomes;
}

/** Variacoes de nome que ja enganaram os agentes (pt/en, com/sem hcm-, sem snr-). */
function variacoesNome(nome: string): string[] {
  const n = nome.toLowerCase().trim();
  const v = new Set<string>([n]);
  const base = n.startsWith('snr-') ? n : `snr-${n}`;
  v.add(base);
  for (const x of [...v]) {
    v.add(x.replace('remuneration', 'remuneracao'));
    v.add(x.replace('remuneracao', 'remuneration'));
  }
  for (const x of [...v]) {
    if (x.startsWith('snr-hcm-')) v.add(x.replace('snr-hcm-', 'snr-'));
    else if (x.startsWith('snr-')) v.add(x.replace('snr-', 'snr-hcm-'));
  }
  return [...v];
}

interface Pedido {
  pedido: string;
  nomeReal: string | null;
  situacao: 'indexado' | 'indexando' | 'clonado_aguardando_indice' | 'aguardando_clone' | 'nao_existe_no_github';
  situacaoTexto: string;
  casos: string[];
  primeiro: string;
  ultimo: string;
  /** Candidatos aproximados quando o nome pedido nao existe no GitHub (ate 5). */
  sugestoes: {
    nome: string;
    descricao: string;
    arquivado: boolean;
    clonado: boolean;
    indexado: boolean;
    grupo: string | null;
    pasta?: string | null;
  }[];
  /** false = nome inexistente e sem nenhuma sugestao: so informativo, nao conta como pendente. */
  conta: boolean;
}

/**
 * Pedidos dos agentes ainda abertos (sem os descartados). `conta=false` = nome que nao existe no GitHub
 * e sem sugestao relevante (informativo). Regra do descarte: some enquanto nao houver pedido MAIS RECENTE
 * que o descartado; se o mesmo nome voltar, reaparece — EXCETO se nao existe nem tem sugestao (lixo).
 */
function listarPedidos(): Pedido[] {
  const arq = CAMINHOS_LOG.arqGeral;
  if (!existsSync(arq)) return [];
  const re = /^\[([^\]]+)\] caso=(\S+) status=repo_nao_encontrado marca=REPO_NAO_ENCONTRADO: `?([A-Za-z0-9._-]+)/;
  const porNome = new Map<string, { casos: Set<string>; primeiro: string; ultimo: string }>();
  for (const linha of readFileSync(arq, 'utf-8').split(/\r?\n/)) {
    if (!linha.includes('repo_nao_encontrado')) continue;
    const m = re.exec(linha);
    if (!m) continue;
    const [, quando, caso, nome] = m;
    const k = nome.toLowerCase();
    const p = porNome.get(k) ?? { casos: new Set<string>(), primeiro: quando, ultimo: quando };
    p.casos.add(caso);
    p.ultimo = quando;
    porNome.set(k, p);
  }
  const github = nomesGithub();
  const noDisco = new Map(descobrirRepos().map((r) => [r.repo.toLowerCase(), r]));
  const naFila = new Set(estado.fila.map((f) => f.repo.toLowerCase()));
  if (estado.atual) naFila.add(estado.atual.repo.toLowerCase());

  const descartes = lerDescartes();
  const lista = carregarGithub().lista;
  const saida: Pedido[] = [];
  for (const [nome, p] of porNome) {
    const vars = variacoesNome(nome);
    const disco = vars.map((v) => noDisco.get(v)).find(Boolean);
    // Resolvido (clonado + indexado): sai da lista NA HORA — so fica o que ainda pede acao
    // (decisao do Evan em 09/11: manter o resolvido confundia).
    if (disco && indiceExistente(disco.caminho)) continue;
    const gh = vars.map((v) => github.get(v)).find(Boolean) ?? null;
    let situacao: Pedido['situacao'];
    let texto: string;
    if (disco) {
      if (indiceExistente(disco.caminho)) {
        situacao = 'indexado';
        const sai = new Date(indiceExistente(disco.caminho)!.getTime() + 24 * 3_600_000);
        texto = `Ja esta no disco e indexado (${disco.pasta ?? disco.grupo}). A proxima analise encontra. Sai desta lista em ${sai.toLocaleString('pt-BR')}.`;
      } else if (naFila.has(disco.repo.toLowerCase())) {
        situacao = 'indexando';
        texto = `Clonado (${disco.pasta ?? disco.grupo}); na fila de indexacao.`;
      } else {
        situacao = 'clonado_aguardando_indice';
        texto = `Clonado (${disco.pasta ?? disco.grupo}); entra na fila na proxima verificacao (ate 15 min).`;
      }
    } else if (gh) {
      situacao = 'aguardando_clone';
      texto = `Existe no GitHub como "${gh}". Aguardando o clone pela tarefa da sua conta (ate 30 min).`;
    } else {
      situacao = 'nao_existe_no_github';
      texto = 'O nome pedido pelo agente nao existe no GitHub (nem variacoes). Provavelmente o agente inventou o nome ou e um servico fora da org.';
    }
    let sugestoes: Pedido['sugestoes'] = [];
    if (situacao === 'nao_existe_no_github') {
      sugestoes = sugerirRepos(nome, lista).map((s) => {
        const d = noDisco.get(s.nome.toLowerCase());
        return { ...s, clonado: !!d, indexado: !!d && !!indiceExistente(d.caminho), grupo: d?.grupo ?? null, pasta: d?.pasta ?? null };
      });
      texto = sugestoes.length
        ? `${texto} Veja as sugestoes parecidas ("Voce quis dizer").`
        : `${texto} Nenhum repositorio parecido: nao conta como pendente.`;
    }
    const semAproveitamento = situacao === 'nao_existe_no_github' && !sugestoes.length;
    const descartadoAte = descartes.get(nome);
    if (descartadoAte !== undefined && (p.ultimo <= descartadoAte || semAproveitamento)) continue;
    saida.push({
      sugestoes,
      conta: !semAproveitamento,
      pedido: nome,
      nomeReal: disco?.repo ?? gh,
      situacao,
      situacaoTexto: texto,
      casos: [...p.casos].slice(-10),
      primeiro: p.primeiro,
      ultimo: p.ultimo,
    });
  }
  return saida.sort((a, b) => b.ultimo.localeCompare(a.ultimo));
}

/** Quantos pedidos contam como pendentes (cartao e selo). Cache curto: o status e consultado a cada 10 s. */
let cachePendentes: { em: number; n: number } | null = null;
function pedidosPendentesCount(): number {
  if (cachePendentes && Date.now() - cachePendentes.em < 20_000) return cachePendentes.n;
  let n = 0;
  try {
    n = listarPedidos().filter((p) => p.conta).length;
  } catch {
    n = 0;
  }
  cachePendentes = { em: Date.now(), n };
  return n;
}

/**
 * Catalogo para a deteccao de LACUNA de codigo (services/lacuna-codigo.ts): resolve o nome real no
 * GitHub (com as mesmas variacoes dos pedidos) e diz se o repo ja esta clonado E indexado no Hub.
 */
export function catalogoParaLacunas(): CatalogoLacunas {
  const github = nomesGithub();
  const noDisco = new Map(descobrirRepos().map((r) => [r.repo.toLowerCase(), r]));
  return {
    existeNoGithub: (nome) => variacoesNome(nome).map((v) => github.get(v)).find(Boolean) ?? null,
    prontoNaVm: (nomeReal) => {
      const disco = noDisco.get(nomeReal.toLowerCase());
      return !!disco && !!indiceExistente(disco.caminho);
    },
  };
}

/** Lacunas de codigo pendentes (tela da aba Indice e selo do cabecalho). */
function lacunasPendentes() {
  try {
    return listarLacunasPendentes(catalogoParaLacunas());
  } catch {
    return [];
  }
}

// ============================ CATALOGO COMPLETO (aba Indice) ============================

interface LinhaCatalogo {
  repo: string;
  descricao: string;
  arquivado: boolean;
  equipes: string[];
  clonado: boolean;
  grupo: string | null; // produto (1o nivel)
  produto: string | null;
  modulo: string | null;
  pasta: string | null; // pasta real que contem o clone (rel)
  caminhoRel: string | null; // caminho do clone (rel a Repositorios)
  indexadoEm: string | null;
  desatualizado: boolean;
  naFila: boolean;
  /** Pasta de produto sugerida para clonar (pela equipe mais especifica). */
  grupoSugerido: string;
  pastaSugerida: string;
  /** Ultimo pedido feito pelo Hub para este repo (clonar/atualizar) e o resultado. */
  pedido: { acao: string; grupo?: string; pasta?: string; solicitadoEm: string; status: string; detalhe?: string; quando?: string; pendenteDuplicado?: boolean } | null;
  /** O branch principal no GitHub esta a frente do clone local (validacao a cada 3h). */
  atrasadoNoGitHub: boolean;
}

// ===================== PEDIDOS DO HUB -> TAREFA DA CONTA DO EVAN =====================
// O clone/pull PRECISA rodar na conta do Evan (chave SSH dele). O Hub so ESCREVE o pedido;
// a tarefa "Hub - Validar e clonar repos" (conta do Evan, a cada 30 min) executa e grava o
// resultado. Dois arquivos append-only para nunca disputar escrita:
//   scripts/logs/pedidos-hub.jsonl            <- Hub
//   scripts/logs/pedidos-hub-resultados.jsonl <- tarefa
function dirLogsScripts(): string {
  return join(raizRepositorios(), 'scripts', 'logs');
}
const ARQ_PEDIDOS = () => join(dirLogsScripts(), 'pedidos-hub.jsonl');
const ARQ_RESULTADOS = () => join(dirLogsScripts(), 'pedidos-hub-resultados.jsonl');

function lerJsonl<T>(arq: string): T[] {
  if (!existsSync(arq)) return [];
  return readFileSync(arq, 'utf-8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as T;
      } catch {
        return null;
      }
    })
    .filter((x): x is T => !!x);
}

interface PedidoHub { id: string; acao: 'clonar' | 'atualizar'; repo: string; pasta?: string; grupo?: string; solicitadoEm: string }
interface ResultadoHub { id: string; repo: string; status: 'ok' | 'erro'; detalhe?: string; quando: string; pasta?: string; caminhoRel?: string }

/** Ultimo pedido de cada repo, ja com o resultado (se a tarefa ja processou). */
function pedidosPorRepo(): Map<string, NonNullable<LinhaCatalogo['pedido']>> {
  const res = new Map(lerJsonl<ResultadoHub>(ARQ_RESULTADOS()).map((r) => [r.id, r]));
  const m = new Map<string, NonNullable<LinhaCatalogo['pedido']>>();
  for (const p of lerJsonl<PedidoHub>(ARQ_PEDIDOS())) {
    const r = res.get(p.id);
    const chave = p.repo.toLowerCase();
    const anterior = m.get(chave);
    // Pedido repetido ainda pendente: mantem o resultado do pedido anterior (mesma acao) que ja foi processado.
    if (!r && anterior && anterior.acao === p.acao && anterior.status !== 'solicitado') {
      m.set(chave, { ...anterior, pendenteDuplicado: true });
      continue;
    }
    m.set(chave, {
      acao: p.acao,
      grupo: p.grupo,
      pasta: p.pasta,
      solicitadoEm: p.solicitadoEm,
      status: r ? r.status : 'solicitado',
      detalhe: r?.detalhe,
      quando: r?.quando,
    });
  }
  return m;
}

/** Pedidos (acao|repo) gravados que a tarefa ainda nao processou. */
function pedidosPendentes(): Set<string> {
  const feitos = new Set(lerJsonl<ResultadoHub>(ARQ_RESULTADOS()).map((r) => r.id));
  return new Set(
    lerJsonl<PedidoHub>(ARQ_PEDIDOS())
      .filter((p) => !feitos.has(p.id))
      .map((p) => `${p.acao}|${p.repo.toLowerCase()}`),
  );
}

/** Equipes genericas de ACESSO (todo mundo esta nelas): nao servem para escolher a pasta. */
const RE_EQUIPE_GENERICA = /readonly|read-only|-arq|arq-|sre|manutencao|-read$|-write$|admin|all|todos/i;

/**
 * Pasta sugerida para um repo NAO clonado: equipe mais especifica com repos clonados (produto da
 * maioria) ou, sem isso, palavras do nome casadas com as pastas EXISTENTES (services/estrutura-repos.ts).
 */
function sugerirGrupo(
  repo: string,
  equipesDoRepo: string[],
  tamanhoEquipe: Map<string, number>,
  gruposPorEquipe: Map<string, Map<string, number>>,
): string {
  return sugerirPastaPadrao(repo, equipesDoRepo, tamanhoEquipe, gruposPorEquipe, RE_EQUIPE_GENERICA);
}

/**
 * Situacao local x GitHub gravada pela tarefa (a cada 3h): Repositorios/repos-status.json.
 * Repo que a tarefa ja ATUALIZOU com sucesso DEPOIS dessa conferencia deixa de contar como
 * "com atualizacao no GitHub" na hora (sem esperar a proxima conferencia de 3 h).
 */
function statusRemoto(): { geradoEm: string | null; atrasados: Set<string> } {
  const s = lerJsonCache<{ geradoEm?: string; repos?: Record<string, { atrasado?: boolean }> }>(
    join(raizRepositorios(), 'repos-status.json'),
    {},
  );
  const desde = s.geradoEm ? new Date(s.geradoEm).getTime() : 0;
  const atualizadosDepois = new Set(
    lerJsonl<ResultadoHub>(ARQ_RESULTADOS())
      .filter((r) => r.status === 'ok' && new Date(r.quando).getTime() > desde)
      .map((r) => r.repo.toLowerCase()),
  );
  const atrasados = new Set(
    Object.entries(s.repos ?? {})
      .filter(([k, v]) => v?.atrasado && !atualizadosDepois.has(k.toLowerCase()))
      .map(([k]) => k.toLowerCase()),
  );
  return { geradoEm: s.geradoEm ?? null, atrasados };
}

/** Progresso dos pedidos executados pela tarefa da conta do Evan (para a tela). */
export function progressoDownloads(): {
  pendentes: number;
  pendentesClonar: number;
  pendentesAtualizar: number;
  ok24h: number;
  erros24h: number;
  trabalhandoAgora: boolean;
  ultimoResultadoEm: string | null;
  errosRecentes: { repo: string; detalhe?: string }[];
} {
  const res = lerJsonl<ResultadoHub>(ARQ_RESULTADOS());
  const feitos = new Set(res.map((r) => r.id));
  const pend = lerJsonl<PedidoHub>(ARQ_PEDIDOS()).filter((p) => !feitos.has(p.id));
  const dia = Date.now() - 86_400_000;
  const recentes = res.filter((r) => new Date(r.quando).getTime() > dia);
  const ultimo = res.length ? res[res.length - 1].quando : null;
  return {
    pendentes: pend.length,
    pendentesClonar: pend.filter((p) => p.acao === 'clonar').length,
    pendentesAtualizar: pend.filter((p) => p.acao === 'atualizar').length,
    ok24h: recentes.filter((r) => r.status === 'ok').length,
    erros24h: recentes.filter((r) => r.status === 'erro').length,
    // A tarefa grava um resultado a cada ~5-60 s quando esta trabalhando.
    trabalhandoAgora: !!ultimo && Date.now() - new Date(ultimo).getTime() < 3 * 60_000 && pend.length > 0,
    ultimoResultadoEm: ultimo,
    errosRecentes: recentes.filter((r) => r.status === 'erro').slice(-5).map((r) => ({ repo: r.repo, detalhe: r.detalhe })),
  };
}

/**
 * A cada 60 s: o que a tarefa acabou de baixar/clonar com sucesso vai para a fila de
 * indexacao NA HORA (antes esperava a verificacao de 15 min e o "indice desatualizado" crescia).
 */
const resultadosVistos = new Set<string>();
let vigiaIniciada = false;
export function iniciarVigiaResultados(): void {
  if (vigiaIniciada) return;
  vigiaIniciada = true;
  // Marca os resultados ja existentes como vistos (nao reenfileira o passado ao subir).
  for (const r of lerJsonl<ResultadoHub>(ARQ_RESULTADOS())) resultadosVistos.add(r.id);
  setInterval(() => {
    try {
      const novos = lerJsonl<ResultadoHub>(ARQ_RESULTADOS()).filter((r) => !resultadosVistos.has(r.id));
      if (!novos.length) return;
      novos.forEach((r) => resultadosVistos.add(r.id));
      const ok = new Set(novos.filter((r) => r.status === 'ok').map((r) => r.repo.toLowerCase()));
      if (!ok.size) return;
      invalidarEstrutura();
      if (indexacaoAutoPausada().pausada) return; // pausa: o que foi baixado so entra na fila depois da retomada manual
      const itens = descobrirRepos().filter((d) => ok.has(d.repo.toLowerCase()));
      if (itens.length) enfileirar(itens, false, 'Baixado/clonado pela sua conta, reindexando');
    } catch {
      /* nunca derruba o servico */
    }
  }, 60_000);
}

/**
 * Manda a tarefa existente "Hub - Validar e clonar repos" executar AGORA (autorizado pelo
 * Evan em 09/11). Nao cria nem altera a tarefa; ela continua na conta dele e so com ele logado.
 * Se ja estiver rodando, o Windows ignora (MultipleInstances=IgnoreNew) e a execucao em curso
 * pega o pedido novo (o script relê os pedidos ate esvaziar).
 */
function acionarTarefaAgora(): void {
  if (process.env.HUB_NAO_ACIONAR_TAREFA === '1') return; // so para testes locais
  try {
    const f = spawn('schtasks', ['/Run', '/TN', 'Hub - Validar e clonar repos'], { windowsHide: true });
    f.on('close', (code) =>
      log({
        caso: 'indexacao',
        status: 'tarefa_acionada',
        resumo: code === 0 ? 'Tarefa da sua conta acionada para executar agora.' : `Nao consegui acionar a tarefa agora (codigo ${code}); ela roda no proximo horario (ate 30 min).`,
      }),
    );
    f.on('error', () => { /* sem schtasks: fica para o horario normal */ });
  } catch {
    /* fica para o horario normal */
  }
}

/** Grava pedidos (clonar/atualizar) para a tarefa da conta do Evan executar. */
function registrarPedidos(itens: { acao: 'clonar' | 'atualizar'; repo: string; pasta?: string; grupo?: string }[]): number {
  mkdirSync(dirLogsScripts(), { recursive: true });
  const linhas = itens.map((i) =>
    JSON.stringify({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      acao: i.acao,
      repo: i.repo,
      pasta: i.pasta,
      grupo: i.pasta ? i.pasta.split('/')[0] : i.grupo,
      solicitadoEm: new Date().toISOString(),
    } satisfies PedidoHub),
  );
  appendFileSync(ARQ_PEDIDOS(), linhas.join('\n') + '\n', 'utf-8');
  return linhas.length;
}

const cacheJson: Record<string, { mtime: number; dado: unknown }> = {};
/** Le um JSON do disco com cache por data de modificacao (remove BOM). */
function lerJsonCache<T>(arq: string, padrao: T): T {
  if (!existsSync(arq)) return padrao;
  const mtime = statSync(arq).mtimeMs;
  const c = cacheJson[arq];
  if (c && c.mtime === mtime) return c.dado as T;
  try {
    const dado = JSON.parse(readFileSync(arq, 'utf-8').replace(/^\uFEFF/, '')) as T;
    cacheJson[arq] = { mtime, dado };
    return dado;
  } catch {
    return padrao;
  }
}

/**
 * Uma linha por repositorio do GitHub (github-repos-cache.json, 2826), com as equipes
 * (github-repos-equipes.json, gerado por scripts/gerar-equipes-github.ps1 na conta do
 * Evan) e a situacao local: clonado (grupo), indexado (data), desatualizado, na fila.
 * Repos clonados que nao estao no catalogo do GitHub tambem aparecem.
 */
function montarCatalogo(): {
  geradoEquipesEm: string | null;
  validadoGitHubEm: string | null;
  grupos: string[];
  pastas: ReturnType<typeof arvoreEstrutura>['pastas'];
  linhas: LinhaCatalogo[];
} {
  const raiz = raizRepositorios();
  const gh = lerJsonCache<{ name?: string; description?: string; isArchived?: boolean }[]>(
    join(raiz, 'github-repos-cache.json'),
    [],
  );
  const eq = lerJsonCache<{ geradoEm?: string; repos?: Record<string, string[]> }>(
    join(raiz, 'github-repos-equipes.json'),
    {},
  );
  const noDisco = new Map(descobrirRepos().map((r) => [r.repo.toLowerCase(), r]));
  const naFila = new Set(estado.fila.map((f) => f.repo.toLowerCase()));
  if (estado.atual) naFila.add(estado.atual.repo.toLowerCase());
  const pedidos = pedidosPorRepo();
  const remoto = statusRemoto();

  // Para sugerir a pasta: tamanho de cada equipe e em que grupos estao os clonados dela.
  const tamanhoEquipe = new Map<string, number>();
  const gruposPorEquipe = new Map<string, Map<string, number>>();
  for (const [repo, eqs] of Object.entries(eq.repos ?? {})) {
    const d = noDisco.get(repo.toLowerCase());
    for (const e of eqs) {
      tamanhoEquipe.set(e, (tamanhoEquipe.get(e) ?? 0) + 1);
      if (d) {
        const m = gruposPorEquipe.get(e) ?? new Map<string, number>();
        m.set(d.grupo, (m.get(d.grupo) ?? 0) + 1); // produto (1o nivel) do clone
        gruposPorEquipe.set(e, m);
      }
    }
  }

  const linhas: LinhaCatalogo[] = [];
  const vistos = new Set<string>();
  const linhaDe = (repo: string, descricao: string, arquivado: boolean): LinhaCatalogo => {
    const d = noDisco.get(repo.toLowerCase());
    const idx = d ? indiceExistente(d.caminho) : null;
    const equipes = eq.repos?.[repo] ?? [];
    const sugerida = d?.pasta ?? sugerirGrupo(repo, equipes, tamanhoEquipe, gruposPorEquipe);
    return {
      grupoSugerido: d?.grupo ?? sugerida.split('/')[0],
      pastaSugerida: sugerida,
      produto: d?.grupo ?? null,
      modulo: d?.pasta && d.pasta.includes('/') ? d.pasta.split('/').slice(1).join(' > ') : null,
      pasta: d?.pasta ?? null,
      caminhoRel: d?.rel ?? null,
      pedido: pedidos.get(repo.toLowerCase()) ?? null,
      atrasadoNoGitHub: !!d && remoto.atrasados.has(repo.toLowerCase()),
      repo,
      descricao: (descricao || '').slice(0, 160),
      arquivado,
      equipes,
      clonado: !!d,
      grupo: d?.grupo ?? null,
      indexadoEm: idx ? idx.toISOString() : null,
      desatualizado: !!d && !!idx && indiceDesatualizado(d.caminho),
      naFila: naFila.has(repo.toLowerCase()),
    };
  };
  for (const r of gh) {
    if (!r?.name) continue;
    vistos.add(r.name.toLowerCase());
    linhas.push(linhaDe(r.name, r.description ?? '', !!r.isArchived));
  }
  for (const [k, d] of noDisco) if (!vistos.has(k)) linhas.push(linhaDe(d.repo, '(clonado, fora do catalogo do GitHub)', false));
  linhas.sort((a, b) => a.repo.localeCompare(b.repo));
  const est = arvoreEstrutura();
  const grupos = est.arvore.map((p) => p.nome); // produtos existentes, na ordem da arvore
  return { geradoEquipesEm: eq.geradoEm ?? null, validadoGitHubEm: remoto.geradoEm, grupos, pastas: est.pastas, linhas };
}

/** Liga o temporizador interno: 1a verificacao 2 min apos subir, depois a cada 15 min. */
export function iniciarVerificacaoAutomatica(): void {
  iniciarVigiaResultados();
  const minutos = Number(process.env.CBM_VERIFICACAO_MIN || 15);
  setTimeout(() => verificacaoAutomatica(), 2 * 60_000);
  setInterval(() => verificacaoAutomatica(), Math.max(5, minutos) * 60_000);
}

export function criarRotasIndexacao(): Router {
  const router = Router();
  try {
    mkdirSync(CAMINHOS_LOG.dirLogs, { recursive: true });
  } catch {
    /* ja existe */
  }

  router.get('/indice/status', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const repos = descobrirRepos();
    const comIndice = repos.filter((r) => indiceExistente(r.caminho)).length;
    // Alertas: clonado sem indice e indexado mas desatualizado (repo mudou depois do indice).
    const naFilaSet = new Set(estado.fila.map((f) => f.repo.toLowerCase()));
    const semIndiceLista = repos.filter((r) => !indiceExistente(r.caminho)).map((r) => r.repo);
    const desatualizadosLista = repos.filter((r) => indiceDesatualizado(r.caminho)).map((r) => r.repo);
    const ok = estado.resultados.filter((r) => r.status === 'ok').length;
    const erros = estado.resultados.filter((r) => r.status === 'erro');
    res.json({
      pastaIndice: pastaIndiceHub(),
      reposNoDisco: repos.length,
      reposComIndice: comIndice,
      rodando: estado.rodando,
      modo: estado.modo,
      inicio: estado.inicio,
      fim: estado.fim,
      atual: estado.atual,
      naFila: estado.fila.length,
      feitosNestaRodada: ok,
      errosNestaRodada: erros.length,
      aquecedor: estadoAquecedor,
      suspensos: listarSuspensos(),
      alertas: {
        clonadosSemIndice: semIndiceLista.length,
        clonadosSemIndiceForaDaFila: semIndiceLista.filter((r) => !naFilaSet.has(r.toLowerCase())).length,
        desatualizados: desatualizadosLista.length,
        exemplosDesatualizados: desatualizadosLista.slice(0, 10),
        // Clone local atras do branch principal no GitHub (validacao da tarefa a cada 3h).
        atualizadosNoGitHub: (() => {
          const { atrasados } = statusRemoto();
          return repos.filter((r) => atrasados.has(r.repo.toLowerCase())).length;
        })(),
        validadoGitHubEm: statusRemoto().geradoEm,
        // Respostas em que o agente achou o repo-base mas nao a regra (ainda nao tratadas).
        lacunasCodigo: lacunasPendentes().length,
        // Pedidos de repositorio dos agentes que ainda pedem acao (sem descartados nem "lixo").
        pedidosAgentes: pedidosPendentesCount(),
      },
      pausada: !!estado.pausada,
      indexacaoAuto: indexacaoAutoPausada(),
      downloads: progressoDownloads(),
      ultimaVerificacao: estado.ultimaVerificacao,
      ultimaVerificacaoResumo: estado.ultimaVerificacaoResumo,
      resumo: estado.pausada
        ? `Pausada enquanto ha analise em andamento — ${ok} feito(s), ${estado.fila.length} na fila. Retoma sozinha.`
        : estado.rodando
        ? `Indexando ${estado.atual?.repo ?? '...'} — ${ok} feito(s), ${erros.length} erro(s), ${estado.fila.length} na fila.`
        : `${comIndice} de ${repos.length} repositorios com indice no Hub.`,
      ultimos: estado.resultados.slice(-30).reverse(),
    });
  });

  router.post('/indice/reindexar', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    if (estado.rodando) return res.status(409).json({ erro: 'Ja ha uma indexacao em andamento.', atual: estado.atual });

    const body = (req.body || {}) as { repos?: string[]; grupos?: string[]; forcar?: boolean; modo?: Modo };
    const modo: Modo = body.modo && ['fast', 'moderate', 'full'].includes(body.modo) ? body.modo : 'moderate';
    let alvo = descobrirRepos();
    if (Array.isArray(body.repos) && body.repos.length) {
      const set = new Set(body.repos.map((r) => String(r).trim().toLowerCase()));
      alvo = alvo.filter((r) => set.has(r.repo.toLowerCase()));
    } else if (Array.isArray(body.grupos) && body.grupos.length) {
      // Casa por produto OU por qualquer pasta (prefixo): "Folha X" nao e produto, mas casa o ultimo segmento.
      const set = new Set(body.grupos.map((g) => String(g).trim().toLowerCase().replace(/\\/g, '/')));
      alvo = alvo.filter((r) => {
        const pasta = (r.pasta ?? r.grupo).toLowerCase();
        const segs = pasta.split('/');
        return set.has(r.grupo.toLowerCase()) || [...set].some((g) => pasta === g || pasta.startsWith(g + '/') || segs.includes(g));
      });
    }
    // Sem "forcar", pula o que ja tem indice no Hub (retomada barata).
    const pulados = body.forcar ? [] : alvo.filter((r) => indiceExistente(r.caminho));
    if (!body.forcar) alvo = alvo.filter((r) => !indiceExistente(r.caminho));
    if (!alvo.length) {
      return res.json({ iniciado: false, mensagem: 'Nada a indexar (todos ja tem indice ou nenhum repo casou).', pulados: pulados.length });
    }

    estado.modo = modo;
    estado.fila = [...alvo]; // copia: a fila anda antes de a resposta ser montada
    estado.total = alvo.length;
    estado.resultados = [];
    estado.pedidoParar = false;
    void processarFila();
    const pausaAuto = indexacaoAutoPausada();
    res.status(202).json({
      aviso: pausaAuto.pausada
        ? 'A indexacao AUTOMATICA esta pausada; esta reindexacao manual foi executada mesmo assim. Repos movidos de pasta ficam com indice antigo orfao.'
        : undefined,
      iniciado: true,
      mensagem: `Indexacao iniciada em segundo plano: ${alvo.length} repositorio(s) (modo ${modo}); ${pulados.length} ja tinham indice.`,
      primeiros: alvo.slice(0, 5).map((r) => r.repo),
    });
  });

  // Pedidos feitos pela tela: clonar / atualizar (tarefa da conta do Evan) e reindexar (o Hub).
  router.post('/indice/solicitar', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const itens = Array.isArray((req.body as { itens?: unknown[] })?.itens) ? (req.body as { itens: unknown[] }).itens : [];
    // Ate 500 (o caso real: 204 repos com atualizacao no GitHub de uma vez).
    if (!itens.length || itens.length > 500) return res.status(400).json({ erro: 'Envie de 1 a 500 itens.' });
    const cat = montarCatalogo();
    const porNome = new Map(cat.linhas.map((l) => [l.repo.toLowerCase(), l]));
    const paraTarefa: { acao: 'clonar' | 'atualizar'; repo: string; pasta?: string; grupo?: string }[] = [];
    const reindexar: ItemFila[] = [];
    const recusados: string[] = [];
    const jaPendentes: string[] = [];
    const pendentes = pedidosPendentes();
    for (const bruto of itens) {
      const i = (bruto || {}) as { acao?: string; repo?: string; pasta?: string; grupo?: string };
      const nome = String(i.repo || '').trim();
      const l = /^[A-Za-z0-9._-]{2,100}$/.test(nome) ? porNome.get(nome.toLowerCase()) : undefined;
      if (!l) { recusados.push(`${nome || '?'}: nao esta no catalogo`); continue; }
      if (i.acao === 'clonar') {
        const existente = localizarRepo(l.repo);
        if (l.clonado || existente) { recusados.push(`${l.repo}: ja clonado em ${existente?.rel ?? l.caminhoRel ?? 'outra pasta'}`); continue; }
        // pasta (nova, rel com "/") > grupo (legado, = produto) > sugerida
        const pedida = String(i.pasta || i.grupo || l.pastaSugerida || '').replace(/\\/g, '/');
        const v = validarPastaDestino(pedida);
        if (!v.ok) { recusados.push(`${l.repo}: pasta "${pedida}" invalida (${v.erro})`); continue; }
        if (pendentes.has(`clonar|${l.repo.toLowerCase()}`)) { jaPendentes.push(l.repo); continue; }
        paraTarefa.push({ acao: 'clonar', repo: l.repo, pasta: v.rel });
      } else if (i.acao === 'atualizar') {
        const real = localizarRepo(l.repo);
        if (!real) { recusados.push(`${l.repo}: nao esta clonado`); continue; }
        if (pendentes.has(`atualizar|${l.repo.toLowerCase()}`)) { jaPendentes.push(l.repo); continue; }
        paraTarefa.push({ acao: 'atualizar', repo: l.repo, pasta: real.pasta, grupo: real.produto });
      } else if (i.acao === 'reindexar') {
        const real = localizarRepo(l.repo);
        if (!real) { recusados.push(`${l.repo}: nao esta clonado`); continue; }
        reindexar.push({ repo: real.repo, grupo: real.produto, caminho: real.caminho, pasta: real.pasta, rel: real.rel });
      } else {
        recusados.push(`${l.repo}: acao invalida`);
      }
    }
    const n = paraTarefa.length ? registrarPedidos(paraTarefa) : 0;
    if (n) acionarTarefaAgora();
    if (reindexar.length) enfileirar(reindexar, true, 'Reindexacao pedida na tela');
    if (n) log({ caso: 'indexacao', status: 'pedido_hub', resumo: `Pedido pela tela: ${paraTarefa.map((p) => `${p.acao} ${p.repo}${p.pasta ? ` em ${p.pasta}` : ''}`).join(', ')}.` });
    const pausaAuto = indexacaoAutoPausada();
    res.json({
      ok: true,
      aviso: pausaAuto.pausada
        ? 'Indexacao automatica pausada: o que for clonado/atualizado NAO sera indexado sozinho. Use "Reindexar agora" ou retome a automatica no fim da reorganizacao.'
        : undefined,
      mensagem:
        [
          n ? `${n} pedido(s) gravado(s) e a tarefa da sua conta foi acionada para começar agora (se já estiver rodando, ela pega estes pedidos na sequência). O Hub reindexa cada repositório assim que ele for baixado. Acompanhe no quadro "Downloads pela sua conta".` : '',
          reindexar.length ? `${reindexar.length} repo(s) na frente da fila de indexacao.` : '',
          jaPendentes.length ? `${jaPendentes.length} ja estavam aguardando a tarefa (nao repetidos).` : '',
        ].filter(Boolean).join(' ') || 'Nada a fazer.',
      recusados,
      jaPendentes,
    });
  });

  // Catalogo completo: GitHub + equipes + clonado + indexado (tabela da aba Indice).
  router.get('/indice/catalogo', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    res.json(montarCatalogo());
  });

  // Arvore de pastas de estrutura (produto > modulo > ...), para o seletor de destino do clone.
  router.get('/indice/estrutura', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    invalidarEstrutura();
    res.json(arvoreEstrutura());
  });

  // Mover repos entre pastas da estrutura (renomeia a pasta; nao copia, nao apaga, nao indexa).
  router.post('/indice/mover', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const b = (req.body || {}) as { repos?: unknown; destino?: unknown };
    const r = moverRepos(b.repos, b.destino, {
      filaIndexacao: () => ({
        atual: estado.atual?.caminho?.toLowerCase(),
        fila: estado.fila.map((f) => f.caminho.toLowerCase()),
      }),
      pedidosPendentes: () => {
        const s = new Set<string>();
        for (const [repo, p] of pedidosPorRepo()) if (p.status === 'solicitado') s.add(repo);
        return s;
      },
      indexacaoAutoPausada: () => indexacaoAutoPausada().pausada,
      depois: () => {
        gerarCatalogoCompacto();
        void atualizarMapaArquivos(caminhoRg());
      },
      quem: `console-admin ip=${req.ip}`,
    });
    res.status(r.http).json(r.corpo);
  });

  // Cria subpasta de estrutura dentro de uma pasta existente (auditada).
  router.post('/indice/pasta', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const b = (req.body || {}) as { pai?: unknown; nome?: unknown };
    const r = criarPasta(b.pai, b.nome, `console-admin ip=${req.ip}`);
    res.status(r.http).json(r.corpo);
  });

  // Interruptor da indexacao AUTOMATICA (persistente). pausar:true grava o arquivo; false remove.
  router.post('/indice/auto', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const b = (req.body || {}) as { pausar?: unknown; motivo?: unknown };
    if (typeof b.pausar !== 'boolean') return res.status(400).json({ erro: 'Envie { "pausar": true|false }.' });
    const motivo = typeof b.motivo === 'string' ? b.motivo : undefined;
    const r = definirIndexacaoAuto(b.pausar, motivo);
    res.json({ ok: true, ...r });
  });

  // Pedidos dos agentes: cada REPO_NAO_ENCONTRADO -> nome real no GitHub -> situacao.
  router.get('/indice/pedidos', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const todos = listarPedidos();
    res.json({
      pedidos: todos.filter((p) => p.conta),
      informativos: todos.filter((p) => !p.conta),
      lacunas: lacunasPendentes(),
    });
  });

  // Descarta um pedido de repositorio. Append-only (data/pedidos-descartados.jsonl + evento no eventos.log);
  // nada e apagado nem editado. O mesmo nome so reaparece se for pedido de novo e existir/tiver sugestao.
  router.post('/indice/pedidos/descartar', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const b = (req.body || {}) as { pedido?: string; motivo?: string };
    const nome = String(b.pedido || '').trim();
    if (!/^[A-Za-z0-9._-]{2,100}$/.test(nome)) return res.status(400).json({ erro: 'Nome de pedido invalido.' });
    const p = listarPedidos().find((x) => x.pedido === nome.toLowerCase());
    if (!p) return res.status(404).json({ erro: 'Pedido nao encontrado (talvez ja descartado ou resolvido).' });
    const motivo = String(b.motivo || '').replace(/[\r\n]+/g, ' ').slice(0, 200);
    gravarDescarte(p.pedido, p.ultimo, motivo);
    cachePendentes = null;
    log({ caso: 'indexacao', status: 'pedido_descartado', pedido: p.pedido, resumo: motivo || 'Descartado pela tela.' });
    res.json({ ok: true });
  });

  // Marca uma lacuna de codigo como tratada. Append-only (nada e apagado): grava no arquivo de lacunas
  // e um evento `lacuna_tratada` no log do caso (auditavel no Monitor). Idempotente.
  router.post('/indice/lacunas/:id/tratar', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    const id = req.params.id;
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return res.status(400).json({ erro: 'id invalido' });
    const motivo = typeof (req.body as { motivo?: unknown })?.motivo === 'string' ? (req.body as { motivo: string }).motivo : undefined;
    const r = gravarLacunaTratada(id, motivo);
    if (r === 'inexistente') return res.status(404).json({ erro: 'Lacuna nao encontrada.' });
    if (r !== 'ja') log({ caso: id, status: 'lacuna_tratada', motivo: r.motivo || undefined });
    res.json({ ok: true });
  });

  router.post('/indice/parar', (req, res) => {
    if (!segredoConfere(req)) return res.status(401).json({ erro: 'Nao autorizado.' });
    if (!estado.rodando) return res.json({ mensagem: 'Nenhuma indexacao em andamento.' });
    estado.pedidoParar = true;
    res.json({ mensagem: `Vou parar apos terminar ${estado.atual?.repo ?? 'o repositorio atual'}.` });
  });

  return router;
}
