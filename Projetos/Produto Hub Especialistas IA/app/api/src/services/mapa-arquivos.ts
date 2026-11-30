/**
 * Mapa de ARQUIVOS de todos os repositorios (so nomes/caminhos, nunca conteudo).
 *
 * Por que existe (10/11, caso d11dc039): a busca textual no CONTEUDO de todos os repos
 * (~213 mil arquivos) passa de 120 s nesta VM (antivirus inspeciona cada arquivo lido),
 * entao as pistas eram cortadas antes de achar o campo. Listar NOMES nao abre arquivo
 * (~20 s) e, em codigo Java/TS, o nome da pasta/classe ja diz o assunto
 * (ex.: hcm-replication-internship-information-history/InternshipInformationHistoryUpdated.java).
 *
 * Como funciona:
 *  - ao subir, carrega o cache `data/lista-arquivos.txt` (instantaneo);
 *  - se nao ha cache ou ele tem mais de MAPA_ARQUIVOS_HORAS (3 h), roda `rg --files` em
 *    SEGUNDO PLANO e regrava a lista (nao bloqueia analise);
 *  - na analise, `reposPorTermo()` responde na hora em quais repos o identificador aparece.
 * Desligar: MAPA_ARQUIVOS=false.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { log } from './log.js';
import { assinaturaEstrutura, repoDoCaminho } from './estrutura-repos.js';

/** Extensoes de codigo/config uteis (o resto so incha a lista). */
const EXT = /\.(java|kt|ts|js|sql|xml|ya?ml|properties|sdl|pdl|edl|py|cs|go|html|json)$/i;
const RUIDO = /(^|\/)(node_modules|dist|target|build|\.git|\.angular|coverage)\//i;

let caminhos: string[] = []; // relativos a Repositorios, com "/"
let normalizados: string[] = []; // minusculo, so letras/numeros (casa camel, snake e kebab)
let gerando = false;

