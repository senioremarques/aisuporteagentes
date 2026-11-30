import { listarCasos, lerLogDoCaso } from './log.js';

/**
 * Agrega as metricas do produto a partir dos logs de casos (logs/casos/*.jsonl).
 * Nao usa planilha manual: le o que ja foi registrado em cada execucao.
 * Ver definicoes em metricas/indicadores.md.
 */

export interface Metricas {
  gerador: string; // timestamp da geracao
  totalAnalises: number;
  porClassificacao: Record<string, number>;
  porNecessidadeKcs: Record<string, number>;
  porConfianca: Record<string, number>;
  analisesPorDia: Record<string, number>;
  consumo: {
    creditosTotais: number;
    creditosMedios: number;
    promptCharsMedio: number;
  };
  desempenho: {
    tempoMedioSegundos: number;
  };
  qualidade: {
    comFeedback: number;
    uteis: number;
    naoUteis: number;
    percentUteis: number | null; // null quando ainda nao ha feedback
    coberturaFeedback: number; // % dos casos com feedback
  };
  kcs: {
    evitados: number; // nenhuma + revisar_existente
    necessarios: number; // criar_novo
  };
}

interface ResumoCaso {
  caseId: string;
  data?: string;
  classificacao?: string;
  confianca?: string;
  necessidadeKcs?: string;
  tempoSegundos?: number;
  creditos?: number;
  promptChars?: number;
  util?: boolean;
  concluido: boolean;
  usuarioId?: string;
  usuarioEmail?: string;
  agente?: string;
  /** Execucoes do kiro-cli neste caso (cada uma gera um evento "consumo"; desde 09/11). */
  execucoes: number;
  /** Execucoes em que o Kiro NAO informou o consumo (ex.: cortada a forca). */
  naoMedidas: number;
  /** Execucoes que terminaram em erro ou timeout (consumiram, mas sem resposta). */
  interrompidas: number;
  /** Desfecho final do caso: concluido | erro | timeout | em_andamento. */
  desfecho: string;
}

/** Reduz o log de um caso a um resumo com os campos que interessam as metricas. */
function resumirCaso(caseId: string): ResumoCaso {
  const { eventos } = lerLogDoCaso(caseId);
  const resumo: ResumoCaso = { caseId, concluido: false, execucoes: 0, naoMedidas: 0, interrompidas: 0, desfecho: 'em_andamento' };
  // Consumo 1 para 1: soma TODAS as execucoes (evento "consumo"), inclusive erro/timeout.
  let somaConsumo = 0;
  let temConsumo = false;
  if (eventos.length && !resumo.data) resumo.data = eventos[0].data;

  for (const ev of eventos) {
    if (ev.status === 'consumo') {
      resumo.execucoes += 1;
      temConsumo = true;
      const c = parseFloat(String(ev.creditos ?? ''));
      if (!Number.isNaN(c)) somaConsumo += c;
      if (ev.medido === 'nao') resumo.naoMedidas += 1;
      if (ev.desfecho === 'erro' || ev.desfecho === 'timeout') resumo.interrompidas += 1;
    }
    if (ev.status === 'erro' || ev.status === 'timeout') resumo.desfecho = ev.status;
    if (ev.status === 'concluido') {
      resumo.concluido = true;
      resumo.data = ev.data;
      resumo.classificacao = ev.classificacao;
      resumo.confianca = ev.confianca;
      resumo.necessidadeKcs = ev.necessidadeKcs;
      if (typeof ev.tempo === 'string') {
        const n = parseFloat(String(ev.tempo).replace('s', ''));
        if (!Number.isNaN(n)) resumo.tempoSegundos = n;
      }
      if (ev.creditos !== undefined) {
        const c = parseFloat(String(ev.creditos));
        if (!Number.isNaN(c)) resumo.creditos = c;
      }
      if (ev.promptChars !== undefined) {
        const p = Number(ev.promptChars);
        if (!Number.isNaN(p)) resumo.promptChars = p;
      }
    }
    if (ev.status === 'requisicao') {
      resumo.usuarioId = ev.usuarioId;
      resumo.usuarioEmail = ev.usuarioEmail;
      resumo.agente = ev.agente;
    }
    if (ev.status === 'feedback') {
      resumo.util = ev.util === true || ev.util === 'true';
    }
  }
  if (resumo.concluido) resumo.desfecho = 'concluido';
  // Casos novos: o total vem dos eventos "consumo" (todas as execucoes). Casos antigos (antes de
  // 09/11, sem esse evento): vale o credito gravado na conclusao, como antes.
  if (temConsumo) resumo.creditos = Number(somaConsumo.toFixed(4));
  return resumo;
}

