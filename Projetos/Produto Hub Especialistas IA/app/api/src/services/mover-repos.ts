/**
 * Mover repositorios entre pastas da estrutura (botao "Mover para pasta" da aba Indice de codigo).
 *
 * Decisao A (ver .agents/tasks/mover-repos/plan.md): o proprio Hub move com `renameSync`, no MESMO
 * volume. Rename de pasta e atomico e instantaneo: ou move inteiro ou nao move nada.
 * REGRAS FIRMES: nunca copia+apaga, nunca remove repo, nunca mexe em ACL/tarefa/servico, nunca
 * indexa nem retoma a indexacao automatica. Auditoria append-only em data/movimentacoes.jsonl.
 * Sem IA, sem credito. Sem dependencia de indexacao.ts (o contexto vem por parametro).
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, renameSync, rmdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { analisesEmExecucao } from './concorrencia.js';
import { descobrirRepos, invalidarEstrutura, localizarRepo, raizRepositorios, validarPastaDestino } from './estrutura-repos.js';
import { log } from './log.js';

export interface ContextoMover {
  /** Caminhos (minusculos) do repo em indexacao agora e dos que estao na fila. */
  filaIndexacao: () => { atual?: string; fila: string[] };
  /** Repos (minusculos) com pedido de clone/pull ainda "solicitado". */
  pedidosPendentes: () => Set<string>;
  /** true quando a indexacao AUTOMATICA esta pausada (so leitura; o mover nunca liga/desliga a pausa). */
  indexacaoAutoPausada: () => boolean;
  /** Depois de mover: regerar catalogo compacto e lista de arquivos (nao pode lancar). */
  depois: () => void;
  quem: string;
}

export interface ResultadoMover {
  repo: string;
  status: 'ok' | 'erro' | 'ignorado';
  de?: string;
  para?: string;
  motivo?: string;
}

export interface RespostaMover {
  ok: boolean;
  destino?: string;
  movidos: number;
  erros: number;
  ignorados: number;
  resultados: ResultadoMover[];
  aviso: string;
  erro?: string;
}

const MAX_REPOS = 100;
const RE_NOME_REPO = /^[A-Za-z0-9._-]{2,100}$/;
const AVISO_PAUSADA = 'O indice destes repos so volta na reindexacao final (a indexacao automatica esta pausada).';
const AVISO_ATIVA =
  'ATENCAO: a indexacao automatica esta ATIVA. Os repos movidos ficam sem indice no caminho novo e podem ser enfileirados para indexar na proxima verificacao (a cada 15 min). Para deixar a reindexacao para o final, pause a indexacao automatica.';

function textoAviso(ctx: ContextoMover | undefined): string {
  try {
    return ctx && !ctx.indexacaoAutoPausada() ? AVISO_ATIVA : AVISO_PAUSADA;
  } catch {
    return AVISO_ATIVA; // sem conseguir ler a pausa, avisa por seguranca
  }
}
const RESERVADOS_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

let movendo = false;

function arquivoAuditoria(): string {
  return resolve(process.env.HUB_DATA_DIR || join(process.cwd(), 'data'), 'movimentacoes.jsonl');
}

/** Append-only. Devolve false se nao conseguiu gravar (o chamador avisa; nada e desfeito). */
function auditar(registro: Record<string, unknown>): boolean {
  try {
    const arq = arquivoAuditoria();
    mkdirSync(resolve(arq, '..'), { recursive: true });
    appendFileSync(arq, JSON.stringify({ ...registro, quando: new Date().toISOString() }) + '\n', 'utf-8');
    return true;
  } catch (e) {
    console.error('[mover-repos] falha ao gravar auditoria:', e);
    return false;
  }
}

function kiroCliVivo(): 'sim' | 'nao' | 'desconhecido' {
  try {
    const saida = execFileSync('tasklist', ['/FI', 'IMAGENAME eq kiro-cli.exe', '/NH'], { windowsHide: true, timeout: 10_000 }).toString();
    return /kiro-cli\.exe/i.test(saida) ? 'sim' : 'nao';
  } catch {
    return 'desconhecido';
  }
}

/**
 * Sonda: cria uma pasta vazia oculta em Repositorios, renomeia e remove (so essa pasta vazia, criada aqui).
 * Prova em tempo de execucao que o servico consegue renomear dentro de Repositorios.
 */
