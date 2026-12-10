import type { Parecer } from '../domain/parecer.js';

/**
 * Entrada de uma execucao do Curador Sara, montada a partir do que o usuario
 * envia na interface web (uploads + configuracoes).
 */
export interface CuradoriaRequest {
  caseId: string;
  /** Texto extraido do ticket original (obrigatorio). */
  ticketOriginal: string;
  /** Texto extraido do ticket de curadoria (obrigatorio). */
  ticketCuradoria: string;
  /** Nomes dos anexos/imagens enviados (opcional). */
  anexos?: string[];
  /** Texto extraido dos anexos de documento (PDF/TXT/MD), ja limpo (opcional). */
  anexosTexto?: string;
  /** Secao do prompt com o indice das imagens do caso (contexto + OCR), ja montada (opcional). */
  imagens?: string;
  /** Secao "PISTAS DO CODIGO" (busca textual automatica), quando o codigo esta liberado. */
  pistas?: string;
  /** Pontos que a resposta precisa cobrir (dicas do analista). */
  pontos?: string;
  /** Observacoes livres do usuario (opcional). */
  observacoes?: string;
  /** Configuracoes da tela (mockups/curadoria.md). */
  config: {
    permitirDocumentacao: boolean;
    permitirBaseConhecimento: boolean;
    permitirLogs: boolean;
    permitirCodigo: boolean;
    /** De-para codigo x documentacao (implica consultar codigo e documentacao). */
    permitirDeParaCodigoDoc: boolean;
    /** 'parecer' = apenas parecer | 'parecer_kcs' = parecer + proposta de KCS */
    resultado: 'parecer' | 'parecer_kcs';
  };
  /**
   * Modelo (--model) a usar NESTA execucao, sobrepondo o KIRO_MODEL global.
   * Resolvido por agente/fontes (ver services/modelo.ts). Vazio = usa o global.
   */
  modeloKiro?: string;
}

/**
 * Entrada de uma execucao GENERICA de agente (qualquer agente que nao seja o
 * fluxo estruturado da curadoria). O prompt ja vem montado pelo montador de
 * prompt especifico do agente; o adaptador so executa e devolve texto Markdown.
 */
export interface AgenteRequest {
  caseId: string;
  /** Id do agente no catalogo (ex.: 'investigador-logs'). */
  agenteId: string;
  /** Nome do custom agent no Kiro (--agent). Opcional. */
  agenteKiro?: string;
  /** Prompt ja montado, pronto para enviar ao agente. */
  prompt: string;
  /**
   * Modelo (--model) a usar NESTA execucao, sobrepondo o KIRO_MODEL global.
   * Resolvido por agente/fontes (ver services/modelo.ts). Vazio = usa o global.
   */
  modeloKiro?: string;
  /**
   * Id da sessao a RETOMAR (--resume-id), para manter o contexto no modo chat.
   * Ausente = conversa nova. Preenchido = continua a conversa anterior.
   */
  resumeId?: string;
}

/** Resultado de uma execucao generica de agente. */
export interface AgenteResultado {
  /** Texto (Markdown) produzido pelo agente. */
  texto: string;
  /**
   * Id da sessao do kiro-cli desta execucao. O chamador guarda e reenvia como
   * resumeId para continuar a conversa (chat). Undefined se o CLI nao reportar.
   */
  sessionId?: string;
  /**
   * true = o tempo limite acabou e o texto e a resposta PARCIAL ja escrita (o aviso vem anexado
   * ao texto). So ocorre nos agentes de texto.
   */
  parcial?: boolean;
}

/** Nomes possiveis de adaptador. */
export type NomeAdaptador = 'replay' | 'fila' | 'kirocli' | 'llm';

/** Situacao de uma analise. Usada pelo modo assincrono (fila). */
export type StatusAnalise = 'pendente' | 'processando' | 'pronto' | 'erro';

/** Resultado de uma consulta de status. */
export interface StatusResultado {
  status: StatusAnalise;
  /** Presente quando status === 'pronto'. */
  parecer?: Parecer;
  /** Mensagem quando status === 'erro'. */
  erro?: string;
}

/**
 * Contrato que TODO mecanismo de conexao com o agente deve implementar.
 *
 * A regra de ouro da arquitetura: o resto do backend e o frontend so conhecem
 * esta interface. Trocar de adaptador e trocar a implementacao aqui atras, sem
 * tocar em rotas nem em telas.
 *
 * Ha dois modos:
 *  - SINCRONO (replay/llm/kirocli): executarCuradoria() ja devolve o parecer.
 *  - ASSINCRONO (fila): executarCuradoria() enfileira e devolve status
 *    'pendente'; a web consulta consultarStatus(caseId) ate ficar 'pronto'.
 */
export interface AgentAdapter {
  /** Identificador do adaptador, refletido em Parecer.origem.adaptador. */
  readonly nome: NomeAdaptador;
  /** true quando o parecer NAO fica pronto na hora (precisa de polling). */
  readonly assincrono: boolean;
  /**
   * true quando o agente consegue ABRIR arquivos de imagem durante a execucao
   * (leitura visual). Sem isso, as imagens chegam ao agente apenas pelo OCR.
   */
  readonly leImagens?: boolean;
  /**
   * Sincrono: resolve com o parecer.
   * Assincrono: enfileira e resolve com status 'pendente' (sem parecer).
   */
  executarCuradoria(req: CuradoriaRequest): Promise<StatusResultado>;
  /**
   * Consulta a situacao de um caso. Obrigatorio para adaptadores assincronos.
   * Adaptadores sincronos podem nao implementar.
   */
  consultarStatus?(caseId: string): Promise<StatusResultado>;
  /**
   * Execucao GENERICA de agente (texto Markdown). Usada por todos os agentes que
   * nao seguem o fluxo estruturado de Parecer da curadoria. Opcional: adaptadores
   * que so suportam curadoria (ex.: replay/fila legados) podem nao implementar.
   */
  executarAgente?(req: AgenteRequest): Promise<AgenteResultado>;
}
