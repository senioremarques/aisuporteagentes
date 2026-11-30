import type { AgentAdapter, CuradoriaRequest, StatusResultado } from './agent-adapter.js';

/**
 * LlmAdapter — REIMPLEMENTACAO DO AGENTE VIA API DE LLM CORPORATIVA (FUTURO).
 *
 * ============================ CONTEXTO ===========================
 * Este e o "plano B" de externalizacao, e o SEGURO contra o risco de
 * licenciamento do Kiro. Em vez de depender do runtime do Kiro, o backend
 * reimplementa o Curador Sara chamando uma API de LLM homologada, carregando
 * os MESMOS artefatos independentes do Kiro:
 *   - steering/regras   -> Agentes/Sara curadoria/docs/*
 *   - processo oficial  -> Agentes/Sara curadoria/contexto/*
 *   - templates         -> Agentes/Sara curadoria/templates/*
 *   - MCP (logs/codebase) quando disponivel no ambiente do backend
 * ================================================================
 *
 * COMO ATIVAR (quando houver uma API de LLM corporativa homologada):
 *   1. Defina no .env:
 *        AGENT_ADAPTER=llm
 *        LLM_API_BASE_URL=<url da API>
 *        LLM_API_KEY=<chave>            (NUNCA commitar a chave real)
 *        LLM_MODEL=<modelo>
 *   2. Implemente executarCuradoria() abaixo:
 *        - carregue as regras/processo/templates de disco (uma vez, com cache);
 *        - monte o system prompt com esses artefatos + os guardrails;
 *        - monte o user prompt com o CuradoriaRequest (tickets, anexos, config);
 *        - peca a resposta no formato JSON do contrato Parecer;
 *        - valide e devolva, com origem.adaptador = 'llm'.
 *
 * A chave (LLM_API_KEY) e lida de variavel de ambiente e NAO deve ser
 * registrada em log nem devolvida em respostas (ver guardrail SEG-001).
 */
export class LlmAdapter implements AgentAdapter {
  readonly nome = 'llm' as const;
  readonly assincrono = false;

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async executarCuradoria(_req: CuradoriaRequest): Promise<StatusResultado> {
    if (!this.baseUrl || !this.apiKey || !this.model) {
      throw new Error(
        'LlmAdapter nao configurado. Defina LLM_API_BASE_URL, LLM_API_KEY e ' +
          'LLM_MODEL no .env para usar AGENT_ADAPTER=llm.',
      );
    }
    throw new Error(
      'LlmAdapter ainda nao implementado. Este e o ponto de extensao para ' +
        'reimplementar o agente sobre uma API de LLM corporativa homologada.',
    );
  }
}
