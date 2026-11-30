/**
 * Lacuna de codigo: o agente achou o repositorio-base mas NAO a regra/servico buscado.
 *
 * Deteccao 100% por regra (SEM IA, custo zero), rodada DEPOIS que a resposta ja esta pronta:
 *   1. sinal forte: linha "LACUNA_CODIGO: <faltou> | analisado: <repos> | candidato: <repo>" que o
 *      prompt (guardrails.ts) manda o agente escrever no fim;
 *   2. fallback por padrao de frase (o modelo as vezes esquece a linha): frase de lacuna + termo de
 *      codigo na MESMA linha, ou item de codigo na secao "Lacunas e pontos nao confirmados".
 *   Resposta com REPO_NAO_ENCONTRADO NAO e lacuna (ja e tratada como pedido de repo).
 *
 * Persistencia (append-only, nunca apaga): logs/lacunas.jsonl com os eventos `lacuna_codigo` e
 * `lacuna_tratada`. Nunca grava caminho local nem segredo (trecho e saneado).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { mascararCredenciais } from '../domain/tarefa.js';
import { CAMINHOS_LOG } from './log.js';

export interface Lacuna {
  origem: 'marca' | 'padrao';
  trecho: string;
  analisado: string[];
  candidatos: string[];
  candidatosFaltando: string[];
}

/** Consulta ao catalogo do GitHub e ao disco da VM (injetada: o teste usa um catalogo falso). */
export interface CatalogoLacunas {
  /** Nome real no GitHub (resolve variacoes pt/en, com/sem hcm-), ou null. */
  existeNoGithub(nome: string): string | null;
  /** Repo clonado na VM E com indice. */
  prontoNaVm(nomeReal: string): boolean;
}

export interface ContextoLacuna {
  agenteId: string;
  agenteKiro?: string;
}

