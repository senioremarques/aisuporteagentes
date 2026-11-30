import { resolve } from 'node:path';
import type { AgentAdapter } from './adapters/agent-adapter.js';
import { ReplayAdapter } from './adapters/replay-adapter.js';
import { FilaAdapter } from './adapters/fila-adapter.js';
import { KiroCliAdapter } from './adapters/kiro-cli-adapter.js';
import { LlmAdapter } from './adapters/llm-adapter.js';

/**
 * Leitura simples de variaveis de ambiente.
 */
function env(nome: string, padrao = ''): string {
  return process.env[nome]?.trim() || padrao;
}

export interface AppConfig {
  port: number;
  adaptador: string;
}

export function carregarConfig(): AppConfig {
  return {
    port: Number(env('PORT', '3333')),
    adaptador: env('AGENT_ADAPTER', 'replay'),
  };
}

/**
 * Fabrica o adaptador de agente conforme AGENT_ADAPTER.
 *
 * >>> UNICO ponto do backend que decide COMO conectar no agente. <<<
 * Para trocar a forma de conexao, mude AGENT_ADAPTER no .env. O restante do
 * codigo depende apenas da interface AgentAdapter.
 */
export function criarAdaptador(): AgentAdapter {
  const tipo = env('AGENT_ADAPTER', 'replay');

  switch (tipo) {
    case 'replay': {
      const dir = resolve(process.cwd(), env('REPLAY_DIR', './replay-data'));
      return new ReplayAdapter(dir);
    }

    case 'fila': {
      // Ponte com o agente do Kiro (modo local/semi-automatico).
      const dir = resolve(process.cwd(), env('FILA_DIR', './fila'));
      return new FilaAdapter(dir);
    }

    case 'kirocli':
      // Integracao headless real via kiro-cli. Ver kiro-cli-adapter.ts.
      return new KiroCliAdapter({
        bin: env('KIRO_CLI_BIN', 'kiro-cli'),
        apiKey: env('KIRO_API_KEY'),
        agente: env('KIRO_AGENT') || undefined,
        // Raiz dos fontes (para os agentes de codigo enxergarem os projetos).
        cwd: env('KIRO_CWD') || undefined,
        // Modelo do agente (custo x qualidade). Vazio = "auto" da conta.
        modelo: env('KIRO_MODEL') || undefined,
      });

    case 'llm':
      // FUTURO. Ver llm-adapter.ts.
      return new LlmAdapter(
        env('LLM_API_BASE_URL'),
        env('LLM_API_KEY'),
        env('LLM_MODEL'),
      );

    default:
      throw new Error(
        `AGENT_ADAPTER invalido: "${tipo}". Use replay | fila | kirocli | llm.`,
      );
  }
}