/** Caso de ANALISE tem id de 8 hex; o resto (admin, auth, indexacao, user-*) e evento de sistema. */
const RE_CASO_ANALISE = /^[0-9a-f]{8}$/;

/**
 * Exposto para o console admin (visao por usuario/agente/dia).
 * Inclui TODA analise que consumiu ou tentou consumir creditos — nao so as concluidas —
 * porque erro/timeout tambem gastam creditos da conta Kiro.
 */
export function resumirTodosOsCasos(): ResumoCaso[] {
  return listarCasos()
    .filter((id) => RE_CASO_ANALISE.test(id))
    .map(resumirCaso)
    .filter((c) => c.concluido || c.execucoes > 0 || c.desfecho === 'erro' || c.desfecho === 'timeout');
}

export type { ResumoCaso };

function inc(obj: Record<string, number>, chave?: string): void {
  if (!chave) return;
  obj[chave] = (obj[chave] || 0) + 1;
}

export function calcularMetricas(): Metricas {
  const casos = listarCasos().map(resumirCaso).filter((c) => c.concluido);

  const porClassificacao: Record<string, number> = {};
  const porNecessidadeKcs: Record<string, number> = {};
  const porConfianca: Record<string, number> = {};
  const analisesPorDia: Record<string, number> = {};

  let creditosTotais = 0;
  let creditosCount = 0;
  let promptTotal = 0;
  let promptCount = 0;
  let tempoTotal = 0;
  let tempoCount = 0;

  let comFeedback = 0;
  let uteis = 0;
  let naoUteis = 0;
  let kcsEvitados = 0;
  let kcsNecessarios = 0;

  for (const c of casos) {
    inc(porClassificacao, c.classificacao);
    inc(porNecessidadeKcs, c.necessidadeKcs);
    inc(porConfianca, c.confianca);
    inc(analisesPorDia, c.data);

    if (c.promptChars !== undefined) {
      promptTotal += c.promptChars;
      promptCount++;
    }
    if (c.tempoSegundos !== undefined) {
      tempoTotal += c.tempoSegundos;
      tempoCount++;
    }
    if (c.util !== undefined) {
      comFeedback++;
      if (c.util) uteis++;
      else naoUteis++;
    }
    if (c.necessidadeKcs === 'nenhuma' || c.necessidadeKcs === 'revisar_existente') {
      kcsEvitados++;
    }
    if (c.necessidadeKcs === 'criar_novo') {
      kcsNecessarios++;
    }
  }

  // Consumo: TODAS as analises que gastaram creditos (inclusive erro/timeout), nao so as concluidas.
  for (const c of resumirTodosOsCasos()) {
    if (c.creditos !== undefined) {
      creditosTotais += c.creditos;
      creditosCount++;
    }
  }

  const total = casos.length;
  const media = (soma: number, n: number) => (n > 0 ? soma / n : 0);

  return {
    gerador: new Date().toISOString(),
    totalAnalises: total,
    porClassificacao,
    porNecessidadeKcs,
    porConfianca,
    analisesPorDia,
    consumo: {
      creditosTotais: Number(creditosTotais.toFixed(4)),
      creditosMedios: Number(media(creditosTotais, creditosCount).toFixed(4)),
      promptCharsMedio: Math.round(media(promptTotal, promptCount)),
    },
    desempenho: {
      tempoMedioSegundos: Number(media(tempoTotal, tempoCount).toFixed(1)),
    },
    qualidade: {
      comFeedback,
      uteis,
      naoUteis,
      percentUteis: comFeedback > 0 ? Number(((uteis / comFeedback) * 100).toFixed(1)) : null,
      coberturaFeedback: total > 0 ? Number(((comFeedback / total) * 100).toFixed(1)) : 0,
    },
    kcs: {
      evitados: kcsEvitados,
      necessarios: kcsNecessarios,
    },
  };
}
