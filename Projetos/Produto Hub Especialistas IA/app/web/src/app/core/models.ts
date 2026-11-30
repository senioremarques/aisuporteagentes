/**
 * Espelho do contrato do backend (app/api/src/domain/parecer.ts).
 * Mantenha os dois lados em sincronia ao evoluir o contrato.
 */

export interface AgenteCatalogo {
  id: string;
  nome: string;
  descricao: string;
  disponivel: boolean;
  fase: string;
  /** 'curadoria' (fluxo proprio), 'generico' (executarAgente -> texto) ou 'tarefa' (Criador de Tarefas). */
  tipo?: 'curadoria' | 'generico' | 'tarefa';
  agenteKiro?: string;
  /** Fontes sempre consultadas (tela mostra marcadas e travadas). */
  fontesFixas?: FonteAnalise[];
  /** Fontes que o analista pode ligar/desligar. */
  fontesOpcionais?: FonteAnalise[];
  /** true = nao aparece como card na home (agente roteavel internamente). */
  ocultoNaHome?: boolean;
}

export type FonteAnalise = 'codigo' | 'documentacao' | 'kcs';

export interface DeParaCodigoDocumentacao {
  texto: string;
}

/** Resposta do POST /agente/:id/analisar (agentes genericos -> texto Markdown). */
export interface RespostaAgente {
  caseId: string;
  agente: string;
  texto: string;
  /** Presente (= 'explicativa') quando o perfil do usuario removeu os trechos de codigo. */
  perfilResposta?: PerfilResposta;
}

/** Resposta do POST /conversa/:id/mensagem (chat com contexto continuo). */
export interface RespostaChat {
  caseId: string;
  agente: string;
  texto: string;
  /** Id da sessao para continuar a conversa (reenviar na proxima mensagem). */
  sessionId?: string;
  /** Presente (= 'explicativa') quando o perfil do usuario removeu os trechos de codigo. */
  perfilResposta?: PerfilResposta;
}

/** Perfil de resposta dos agentes de consulta: com trechos de codigo ou so explicativa. */
export type PerfilResposta = 'completa' | 'explicativa';

/** Consumo diario do usuario (GET /limite). */
export interface LimiteUso {
  limite: number;
  usadas: number;
  restantes: number | null;
  ilimitado: boolean;
}

export interface ReferenciaAnalisada {
  titulo: string;
  tipo: 'Artigo KCS' | 'Documentação oficial' | 'Outra fonte';
  linkOuArquivo?: string;
  efetivamenteConsultada: boolean;
  aderencia: 'Aderente' | 'Parcialmente aderente' | 'Não aderente';
  observacao?: string;
}

export interface AnaliseDocumentacao {
  texto: string;
  documentos: ReferenciaAnalisada[];
}

export interface AnaliseCodigo {
  texto: string;
  trechos: { caminho: string; linha?: number; observacao: string }[];
}

export interface PropostaKcs {
  tipo: 'Dúvida' | 'Incidente' | 'Não aplicável';
  titulo?: string;
  rascunho?: string;
  justificativa: string;
}

export interface SecoesParecer {
  resumoExecutivo: string;
  comparacaoProblemaConsulta: string;
  referencias: ReferenciaAnalisada[];
  causaProvavel: string;
  acaoRecomendada: string;
  orientacaoAvaliador: string;
  novaConsultaSugerida: string;
  proximaValidacao: string;
  conclusaoFinal: string;
  // Condicionais (so vem quando a opcao correspondente foi marcada)
  analiseDocumentacao?: AnaliseDocumentacao;
  analiseCodigo?: AnaliseCodigo;
  propostaKcs?: PropostaKcs;
  deParaCodigoDocumentacao?: DeParaCodigoDocumentacao;
}

export interface IdentificacaoParecer {
  ticketOriginal?: string;
  ticketCuradoria?: string;
  produto?: string;
  moduloOuAplicacao?: string;
  tenantOuCliente?: string;
  ambiente?: string;
  dataAnalise: string;
}

export interface Parecer {
  caseId: string;
  classificacao: string;
  confianca: string;
  necessidadeKcs: string;
  identificacao: IdentificacaoParecer;
  secoes: SecoesParecer;
  origem: {
    adaptador: string;
    observacao: string;
  };
}

export interface CuradoriaConfig {
  permitirDocumentacao: boolean;
  permitirBaseConhecimento: boolean;
  permitirLogs: boolean;
  permitirCodigo: boolean;
  permitirDeParaCodigoDoc: boolean;
  resultado: 'parecer' | 'parecer_kcs';
}

/** Resposta do POST /curadoria/analisar. */
export interface RespostaAnalise {
  modo: 'sincrono' | 'assincrono';
  status: 'pronto' | 'pendente' | 'processando' | 'erro';
  caseId?: string;
  parecer?: Parecer;
  erro?: string;
}

/** Resposta do GET /curadoria/status/:caseId. */
export interface StatusResposta {
  status: 'pronto' | 'pendente' | 'processando' | 'erro';
  parecer?: Parecer;
  erro?: string;
}

/** Usuario listado na gestao admin. */
export interface UsuarioAdmin {
  id: string;
  nome: string;
  email: string;
  status: 'pendente' | 'aprovado' | 'bloqueado';
  criadoEm: string;
  /** Ausente em backend antigo = 'completa'. */
  perfilResposta?: PerfilResposta;
}