export interface ItemLacuna {
  id: string;
  caso: string;
  quando: string;
  agente: string;
  origem: string;
  analisado: string[];
  candidatos: string[];
  candidatosFaltando: string[];
  trecho: string;
  situacao: 'regra_nao_localizada' | 'aguardando_repo_candidato';
  situacaoTexto: string;
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

/** Minusculas, sem acento, espacos colapsados. */
export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const RE_LINHA_MARCA = /^[\s>*_`-]*LACUNA_CODIGO:\s*(.+?)\s*\|\s*analisado:\s*(.*?)\s*\|\s*candidato:\s*(.*?)[\s*_`]*$/i;
const RE_LINHA_QUALQUER_MARCA = /^[\s>*_`-]*LACUNA_CODIGO:.*$/i;

/** Linha padronizada do agente (a ultima ocorrencia vence). */
export function extrairMarcaLacuna(texto: string): { faltou: string; analisado: string[]; candidato: string } | null {
  if (typeof texto !== 'string') return null;
  let achada: { faltou: string; analisado: string[]; candidato: string } | null = null;
  for (const linha of texto.split(/\r?\n/)) {
    const m = RE_LINHA_MARCA.exec(linha);
    if (!m) continue;
    achada = { faltou: m[1].trim(), analisado: nomesRepo(m[2]).slice(0, 5), candidato: m[3].trim() };
  }
  return achada;
}

/** Remove so a(s) linha(s) LACUNA_CODIGO e as linhas em branco que sobrarem. Idempotente. */
export function removerLinhaLacuna(texto: string): string {
  if (typeof texto !== 'string') return texto;
  const linhas = texto.split(/\r?\n/);
  if (!linhas.some((l) => RE_LINHA_QUALQUER_MARCA.test(l))) return texto;
  return linhas
    .filter((l) => !RE_LINHA_QUALQUER_MARCA.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

/** Nomes de repositorio ("snr-...") em um texto, sem repetir e sem hifen no fim. */
function nomesRepo(texto: string): string[] {
  const vistos = new Set<string>();
  for (const m of texto.toLowerCase().matchAll(/snr-[a-z0-9][a-z0-9-]*/g)) vistos.add(m[0].replace(/-+$/, ''));
  return [...vistos];
}

/** Uma linha, sem markdown/links/caminho local/segredo, ate 220 caracteres. */
function sanearTrecho(s: string): string {
  const limpo = mascararCredenciais(
    s
      .replace(/\[([^\]]*)\]\((?:vscode|file):[^)]*\)/gi, '$1') // link local vira so o texto
      .replace(/\b(?:vscode|file):\/\/\S+/gi, '')
      .replace(/[A-Za-z]:[\\/][^\s)\]'"`]*/g, '') // C:\Users\... ou C:/...
      .replace(/\\\\[^\s)\]'"`]+/g, '') // UNC
      .replace(/\*\*|__|`/g, '')
      .replace(/^[\s>*•\-\d.)]+/, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return limpo.length > 220 ? `${limpo.slice(0, 219).trimEnd()}…` : limpo;
}

// ---------------------------------------------------------------------------
// Deteccao
// ---------------------------------------------------------------------------

const TERMO_CODIGO = /\b(codigo|fonte|fontes|repositorio|repositorios|regra|servico|classe|metodo|implementacao|calculo)\b/;
const TERMO_CODIGO_FORTE = /\b(codigo|repositorio|repositorios|classe|metodo|implementacao|calculo)\b|snr-/;
const TERMO_DOC = /\b(documentacao|kcs|suporte|web_fetch|portal)\b/;

const FRASES_LACUNA: RegExp[] = [
  /nao foi possivel (localizar|encontrar|confirmar|identificar)/,
  /nao (localizad|encontrad|confirmad)[oa]s? (nos|nas|no|na) (fontes|codigo|repositorio)/,
  /nao (esta|estao|existe|existem|vive|vivem) (nesse|neste|no|nos|em) (esse |este )?(repositorio|workspace)/,
  /fora d[oa] (workspace|escopo mapeado|escopo dos repos|catalogo)/,
  /servico (ausente|nao clonado)/,
  /(regra|logica|calculo|implementacao).{0,80}nao (foi |esta )?(localizad|encontrad|confirmad)/,
];

/** "Nao confirmado: nenhum" e similares nao sao lacuna. */
const NEGACAO_DE_LACUNA = /nao confirmad[oa]s?\W{0,3}(nenhum|nada|n\/a)|^\W*(nenhum[ao]?|n\/a|nao ha|sem lacunas?)\b/;

/** A linha trata de CODIGO (e nao so de documentacao/KCS)? */
function falaDeCodigo(norm: string): boolean {
  return TERMO_DOC.test(norm) ? TERMO_CODIGO_FORTE.test(norm) : TERMO_CODIGO.test(norm);
}

/** Agentes cujo texto pode ter lacuna de codigo. Os de documentacao/KCS so se citarem repositorio. */
function escopoPermite(ctx: ContextoLacuna, texto: string): boolean {
  if (ctx.agenteId === 'criador-tarefas') return false;
  if (ctx.agenteId === 'investigador-logs') return ctx.agenteKiro !== 'investigador-logs-extracao';
  if (['consulta-codigo', 'codigo-x-documentacao', 'curadoria'].includes(ctx.agenteId)) return true;
  return nomesRepo(texto).length > 0; // consulta-documentacao / consulta-kcs / outros
}

/** Primeira frase de lacuna sobre codigo (por linha) ou item de codigo da secao "Lacunas". */
function acharTrechoPorPadrao(texto: string): string | null {
  const linhas = texto.split(/\r?\n/);
  // 1) frase de lacuna + termo de codigo na mesma linha/paragrafo
  for (const linha of linhas) {
    const n = normalizar(linha);
    if (!n || NEGACAO_DE_LACUNA.test(n)) continue;
    if (FRASES_LACUNA.some((re) => re.test(n)) && falaDeCodigo(n)) return linha;
  }
  // 2) secao "Lacunas ..." com ao menos um item que fale de codigo
  let naSecao = false;
  for (const linha of linhas) {
    const n = normalizar(linha);
    if (/^#{1,6}\s/.test(linha.trim()) || /^\*\*[^*]+\*\*\s*:?\s*$/.test(linha.trim())) {
      naSecao = /\blacunas?\b/.test(n);
      continue;
    }
    if (!naSecao || !n) continue;
    if (NEGACAO_DE_LACUNA.test(n) || /^\W*-+\W*$/.test(n)) continue;
    if (falaDeCodigo(n)) return linha;
  }
  return null;
}

export function detectarLacunaCodigo(texto: unknown, ctx: ContextoLacuna, catalogo: CatalogoLacunas): Lacuna | null {
  if (typeof texto !== 'string' || !texto.trim()) return null;
  if (!escopoPermite(ctx, texto)) return null;
  // Ja e um pedido de repositorio: tratado como hoje, sem duplicar.
  if (/REPO_NAO_ENCONTRADO:/i.test(texto)) return null;

  const marca = extrairMarcaLacuna(texto);
  let origem: Lacuna['origem'];
  let trecho: string;
  if (marca) {
    const faltou = normalizar(marca.faltou);
    if (!faltou || /^(nenhum[ao]?|nada|n\/a|-+)$/.test(faltou)) return null;
    origem = 'marca';
    trecho = marca.faltou;
  } else {
    const achado = acharTrechoPorPadrao(texto);
    if (!achado) return null;
    origem = 'padrao';
    trecho = achado;
  }

  // Repos analisados: da marca ou de "Repositorio(s) analisado(s): ...".
  let analisado = marca?.analisado ?? [];
  if (!analisado.length) {
    const m = /reposit[oó]rios?\s+analisad[oa]s?\s*:?\s*([^\n]+)/i.exec(texto);
    if (m) analisado = nomesRepo(m[1]).slice(0, 5);
  }

  // Candidatos: repos citados no texto (e o da marca) que existem no GitHub, fora os analisados.
  const analisadoSet = new Set(analisado);
  const brutos = new Set<string>();
  if (marca && marca.candidato && !/^desconhecid/i.test(normalizar(marca.candidato))) {
    for (const n of nomesRepo(marca.candidato)) brutos.add(n);
    const solto = marca.candidato.replace(/[`*]/g, '').trim();
    if (/^[A-Za-z0-9._-]{3,100}$/.test(solto)) brutos.add(solto.toLowerCase());
  }
  for (const n of nomesRepo(texto)) brutos.add(n);
  const candidatos: string[] = [];
  for (const nome of brutos) {
    if (analisadoSet.has(nome)) continue;
    const real = catalogo.existeNoGithub(nome);
    if (!real || analisadoSet.has(real.toLowerCase()) || candidatos.includes(real)) continue;
    candidatos.push(real);
    if (candidatos.length >= 8) break;
  }
  const candidatosFaltando = candidatos.filter((c) => !catalogo.prontoNaVm(c));

  return { origem, trecho: sanearTrecho(trecho), analisado, candidatos, candidatosFaltando };
}

