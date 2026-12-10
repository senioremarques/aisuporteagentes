/**
 * Repositorios-alvo resolvidos pelo HUB (sem IA, sem custo) antes de chamar o agente.
 *
 * Por que existe (caso 65f8fad2, 10/11): o agente gastava a 1a rodada lendo o
 * catalogo-compacto.md + escopo-produtos.md (~33 mil caracteres). Esse texto ia junto em
 * TODAS as rodadas seguintes (pedido final de 141 mil caracteres) e o modelo nao terminava
 * de escrever a resposta dentro dos 180 s. Aqui o Hub:
 *   1. le o catalogo compacto (nomes dos repos por grupo, marca [I]);
 *   2. cruza os termos do caso com os nomes dos repos (ex.: "hcm_contract-database" ->
 *      snr-hcm-contract-database-backend; "employeejourney" -> snr-hcm-employee-journey);
 *   3. se o tema casar com uma secao do escopo-produtos.md, poe os repos dela primeiro e
 *      anexa SO o trecho dessa secao;
 *   4. devolve uma secao curta (ate 5 repos, com o project= exato) para o prompt.
 * Sem achado: devolve vazio e o agente segue a regra antiga (ler o catalogo).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nomeProjeto } from './estrutura-repos.js';

const MAX_REPOS = 5;
const MAX_TRECHO_ESCOPO = 3500;

/** Partes de nome que nao identificam assunto. */
const GENERICOS = new Set([
  'snr', 'hcm', 'backend', 'frontend', 'general', 'processor', 'commons', 'common', 'shared',
  'test', 'tests', 'api', 'lib', 'config', 'dpsi', 'notas', 'docs', 'components', 'ui', 'e2e',
  'senior', 'x', 'data', 'database', 'legacy', 'replication', 'extractor', 'frontend-components',
]);

interface Repo {
  grupo: string; // pasta real (rel a Repositorios, com "/"): titulo "## ..." do catalogo
  nome: string;
  indexado: boolean;
}

export interface ResultadoReposAlvo {
  secao: string;
  repos: string[];
  escopo?: string;
}

