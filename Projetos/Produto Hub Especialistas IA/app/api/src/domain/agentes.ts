/**
 * Catalogo dos agentes do Hub, consumido pela tela inicial.
 *
 * Agentes INDIVIDUAIS (tipo 'generico', resposta em Markdown):
 *   1. consulta-codigo        -> o que a rotina/tela faz (codigo)
 *   2. consulta-documentacao  -> esta documentado? (documentacao oficial)
 *   3. consulta-kcs           -> existe artigo? criar? (base de conhecimento)
 *   5. codigo-x-documentacao  -> de-para codigo (producao) x documentacao
 * Agente COMPLETO (tipo 'curadoria', resposta em Parecer JSON):
 *   4. curadoria-sara         -> reune as opcoes de todos os agentes acima
 *
 * Cada agente individual tem fontes FIXAS e fontes OPCIONAIS (ver
 * services/prompt-agentes.ts). Nenhum agente e amarrado a um produto.
 */
export type FonteAnalise = 'codigo' | 'documentacao' | 'kcs';

/** Agente com fluxo proprio de criacao de tarefa (rascunho validado pelo backend). */
export const ID_CRIADOR_TAREFAS = 'criador-tarefas';

export interface AgenteCatalogo {
  id: string;
  nome: string;
  descricao: string;
  disponivel: boolean;
  /** Fase do roadmap (exibida quando indisponivel). */
  fase: string;
  /**
   * 'curadoria' = fluxo estruturado (Parecer). 'generico' = texto Markdown.
   * 'tarefa' = rascunho de tarefa validado pelo backend (Criador de Tarefas).
   */
  tipo: 'curadoria' | 'generico' | 'tarefa';
  /** Nome do custom agent no Kiro (--agent headless). */
  agenteKiro: string;
  /** Fontes sempre consultadas (a tela mostra marcadas e travadas). */
  fontesFixas: FonteAnalise[];
  /** Fontes que o analista pode ligar/desligar. */
  fontesOpcionais: FonteAnalise[];
  /**
   * true = agente existe no backend (roteavel) mas NAO aparece como card na home.
   * Usado pelos 4 agentes de consulta, agora acessados pelo card unificado
   * "Consulta de Rotina de Produto".
   */
  ocultoNaHome?: boolean;
}

/** Id do card unificado de consulta (resolve o agente real pela combinacao de fontes). */
export const ID_CONSULTA_PRODUTO = 'consulta-rotina-produto';

export const CATALOGO_AGENTES: AgenteCatalogo[] = [
  {
    id: ID_CONSULTA_PRODUTO,
    nome: 'Consulta de Rotina de Produto',
    descricao:
      'Explica o que uma rotina, tela ou regra faz hoje. Escolha as fontes da análise: ' +
      'código-fonte (produção), documentação oficial e base de conhecimento (KCS).',
    disponivel: true,
    fase: 'MVP',
    tipo: 'generico',
    // O agenteKiro real e resolvido por combinacao de fontes (ver resolverAgenteConsulta).
    agenteKiro: 'consulta-codigo',
    // Nada fixo: todas as fontes sao opcionais, o analista liga o que precisar.
    fontesFixas: [],
    fontesOpcionais: ['codigo', 'documentacao', 'kcs'],
  },
  {
    id: 'consulta-codigo',
    nome: 'Consulta de Código-fonte',
    descricao:
      'Explica o que uma rotina, tela ou regra faz hoje, validando no código-fonte ' +
      'em produção (plataforma X e legado).',
    disponivel: true,
    fase: 'MVP',
    tipo: 'generico',
    agenteKiro: 'consulta-codigo',
    fontesFixas: ['codigo'],
    fontesOpcionais: ['documentacao', 'kcs'],
    ocultoNaHome: true,
  },
  {
    id: 'consulta-documentacao',
    nome: 'Consulta de Documentação',
    descricao:
      'Verifica se o que o cliente pergunta ou quer está documentado na ' +
      'documentação oficial e resume o que ela diz.',
    disponivel: true,
    fase: 'MVP',
    tipo: 'generico',
    agenteKiro: 'consulta-documentacao',
    fontesFixas: ['documentacao'],
    fontesOpcionais: ['codigo', 'kcs'],
    ocultoNaHome: true,
  },
  {
    id: 'consulta-kcs',
    nome: 'Consulta de Base de Conhecimento',
    descricao:
      'Verifica se existe artigo KCS sobre o assunto, avalia se está adequado e, ' +
      'se necessário, gera o rascunho do artigo seguindo os templates.',
    disponivel: true,
    fase: 'MVP',
    tipo: 'generico',
    agenteKiro: 'consulta-kcs',
    fontesFixas: ['kcs'],
    fontesOpcionais: ['codigo', 'documentacao'],
    ocultoNaHome: true,
  },
  {
    id: 'curadoria-sara',
    nome: 'Curadoria Sara',
    descricao:
      'Valida a resposta da Sara Copiloto contra o ticket e contra o que existe em ' +
      'código, documentação e base de conhecimento; produz parecer estruturado.',
    disponivel: true,
    fase: 'MVP',
    tipo: 'curadoria',
    agenteKiro: 'sara-curadoria',
    fontesFixas: [],
    fontesOpcionais: ['codigo', 'documentacao', 'kcs'],
  },
  {
    id: 'codigo-x-documentacao',
    nome: 'Validação Código x Documentação',
    descricao:
      'Faz o de-para entre o que o código-fonte faz (produção) e o que a ' +
      'documentação oficial descreve, apontando divergências e lacunas.',
    disponivel: true,
    fase: 'MVP',
    tipo: 'generico',
    agenteKiro: 'codigo-x-documentacao',
    fontesFixas: ['codigo', 'documentacao'],
    fontesOpcionais: ['kcs'],
    ocultoNaHome: true,
  },
  {
    id: 'investigador-logs',
    nome: 'Investigador de Logs',
    descricao:
      'Investiga erros dos Kibanas (OpenSearch e ElasticSearch) por id de ' +
      'correlação ou tenant + mensagem e cruza com código e documentação.',
    disponivel: true,
    fase: 'MVP',
    tipo: 'generico',
    agenteKiro: 'investigador-logs',
    fontesFixas: ['codigo', 'documentacao'],
    fontesOpcionais: [],
  },
  {
    id: ID_CRIADOR_TAREFAS,
    nome: 'Criador de Tarefas',
    descricao:
      'Monta a tarefa do Azure a partir do ticket do Zendesk (texto, prints e .har do F12), no ' +
      'template novo da manutenção (Incidente, Erro, Serviço ou Documentação): lista as ' +
      'primitivas/chamadas, organiza a simulação interna, mostra o que falta e copia texto e ' +
      'prints juntos para colar no Azure.',
    disponivel: true,
    fase: 'MVP',
    tipo: 'tarefa',
    agenteKiro: 'criador-tarefas',
    fontesFixas: [],
    fontesOpcionais: [],
  },
];

/** Busca um agente do catalogo pelo id. */
export function agentePorId(id: string): AgenteCatalogo | undefined {
  return CATALOGO_AGENTES.find((a) => a.id === id);
}
