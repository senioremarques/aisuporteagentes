/**
 * Limite de execucoes SIMULTANEAS do agente (guardrail de custo e estabilidade).
 *
 * Cada analise abre um processo kiro-cli que consome CPU, memoria e creditos.
 * Sem limite, varios analistas ao mesmo tempo podem travar a maquina e estourar
 * o timeout de todos. Desde 11/11/2026 quem esta acima do limite ESPERA na fila
 * (services/fila.ts), em vez de ser recusado.
 *
 * Configuravel via MAX_EXECUCOES_SIMULTANEAS (default 2). Lido na hora (dotenv).
 */
import { AsyncLocalStorage } from 'node:async_hooks';

let emExecucao = 0;

/**
 * Contexto "esta execucao ja tem vaga": a fila reserva a vaga ANTES de rodar a rota e a
 * mantem ate a resposta sair. Dentro desse contexto, o reservarExecucao() da rota vira
 * no-op (nao conta duas vezes nem recusa).
 */
const contexto = new AsyncLocalStorage<{ temVaga: true }>();

export function limiteExecucoes(): number {
  const n = Number((process.env.MAX_EXECUCOES_SIMULTANEAS || '').trim());
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 2;
}

/** Quantas analises estao rodando agora (a indexacao automatica pausa se > 0). */
export function analisesEmExecucao(): number {
  return emExecucao;
}

/** Roda `fn` sabendo que a vaga ja foi reservada por quem chamou (a fila). */
export function rodarComVaga<T>(fn: () => T): T {
  return contexto.run({ temVaga: true }, fn);
}

/**
 * Tenta reservar uma vaga. Retorna a funcao de liberacao, ou null se estiver cheio.
 * A liberacao e idempotente (pode ser chamada mais de uma vez com seguranca).
 */
export function reservarExecucao(): (() => void) | null {
  if (contexto.getStore()?.temVaga) return () => {};
  if (emExecucao >= limiteExecucoes()) return null;
  emExecucao++;
  let liberado = false;
  return () => {
    if (!liberado) {
      liberado = true;
      emExecucao--;
    }
  };
}