/** Visao consolidada do console admin (GET /admin/visao). */
export interface VisaoAdmin {
  gerado: string;
  usuarios: {
    total: number;
    pendentes: number;
    aprovados: number;
    bloqueados: number;
    lista: UsuarioAdmin[];
  };
  uso: {
    totalAnalises: number;
    creditosTotais: number;
    custoUsdRef?: number;
    precoCreditoUsd?: number;
    execucoesSemMedicao?: number;
    analisesInterrompidas?: number;
    tempoMedioSegundos: number;
    usuariosAtivos: number;
    /** Conferencia com a conta Kiro (total lancado pelo admin x medido pelo Hub no mes). */
    conta?: {
      mes: string;
      consumidoConta: number;
      limiteConta?: number;
      atualizadoEm: string;
      medidoHubNoMes: number;
      foraDoHub: number;
      percentHub: number | null;
    } | null;
  };
  porUsuario: Array<{
    usuarioId: string;
    usuarioEmail: string;
    analises: number;
    execucoes?: number;
    creditos: number;
    semMedicao?: number;
    interrompidas?: number;
    custoUsdRef?: number;
    tempoTotalSegundos: number;
    ultimaData?: string;
  }>;
  porAgente: Array<{ agente: string; analises: number; execucoes?: number; creditos: number; semMedicao?: number; interrompidas?: number; custoUsdRef?: number }>;
  porDia?: Array<{ data: string; analises: number; creditos: number; semMedicao: number }>;
  detalhe?: Array<{
    caso: string;
    data?: string;
    usuario: string;
    agente: string;
    desfecho: string;
    execucoes: number;
    creditos: number | null;
    semMedicao: number;
    tempoSegundos?: number;
  }>;
}

/** Metricas agregadas (GET /metricas). */
export interface Metricas {
  gerador: string;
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
    percentUteis: number | null;
    coberturaFeedback: number;
  };
  kcs: {
    evitados: number;
    necessarios: number;
  };
}

// ---------------- Criador de Tarefas (espelho de app/api/src/domain/tarefa.ts) ----------------

/** 4 tipos desde 12/11/2026 (template novo). Servico tem estrutura propria (excecao). */
export type TipoTarefa = 'incidente' | 'erro' | 'servico' | 'documentacao';

/** Secao do texto da tarefa onde um print citado aparece. */
export type SecaoImagem =
  | 'artefatos'
  | 'impacto'
  | 'passos'
  | 'resultadoObtido'
  | 'resultadoEsperado'
  | 'chamadas'
  | 'evidencias'
  | 'simulacao';

export interface SimulacaoInterna {
  /** 'sim' | 'nao' | '' */
  realizada: string;
  ambiente: string;
  tenant: string;
  passos: string[];
  resultado: string;
  etapaParou: string;
  validadoDescartado: string;
  motivoNaoSimulou: string;
  faltaTestar: string;
}

export interface ConteudoTarefa {
  resumo: string;
  analistaResponsavel: string;
  modulo: string;
  artefato: string;
  /** Primitivas/chamadas envolvidas (F12, .har, prints). */
  chamadas: string[];
  impacto: string;
  severidade: string;
  justificativaSeveridade: string;
  contorno: string;
  passos: string[];
  motivoSemPassos: string;
  resultadoEsperado: string;
  /** Em Documentacao = descricao do problema da documentacao. */
  resultadoObtido: string;
  ambiente: string;
  tenant: string;
  cliente: { nome: string; codigo: string };
  navegador: string;
  frequencia: string;
  desdeQuando: string;
  tentativas: string;
  evidencias: string[];
  dataHora: string;
  evidenciaNaoObtida: string;
  integracao: string;
  comportamentoIntegracao: string;
  simulacao: SimulacaoInterna;
  paginaDocumentacao: string;
  novaDocumentacao: string;
  solucao: string;
  origem: string;
  // Servico (excecao)
  origemProblema: string;
  servicoSolicitado: string;
  impactoOperacional: string;
  impactoLegal: string;
  impactoFinanceiro: string;
  impactoNegocio: string;
  imagens: { numero: number; legenda: string; secao: SecaoImagem }[];
}

export interface RascunhoTarefa {
  tipo: TipoTarefa;
  tipoRotulo: string;
  abertoPor: string;
  conteudo: ConteudoTarefa;
  perguntas: string[];
  pendencias: { campo: string; rotulo: string; obrigatoria: boolean }[];
  score: number;
  detalheScore: { item: string; pontos: number; maximo: number }[];
  status: 'adequado' | 'incompleto';
  avisos: string[];
}

export interface ImagemTarefa {
  numero: number;
  legenda: string;
  secao: SecaoImagem;
  origem: string;
  dataUrl: string;
}

/** Resposta do POST /tarefa/gerar. */
export interface RespostaTarefa {
  caseId: string;
  tarefaId: string;
  rascunho: RascunhoTarefa;
  imagens: ImagemTarefa[];
}


// ---------------- Monitor de execucoes (admin) ----------------

/** Resumo de um caso no monitor (GET /monitor/dados). */
export interface MonitorCaso {
  caso: string;
  agente?: string;
  statusAtual: string;
  inicio?: string;
  fim?: string;
  tempo?: string;
  creditos?: string;
  modelo?: string;
  usuario?: string;
  erro?: string;
  promptChars?: number;
  eventos: number;
  ultimoTs: string;
}

/** Resposta do GET /monitor/dados. */
export interface MonitorDados {
  agora: string;
  contadores: { emAndamento: number; concluidos: number; erros: number; recusados: number; interrompidas?: number };
  casos: MonitorCaso[];
}

/** Um evento da linha do tempo de um caso (GET /monitor/caso/:id). */
export interface MonitorEvento {
  ts?: string;
  data?: string;
  hora?: string;
  caso: string;
  status: string;
  [k: string]: unknown;
}
