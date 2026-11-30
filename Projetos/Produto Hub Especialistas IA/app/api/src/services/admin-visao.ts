import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { listar } from './usuarios.js';
import { resumirTodosOsCasos } from './metricas.js';

/**
 * Visao consolidada para o console de administracao.
 * Cruza os usuarios cadastrados com o uso registrado nos logs.
 *
 * CONSUMO 1 PARA 1 (desde 09/11): cada execucao do kiro-cli grava um evento "consumo" com os
 * creditos OFICIAIS da sessao (usage_summary do Kiro), inclusive quando termina em erro/timeout.
 * Execucao em que o Kiro nao informou o consumo entra como "sem medicao" — nunca e estimada.
 * O custo em US$ e REFERENCIA (preco do credito adicional), nao a fatura.
 */

/** Preco de referencia do credito (kiro.dev/pricing: credito adicional US$ 0,04). */
const PRECO_CREDITO_USD = Number(process.env.PRECO_CREDITO_USD || 0.04);

const ARQ_CONTA = resolve(process.cwd(), process.env.CONTA_KIRO_FILE || './data/conta-kiro.json');

export interface ContaKiro {
  /** Mes de referencia (AAAA-MM). */
  mes: string;
  /** Total consumido na conta no mes, lido no console/IDE do Kiro (ex.: 941.53). */
  consumidoConta: number;
  /** Limite do plano no mes (ex.: 2000). */
  limiteConta?: number;
  atualizadoEm: string;
}

export function lerContaKiro(): ContaKiro | null {
  try {
    return existsSync(ARQ_CONTA) ? (JSON.parse(readFileSync(ARQ_CONTA, 'utf-8')) as ContaKiro) : null;
  } catch {
    return null;
  }
}

export function salvarContaKiro(c: Omit<ContaKiro, 'atualizadoEm'>): ContaKiro {
  const dado: ContaKiro = { ...c, atualizadoEm: new Date().toISOString() };
  mkdirSync(dirname(ARQ_CONTA), { recursive: true });
  writeFileSync(ARQ_CONTA, JSON.stringify(dado, null, 2), 'utf-8');
  return dado;
}

interface Acumulado {
  analises: number;
  execucoes: number;
  creditos: number;
  semMedicao: number;
  interrompidas: number;
  tempoTotalSegundos: number;
}

const novo = (): Acumulado => ({ analises: 0, execucoes: 0, creditos: 0, semMedicao: 0, interrompidas: 0, tempoTotalSegundos: 0 });
const r4 = (n: number) => Number(n.toFixed(4));
const usd = (creditos: number) => Number((creditos * PRECO_CREDITO_USD).toFixed(2));

export interface UsoPorUsuario extends Acumulado {
  usuarioId: string;
  usuarioEmail: string;
  custoUsdRef: number;
  ultimaData?: string;
}

export interface UsoPorAgente extends Acumulado {
  agente: string;
  custoUsdRef: number;
}

export interface UsoPorDia {
  data: string;
  analises: number;
  creditos: number;
  semMedicao: number;
}

export interface DetalheAnalise {
  caso: string;
  data?: string;
  usuario: string;
  agente: string;
  desfecho: string;
  execucoes: number;
  creditos: number | null;
  semMedicao: number;
  tempoSegundos?: number;
}

export interface VisaoAdmin {
  gerado: string;
  usuarios: {
    total: number;
    pendentes: number;
    aprovados: number;
    bloqueados: number;
    lista: Array<{ id: string; nome: string; email: string; status: string; criadoEm: string; perfilResposta: 'completa' | 'explicativa' }>;
  };
  uso: {
    totalAnalises: number;
    creditosTotais: number;
    custoUsdRef: number;
    precoCreditoUsd: number;
    execucoesSemMedicao: number;
    analisesInterrompidas: number;
    tempoMedioSegundos: number;
    usuariosAtivos: number; // usuarios distintos que ja fizeram ao menos 1 analise
    /** Conferencia com a conta Kiro (total lancado pelo admin x medido pelo Hub no mes). */
    conta: (ContaKiro & { medidoHubNoMes: number; foraDoHub: number; percentHub: number | null }) | null;
  };
  porUsuario: UsoPorUsuario[];
  porAgente: UsoPorAgente[];
  porDia: UsoPorDia[];
  detalhe: DetalheAnalise[];
}

