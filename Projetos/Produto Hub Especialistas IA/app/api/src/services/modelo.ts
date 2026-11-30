/**
 * Resolucao de MODELO por agente/fontes (custo x qualidade).
 *
 * Regra de negocio (decidida com o time): analises que tocam CODIGO exigem o
 * modelo mais robusto; consultas que leem apenas documentacao/KCS podem usar um
 * modelo mais economico sem perda relevante de qualidade.
 *
 * Os nomes dos modelos sao os reportados por `kiro-cli chat --list-models`.
 * Trocar aqui muda o modelo de todo o Hub, de forma centralizada.
 */

/** Modelo robusto: analise de codigo, logs, curadoria e criador de tarefas. */
export const MODELO_ROBUSTO = 'claude-sonnet-5';

/** Modelo economico: consultas que NAO tocam codigo (so documentacao/KCS). */
export const MODELO_ECONOMICO = 'claude-haiku-4.5';

/** Fontes marcadas numa consulta (espelha services/guardrails Fontes). */
export interface FontesConsulta {
  codigo: boolean;
  documentacao: boolean;
  kcs: boolean;
}

/**
 * Modelo para os agentes de CONSULTA (card unificado): usa o robusto quando a
 * analise envolve codigo; senao, o economico. Se KIRO_MODEL global estiver
 * definido no .env, ele vence (permite forcar um modelo para tudo via config).
 */
export function modeloParaConsulta(fontes: FontesConsulta): string {
  const global = (process.env.KIRO_MODEL || '').trim();
  if (global) return global;
  return fontes.codigo ? MODELO_ROBUSTO : MODELO_ECONOMICO;
}

/**
 * Modelo para os agentes que SEMPRE exigem robustez (curadoria, investigador de
 * logs, criador de tarefas). Global do .env vence quando definido.
 */
export function modeloRobusto(): string {
  const global = (process.env.KIRO_MODEL || '').trim();
  return global || MODELO_ROBUSTO;
}
