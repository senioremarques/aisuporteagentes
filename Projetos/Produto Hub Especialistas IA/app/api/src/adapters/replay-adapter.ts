import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentAdapter, CuradoriaRequest, StatusResultado } from './agent-adapter.js';
import type { Parecer } from '../domain/parecer.js';

/**
 * ReplayAdapter — adaptador PADRAO do MVP.
 *
 * NAO chama LLM nem CLI. Ele serve pareceres reais previamente gerados na IDE
 * do Kiro e salvos como JSON (no formato do contrato Parecer) em REPLAY_DIR.
 *
 * Objetivo: demonstrar a experiencia web completa (upload -> analise -> cartoes
 * -> export) usando um resultado autentico, sem depender da integracao
 * programatica com o Kiro, que ainda esta pendente de prova tecnica.
 *
 * Estrategia de selecao do parecer:
 *   1. Se existir um arquivo <caseId>.json em REPLAY_DIR, usa ele.
 *   2. Senao, usa "default.json".
 *   3. Em ambos os casos, sobrescreve a identificacao com os dados do request
 *      atual para o parecer refletir o caso enviado na tela.
 */
export class ReplayAdapter implements AgentAdapter {
  readonly nome = 'replay' as const;
  readonly assincrono = false;

  constructor(private readonly replayDir: string) {}

  async executarCuradoria(req: CuradoriaRequest): Promise<StatusResultado> {
    const base = await this.carregarParecerBase(req.caseId);

    const parecer: Parecer = {
      ...base,
      caseId: req.caseId,
      identificacao: {
        ...base.identificacao,
        dataAnalise: new Date().toISOString().slice(0, 10),
      },
      origem: {
        adaptador: 'replay',
        observacao:
          'Parecer real gerado pelo Curador Sara na IDE do Kiro, servido em modo replay. ' +
          'A integracao programatica (CLI/API) ainda esta pendente de prova tecnica.',
      },
    };
    return { status: 'pronto', parecer };
  }

  private async carregarParecerBase(caseId: string): Promise<Parecer> {
    const candidatos = [`${caseId}.json`, 'default.json'];
    for (const nome of candidatos) {
      try {
        const conteudo = await readFile(join(this.replayDir, nome), 'utf-8');
        return JSON.parse(conteudo) as Parecer;
      } catch {
        // tenta o proximo candidato
      }
    }

    const disponiveis = await this.listarDisponiveis();
    throw new Error(
      `Nenhum parecer de replay encontrado para o caso "${caseId}". ` +
        `Esperava "${caseId}.json" ou "default.json" em ${this.replayDir}. ` +
        `Arquivos disponiveis: ${disponiveis.length ? disponiveis.join(', ') : 'nenhum'}.`,
    );
  }

  private async listarDisponiveis(): Promise<string[]> {
    try {
      return (await readdir(this.replayDir)).filter((f) => f.endsWith('.json'));
    } catch {
      return [];
    }
  }
}
