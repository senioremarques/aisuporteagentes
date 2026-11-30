import { listarCasos, lerLogDoCaso } from './log.js';

/**
 * Trava de uso diario: limita quantas analises um usuario pode disparar por dia,
 * independente do agente. Admin e isento.
 *
 * A contagem usa os eventos `requisicao` gravados no log (que ja carimbam
 * usuarioId e data). Conta a REQUISICAO (nao a conclusao) para que o limite nao
 * seja burlado disparando muitas analises sem deixar concluir.
 *
 * Configuravel via env LIMITE_DIARIO (default 5). LIMITE_DIARIO=0 desliga a trava.
 */

const DEFAULT_LIMITE = 5;

/** Le o limite diario do .env (default 5; 0 = ilimitado). */
export function limiteDiario(): number {
  const bruto = (process.env.LIMITE_DIARIO || '').trim();
  if (bruto === '') return DEFAULT_LIMITE;
  const n = Number(bruto);
  if (Number.isNaN(n) || n < 0) return DEFAULT_LIMITE;
  return Math.floor(n);
}

/** Data de hoje no mesmo formato usado pelo log (YYYY-MM-DD, horario local). */
function hojeLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Conta quantas analises o usuario ja disparou HOJE (eventos `requisicao`),
 * somando todos os agentes.
 */
export function analisesHojeDoUsuario(usuarioId: string): number {
  if (!usuarioId) return 0;
  const hoje = hojeLocal();
  let total = 0;
  for (const caseId of listarCasos()) {
    const { eventos } = lerLogDoCaso(caseId);
    for (const ev of eventos) {
      // Rodadas de complemento do Criador de Tarefas (rodada > 1) nao contam no limite.
      const complemento = Number(ev.rodada) > 1;
      if (ev.status === 'requisicao' && ev.usuarioId === usuarioId && ev.data === hoje && !complemento) {
        total++;
      }
    }
  }
  return total;
}

export interface ResultadoLimite {
  bloqueado: boolean;
  limite: number;
  usadas: number;
  restantes: number;
}

/**
 * Verifica se o usuario pode disparar mais uma analise hoje.
 * - Admin (usuarioId === 'admin') e isento.
 * - LIMITE_DIARIO=0 desliga a trava.
 */
export function verificarLimite(usuarioId: string | undefined): ResultadoLimite {
  const limite = limiteDiario();
  // Admin isento e trava desligada -> sempre liberado.
  if (!usuarioId || usuarioId === 'admin' || limite === 0) {
    return { bloqueado: false, limite, usadas: 0, restantes: Number.POSITIVE_INFINITY };
  }
  const usadas = analisesHojeDoUsuario(usuarioId);
  const restantes = Math.max(0, limite - usadas);
  return { bloqueado: usadas >= limite, limite, usadas, restantes };
}