function sondaPermissao(): string | null {
  const raiz = raizRepositorios();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const a = join(raiz, `.hub-sonda-${id}`);
  const b = `${a}-b`;
  let atual = '';
  try {
    mkdirSync(a);
    atual = a;
    renameSync(a, b);
    atual = b;
    rmdirSync(b);
    atual = '';
    return null;
  } catch (e) {
    const code = (e as NodeJS.ErrnoException)?.code ?? 'erro';
    // Limpeza do que a propria sonda criou (diretorio vazio).
    try {
      if (atual) rmdirSync(atual);
    } catch {
      /* nada a fazer */
    }
    return `O servico do Hub nao tem permissao de renomear dentro de Repositorios (${code}). Nada foi movido.`;
  }
}

function limpar(s: string): string {
  return s.replace(/[\r\n]+/g, ' ').slice(0, 300);
}

export function moverRepos(repos: unknown, destino: unknown, ctx: ContextoMover): { http: number; corpo: RespostaMover } {
  const falha = (http: number, erro: string) => ({
    http,
    corpo: { ok: false, movidos: 0, erros: 0, ignorados: 0, resultados: [], aviso: textoAviso(ctx), erro },
  });

  if (movendo) return falha(409, 'Ja ha uma movimentacao em andamento.');
  movendo = true;
  try {
    if (!Array.isArray(repos) || !repos.length) return falha(400, 'Envie a lista de repositorios (1 a 100).');
    if (repos.length > MAX_REPOS) return falha(400, `Envie no maximo ${MAX_REPOS} repositorios por vez.`);
    const nomes: string[] = [];
    const vistos = new Set<string>();
    for (const bruto of repos) {
      const nome = typeof bruto === 'string' ? bruto.trim() : '';
      if (!RE_NOME_REPO.test(nome)) return falha(400, `Nome de repositorio invalido: "${limpar(String(bruto))}".`);
      const k = nome.toLowerCase();
      if (vistos.has(k)) continue;
      vistos.add(k);
      nomes.push(nome);
    }

    const dest = validarPastaDestino(destino);
    if (!dest.ok) return falha(400, `Destino invalido: ${dest.erro}.`);

    if (analisesEmExecucao() > 0) return falha(409, 'Ha analise em andamento (kiro-cli). Tente quando terminar.');
    const kiro = kiroCliVivo();
    if (kiro === 'sim') return falha(409, 'Ha analise em andamento (kiro-cli). Tente quando terminar.');
    if (kiro === 'desconhecido') return falha(409, 'Nao consegui verificar se ha analise em andamento (kiro-cli). Nada foi movido.');

    const msgSonda = sondaPermissao();
    if (msgSonda) {
      log({ caso: 'indexacao', status: 'movimento_recusado', resumo: msgSonda });
      return falha(500, msgSonda);
    }

    const fila = ctx.filaIndexacao();
    const naFila = new Set(fila.fila);
    const pendentes = ctx.pedidosPendentes();
    const resultados: ResultadoMover[] = [];
    let avisoAuditoria = '';

    for (const nome of nomes) {
      const r = localizarRepo(nome);
      if (!r) {
        resultados.push({ repo: nome, status: 'erro', motivo: 'nao esta clonado (nao encontrado na estrutura)' });
        continue;
      }
      if (!existsSync(join(r.caminho, '.git'))) {
        resultados.push({ repo: r.repo, status: 'erro', de: r.rel, motivo: 'pasta sem .git (nao e repositorio)' });
        continue;
      }
      if (r.pasta === dest.rel) {
        resultados.push({ repo: r.repo, status: 'ignorado', de: r.rel, motivo: 'ja esta nesta pasta' });
        continue;
      }
      const alvo = join(dest.abs, r.repo);
      if (alvo.toLowerCase().startsWith(r.caminho.toLowerCase() + sep)) {
        resultados.push({ repo: r.repo, status: 'erro', de: r.rel, motivo: 'o destino fica dentro do proprio repositorio' });
        continue;
      }
      if (existsSync(alvo)) {
        resultados.push({ repo: r.repo, status: 'erro', de: r.rel, motivo: 'ja existe uma pasta com este nome no destino' });
        continue;
      }
      const caminhoMin = r.caminho.toLowerCase();
      if (fila.atual === caminhoMin || naFila.has(caminhoMin)) {
        resultados.push({
          repo: r.repo,
          status: 'erro',
          de: r.rel,
          motivo: 'o repo esta sendo indexado ou esta na fila de indexacao; pare a fila (hub-admin -Acao parar-fila) e tente de novo',
        });
        continue;
      }
      if (pendentes.has(r.repo.toLowerCase()) || existsSync(join(r.caminho, '.git', 'index.lock'))) {
        resultados.push({ repo: r.repo, status: 'erro', de: r.rel, motivo: 'ha clone/pull ou git em uso neste repo' });
        continue;
      }
      try {
        renameSync(r.caminho, alvo);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException)?.code ?? '';
        const motivo = ['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(code)
          ? `Nao consegui mover: o repo esta em uso. Feche o editor/terminal/Explorer que esta usando ${r.repo} e tente de novo. Nada foi alterado.`
          : `falha ao mover (${code || 'erro desconhecido'}). Nada foi alterado.`;
        resultados.push({ repo: r.repo, status: 'erro', de: r.rel, motivo });
        continue;
      }
      const para = `${dest.rel}/${r.repo}`;
      resultados.push({ repo: r.repo, status: 'ok', de: r.rel, para });
      if (!auditar({ evento: 'repo_movido', repo: r.repo, de: r.rel, para, quem: ctx.quem })) {
        avisoAuditoria = ' Atencao: o repo foi movido, mas nao consegui gravar a auditoria (movimentacoes.jsonl).';
      }
      log({ caso: 'indexacao', status: 'repo_movido', repo: r.repo, de: r.rel, para, resumo: `Repo ${r.repo} movido de ${r.rel} para ${para}.` });
    }

    const movidos = resultados.filter((x) => x.status === 'ok').length;
    const erros = resultados.filter((x) => x.status === 'erro').length;
    const ignorados = resultados.filter((x) => x.status === 'ignorado').length;
    if (movidos > 0) {
      invalidarEstrutura();
      try {
        ctx.depois();
      } catch (e) {
        console.error('[mover-repos] pos-movimento falhou:', e);
      }
    }
    return {
      http: 200,
      corpo: { ok: erros === 0, destino: dest.rel, movidos, erros, ignorados, resultados, aviso: textoAviso(ctx) + avisoAuditoria },
    };
  } finally {
    movendo = false;
  }
}