export function calcularVisaoAdmin(): VisaoAdmin {
  const usuarios = listar();
  const casos = resumirTodosOsCasos();

  const mapaUsuario = new Map<string, UsoPorUsuario>();
  const mapaAgente = new Map<string, UsoPorAgente>();
  const mapaDia = new Map<string, UsoPorDia>();
  const detalhe: DetalheAnalise[] = [];
  const total = novo();
  let tempoCount = 0;

  for (const c of casos) {
    const uid = c.usuarioId || 'anonimo';
    const uemail = c.usuarioEmail || 'anonimo';
    const ag = c.agente || 'curadoria-sara';
    const cred = c.creditos ?? 0;
    // Caso antigo (sem evento "consumo"): 1 execucao; sem credito gravado = sem medicao.
    const execucoes = c.execucoes || 1;
    const semMedicao = c.execucoes ? c.naoMedidas : c.creditos === undefined ? 1 : 0;
    const interrompida = c.desfecho === 'erro' || c.desfecho === 'timeout' ? 1 : 0;

    const somar = (a: Acumulado) => {
      a.analises += 1;
      a.execucoes += execucoes;
      a.creditos += cred;
      a.semMedicao += semMedicao;
      a.interrompidas += interrompida;
      a.tempoTotalSegundos += c.tempoSegundos ?? 0;
    };
    somar(total);
    if (c.tempoSegundos !== undefined) tempoCount++;

    const u = mapaUsuario.get(uid) ?? { ...novo(), usuarioId: uid, usuarioEmail: uemail, custoUsdRef: 0 };
    somar(u);
    if (c.data && (!u.ultimaData || c.data > u.ultimaData)) u.ultimaData = c.data;
    mapaUsuario.set(uid, u);

    const a = mapaAgente.get(ag) ?? { ...novo(), agente: ag, custoUsdRef: 0 };
    somar(a);
    mapaAgente.set(ag, a);

    if (c.data) {
      const d = mapaDia.get(c.data) ?? { data: c.data, analises: 0, creditos: 0, semMedicao: 0 };
      d.analises += 1;
      d.creditos += cred;
      d.semMedicao += semMedicao;
      mapaDia.set(c.data, d);
    }

    detalhe.push({
      caso: c.caseId,
      data: c.data,
      usuario: uemail,
      agente: ag,
      desfecho: c.desfecho,
      execucoes,
      creditos: c.creditos !== undefined ? r4(c.creditos) : null,
      semMedicao,
      tempoSegundos: c.tempoSegundos,
    });
  }

  const porUsuario = [...mapaUsuario.values()]
    .map((u) => ({ ...u, creditos: r4(u.creditos), custoUsdRef: usd(u.creditos) }))
    .sort((a, b) => b.creditos - a.creditos);
  const porAgente = [...mapaAgente.values()]
    .map((a) => ({ ...a, creditos: r4(a.creditos), custoUsdRef: usd(a.creditos) }))
    .sort((a, b) => b.creditos - a.creditos);
  const porDia = [...mapaDia.values()]
    .map((d) => ({ ...d, creditos: r4(d.creditos) }))
    .sort((a, b) => b.data.localeCompare(a.data));

  // Conferencia com a conta Kiro: soma o que o Hub mediu no MES lancado.
  const conta = lerContaKiro();
  let contaVisao: VisaoAdmin['uso']['conta'] = null;
  if (conta) {
    const medidoHubNoMes = r4(porDia.filter((d) => d.data.startsWith(conta.mes)).reduce((s, d) => s + d.creditos, 0));
    contaVisao = {
      ...conta,
      medidoHubNoMes,
      foraDoHub: r4(Math.max(0, conta.consumidoConta - medidoHubNoMes)),
      percentHub: conta.consumidoConta > 0 ? Number(((medidoHubNoMes / conta.consumidoConta) * 100).toFixed(1)) : null,
    };
  }

  return {
    gerado: new Date().toISOString(),
    usuarios: {
      total: usuarios.length,
      pendentes: usuarios.filter((u) => u.status === 'pendente').length,
      aprovados: usuarios.filter((u) => u.status === 'aprovado').length,
      bloqueados: usuarios.filter((u) => u.status === 'bloqueado').length,
      lista: usuarios,
    },
    uso: {
      totalAnalises: casos.length,
      creditosTotais: r4(total.creditos),
      custoUsdRef: usd(total.creditos),
      precoCreditoUsd: PRECO_CREDITO_USD,
      execucoesSemMedicao: total.semMedicao,
      analisesInterrompidas: total.interrompidas,
      tempoMedioSegundos: tempoCount ? Number((total.tempoTotalSegundos / tempoCount).toFixed(1)) : 0,
      usuariosAtivos: porUsuario.length,
      conta: contaVisao,
    },
    porUsuario,
    porAgente,
    porDia,
    detalhe: detalhe.sort((a, b) => String(b.data ?? '').localeCompare(String(a.data ?? ''))),
  };
}