const horas = () => {
  const n = Number((process.env.MAPA_ARQUIVOS_HORAS || '').trim());
  return Number.isFinite(n) && n > 0 ? n : 3;
};
const ligado = () => (process.env.MAPA_ARQUIVOS || 'true').trim().toLowerCase() !== 'false';
const arquivoCache = () => resolve(process.cwd(), process.env.MAPA_ARQUIVOS_FILE || './data/lista-arquivos.txt');
const raiz = () =>
  resolve(process.env.FONTES_DIR || join(process.env.KIRO_CWD || 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos', 'Repositorios'));

export const normalizarTermo = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function carregar(linhas: string[]): void {
  caminhos = linhas.filter((l) => l && EXT.test(l) && !RUIDO.test(l));
  normalizados = caminhos.map(normalizarTermo);
}

function carregarCache(): boolean {
  const arq = arquivoCache();
  if (!existsSync(arq)) return false;
  try {
    carregar(readFileSync(arq, 'utf-8').split(/\r?\n/));
    return caminhos.length > 0;
  } catch {
    return false;
  }
}

const arquivoSig = () => arquivoCache().replace(/\.txt$/i, '') + '.sig';

/** A estrutura de repos mudou desde que a lista foi gerada? (assinatura = hash dos caminhos dos repos) */
function assinaturaMudou(): boolean {
  try {
    if (!existsSync(arquivoSig())) return true;
    return readFileSync(arquivoSig(), 'utf-8').trim() !== assinaturaEstrutura();
  } catch {
    return true;
  }
}

function cacheVelho(): boolean {
  try {
    return Date.now() - statSync(arquivoCache()).mtimeMs > horas() * 3_600_000;
  } catch {
    return true;
  }
}

/** Regera a lista com `rg --files` (respeita os .ignore). Segundo plano; nunca lanca. */
export function atualizarMapaArquivos(bin: string | undefined): Promise<void> {
  return new Promise((ok) => {
    const base = raiz();
    if (gerando || !bin || !existsSync(base)) return ok();
    gerando = true;
    const inicio = Date.now();
    const filho = spawn(bin, ['--files', '.'], { cwd: base, windowsHide: true });
    let saida = '';
    filho.stdout.on('data', (d) => {
      saida += d.toString('utf-8');
    });
    const fim = (erro?: string) => {
      gerando = false;
      if (erro) {
        log({ caso: 'mapa-arquivos', status: 'erro', erro: erro.slice(0, 160) });
        return ok();
      }
      const linhas = saida
        .split(/\r?\n/)
        .map((l) => l.replace(/^\.[\\/]/, '').replace(/\\/g, '/'))
        .filter(Boolean);
      // So substitui se veio algo plausivel (evita trocar a lista boa por uma vazia).
      if (linhas.length > 1000) {
        carregar(linhas);
        try {
          mkdirSync(dirname(arquivoCache()), { recursive: true });
          writeFileSync(arquivoCache(), caminhos.join('\n'), 'utf-8');
          writeFileSync(arquivoSig(), assinaturaEstrutura(), 'utf-8');
        } catch {
          // sem cache em disco: segue so com a memoria
        }
      }
      log({
        caso: 'mapa-arquivos',
        status: 'atualizado',
        arquivos: caminhos.length,
        ms: Date.now() - inicio,
      });
      ok();
    };
    // Limite generoso: e segundo plano; so evita processo eterno.
    const timer = setTimeout(() => filho.kill(), 10 * 60_000);
    filho.on('error', (e) => {
      clearTimeout(timer);
      fim(e.message);
    });
    filho.on('close', () => {
      clearTimeout(timer);
      fim();
    });
  });
}

/** Carrega o cache e agenda a atualizacao periodica (chamado no server.ts). */
export function iniciarMapaArquivos(bin: string | undefined): void {
  if (!ligado()) return;
  const temCache = carregarCache();
  log({ caso: 'mapa-arquivos', status: 'iniciado', arquivos: caminhos.length, cache: temCache ? 'sim' : 'nao' });
  // Sem cache, cache velho ou estrutura de pastas diferente da do cache (repo mudou de pasta):
  // gera ja (1 min apos subir, para nao disputar com a partida do servico). Enquanto isso o cache
  // antigo serve, filtrado pelos repos que existem hoje (ver reposPorTermo).
  if (!temCache || cacheVelho() || assinaturaMudou()) setTimeout(() => void atualizarMapaArquivos(bin), 60_000);
  setInterval(() => {
    if (cacheVelho() || assinaturaMudou()) void atualizarMapaArquivos(bin);
  }, Math.min(horas(), 1) * 3_600_000).unref();
}

export const mapaPronto = () => caminhos.length > 0;

export interface OcorrenciaRepo {
  repo: string; // caminho do repo relativo a Repositorios ("<produto>/[<modulo>/]<repo>")
  qtd: number;
  exemplo: string; // caminho relativo a Repositorios
}

/** Em quais repos o termo aparece no CAMINHO (pasta/arquivo). Ordenado por ocorrencias. */
export function reposPorTermo(termo: string): OcorrenciaRepo[] {
  const t = normalizarTermo(termo);
  if (t.length < 8 || !normalizados.length) return [];
  const porRepo = new Map<string, OcorrenciaRepo>();
  for (let i = 0; i < normalizados.length; i++) {
    if (!normalizados[i].includes(t)) continue;
    // Repo = maior prefixo do caminho que e um repo existente hoje (qualquer profundidade).
    // Entrada do cache de antes de uma mudanca de pasta (repo que nao existe mais ali) e descartada.
    const dono = repoDoCaminho(caminhos[i]);
    if (!dono || caminhos[i].length <= dono.rel.length) continue;
    const repo = dono.rel;
    const atual = porRepo.get(repo);
    if (atual) atual.qtd++;
    else porRepo.set(repo, { repo, qtd: 1, exemplo: caminhos[i] });
  }
  return [...porRepo.values()].sort((a, b) => b.qtd - a.qtd);
}
