/**
 * Estrutura de pastas de Repositorios (descoberta dinamica, sem lista fixa).
 *
 * Regras (reorganizacao de 13/11/2026, estrutura definida pelo Evan):
 *  - repo = pasta com `.git`, em QUALQUER profundidade (produto/repo, produto/modulo/repo, ...);
 *  - pasta SEM `.git` = pasta de estrutura (produto = 1o nivel; modulo = niveis intermediarios);
 *  - ignora `scripts`, `node_modules`, `logs` e qualquer nome que comece com ".".
 * Ponto unico de descoberta: indexacao, repos-alvo, pistas, mapa de arquivos e filtro usam este modulo.
 * Sem dependencia de indexacao.ts (evita import circular). So lista diretorios e testa `.git`.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, lstatSync } from 'node:fs';
import { join, resolve, relative, isAbsolute } from 'node:path';

const PROFUNDIDADE_MAX = 6;
const TTL_MS = 20_000;
const IGNORAR = new Set(['scripts', 'node_modules', 'logs']);

export interface RepoDescoberto {
  repo: string;
  caminho: string; // absoluto
  rel: string; // relativo a Repositorios, com "/"
  pasta: string; // rel da pasta que contem o repo
  produto: string; // 1o nivel
  modulo: string | null; // niveis entre produto e repo, juntos com " > "
  niveis: string[]; // segmentos da pasta (produto, modulo, ...)
}

export interface PastaNo {
  rel: string;
  nome: string;
  nivel: number;
  repos: number; // repos diretos
  reposTotal: number; // repos incluindo subpastas
  filhos: PastaNo[];
}

export interface PastaPlana {
  rel: string;
  nome: string;
  nivel: number;
  repos: number;
  reposTotal: number;
  rotulo: string; // Produto > Modulo > Sub
}

interface Varredura {
  repos: RepoDescoberto[];
  arvore: PastaNo[];
  pastas: PastaPlana[];
  duplicados: { repo: string; caminhos: string[] }[];
  geradoEm: string;
}

/** Nome do projeto no indice: caminho absoluto sem ":" e com \ / e espacos -> "-". */
export function nomeProjeto(caminho: string): string {
  return caminho.replace(/:/g, '').replace(/[\\/ ]+/g, '-').replace(/-+$/, '');
}