const base = () => (process.env.KIRO_CWD || 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos').replace(/\\/g, '/');

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Palavras do texto, quebrando camelCase/snake/kebab ("getEmployee" -> get employee). */
function palavras(texto: string): Set<string> {
  const t = semAcento(texto.replace(/([a-z])([A-Z])/g, '$1 $2'));
  return new Set(t.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
}

function lerCatalogo(): Repo[] {
  const arq = join(base(), 'Produto Hub Especialistas IA/Agentes/catalogo-compacto.md');
  if (!existsSync(arq)) return [];
  const repos: Repo[] = [];
  let grupo = '';
  for (const linha of readFileSync(arq, 'utf-8').split(/\r?\n/)) {
    const g = linha.match(/^## (.+?) \(\d+\)\s*$/);
    if (g) {
      grupo = g[1];
      continue;
    }
    if (!grupo || !linha.trim()) continue;
    for (const item of linha.split(',')) {
      const m = item.trim().match(/^(snr-[\w.-]+?)(\[I\])?$/);
      if (m) repos.push({ grupo, nome: m[1], indexado: !!m[2] });
    }
  }
  return repos;
}

/** Secoes do escopo cujos sinonimos aparecem no caso: devolve repos citados e o trecho. */
function escopoDoCaso(texto: string): { repos: string[]; trecho: string } | undefined {
  const arq = join(base(), 'Produto Hub Especialistas IA/Agentes/escopo-produtos.md');
  if (!existsSync(arq)) return undefined;
  const caso = semAcento(texto).replace(/\s+/g, ' ');
  for (const secao of readFileSync(arq, 'utf-8').split(/^## /m).slice(1)) {
    const sin = secao.match(/Sinonimos[^:]*:([\s\S]*?)\n\s*\n/i)?.[1];
    if (!sin) continue;
    const termos = sin
      .split(/[,.\n]/)
      .map((s) => semAcento(s).replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 5);
    if (!termos.some((s) => caso.includes(s))) continue;
    const repos = [...new Set([...secao.matchAll(/`(snr-[\w.-]+)`/g)].map((m) => m[1]))];
    return { repos, trecho: `## ${secao.trim()}`.slice(0, MAX_TRECHO_ESCOPO) };
  }
  return undefined;
}

/** Pontuacao do repo para o caso: 10 = nome composto citado; 1 por palavra relevante. */
function pontuar(repo: Repo, junto: string, ws: Set<string>): number {
  const partes = repo.nome.replace(/^snr-/, '').split('-');
  const relevantes = partes.filter((p) => !GENERICOS.has(p) && p.length >= 4);
  if (!relevantes.length) return 0;
  // Nome composto citado no caso (com qualquer separador): "contract-database", "employeejourney".
  const sufixo = partes.filter((p) => p !== 'hcm' && p !== 'backend' && p !== 'frontend');
  const composto = sufixo.join('');
  if (sufixo.length >= 2 && composto.length >= 10 && junto.includes(composto)) return 10;
  const casadas = relevantes.filter((p) => ws.has(p)).length;
  // Exige todas as palavras relevantes (evita "contract" casar 30 repos de contrato).
  return casadas === relevantes.length && casadas >= 2 ? casadas : 0;
}

/**
 * forcar: repos ja conhecidos com certeza (ex.: etapa 2 do investigador, servico do log ->
 * repo pelo mapa-servicos.md). Entram PRIMEIRO; os que nao estao clonados viram aviso.
 */
export function montarReposAlvo(textoCaso: string, forcar: string[] = []): ResultadoReposAlvo {
  const vazio: ResultadoReposAlvo = { secao: '', repos: [] };
  if ((process.env.REPOS_ALVO_HABILITADO || 'true').trim().toLowerCase() === 'false') return vazio;
  const catalogo = lerCatalogo();
  if (!catalogo.length || (!textoCaso.trim() && !forcar.length)) return vazio;

  // URLs de login/plataforma (api.senior.com.br/platform/authentication/...) nao indicam o
  // assunto do caso: faziam casar repos de autenticacao (caso d11dc039).
  const semUrl = textoCaso.replace(/\b(?:https?:\/\/|www\.)\S+|\b[\w-]+\.senior\.com\.br\S*/gi, ' ');
  const junto = semAcento(semUrl).replace(/[^a-z0-9]/g, '');
  const ws = palavras(semUrl);
  const escopo = escopoDoCaso(textoCaso);

  const porNome = new Map(catalogo.map((r) => [r.nome, r]));
  const escolhidos: Repo[] = [];
  const naoClonados: string[] = [];
  for (const n of forcar) {
    const r = porNome.get(n);
    if (r && !escolhidos.includes(r)) escolhidos.push(r);
    else if (!r && !naoClonados.includes(n)) naoClonados.push(n);
  }
  for (const n of escopo?.repos ?? []) {
    const r = porNome.get(n);
    if (r && !escolhidos.includes(r)) escolhidos.push(r);
    if (escolhidos.length >= 3) break;
  }
  const pontuados = catalogo
    .map((r) => ({ r, p: pontuar(r, junto, ws) }))
    .filter((x) => x.p > 0 && !escolhidos.includes(x.r))
    .sort((a, b) => b.p - a.p || a.r.nome.length - b.r.nome.length);
  for (const { r } of pontuados) {
    if (escolhidos.length >= MAX_REPOS) break;
    escolhidos.push(r);
  }
  // Grupo citado pelo nome ("Integrador HCM"): lista so os repos dele (grupos pequenos).
  const casoNorm = semAcento(textoCaso).replace(/\s+/g, ' ');
  // Pasta citada pelo nome (ultimo segmento da pasta, ex.: "Folha X", "Integrador HCM"); so pastas pequenas.
  const gruposCitados = [...new Set(catalogo.map((r) => r.grupo))].filter((g) => {
    const qtd = catalogo.filter((r) => r.grupo === g).length;
    const ultimo = semAcento(g.split('/').pop() ?? g);
    return qtd <= 60 && ultimo.length >= 6 && casoNorm.includes(ultimo);
  });
  if (!escolhidos.length && !escopo && !gruposCitados.length && !naoClonados.length) return vazio;

  const raiz = `${base()}/Repositorios`;
  // Mesma formula do indice (nomeProjeto) sobre o caminho REAL: raiz/<pasta>/<repo>.
  const project = (r: Repo) => nomeProjeto(`${raiz}/${r.grupo}/${r.nome}`);
  const linhas = escolhidos.map(
    (r) => `- ${r.grupo} - ${r.nome}${r.indexado ? ' [I]' : ' (sem indice: use fs_list)'}\n  project=${project(r)}`,
  );
  const secao = [
    '',
    '### REPOSITORIOS-ALVO (PONTO DE PARTIDA resolvido pelo Hub a partir dos termos do caso)',
    'Comece por estes repos (project= exato abaixo). NAO sao limite: se as "PISTAS DO CODIGO"',
    'mostrarem o termo em OUTRO repo, va nele tambem (as pistas sao busca textual real nos fontes).',
    'Nunca escreva "fora do escopo dos repos-alvo". NAO leia catalogo-compacto.md, catalogo-projetos.md,',
    'mapa-servicos.md nem escopo-produtos.md: o essencial ja esta aqui e nas pistas.',
    ...linhas,
    ...naoClonados.map(
      (n) => `- ${n} (NAO CLONADO no workspace: o codigo deste servico nao esta aqui; escreva no fim "REPO_NAO_ENCONTRADO: ${n}")`,
    ),
    // nomeProjeto() tira o "-" final do prefixo: sem o "-" explicito o modelo montava
    // "...Painel-de-gestaosnr-hcm-backend" (project inexistente; 15-56 s por busca, casos
    // 24064047, 7cae72cd, 2b86af63). Por isso o separador e um exemplo pronto.
    ...gruposCitados.map((g) => {
      const doGrupo = catalogo.filter((r) => r.grupo === g);
      const ex = doGrupo[0] ? `, ex.: project=${project(doGrupo[0])}` : '';
      return (
        `- Pasta citada no caso "${g}" (project=${project({ grupo: g, nome: '', indexado: true })}-<repo>${ex}): ` +
        doGrupo.map((r) => r.nome).join(', ')
      );
    }),
    ...(escopo ? ['', 'Trecho do escopo do produto (ja lido pelo Hub):', escopo.trecho] : []),
  ].join('\n');
  return { secao, repos: escolhidos.map((r) => r.nome), escopo: escopo ? 'sim' : undefined };
}
