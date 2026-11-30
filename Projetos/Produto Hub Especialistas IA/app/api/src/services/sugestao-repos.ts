/**
 * Sugestoes de repositorio para "pedidos dos agentes" cujo nome NAO existe no GitHub (sem IA).
 *
 * Por que existe: o agente as vezes inventa um nome (ex.: snr-platform-authorization). O Evan nao
 * acha na lista e nao consegue clonar. Aqui calculamos candidatos APROXIMADOS no catalogo
 * (github-repos-cache.json): tokens em comum (ponderados pela raridade) + distancia de edicao.
 *
 * Tambem guarda os pedidos DESCARTADOS (append-only, data/pedidos-descartados.jsonl). O
 * eventos.log nunca e alterado.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface RepoCatalogo {
  name: string;
  description?: string;
  isArchived?: boolean;
}

export interface Sugestao {
  nome: string;
  descricao: string;
  arquivado: boolean;
}

/** Tokens que nao distinguem repositorio nenhum (nao contam como "em comum"). */
const GENERICOS = new Set([
  'snr', 'hcm', 'senior', 'sr', 'backend', 'frontend', 'bff', 'service', 'services', 'api', 'the', 'de', 'e', 'x', 'xt',
]);

/** Variacoes pt/en -> forma canonica. */
const CANONICO: Record<string, string> = {
  remuneracao: 'remuneration',
  autorizacao: 'authorization',
  authorisation: 'authorization',
  autenticacao: 'authentication',
  plataforma: 'platform',
  sincronizacao: 'sync',
  sincronizar: 'sync',
  synchronization: 'sync',
  integracao: 'integration',
  contrato: 'contract',
  colaborador: 'employee',
  folha: 'payroll',
};

/** Familias de palavras parecidas (casam com peso menor). */
const FAMILIA: Record<string, string> = {
  authorization: 'auth',
  authentication: 'auth',
  auth: 'auth',
  authz: 'auth',
  authn: 'auth',
  sync: 'sync',
  synchronizer: 'sync',
  synchronizing: 'sync',
};

export function tokens(nome: string): string[] {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) => CANONICO[t] ?? t)
    .filter((t) => !GENERICOS.has(t) && t.length >= 2);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Chave de busca de um nome de repo: so tokens distintivos, em ordem. */
const chave = (nome: string): string => tokens(nome).join('-');

/**
 * Ate `limite` repositorios do catalogo parecidos com `pedido`. Lista vazia quando nenhum tem pelo menos
 * 1 token distintivo em comum (exato ou da mesma familia).
 */
export function sugerirRepos(pedido: string, catalogo: RepoCatalogo[], limite = 5): Sugestao[] {
  const q = [...new Set(tokens(pedido))];
  if (!q.length) return [];

  const docs = catalogo.map((r) => ({ r, t: new Set(tokens(r.name)) }));
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.t) df.set(t, (df.get(t) ?? 0) + 1);
  const total = docs.length || 1;
  const peso = (t: string): number => Math.max(0.3, Math.log(total / (1 + (df.get(t) ?? 0))));
  const qKey = chave(pedido);

  const pontuados: { r: RepoCatalogo; score: number; dist: number }[] = [];
  for (const d of docs) {
    let score = 0;
    let distintivo = false;
    for (const t of q) {
      if (d.t.has(t)) {
        score += peso(t);
        distintivo = true;
        continue;
      }
      const fam = FAMILIA[t];
      if (fam && [...d.t].some((x) => FAMILIA[x] === fam)) {
        score += peso(t) * 0.6;
        distintivo = true;
      }
    }
    if (!distintivo) continue;
    pontuados.push({ r: d.r, score, dist: levenshtein(qKey, chave(d.r.name)) });
  }
  pontuados.sort((a, b) => b.score - a.score || a.dist - b.dist || a.r.name.localeCompare(b.r.name));
  return pontuados.slice(0, limite).map(({ r }) => ({
    nome: r.name,
    descricao: String(r.description || '').slice(0, 140),
    arquivado: !!r.isArchived,
  }));
}

// ---------------------------------------------------------------------------
// Pedidos descartados (append-only)
// ---------------------------------------------------------------------------

export const ARQ_DESCARTADOS = () =>
  resolve(process.cwd(), process.env.PEDIDOS_DESCARTADOS_FILE || './data/pedidos-descartados.jsonl');

interface EventoDescarte {
  tipo: 'pedido_descartado';
  pedido: string;
  /** Data/hora (formato do eventos.log) do ULTIMO pedido que o Evan descartou. */
  ultimoPedido: string;
  ts: string;
  motivo?: string;
}

/** Nome do pedido (minusculo) -> ultimo pedido descartado (string do eventos.log). */
export function lerDescartes(): Map<string, string> {
  const m = new Map<string, string>();
  const arq = ARQ_DESCARTADOS();
  if (!existsSync(arq)) return m;
  for (const l of readFileSync(arq, 'utf-8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!l) continue;
    try {
      const e = JSON.parse(l) as EventoDescarte;
      if (e?.tipo === 'pedido_descartado' && typeof e.pedido === 'string') {
        const k = e.pedido.toLowerCase();
        if ((m.get(k) ?? '') < e.ultimoPedido) m.set(k, e.ultimoPedido);
      }
    } catch {
      /* linha ilegivel: ignora */
    }
  }
  return m;
}

export function gravarDescarte(pedido: string, ultimoPedido: string, motivo?: string): void {
  const arq = ARQ_DESCARTADOS();
  mkdirSync(dirname(arq), { recursive: true });
  const ev: EventoDescarte = {
    tipo: 'pedido_descartado',
    pedido,
    ultimoPedido,
    ts: new Date().toISOString(),
    motivo: motivo ? motivo.slice(0, 200) : undefined,
  };
  appendFileSync(arq, JSON.stringify(ev) + '\n', 'utf-8');
}
