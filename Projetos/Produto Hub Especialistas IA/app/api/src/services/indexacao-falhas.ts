/**
 * Contador de falhas da indexacao por repositorio (circuit breaker da verificacao automatica).
 * Sem IA. Arquivo: data/indexacao-falhas.json ({ [repo]: { falhas, ultima, motivo } }).
 * Escrita atomica (temporario + rename); qualquer erro de I/O e engolido (nunca derruba a indexacao).
 * So a verificacao AUTOMATICA respeita a suspensao; pedidos manuais continuam enfileirando.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface FalhaRepo {
  falhas: number;
  ultima: string;
  motivo: string;
}

/** Caminho do arquivo (lido na hora de usar; injetavel para teste). */
export const ARQ_FALHAS = () =>
  resolve(process.cwd(), process.env.INDEXACAO_FALHAS_FILE || './data/indexacao-falhas.json');

/** Maximo de falhas seguidas antes de suspender o reenfileiramento automatico (0 desliga). */
export function maxFalhasAuto(): number {
  const n = Number(process.env.CBM_MAX_FALHAS_AUTO ?? 2);
  return Number.isFinite(n) && n >= 0 ? n : 2;
}

function ler(arquivo: string): Record<string, FalhaRepo> {
  try {
    if (!existsSync(arquivo)) return {};
    const dados = JSON.parse(readFileSync(arquivo, 'utf-8'));
    return dados && typeof dados === 'object' && !Array.isArray(dados) ? dados : {};
  } catch {
    return {}; // arquivo corrompido = recomeca vazio
  }
}

function gravar(arquivo: string, dados: Record<string, FalhaRepo>): void {
  try {
    mkdirSync(dirname(arquivo), { recursive: true });
    const tmp = `${arquivo}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(dados, null, 2), 'utf-8');
    renameSync(tmp, arquivo);
  } catch {
    /* so consulta; nunca derruba a indexacao */
  }
}

export function registrarFalha(repo: string, motivo: string, arquivo = ARQ_FALHAS()): void {
  try {
    const dados = ler(arquivo);
    const k = repo.toLowerCase();
    dados[k] = { falhas: (dados[k]?.falhas ?? 0) + 1, ultima: new Date().toISOString(), motivo: String(motivo).slice(0, 300) };
    gravar(arquivo, dados);
  } catch {
    /* ignora */
  }
}

export function registrarSucesso(repo: string, arquivo = ARQ_FALHAS()): void {
  try {
    const dados = ler(arquivo);
    const k = repo.toLowerCase();
    if (!(k in dados)) return;
    delete dados[k];
    gravar(arquivo, dados);
  } catch {
    /* ignora */
  }
}

export function deveReenfileirarAuto(repo: string, max = maxFalhasAuto(), arquivo = ARQ_FALHAS()): boolean {
  if (!max || max <= 0) return true;
  return (ler(arquivo)[repo.toLowerCase()]?.falhas ?? 0) < max;
}

export function listarSuspensos(max = maxFalhasAuto(), arquivo = ARQ_FALHAS()): { repo: string; falhas: number; desde: string; motivo: string }[] {
  if (!max || max <= 0) return [];
  return Object.entries(ler(arquivo))
    .filter(([, v]) => (v?.falhas ?? 0) >= max)
    .map(([repo, v]) => ({ repo, falhas: v.falhas, desde: v.ultima, motivo: v.motivo }));
}