// ---------------------------------------------------------------------------
// Persistencia append-only
// ---------------------------------------------------------------------------

export const ARQ_LACUNAS = () => join(CAMINHOS_LOG.dirLogs, 'lacunas.jsonl');

interface EventoLacuna {
  tipo: 'lacuna_codigo' | 'lacuna_tratada';
  id: string;
  ts: string;
  agente?: string;
  origem?: string;
  analisado?: string[];
  candidatos?: string[];
  candidatosFaltando?: string[];
  trecho?: string;
  motivo?: string;
}

function anexar(ev: EventoLacuna): void {
  mkdirSync(CAMINHOS_LOG.dirLogs, { recursive: true });
  appendFileSync(ARQ_LACUNAS(), JSON.stringify(ev) + '\n', 'utf-8');
}

let cache: { mtime: number; size: number; eventos: EventoLacuna[] } | null = null;

function lerEventos(): EventoLacuna[] {
  const arq = ARQ_LACUNAS();
  if (!existsSync(arq)) return [];
  const st = statSync(arq);
  if (cache && cache.mtime === st.mtimeMs && cache.size === st.size) return cache.eventos;
  const eventos: EventoLacuna[] = [];
  for (const l of readFileSync(arq, 'utf-8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!l) continue;
    try {
      const e = JSON.parse(l) as EventoLacuna;
      if (e && (e.tipo === 'lacuna_codigo' || e.tipo === 'lacuna_tratada') && typeof e.id === 'string') eventos.push(e);
    } catch {
      /* linha ilegivel: ignora */
    }
  }
  cache = { mtime: st.mtimeMs, size: st.size, eventos };
  return eventos;
}

export function gravarLacuna(caseId: string, agenteId: string, l: Lacuna): void {
  anexar({
    tipo: 'lacuna_codigo',
    id: caseId,
    ts: new Date().toISOString(),
    agente: agenteId,
    origem: l.origem,
    analisado: l.analisado,
    candidatos: l.candidatos,
    candidatosFaltando: l.candidatosFaltando,
    trecho: l.trecho,
  });
}

/**
 * Marca a lacuna como tratada (append-only, idempotente).
 * Devolve 'inexistente' (id sem lacuna), 'ja' (ja estava tratada, nada gravado) ou o motivo saneado
 * (string, possivelmente vazia) quando gravou agora.
 */
export function gravarLacunaTratada(id: string, motivo?: string): 'inexistente' | 'ja' | { motivo: string } {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return 'inexistente';
  if (!lerEventos().some((e) => e.tipo === 'lacuna_codigo' && e.id === id)) return 'inexistente';
  if (lerEventos().some((e) => e.tipo === 'lacuna_tratada' && e.id === id)) return 'ja';
  const limpo = sanearTrecho(motivo ?? '').slice(0, 200);
  anexar({ tipo: 'lacuna_tratada', id, ts: new Date().toISOString(), motivo: limpo });
  return { motivo: limpo };
}

/**
 * Lacunas pendentes (mais recentes primeiro, ate `limite`). Some quando foi marcada como tratada ou
 * quando havia candidato faltando na VM e agora TODOS os faltantes ja estao clonados e indexados.
 */
export function listarLacunasPendentes(catalogo: Pick<CatalogoLacunas, 'prontoNaVm'>, limite = 100): ItemLacuna[] {
  const eventos = lerEventos();
  const tratadas = new Set(eventos.filter((e) => e.tipo === 'lacuna_tratada').map((e) => e.id));
  const saida: ItemLacuna[] = [];
  const vistos = new Set<string>();
  for (const e of [...eventos].reverse()) {
    if (e.tipo !== 'lacuna_codigo' || vistos.has(e.id)) continue;
    vistos.add(e.id);
    if (tratadas.has(e.id)) continue;
    const faltavam = e.candidatosFaltando ?? [];
    const aindaFaltam = faltavam.filter((c) => !catalogo.prontoNaVm(c));
    if (faltavam.length && !aindaFaltam.length) continue; // auto-resolvida: o Evan pode reanalisar
    saida.push({
      id: e.id,
      caso: e.id,
      quando: e.ts,
      agente: e.agente ?? '',
      origem: e.origem ?? '',
      analisado: e.analisado ?? [],
      candidatos: e.candidatos ?? [],
      candidatosFaltando: aindaFaltam,
      trecho: e.trecho ?? '',
      situacao: aindaFaltam.length ? 'aguardando_repo_candidato' : 'regra_nao_localizada',
      situacaoTexto: aindaFaltam.length
        ? `Aguardando clonar e indexar: ${aindaFaltam.join(', ')}`
        : 'O agente achou o repositório-base mas não a regra',
    });
    if (saida.length >= limite) break;
  }
  return saida;
}