/** Raiz dos repositorios (<KIRO_CWD>/Repositorios; FONTES_DIR vence, como em pistas-codigo). */
export function raizRepositorios(): string {
  if (process.env.FONTES_DIR) return resolve(process.env.FONTES_DIR);
  const base = process.env.KIRO_CWD || 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos';
  return resolve(join(base, 'Repositorios'));
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function pastaIgnorada(nome: string): boolean {
  return nome.startsWith('.') || IGNORAR.has(nome.toLowerCase());
}

function prioridadeProduto(nome: string): number {
  const n = semAcento(nome);
  if (/hcm x$/.test(n) || n.endsWith('hcm x')) return 0;
  if (n.includes('plataforma')) return 1;
  if (/\bxt$/.test(n)) return 2;
  if (n.includes('integrador')) return 3;
  return 4;
}

function varrer(): Varredura {
  const raiz = raizRepositorios();
  const repos: RepoDescoberto[] = [];
  const pastasNo: PastaNo[] = [];

  const visitar = (dir: string, niveis: string[]): PastaNo => {
    const rel = niveis.join('/');
    const no: PastaNo = { rel, nome: niveis[niveis.length - 1], nivel: niveis.length, repos: 0, reposTotal: 0, filhos: [] };
    let entradas: import('node:fs').Dirent[] = [];
    try {
      entradas = readdirSync(dir, { withFileTypes: true });
    } catch {
      return no;
    }
    entradas.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    for (const d of entradas) {
      if (!d.isDirectory() || pastaIgnorada(d.name)) continue;
      const caminho = join(dir, d.name);
      try {
        if (lstatSync(caminho).isSymbolicLink()) continue;
      } catch {
        continue;
      }
      if (existsSync(join(caminho, '.git'))) {
        no.repos++;
        repos.push({
          repo: d.name,
          caminho,
          rel: `${rel}/${d.name}`,
          pasta: rel,
          produto: niveis[0],
          modulo: niveis.length > 1 ? niveis.slice(1).join(' > ') : null,
          niveis: [...niveis],
        });
      } else if (niveis.length < PROFUNDIDADE_MAX) {
        no.filhos.push(visitar(caminho, [...niveis, d.name]));
      }
    }
    no.reposTotal = no.repos + no.filhos.reduce((s, f) => s + f.reposTotal, 0);
    return no;
  };

  if (existsSync(raiz)) {
    let produtos: import('node:fs').Dirent[] = [];
    try {
      produtos = readdirSync(raiz, { withFileTypes: true });
    } catch {
      produtos = [];
    }
    for (const d of produtos) {
      if (!d.isDirectory() || pastaIgnorada(d.name)) continue;
      const caminho = join(raiz, d.name);
      // Um repo solto na raiz (sem produto) nao entra: a estrutura exige produto.
      if (existsSync(join(caminho, '.git'))) continue;
      pastasNo.push(visitar(caminho, [d.name]));
    }
  }
  pastasNo.sort((a, b) => prioridadeProduto(a.nome) - prioridadeProduto(b.nome) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const ordem = new Map(pastasNo.map((p, i) => [p.nome, i]));
  repos.sort((a, b) => (ordem.get(a.produto) ?? 99) - (ordem.get(b.produto) ?? 99) || a.rel.localeCompare(b.rel, 'pt-BR'));

  const pastas: PastaPlana[] = [];
  const achatar = (no: PastaNo, rotulos: string[]) => {
    const r = [...rotulos, no.nome];
    pastas.push({ rel: no.rel, nome: no.nome, nivel: no.nivel, repos: no.repos, reposTotal: no.reposTotal, rotulo: r.join(' > ') });
    for (const f of no.filhos) achatar(f, r);
  };
  for (const p of pastasNo) achatar(p, []);

  const porNome = new Map<string, string[]>();
  for (const r of repos) {
    const k = r.repo.toLowerCase();
    porNome.set(k, [...(porNome.get(k) ?? []), r.rel]);
  }
  const duplicados = [...porNome.entries()]
    .filter(([, c]) => c.length > 1)
    .map(([k, caminhos]) => ({ repo: repos.find((r) => r.repo.toLowerCase() === k)!.repo, caminhos }));

  return { repos, arvore: pastasNo, pastas, duplicados, geradoEm: new Date().toISOString() };
}

let cache: { em: number; raiz: string; v: Varredura } | null = null;

function obter(): Varredura {
  const raiz = raizRepositorios();
  if (cache && cache.raiz === raiz && Date.now() - cache.em < TTL_MS) return cache.v;
  const v = varrer();
  cache = { em: Date.now(), raiz, v };
  return v;
}

export function invalidarEstrutura(): void {
  cache = null;
}

export function descobrirRepos(): RepoDescoberto[] {
  return obter().repos;
}

/** Acha um repo pelo nome em qualquer profundidade (duplicado: o mais raso). */
export function localizarRepo(nome: string): RepoDescoberto | null {
  const k = nome.trim().toLowerCase();
  const achados = obter().repos.filter((r) => r.repo.toLowerCase() === k);
  if (!achados.length) return null;
  return achados.sort((a, b) => a.niveis.length - b.niveis.length)[0];
}

export function duplicados(): { repo: string; caminhos: string[] }[] {
  return obter().duplicados;
}

/** Repo que contem o caminho (absoluto ou relativo a Repositorios; aceita \ e /). */
export function repoDoCaminho(caminho: string): RepoDescoberto | null {
  const raiz = raizRepositorios().replace(/\\/g, '/').toLowerCase();
  const bruto = caminho.replace(/\\/g, '/').toLowerCase().replace(/^\/+/, '');
  const candidatos = [bruto];
  const i = bruto.indexOf(raiz.replace(/^\/+/, '') + '/');
  if (i >= 0) candidatos.push(bruto.slice(i + raiz.replace(/^\/+/, '').length + 1));
  const j = bruto.indexOf('repositorios/');
  if (j >= 0) candidatos.push(bruto.slice(j + 'repositorios/'.length));
  const repos = obter().repos;
  for (const p of candidatos) {
    let melhor: RepoDescoberto | null = null;
    for (const r of repos) {
      const rl = r.rel.toLowerCase();
      if ((p === rl || p.startsWith(rl + '/')) && (!melhor || rl.length > melhor.rel.length)) melhor = r;
    }
    if (melhor) return melhor;
  }
  return null;
}

export function arvoreEstrutura(): {
  raiz: string;
  geradoEm: string;
  totalRepos: number;
  arvore: PastaNo[];
  pastas: PastaPlana[];
  duplicados: { repo: string; caminhos: string[] }[];
} {
  const v = obter();
  return { raiz: 'Repositorios', geradoEm: v.geradoEm, totalRepos: v.repos.length, arvore: v.arvore, pastas: v.pastas, duplicados: v.duplicados };
}

/** Valida a pasta de destino de um clone (rel com "/"): precisa existir na arvore de estrutura. */
export function validarPastaDestino(rel: unknown): { ok: true; rel: string; abs: string } | { ok: false; erro: string } {
  if (typeof rel !== 'string' || !rel.trim()) return { ok: false, erro: 'pasta vazia' };
  const t = rel.trim();
  if (t.includes('\\')) return { ok: false, erro: 'use "/" para separar as pastas' };
  if (isAbsolute(t) || t.startsWith('/') || t.includes(':')) return { ok: false, erro: 'caminho absoluto nao e permitido' };
  const segs = t.split('/');
  if (segs.some((s) => !s)) return { ok: false, erro: 'caminho com segmento vazio' };
  for (const s of segs) {
    if (s === '.' || s === '..') return { ok: false, erro: 'caminho com "." ou ".." nao e permitido' };
    if (s.startsWith('.')) return { ok: false, erro: 'pasta oculta nao e permitida' };
    if (IGNORAR.has(s.toLowerCase())) return { ok: false, erro: `pasta "${s}" reservada` };
    if (!/^[\p{L}\p{N} ._()-]+$/u.test(s)) return { ok: false, erro: `caracteres invalidos em "${s}"` };
  }
  const no = obter().pastas.find((p) => p.rel === t);
  if (!no) return { ok: false, erro: `pasta "${t}" nao existe na estrutura` };
  const abs = resolve(raizRepositorios(), ...segs);
  const relCheck = relative(raizRepositorios(), abs);
  if (relCheck.startsWith('..') || isAbsolute(relCheck)) return { ok: false, erro: 'fora de Repositorios' };
  if (repoDoCaminho(abs)) return { ok: false, erro: 'a pasta esta dentro de um repositorio' };
  return { ok: true, rel: t, abs };
}

/**
 * Raiz do PRODUTO sugerida para um repo nao clonado: equipe mais especifica com clonados
 * (pelo produto da maioria) e, sem isso, palavras do nome casadas com pastas EXISTENTES.
 */
export function sugerirPastaPadrao(
  nome: string,
  equipesDoRepo: string[],
  tamanhoEquipe: Map<string, number>,
  produtosPorEquipe: Map<string, Map<string, number>>,
  reGenerica: RegExp,
): string {
  const candidatas = equipesDoRepo
    .filter((e) => !reGenerica.test(e) && produtosPorEquipe.has(e))
    .sort((a, b) => (tamanhoEquipe.get(a) ?? 1e9) - (tamanhoEquipe.get(b) ?? 1e9));
  for (const e of candidatas) {
    const g = [...produtosPorEquipe.get(e)!.entries()].sort((a, b) => b[1] - a[1])[0];
    if (g) return g[0];
  }
  const produtos = obter().arvore;
  const acha = (re: RegExp) => produtos.find((p) => re.test(semAcento(p.nome)))?.nome;
  const n = nome.toLowerCase();
  let achado: string | undefined;
  if (/payroll|folha/.test(n)) {
    const folha = obter().pastas.find((p) => /folha/.test(semAcento(p.nome)));
    achado = folha?.rel;
  }
  if (!achado && /integra|legacy|g5/.test(n)) achado = acha(/integrador/);
  if (!achado && /-xt-|-xt$|hcmxt/.test(n)) achado = acha(/xt$/);
  if (!achado && /seniorflow|bpm|platform|plataforma|-sx-|tecnologia/.test(n)) achado = acha(/plataforma/);
  if (achado) return achado;
  const maior = [...produtos].sort((a, b) => b.reposTotal - a.reposTotal)[0];
  return maior?.nome ?? '';
}

/** Hash curto de todos os caminhos de repo (muda quando um repo muda de pasta). */
export function assinaturaEstrutura(): string {
  const h = createHash('sha1');
  for (const r of obter().repos) h.update(r.rel + '\n');
  return h.digest('hex').slice(0, 12);
}