export function nomePastaValido(nome: string): { ok: true; nome: string } | { ok: false; erro: string } {
  const n = nome.trim();
  if (!n) return { ok: false, erro: 'Informe o nome da pasta.' };
  if (n.length > 60) return { ok: false, erro: 'Nome muito longo (maximo 60 caracteres).' };
  if (n.includes('..') || /[\\/]/.test(n)) return { ok: false, erro: 'O nome nao pode ter "/", "\\" nem "..".' };
  if (/[<>:"|?*\u0000-\u001f]/.test(n)) return { ok: false, erro: 'O nome tem caracteres invalidos.' };
  if (n.startsWith('.')) return { ok: false, erro: 'O nome nao pode comecar com ".".' };
  if (/[. ]$/.test(n)) return { ok: false, erro: 'O nome nao pode terminar com "." ou espaco.' };
  if (RESERVADOS_WIN.test(n)) return { ok: false, erro: 'Nome reservado do Windows.' };
  if (['scripts', 'node_modules', 'logs'].includes(n.toLowerCase())) return { ok: false, erro: `Nome "${n}" reservado.` };
  if (!/^[\p{L}\p{N} ._()-]+$/u.test(n)) return { ok: false, erro: 'O nome tem caracteres invalidos.' };
  return { ok: true, nome: n };
}

/** Cria uma subpasta de estrutura dentro de uma pasta existente (nao cria produto na raiz). */
export function criarPasta(pai: unknown, nome: unknown, quem: string): { http: number; corpo: { ok: boolean; rel?: string; erro?: string } } {
  const p = validarPastaDestino(pai);
  if (!p.ok) return { http: 400, corpo: { ok: false, erro: `Pasta pai invalida: ${p.erro}.` } };
  const v = nomePastaValido(typeof nome === 'string' ? nome : '');
  if (!v.ok) return { http: 400, corpo: { ok: false, erro: v.erro } };
  const abs = join(p.abs, v.nome);
  const existe = existsSync(abs) || descobrirRepos().some((r) => r.pasta === p.rel && r.repo.toLowerCase() === v.nome.toLowerCase());
  if (existe) return { http: 409, corpo: { ok: false, erro: 'Ja existe uma pasta com este nome.' } };
  try {
    mkdirSync(abs);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException)?.code ?? 'erro';
    return { http: 500, corpo: { ok: false, erro: `Nao consegui criar a pasta (${code}).` } };
  }
  const rel = `${p.rel}/${v.nome}`;
  auditar({ evento: 'pasta_criada', rel, quem });
  log({ caso: 'indexacao', status: 'pasta_criada', rel, resumo: `Pasta de estrutura criada: ${rel}.` });
  invalidarEstrutura();
  return { http: 200, corpo: { ok: true, rel } };
}
