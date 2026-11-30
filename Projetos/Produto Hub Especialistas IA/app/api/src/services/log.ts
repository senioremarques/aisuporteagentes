import { appendFileSync, mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Aceita apenas caseId seguro para uso como nome de arquivo. */
function caseIdSeguro(v: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(v);
}

/**
 * Log do fluxo de analise: escreve no console E persiste em arquivo, para
 * permitir consulta posterior por caseId, data e hora.
 *
 * Arquivos (em app/api/logs/):
 *   - eventos.log        -> log geral legivel (uma linha por evento)
 *   - casos/<caseId>.jsonl -> eventos daquele caso especifico (JSON Lines)
 *
 * Formato da linha legivel:
 *   [2026-09-24 15:44:32] caso=ba0505dd status=recebido adaptador=kirocli
 *
 * Nao registra conteudo de ticket nem a API key.
 */

const DIR_LOGS = resolve(process.cwd(), process.env.LOG_DIR || './logs');
const DIR_CASOS = join(DIR_LOGS, 'casos');
const ARQ_GERAL = join(DIR_LOGS, 'eventos.log');

/** Caminhos de log expostos para o monitor de execucoes. */
export const CAMINHOS_LOG = { dirLogs: DIR_LOGS, dirCasos: DIR_CASOS, arqGeral: ARQ_GERAL };

function garantirDirs(): void {
  try {
    mkdirSync(DIR_CASOS, { recursive: true });
  } catch {
    // ignora
  }
}

function timestamp(): { data: string; hora: string; iso: string } {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const data = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const hora = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  return { data, hora, iso: d.toISOString() };
}

export interface LogCampos {
  caso: string;
  status: string;
  [extra: string]: string | number | undefined;
}

/** Emite um evento de log: console + arquivo geral + arquivo do caso. */
export function log(campos: LogCampos): void {
  const { data, hora, iso } = timestamp();

  const partes = Object.entries(campos)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${v}`)
    .join(' ');
  const linha = `[${data} ${hora}] ${partes}`;

  // eslint-disable-next-line no-console
  console.log(linha);

  garantirDirs();
  try {
    appendFileSync(ARQ_GERAL, linha + '\n', 'utf-8');
    const registro = { ts: iso, data, hora, ...campos };
    // Defesa em profundidade: so grava arquivo-do-caso se o id for seguro.
    if (caseIdSeguro(campos.caso)) {
      appendFileSync(join(DIR_CASOS, `${campos.caso}.jsonl`), JSON.stringify(registro) + '\n', 'utf-8');
    }
  } catch {
    // se falhar a escrita em disco, o console ja registrou
  }
}

/** Le todos os eventos de um caso (para o endpoint de consulta). */
export function lerLogDoCaso(caseId: string): { encontrado: boolean; eventos: any[] } {
  if (!caseIdSeguro(caseId)) return { encontrado: false, eventos: [] };
  const arq = join(DIR_CASOS, `${caseId}.jsonl`);
  if (!existsSync(arq)) return { encontrado: false, eventos: [] };
  const linhas = readFileSync(arq, 'utf-8').split(/\r?\n/).filter(Boolean);
  const eventos = linhas
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  return { encontrado: true, eventos };
}

/** Lista os IDs de todos os casos que possuem log. */
export function listarCasos(): string[] {
  try {
    return readdirSync(DIR_CASOS)
      .filter((f) => f.endsWith('.jsonl'))
      .map((f) => f.replace(/\.jsonl$/, ''));
  } catch {
    return [];
  }
}
