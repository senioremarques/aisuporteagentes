/**
 * ETAPA 2 do Investigador de Logs (apos o "sim"): prepara a analise de codigo SEM IA.
 *
 * Por que existe (caso f1a13456, 11/11): a etapa 2 recebia so "Sim, analise o codigo" + um aviso
 * antigo. A IA nao sabia o repo, procurou arquivo por nome no workspace inteiro e estourou os 5 min.
 * Aqui o Hub (codigo, sem credito):
 *   1. le a resposta da etapa 1 (enviada pela tela) e extrai servico, primitiva e mensagem;
 *   2. traduz servico -> repo pelo Agentes/mapa-servicos.md e confere no catalogo se esta clonado;
 *   3. roda repositorios-alvo + pistas de codigo (os mesmos dos outros agentes);
 *   4. monta o bloco com as MESMAS regras de codigo/doc e orcamento (guardrails.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { instrucoesFontes, orcamento } from './guardrails.js';
import { buscarPistas } from './pistas-codigo.js';
import { montarReposAlvo } from './repos-alvo.js';

export interface PreparoEtapa2 {
  secao: string;
  servicos: string[];
  primitivas: string[];
  repos: string[];
  pistas: number;
}

const base = () => (process.env.KIRO_CWD || 'C:/Users/Evan.Marques/Desktop/Workspace/Projetos').replace(/\\/g, '/');

/** Valores depois de um rotulo: "service: recruitment", "| primitive | getX |", "`service`=`x`". */
function valoresDe(texto: string, rotulos: string): string[] {
  // Aceita parenteses e markdown entre o rotulo e o valor: "servico (kubernetes.labels.service): x".
  const re = new RegExp(`(?:${rotulos})[^:=|\\n]{0,40}?[:=|][\\s\`*_|"'()]*([A-Za-z][\\w.-]{2,80})`, 'gi');
  return [...new Set([...texto.matchAll(re)].map((m) => m[1].replace(/[.,;]+$/, '')))];
}

/** Mapa servico (log) -> repo do Agentes/mapa-servicos.md. */
function lerMapaServicos(): Map<string, string> {
  const m = new Map<string, string>();
  const arq = join(base(), 'Produto Hub Especialistas IA/Agentes/mapa-servicos.md');
  if (!existsSync(arq)) return m;
  for (const l of readFileSync(arq, 'utf-8').split(/\r?\n/)) {
    const x = l.match(/^servico=(\S+)\s+->\s+repo=(\S+)/);
    if (x) m.set(x[1].toLowerCase(), x[2]);
  }
  return m;
}

/** Servico do log -> repo: nome inteiro, depois a "raiz" (1o pedaco antes de - ou _). */
function repoDoServico(servico: string, mapa: Map<string, string>): string | undefined {
  const s = servico.toLowerCase();
  return mapa.get(s) ?? mapa.get(s.split(/[-_.]/)[0]);
}

export async function prepararEtapa2(evidencias: string): Promise<PreparoEtapa2> {
  const texto = (evidencias || '').slice(0, 12_000);
  const servicos = valoresDe(texto, 'kubernetes\\.labels\\.service|servi[cç]o|service').filter(
    (s) => !/^(kubernetes|labels|log|logs|platform|legacy)$/i.test(s),
  );
  const primitivas = valoresDe(texto, 'primitive|primitiva');
  const mapa = lerMapaServicos();
  const reposDoLog = [...new Set(servicos.map((s) => repoDoServico(s, mapa)).filter((r): r is string => !!r))];

  // Texto para as pistas: primitivas + servicos + o proprio resumo (mensagens entre aspas, classes).
  const textoPistas = [primitivas.join(' '), servicos.join(' '), texto].join('\n');
  const alvo = montarReposAlvo(textoPistas, reposDoLog);
  let pistas = { secao: '', achados: 0 };
  try {
    pistas = await buscarPistas(textoPistas);
  } catch {
    // pistas nunca derrubam a analise
  }

  const secao = [
    '',
    '[ETAPA 2 - ANALISE DE CODIGO E DOCUMENTACAO]',
    'Use os dados dos logs JA extraidos nesta conversa (resposta anterior). O Hub ja resolveu:',
    `- servico(s) do log: ${servicos.join(', ') || '(nao identificado no texto)'}`,
    `- primitiva(s): ${primitivas.join(', ') || '(nao identificada no texto)'}`,
    'NAO leia mapa-servicos.md, catalogo-compacto.md nem catalogo-projetos.md: o essencial esta abaixo.',
    'NUNCA procure arquivo por nome no workspace inteiro (file_search/grep na raiz = timeout).',
    '',
    '### REGRAS (as mesmas dos demais agentes)',
    ...instrucoesFontes({ codigo: true, documentacao: true, kcs: false }),
    ...orcamento(),
    alvo.secao,
    pistas.secao,
    '',
    'Responda em português do Brasil (com acentos), Markdown, com as seções, nesta ordem: ## Causa provável;',
    '## Comportamento esperado (doc, com link); ## Divergência código x doc; ## Próximo passo sugerido.',
    'Cite caminho:linha do código e o link da documentação. O que não confirmar: "Não confirmado" + onde procurou.',
  ]
    .filter((l) => l !== '')
    .join('\n');

  return { secao, servicos, primitivas, repos: alvo.repos, pistas: pistas.achados };
}
