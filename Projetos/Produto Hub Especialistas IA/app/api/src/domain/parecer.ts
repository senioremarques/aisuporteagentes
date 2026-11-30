/**
 * Contrato JSON do Parecer de Curadoria.
 *
 * Espelha o template oficial em:
 *   Agentes/Sara curadoria/templates/templateParecer.md
 *
 * Este contrato e a fronteira estavel entre o backend e QUALQUER adaptador de
 * agente (replay, kirocli, llm). Todo adaptador deve devolver um objeto neste
 * formato. Assim, trocar a forma de "conectar no agente" nao afeta o frontend.
 */

/** Classificacoes oficiais previstas no processo de curadoria. */
export type ClassificacaoCuradoria =
  | 'Artigo Inexistente'
  | 'Artigo Incompleto/Inadequado'
  | 'Documentação Inexistente'
  | 'Documentação Incompleta/Inadequada'
  | 'Contexto Insuficiente/Incorreto'
  | 'Falha Cognitiva da IA'
  | 'Falha Técnica do APP'
  | 'Feedback alterado para Positivo'
  | 'Não determinado';

export type NivelConfianca = 'alto' | 'médio' | 'baixo';

export type NecessidadeKcs =
  | 'nenhuma'
  | 'revisar_existente'
  | 'criar_novo'
  | 'nao_determinado';

/** Uma referencia analisada (secao 4 do template). */
export interface ReferenciaAnalisada {
  titulo: string;
  tipo: 'Artigo KCS' | 'Documentação oficial' | 'Outra fonte';
  linkOuArquivo?: string;
  efetivamenteConsultada: boolean;
  aderencia: 'Aderente' | 'Parcialmente aderente' | 'Não aderente';
  observacao?: string;
}

/**
 * Analise da documentacao oficial (secao 6 do template).
 * So e preenchida quando o usuario marca "Permitir documentacao".
 */
export interface AnaliseDocumentacao {
  /** Texto/Markdown com o achado da validacao documental. */
  texto: string;
  /** Documentos oficiais consultados. */
  documentos: ReferenciaAnalisada[];
}

/**
 * Analise do codigo-fonte / repositorio (secao 7 do template).
 * So e preenchida quando o usuario marca "Permitir codigo".
 */
export interface AnaliseCodigo {
  /** Texto/Markdown com o que o codigo confirmou ou refutou. */
  texto: string;
  /** Trechos citados (caminho + observacao), quando houver. */
  trechos: {
    caminho: string;
    linha?: number;
    observacao: string;
  }[];
}

/**
 * Proposta de KCS (secao 10 do template).
 * So e preenchida quando o usuario escolhe "Parecer + proposta de KCS".
 */
export interface PropostaKcs {
  /** Tipo do artigo recomendado. */
  tipo: 'Dúvida' | 'Incidente' | 'Não aplicável';
  /** Titulo sugerido para o artigo. */
  titulo?: string;
  /** Rascunho do conteudo em Markdown. */
  rascunho?: string;
  /** Justificativa da recomendacao. */
  justificativa: string;
}

/**
 * Secoes do parecer. Cada uma vira um cartao recolhivel no frontend.
 * O texto e Markdown para permitir formatacao rica na tela.
 */
export interface SecoesParecer {
  /** 2. Resumo executivo */
  resumoExecutivo: string;
  /** 3. Comparacao entre o problema e a consulta enviada a Sara */
  comparacaoProblemaConsulta: string;
  /** 4. Analise das referencias utilizadas pela Sara */
  referencias: ReferenciaAnalisada[];
  /** 5. Causa provavel do feedback negativo */
  causaProvavel: string;
  /** 6. Acao recomendada ao curador */
  acaoRecomendada: string;
  /** 7. Orientacao sugerida ao avaliador (pronta para colar no ticket) */
  orientacaoAvaliador: string;
  /** 8. Nova consulta sugerida para a Sara */
  novaConsultaSugerida: string;
  /** 9. Proxima validacao minima */
  proximaValidacao: string;
  /** 16. Conclusao final */
  conclusaoFinal: string;

  // ---- Secoes CONDICIONAIS (so vem quando a opcao correspondente foi marcada) ----

  /** Presente quando "Permitir documentacao" foi marcado. */
  analiseDocumentacao?: AnaliseDocumentacao;
  /** Presente quando "Permitir codigo" foi marcado. */
  analiseCodigo?: AnaliseCodigo;
  /** Presente quando "Parecer + proposta de KCS" foi escolhido. */
  propostaKcs?: PropostaKcs;
  /** Presente quando "De-para codigo x documentacao" foi marcado. */
  deParaCodigoDocumentacao?: DeParaCodigoDocumentacao;
}

/**
 * De-para entre o comportamento do codigo (producao) e a documentacao oficial.
 * So e preenchido quando o usuario marca "Validar codigo x documentacao".
 */
export interface DeParaCodigoDocumentacao {
  /** Veredito + tabela Markdown (Comportamento | Codigo | Documentacao | Situacao). */
  texto: string;
}

/** Identificacao do caso (secao 1 do template). */
export interface IdentificacaoParecer {
  ticketOriginal?: string;
  ticketCuradoria?: string;
  produto?: string;
  moduloOuAplicacao?: string;
  tenantOuCliente?: string;
  ambiente?: string;
  dataAnalise: string;
}

/** Objeto completo do parecer devolvido por qualquer adaptador. */
export interface Parecer {
  caseId: string;
  classificacao: ClassificacaoCuradoria;
  confianca: NivelConfianca;
  necessidadeKcs: NecessidadeKcs;
  identificacao: IdentificacaoParecer;
  secoes: SecoesParecer;
  /**
   * Origem da analise. Deixa transparente para o usuario/gerente se o parecer
   * veio de uma execucao real na IDE (replay) ou de integracao programatica.
   */
  origem: {
    adaptador: 'replay' | 'fila' | 'kirocli' | 'llm';
    observacao: string;
  };
}
