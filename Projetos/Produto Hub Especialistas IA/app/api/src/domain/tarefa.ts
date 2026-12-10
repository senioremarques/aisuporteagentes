/**
 * Contrato e validacao do agente Criador de Tarefas (ticket Zendesk -> tarefa no Azure).
 *
 * A IA so propoe o conteudo. Tudo o que decide a qualidade da tarefa e calculado AQUI, de
 * forma deterministica:
 *   - tipo (vem da escolha do analista, nunca da IA);
 *   - campos obrigatorios por tipo e pendencias ("o que falta"). Pendencia tem 2 classes:
 *     obrigatoria (marcada "Obrigatorio" no template + resultado esperado/obtido + impacto) e
 *     as demais (severidade, frequencia, navegador...). So as obrigatorias afetam score/status;
 *     todas aparecem como "(pendente)" no texto e em "O que falta";
 *   - score (rubrica fixa) e status (adequado = score >= 85 e nenhuma pendencia obrigatoria).
 *     O status NAO bloqueia a copia (decisao do Evan, 10/11): a tela so avisa o que falta;
 *   - mascaramento de credenciais, truncamento de campos e limite de 20 passos;
 *   - remocao de linguagem promissoria ("vou publicar", "estou gerando").
 *
 * Revisao 12/11/2026 (template novo da manutencao Senior X):
 *   - 4 tipos: incidente, erro, servico (estrutura propria) e documentacao.
 *     Tipos antigos (incidente_duvida) sao aceitos. Nomes antigos de campos que a IA ainda possa
 *     devolver (resultadoAtual, contexto, simulacao.conclusao) sao migrados na validacao.
 *   - Campos novos: identificacao, severidade, contorno, frequencia, navegador, evidencias,
 *     integracao e simulacao interna estruturada (realizada, tenant interno, etapa em que parou...).
 *   - Nunca inventar: o que a IA/analista nao informou vira "(pendente)" e entra em "O que falta".
 */

export type TipoTarefa = 'incidente' | 'erro' | 'servico' | 'documentacao';

export const TIPOS_TAREFA: TipoTarefa[] = ['incidente', 'erro', 'servico', 'documentacao'];

export const ROTULO_TIPO: Record<TipoTarefa, string> = {
  incidente: 'Incidente',
  erro: 'Erro',
  servico: 'Serviço',
  documentacao: 'Documentação',
};

/** Aceita os valores antigos da tela (incidente_duvida) e os 4 tipos novos. */
export function normalizarTipo(valor: unknown): TipoTarefa | undefined {
  const v = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  if (v === 'documentacao') return 'documentacao';
  if (v === 'erro') return 'erro';
  if (v === 'servico') return 'servico';
  if (v === 'incidente' || v === 'incidente_duvida') return 'incidente';
  return undefined;
}

/** Incidente e Erro usam o template de incidente. */
export const usaTemplateIncidente = (t: TipoTarefa): boolean => t === 'incidente' || t === 'erro';

/** Servico tem template proprio (excecao: origem, servico solicitado, impacto por categoria). */
export const usaTemplateServico = (t: TipoTarefa): boolean => t === 'servico';

/**
 * Campos de ENTRADA obrigatorios no Incidente/Erro (todos, exceto o arquivo .har).
 * Validados em codigo antes de OCR, fila e IA. Espelho no front: pages/tarefa/tarefa.ts.
 * A simulacao interna e obrigatoria: "foi realizada?" sempre; se Sim, o texto da simulacao e o
 * tenant/ambiente interno; se Nao, o motivo de nao ter simulado.
 */
export const CAMPOS_OBRIGATORIOS_ENTRADA_INCIDENTE: { chave: string; rotulo: string }[] = [
  { chave: 'ticket', rotulo: 'Ticket do Zendesk (PDF)' },
  { chave: 'relato', rotulo: 'Relato / contexto' },
  { chave: 'ambiente', rotulo: 'Ambiente' },
  { chave: 'tenant', rotulo: 'Tenant' },
  { chave: 'clienteNome', rotulo: 'Cliente' },
  { chave: 'contexto', rotulo: 'Módulo' },
  { chave: 'artefato', rotulo: 'Artefato, rotina ou local' },
  { chave: 'impacto', rotulo: 'Impacto no negócio' },
  { chave: 'contorno', rotulo: 'Contorno temporário' },
  { chave: 'simulacaoRealizada', rotulo: 'Foi realizada simulação interna?' },
  { chave: 'simulacao', rotulo: 'Simulação interna' },
  { chave: 'tenantInterno', rotulo: 'Tenant ou ambiente interno da simulação' },
  { chave: 'motivoNaoSimulou', rotulo: 'Motivo de não ter simulado' },
];

const semAcento = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Devolve os campos obrigatorios de entrada que faltam no Incidente/Erro (.har nunca e exigido).
 * Ambiente aceita Producao, Homologacao ou "Outro" com texto livre (qualquer texto nao vazio).
 */
export function faltandoEntradaIncidente(v: {
  ticket: boolean;
  relato: string;
  ambiente: string;
  tenant: string;
  clienteNome: string;
  contexto: string;
  artefato: string;
  impacto: string;
  contorno: string;
  /** 'sim' | 'nao' | '' */
  simulacaoRealizada: string;
  simulacao: string;
  tenantInterno: string;
  ambienteInterno: string;
  motivoNaoSimulou: string;
}): { chave: string; rotulo: string }[] {
  const realizada = normalizarRealizada(v.simulacaoRealizada);
  const ok: Record<string, boolean> = {
    ticket: v.ticket,
    relato: !!v.relato.trim(),
    ambiente: !!semAcento(v.ambiente),
    tenant: !!v.tenant.trim(),
    clienteNome: !!v.clienteNome.trim(),
    contexto: !!v.contexto.trim(),
    artefato: !!v.artefato.trim(),
    impacto: !!v.impacto.trim(),
    contorno: !!v.contorno.trim(),
    simulacaoRealizada: !!realizada,
    simulacao: realizada !== 'sim' || !!v.simulacao.trim(),
    tenantInterno: realizada !== 'sim' || !!(v.tenantInterno.trim() || v.ambienteInterno.trim()),
    motivoNaoSimulou: realizada !== 'nao' || !!v.motivoNaoSimulou.trim(),
  };
  return CAMPOS_OBRIGATORIOS_ENTRADA_INCIDENTE.filter((c) => !ok[c.chave]);
}

/** Servico (excecao): tenant ou cliente, origem, servico solicitado e ao menos um impacto. */
export function faltandoEntradaServico(v: {
  tenant: string;
  clienteNome: string;
  origemProblema: string;
  servicoSolicitado: string;
  impactoOperacional: string;
  impactoLegal: string;
  impactoFinanceiro: string;
  impactoNegocio: string;
  /** Impacto livre (clientes antigos); conta como impacto informado. */
  impacto: string;
}): { chave: string; rotulo: string }[] {
  const out: { chave: string; rotulo: string }[] = [];
  if (!v.tenant.trim() && !v.clienteNome.trim()) out.push({ chave: 'tenantOuCliente', rotulo: 'Tenant ou cliente' });
  if (!v.origemProblema.trim()) out.push({ chave: 'origemProblema', rotulo: 'Origem do problema' });
  if (!v.servicoSolicitado.trim()) out.push({ chave: 'servicoSolicitado', rotulo: 'Descrição do serviço solicitado' });
  const impactos = [v.impactoOperacional, v.impactoLegal, v.impactoFinanceiro, v.impactoNegocio, v.impacto];
  if (!impactos.some((i) => i.trim())) {
    out.push({ chave: 'impacto', rotulo: 'Impacto ao cliente (ao menos uma categoria)' });
  }
  return out;
}

/** Documentacao: artefatos e descricao do problema da documentacao (guardada em resultadoObtido). */
export function faltandoEntradaDocumentacao(v: {
  artefato: string;
  resultadoObtido: string;
}): { chave: string; rotulo: string }[] {
  const out: { chave: string; rotulo: string }[] = [];
  if (!v.artefato.trim()) out.push({ chave: 'artefato', rotulo: 'Artefatos' });
  if (!v.resultadoObtido.trim()) out.push({ chave: 'resultadoObtido', rotulo: 'Descrição do problema da documentação' });
  return out;
}

/** Simulacao interna do analista (obrigatoria em Incidente/Erro/Servico). */
export interface SimulacaoInterna {
  /** 'sim' | 'nao' | '' (nao informado). */
  realizada: string;
  ambiente: string;
  /** Tenant interno usado na simulacao. */
  tenant: string;
  passos: string[];
  resultado: string;
  etapaParou: string;
  validadoDescartado: string;
  motivoNaoSimulou: string;
  faltaTestar: string;
}

/** Secoes do texto onde um print pode aparecer (a tela poe a imagem logo abaixo). */
export const SECOES_IMAGEM = [
  'artefatos',
  'impacto',
  'passos',
  'resultadoObtido',
  'resultadoEsperado',
  'chamadas',
  'evidencias',
  'simulacao',
] as const;
export type SecaoImagem = (typeof SECOES_IMAGEM)[number];

export interface ImagemCitada {
  numero: number;
  legenda: string;
  secao: SecaoImagem;
}

/** Conteudo da tarefa (o que a IA devolve, ja saneado). */
export interface ConteudoTarefa {
  // Identificacao
  resumo: string;
  analistaResponsavel: string;
  modulo: string;
  // Artefatos
  artefato: string;
  /** Primitivas/chamadas envolvidas (F12, .har, prints, logs): "METODO rota -> status". */
  chamadas: string[];
  // Impacto
  impacto: string;
  severidade: string;
  justificativaSeveridade: string;
  contorno: string;
  // Detalhamento (cliente). Em Documentacao, resultadoObtido = descricao do problema.
  passos: string[];
  motivoSemPassos: string;
  resultadoEsperado: string;
  resultadoObtido: string;
  // Ambiente do cliente
  ambiente: string;
  tenant: string;
  cliente: { nome: string; codigo: string };
  navegador: string;
  // Frequencia
  frequencia: string;
  desdeQuando: string;
  tentativas: string;
  // Logs e evidencias
  evidencias: string[];
  dataHora: string;
  evidenciaNaoObtida: string;
  // Integracao
  integracao: string;
  comportamentoIntegracao: string;
  // Simulacao interna
  simulacao: SimulacaoInterna;
  // Documentacao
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
  imagens: ImagemCitada[];
}

export interface Pendencia {
  campo: string;
  rotulo: string;
  /** Obrigatoria afeta score/status; as demais so aparecem em "O que falta". */
  obrigatoria: boolean;
}

export interface ItemScore {
  item: string;
  pontos: number;
  maximo: number;
}

/** Resultado entregue a tela. */
export interface RascunhoTarefa {
  tipo: TipoTarefa;
  tipoRotulo: string;
  abertoPor: string;
  conteudo: ConteudoTarefa;
  /** "O que falta": pontos a confirmar sugeridos pela IA + um por pendencia. */
  perguntas: string[];
  pendencias: Pendencia[];
  score: number;
  detalheScore: ItemScore[];
  status: 'adequado' | 'incompleto';
  avisos: string[];
}

// ---------------------------------------------------------------------------
// Limites (guardrails de entrada/saida)
// ---------------------------------------------------------------------------
export const LIMITES = {
  mensagem: 5000,
  descricao: 2000,
  curto: 200,
  resumo: 400,
  passos: 20,
  passo: 300,
  perguntas: 15,
  legenda: 200,
  chamadas: 25,
  chamada: 300,
  evidencias: 15,
  evidencia: 300,
};

export const SCORE_MINIMO = 85;

// ---------------------------------------------------------------------------
// Seguranca: mascaramento de credenciais
// ---------------------------------------------------------------------------
const MASCARA = '••••••';
const PADROES_CREDENCIAL: RegExp[] = [
  // senha: xxx | password=xxx | pwd -> xxx | token: xxx | secret = xxx
  /\b(senha|password|passwd|pwd|token|secret|segredo|api[_ -]?key|chave de acesso)(\s*(?:[:=]|->)\s*|\s+é\s+)("[^"]*"|'[^']*'|\S+)/gi,
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g,
  /\bksk_[A-Za-z0-9]{8,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, // JWT
  /\b(AKIA|ASIA)[A-Z0-9]{16}\b/g, // chave AWS
];

/** Troca senhas, tokens e chaves por "••••••". Aplicado na entrada E na saida. */
export function mascararCredenciais(texto: string): string {
  let t = texto;
  t = t.replace(PADROES_CREDENCIAL[0], (_m, rotulo: string, sep: string) => `${rotulo}${sep}${MASCARA}`);
  t = t.replace(PADROES_CREDENCIAL[1], (_m, esquema: string) => `${esquema} ${MASCARA}`);
  for (const re of PADROES_CREDENCIAL.slice(2)) t = t.replace(re, MASCARA);
  return t;
}

// ---------------------------------------------------------------------------
// Linguagem promissoria (a ferramenta nao publica nada)
// ---------------------------------------------------------------------------
const PROMISSORIA =
  /[^.!?\n]*\b(vou (publicar|gerar|criar|abrir|enviar|registrar)|estou (gerando|publicando|criando|abrindo|enviando)|irei (publicar|gerar|criar|abrir|enviar)|ticket (foi )?(publicado|criado|aberto) (no|com sucesso)|publicando agora|tarefa (foi )?(criada|aberta) (no|com sucesso))\b[^.!?\n]*[.!?]?/gi;

function semPromessa(texto: string, avisos: Set<string>): string {
  const limpo = texto.replace(PROMISSORIA, '').replace(/[ \t]{2,}/g, ' ').trim();
  if (limpo !== texto.trim()) avisos.add('Frases de "publicação automática" foram removidas: revise no preview e copie.');
  return limpo;
}

// ---------------------------------------------------------------------------
// Saneamento de valores vindos da IA (sempre string, nunca objeto)
// ---------------------------------------------------------------------------
function texto(valor: unknown, max: number, avisos: Set<string>): string {
  let s: string;
  if (valor === null || valor === undefined) s = '';
  else if (typeof valor === 'string') s = valor;
  else if (typeof valor === 'number' || typeof valor === 'boolean') s = String(valor);
  else if (Array.isArray(valor)) s = valor.map((v) => texto(v, max, avisos)).filter(Boolean).join('\n');
  else s = Object.values(valor as Record<string, unknown>).map((v) => texto(v, max, avisos)).filter(Boolean).join('\n');
  s = semPromessa(mascararCredenciais(s), avisos)
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // "Nao informado" e afins contam como vazio (vira pendencia, nao texto).
  if (/^(n[aã]o (informado|identificado|consta|encontrado)|n\/?a|-+|null|undefined|<informar>|\(pendente\))\.?$/i.test(s)) return '';
  if (s.length > max) {
    avisos.add('Alguns campos muito longos foram resumidos no limite permitido.');
    s = `${s.slice(0, max - 1).trimEnd()}…`;
  }
  return s;
}

/** Lista de itens curtos: sem numeracao propria, ate `limite`. */
function lista(valor: unknown, maxItem: number, limite: number, avisos: Set<string>, rotulo: string): string[] {
  const brutos = Array.isArray(valor) ? valor : typeof valor === 'string' ? valor.split(/\n+/) : [];
  const itens = brutos
    .map((p) => texto(p, maxItem, avisos).replace(/^\s*(\d+[.)-]|[-*•])\s*/, '').trim())
    .filter(Boolean);
  if (itens.length > limite) avisos.add(`Mantidos os primeiros ${limite} ${rotulo}.`);
  return itens.slice(0, limite);
}

const passos = (valor: unknown, avisos: Set<string>) => lista(valor, LIMITES.passo, LIMITES.passos, avisos, 'passos');

function perguntasLimpas(valor: unknown, avisos: Set<string>): string[] {
  const brutas = Array.isArray(valor) ? valor : typeof valor === 'string' ? valor.split(/\n+/) : [];
  return brutas
    .map((p) =>
      texto(p, 400, avisos)
        .replace(/^\s*(\d+[.)-]|[-*•])\s*/, '') // a tela numera
        .replace(/\*\*|__|(^|\s)\*(?=\S)|(?<=\S)\*(\s|$)/g, '$1$2') // asteriscos soltos
        .trim(),
    )
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Normalizacao de campos de opcao do template
// ---------------------------------------------------------------------------
function normalizarAmbiente(bruto: string): string {
  if (/homolog/i.test(bruto)) return 'Homologação';
  if (/\bprod/i.test(bruto)) return 'Produção';
  return bruto; // "Outro" ou texto livre (a copia mostra "(X) Outro: texto")
}

function normalizarFrequencia(bruto: string): string {
  if (/pont/i.test(bruto)) return 'Pontual';
  if (/aleat|intermit/i.test(bruto)) return 'Aleatória/Intermitente';
  if (/cont[ií]nu/i.test(bruto)) return 'Contínua';
  return '';
}

function normalizarRealizada(bruto: string): string {
  if (/^(sim|s|yes|true)\b/i.test(bruto)) return 'sim';
  if (/^(n[aã]o|nao|n|no|false)\b/i.test(bruto)) return 'nao';
  return '';
}

// ---------------------------------------------------------------------------
// Pendencias, rubrica e "o que falta"
// ---------------------------------------------------------------------------
const ROTULOS: Record<string, string> = {
  resumo: 'Breve resumo do problema',
  analistaResponsavel: 'Analista técnico responsável',
  modulo: 'Módulo (produto / módulo / tela)',
  artefato: 'Artefato, rotina ou local',
  chamadas: 'Primitivas/chamadas envolvidas (F12, .har)',
  impacto: 'Impacto no cliente (quem ou o que foi afetado)',
  severidade: 'Severidade selecionada',
  justificativaSeveridade: 'Justificativa da severidade',
  contorno: 'Existe contorno temporário?',
  passos: 'Passo a passo da situação no cliente (ou o motivo de não haver)',
  resultadoEsperado: 'Resultado esperado',
  resultadoObtido: 'Resultado obtido',
  ambiente: 'Ambiente do cliente (Produção, Homologação ou Outro)',
  cliente: 'Tenant ou cliente',
  navegador: 'Navegador',
  frequencia: 'Frequência (Pontual, Aleatória/Intermitente ou Contínua)',
  desdeQuando: 'Desde quando ocorre',
  tentativas: 'O que já foi tentado no ambiente do cliente e o resultado',
  evidencias: 'Evidências anexadas',
  dataHora: 'Data e horário aproximado da ocorrência',
  'simulacao.realizada': 'Foi realizada simulação interna?',
  'simulacao.ambiente': 'Simulação interna: ambiente/tenant usado',
  'simulacao.passos': 'Simulação interna: passos executados',
  'simulacao.resultado': 'Simulação interna: resultado',
  'simulacao.motivoNaoSimulou': 'Simulação interna: motivo de não ter simulado',
  'simulacao.etapaParou': 'Simulação interna: etapa em que o teste parou ou divergiu',
  'simulacao.validadoDescartado': 'Simulação interna: o que foi validado ou descartado',
  'simulacao.faltaTestar': 'Simulação interna: o que ainda precisa ser testado',
};

const ROTULOS_DOC: Record<string, string> = {
  artefato: 'Artefatos que precisam ser ajustados e o local no sistema',
  resultadoObtido: 'Descrição do problema da documentação',
};

const ROTULOS_SERVICO: Record<string, string> = {
  cliente: 'Tenant ou cliente',
  origemProblema: 'Origem do problema (o que causou a necessidade do serviço)',
  servicoSolicitado: 'Descrição do serviço solicitado (o que precisa ser realizado)',
  impactoOperacional: 'Impacto ao cliente: Operacional',
  impactoLegal: 'Impacto ao cliente: Legal',
  impactoFinanceiro: 'Impacto ao cliente: Financeiro',
  impactoNegocio: 'Impacto ao cliente: Negócio',
  impacto: 'Impacto ao cliente',
  evidencias: 'Evidências anexadas',
};

const CATEGORIAS_IMPACTO = ['impactoOperacional', 'impactoLegal', 'impactoFinanceiro', 'impactoNegocio'] as const;

function pendenciasDe(tipo: TipoTarefa, c: ConteudoTarefa): Pendencia[] {
  const vazio = (s: string) => !s.trim();
  const out: Pendencia[] = [];
  const add = (campo: string, obrigatoria: boolean) => {
    const rotulo =
      (tipo === 'documentacao' && ROTULOS_DOC[campo]) || (tipo === 'servico' && ROTULOS_SERVICO[campo]) || ROTULOS[campo];
    out.push({ campo, rotulo, obrigatoria });
  };

  if (tipo === 'servico') {
    // Ordem do template de Servico.
    if (vazio(c.tenant) && vazio(c.cliente.nome) && vazio(c.cliente.codigo)) add('cliente', true);
    if (vazio(c.origemProblema)) add('origemProblema', true);
    if (vazio(c.servicoSolicitado)) add('servicoSolicitado', true);
    const semCategorias = CATEGORIAS_IMPACTO.every((k) => vazio(c[k]));
    if (semCategorias && vazio(c.impacto)) add('impacto', true);
    else for (const k of CATEGORIAS_IMPACTO) if (vazio(c[k])) add(k, false);
    if (!c.evidencias.length) add('evidencias', false);
    return out;
  }

  if (tipo === 'documentacao') {
    if (vazio(c.artefato)) add('artefato', true);
    if (vazio(c.resultadoObtido)) add('resultadoObtido', true);
    return out;
  }

  // Ordem do template.
  if (vazio(c.resumo)) add('resumo', false);
  if (vazio(c.analistaResponsavel)) add('analistaResponsavel', false);
  if (vazio(c.modulo)) add('modulo', false);
  if (vazio(c.artefato)) add('artefato', true);
  if (!c.chamadas.length) add('chamadas', false);
  if (vazio(c.impacto)) add('impacto', true);
  if (vazio(c.severidade)) add('severidade', false);
  else if (vazio(c.justificativaSeveridade)) add('justificativaSeveridade', false);
  if (vazio(c.contorno)) add('contorno', false);
  if (!c.passos.length && vazio(c.motivoSemPassos)) add('passos', true);
  if (vazio(c.resultadoEsperado)) add('resultadoEsperado', true);
  if (vazio(c.resultadoObtido)) add('resultadoObtido', true);
  if (vazio(c.ambiente)) add('ambiente', true);
  if (vazio(c.tenant) && vazio(c.cliente.nome) && vazio(c.cliente.codigo)) add('cliente', true);
  if (vazio(c.navegador)) add('navegador', false);
  if (vazio(c.frequencia)) add('frequencia', false);
  if (vazio(c.desdeQuando)) add('desdeQuando', false);
  if (vazio(c.tentativas)) add('tentativas', false);
  if (!c.evidencias.length) add('evidencias', false);
  if (vazio(c.dataHora)) add('dataHora', false);

  const s = c.simulacao;
  if (!s.realizada) add('simulacao.realizada', true);
  else if (s.realizada === 'sim') {
    if (vazio(s.ambiente) && vazio(s.tenant)) add('simulacao.ambiente', true);
    if (!s.passos.length) add('simulacao.passos', true);
    if (vazio(s.resultado)) add('simulacao.resultado', true);
    if (vazio(s.etapaParou)) add('simulacao.etapaParou', false);
    if (vazio(s.validadoDescartado)) add('simulacao.validadoDescartado', false);
    if (vazio(s.faltaTestar)) add('simulacao.faltaTestar', false);
  } else if (vazio(s.motivoNaoSimulou)) {
    add('simulacao.motivoNaoSimulou', true);
  }
  return out;
}

/** Rubrica fixa (100 pontos). */
function pontuar(tipo: TipoTarefa, c: ConteudoTarefa, temEvidencia: boolean): ItemScore[] {
  const tem = (s: string) => !!s.trim();

  if (tipo === 'documentacao') {
    return [
      { item: 'Tipo definido', pontos: 10, maximo: 10 },
      { item: 'Artefatos', pontos: tem(c.artefato) ? 25 : 0, maximo: 25 },
      { item: 'Descrição do problema da documentação', pontos: tem(c.resultadoObtido) ? 40 : 0, maximo: 40 },
      { item: 'Nova documentação / solução', pontos: tem(c.novaDocumentacao) || tem(c.solucao) ? 15 : 0, maximo: 15 },
      { item: 'Origem / página da documentação', pontos: tem(c.origem) || tem(c.paginaDocumentacao) ? 10 : 0, maximo: 10 },
    ];
  }
  if (tipo === 'servico') {
    const categorias = CATEGORIAS_IMPACTO.filter((k) => tem(c[k])).length;
    const impactoPts = categorias ? categorias * 5 : tem(c.impacto) ? 5 : 0;
    return [
      { item: 'Tipo definido', pontos: 10, maximo: 10 },
      { item: 'Tenant/Cliente', pontos: tem(c.tenant) || tem(c.cliente.nome) || tem(c.cliente.codigo) ? 15 : 0, maximo: 15 },
      { item: 'Origem do problema', pontos: tem(c.origemProblema) ? 20 : 0, maximo: 20 },
      { item: 'Serviço solicitado', pontos: tem(c.servicoSolicitado) ? 25 : 0, maximo: 25 },
      { item: 'Impacto ao cliente', pontos: impactoPts, maximo: 20 },
      { item: 'Evidências (print, anexo ou log)', pontos: temEvidencia ? 10 : 0, maximo: 10 },
    ];
  }
  const passosPts =
    c.passos.length >= 2 ? 15 : c.passos.length === 1 ? 8 : tem(c.motivoSemPassos) ? 8 : 0;
  const s = c.simulacao;
  const simPts =
    s.realizada === 'sim'
      ? Math.round(([tem(s.ambiente) || tem(s.tenant), s.passos.length > 0, tem(s.resultado)].filter(Boolean).length / 3) * 10)
      : s.realizada === 'nao' && tem(s.motivoNaoSimulou)
        ? 5
        : 0;
  return [
    { item: 'Tipo definido', pontos: 10, maximo: 10 },
    { item: 'Artefato, rotina ou local', pontos: tem(c.artefato) ? 10 : 0, maximo: 10 },
    { item: 'Impacto no cliente', pontos: tem(c.impacto) ? 10 : 0, maximo: 10 },
    { item: 'Ambiente do cliente', pontos: tem(c.ambiente) ? 5 : 0, maximo: 5 },
    { item: 'Tenant/Cliente', pontos: tem(c.tenant) || tem(c.cliente.nome) || tem(c.cliente.codigo) ? 10 : 0, maximo: 10 },
    { item: 'Passo a passo do cliente', pontos: passosPts, maximo: 15 },
    { item: 'Resultado obtido', pontos: tem(c.resultadoObtido) ? 10 : 0, maximo: 10 },
    { item: 'Resultado esperado', pontos: tem(c.resultadoEsperado) ? 10 : 0, maximo: 10 },
    { item: 'Simulação interna', pontos: simPts, maximo: 10 },
    { item: 'Primitivas/chamadas (F12, .har)', pontos: c.chamadas.length ? 5 : 0, maximo: 5 },
    { item: 'Evidência (print, log ou contextId)', pontos: temEvidencia ? 5 : 0, maximo: 5 },
  ];
}

/** A pergunta da IA ja trata desta pendencia? (palavras-chave por campo) */
function cobrePendencia(campo: string, pergunta: string): boolean {
  const q = pergunta.toLowerCase();
  const sim = /simula/.test(q);
  switch (campo) {
    case 'resumo': return /resumo/.test(q);
    case 'analistaResponsavel': return /analista/.test(q);
    case 'modulo': return /m[oó]dulo|produto/.test(q);
    case 'artefato': return !sim && /artefato|rotina|tela|local/.test(q);
    case 'chamadas': return /chamada|primitiva|f12|\.har/.test(q);
    case 'impacto': return /impacto|afetad/.test(q);
    case 'origemProblema': return /causou|origem|motivo d/.test(q);
    case 'servicoSolicitado': return /servi[cç]o|realizad|executar|solicit/.test(q);
    case 'impactoOperacional': return /operacional/.test(q);
    case 'impactoLegal': return /legal/.test(q);
    case 'impactoFinanceiro': return /financeir/.test(q);
    case 'impactoNegocio': return /neg[oó]cio/.test(q);
    case 'severidade': return /severidade/.test(q);
    case 'justificativaSeveridade': return /justificativa/.test(q);
    case 'contorno': return /contorno/.test(q);
    case 'passos': return !sim && /passo|caminho/.test(q);
    case 'resultadoEsperado': return /esperad|corrig|complement/.test(q);
    case 'resultadoObtido': return !sim && /obtido|resultado atual|acontece|comportamento|mensagem|errad|problema/.test(q);
    case 'ambiente': return !sim && /produ|homolog|ambiente/.test(q);
    case 'cliente': return !sim && /cliente|tenant/.test(q);
    case 'navegador': return /navegador|browser/.test(q);
    case 'frequencia': return /frequ[eê]ncia|intermit|pontual/.test(q);
    case 'desdeQuando': return /desde quando|in[ií]cio d/.test(q);
    case 'tentativas': return /tentad|tentativa|j[aá] foi/.test(q);
    case 'evidencias': return /evid[eê]ncia|anex/.test(q);
    case 'dataHora': return /hor[aá]rio|data e hora|data\/hora/.test(q);
    case 'simulacao.realizada': return sim && /realiz|foi feita|houve/.test(q);
    case 'simulacao.ambiente': return sim && /ambiente|base|tenant|vers/.test(q);
    case 'simulacao.passos': return sim && /passo/.test(q);
    case 'simulacao.resultado': return sim && /resultado|reproduz/.test(q);
    case 'simulacao.motivoNaoSimulou': return sim && /motivo|n[aã]o foi poss/.test(q);
    case 'simulacao.etapaParou': return sim && /etapa|parou/.test(q);
    case 'simulacao.validadoDescartado': return sim && /validad|descartad/.test(q);
    case 'simulacao.faltaTestar': return sim && /testar|falta/.test(q);
    default: return false;
  }
}

/** Texto padrao de "o que falta" para cada pendencia que a IA nao citou. */
function perguntaPadrao(p: Pendencia, tipo: TipoTarefa): string {
  const m: Record<string, string> = {
    resumo: 'Informar o breve resumo do problema.',
    analistaResponsavel: 'Informar o analista técnico responsável.',
    modulo: 'Informar o módulo (produto / módulo / tela).',
    artefato: 'Informar o artefato, rotina, tela, relatório ou serviço relacionado ao problema.',
    chamadas: 'Anexar o .har ou os prints do F12 com as primitivas/chamadas executadas.',
    impacto: 'Informar o impacto no cliente (quem ou o que foi afetado e se o trabalho está impedido).',
    origemProblema: 'Informar o que causou a necessidade deste serviço.',
    servicoSolicitado: 'Informar o que precisa ser realizado.',
    impactoOperacional: 'Informar o impacto Operacional caso a solicitação não seja atendida.',
    impactoLegal: 'Informar o impacto Legal caso a solicitação não seja atendida.',
    impactoFinanceiro: 'Informar o impacto Financeiro caso a solicitação não seja atendida.',
    impactoNegocio: 'Informar o impacto de Negócio caso a solicitação não seja atendida.',
    severidade: 'Informar a severidade selecionada.',
    justificativaSeveridade: 'Informar a justificativa da severidade.',
    contorno: 'Informar se existe contorno temporário.',
    passos: 'Informar o passo a passo executado no cliente (ou o motivo de não ser possível registrá-lo).',
    resultadoEsperado: 'Informar o resultado esperado.',
    resultadoObtido: 'Informar o resultado obtido (mensagem, valor ou comportamento exibido).',
    ambiente: 'Informar se o ambiente do cliente é Produção, Homologação ou outro.',
    cliente: 'Informar o tenant e/ou o cliente (nome e código).',
    navegador: 'Informar o navegador usado pelo cliente.',
    frequencia: 'Informar a frequência: pontual, aleatória/intermitente ou contínua.',
    desdeQuando: 'Informar desde quando o problema ocorre.',
    tentativas: 'Informar o que já foi tentado no ambiente do cliente e o resultado.',
    evidencias: 'Informar quais evidências foram anexadas (logs, prints, arquivos).',
    dataHora: 'Informar a data e o horário aproximado da ocorrência.',
    'simulacao.realizada': 'Informar se foi realizada simulação interna.',
    'simulacao.ambiente': 'Informar o ambiente/tenant interno usado na simulação.',
    'simulacao.passos': 'Descrever os passos executados na simulação interna.',
    'simulacao.resultado': 'Informar o resultado da simulação interna.',
    'simulacao.motivoNaoSimulou': 'Informar o motivo de não ter sido possível simular e o que foi testado.',
    'simulacao.etapaParou': 'Informar em qual etapa o teste da simulação parou ou divergiu.',
    'simulacao.validadoDescartado': 'Informar o que foi validado ou descartado na simulação.',
    'simulacao.faltaTestar': 'Informar o que ainda precisa ser testado.',
  };
  if (tipo === 'servico' && p.campo === 'impacto') {
    return 'Informar os impactos caso a solicitação não seja atendida: Operacional, Legal, Financeiro e Negócio.';
  }
  if (tipo === 'documentacao' && p.campo === 'artefato') {
    return 'Informar os artefatos da documentação que precisam ser ajustados e o local no sistema.';
  }
  if (tipo === 'documentacao' && p.campo === 'resultadoObtido') {
    return 'Descrever o problema percebido na documentação.';
  }
  return m[p.campo] ?? `Informar: ${p.rotulo}.`;
}

/**
 * Valida e completa a resposta da IA. `bruto` e o JSON devolvido pelo agente.
 * numerosImagens: imagens existentes no caso (para descartar citacoes inventadas).
 */
export function validarTarefa(
  bruto: any,
  tipo: TipoTarefa,
  abertoPor: string,
  numerosImagens: Set<number>,
): RascunhoTarefa {
  const avisos = new Set<string>();
  const b = bruto && typeof bruto === 'object' ? bruto : {};
  const cli = b.cliente && typeof b.cliente === 'object' ? b.cliente : { nome: b.cliente };
  const sim = b.simulacao && typeof b.simulacao === 'object' ? b.simulacao : {};
  const doc = tipo === 'documentacao';
  const srv = tipo === 'servico';
  const t = (v: unknown, max: number = LIMITES.curto) => texto(v, max, avisos);
  // Campos que existem em Incidente/Erro e em Servico (chamadas, evidencias, impacto livre): zerados so em Documentacao.
  const naoDoc = <T>(valor: T, vazio: T): T => (doc ? vazio : valor);
  // O que so existe no template de incidente e zerado em Documentacao e em Servico.
  const inc = <T>(valor: T, vazio: T): T => (doc || srv ? vazio : valor);
  // Servico: a IA pode devolver impacto como objeto {operacional, legal, financeiro, negocio}.
  const impObj = srv && b.impacto && typeof b.impacto === 'object' && !Array.isArray(b.impacto) ? b.impacto : {};
  const impCat = (k: string, alt: string) => t(b[k], LIMITES.descricao) || t(impObj[alt], LIMITES.descricao);
  const impactoLivre = srv && Object.keys(impObj).length ? '' : t(b.impacto, LIMITES.descricao);

  // Nomes antigos que a IA ainda possa devolver.
  const resultadoObtido = t(b.resultadoObtido, LIMITES.descricao) || t(b.resultadoAtual, LIMITES.descricao);
  const modulo = t(b.modulo) || t(b.contexto);

  const passosSim = inc(passos(sim.passos, avisos), [] as string[]);
  const resultadoSim = inc(t(sim.resultado, LIMITES.descricao), '');
  const motivoNaoSimulou = inc(t(sim.motivoNaoSimulou, LIMITES.descricao), '');
  let realizada = inc(normalizarRealizada(t(sim.realizada)), '');
  if (!doc && !srv && !realizada) {
    if (passosSim.length && resultadoSim) realizada = 'sim';
    else if (motivoNaoSimulou && !passosSim.length && !resultadoSim) realizada = 'nao';
  }

  const conteudo: ConteudoTarefa = {
    resumo: t(b.resumo, LIMITES.resumo),
    analistaResponsavel: t(b.analistaResponsavel),
    modulo,
    artefato: t(b.artefato, LIMITES.descricao),
    chamadas: naoDoc(lista(b.chamadas, LIMITES.chamada, LIMITES.chamadas, avisos, 'chamadas'), [] as string[]),
    impacto: naoDoc(impactoLivre, ''),
    severidade: inc(t(b.severidade), ''),
    justificativaSeveridade: inc(t(b.justificativaSeveridade, LIMITES.descricao), ''),
    contorno: inc(t(b.contorno, LIMITES.descricao), ''),
    passos: inc(passos(b.passos, avisos), [] as string[]),
    motivoSemPassos: inc(t(b.motivoSemPassos, LIMITES.descricao), ''),
    resultadoEsperado: inc(t(b.resultadoEsperado, LIMITES.descricao), ''),
    resultadoObtido,
    ambiente: inc(normalizarAmbiente(t(b.ambiente)), ''),
    tenant: t(b.tenant),
    cliente: { nome: t(cli.nome), codigo: t(cli.codigo) },
    navegador: inc(t(b.navegador), ''),
    frequencia: inc(normalizarFrequencia(t(b.frequencia)), ''),
    desdeQuando: inc(t(b.desdeQuando), ''),
    tentativas: inc(t(b.tentativas, LIMITES.descricao), ''),
    evidencias: naoDoc(lista(b.evidencias, LIMITES.evidencia, LIMITES.evidencias, avisos, 'evidências'), [] as string[]),
    dataHora: inc(t(b.dataHora), ''),
    evidenciaNaoObtida: inc(t(b.evidenciaNaoObtida, LIMITES.descricao), ''),
    integracao: inc(t(b.integracao), ''),
    comportamentoIntegracao: inc(t(b.comportamentoIntegracao, LIMITES.descricao), ''),
    simulacao: {
      realizada,
      ambiente: inc(t(sim.ambiente), ''),
      tenant: inc(t(sim.tenant), ''),
      passos: passosSim,
      resultado: resultadoSim,
      etapaParou: inc(t(sim.etapaParou, LIMITES.descricao), ''),
      validadoDescartado: inc(t(sim.validadoDescartado, LIMITES.descricao) || t(sim.conclusao, LIMITES.descricao), ''),
      motivoNaoSimulou,
      faltaTestar: inc(t(sim.faltaTestar, LIMITES.descricao), ''),
    },
    paginaDocumentacao: doc ? t(b.paginaDocumentacao, 500) : '',
    novaDocumentacao: doc ? t(b.novaDocumentacao, LIMITES.descricao) : '',
    solucao: doc ? t(b.solucao, LIMITES.descricao) : '',
    origem: doc ? t(b.origem) : '',
    origemProblema: srv ? t(b.origemProblema, LIMITES.descricao) : '',
    servicoSolicitado: srv ? t(b.servicoSolicitado, LIMITES.descricao) : '',
    impactoOperacional: srv ? impCat('impactoOperacional', 'operacional') : '',
    impactoLegal: srv ? impCat('impactoLegal', 'legal') : '',
    impactoFinanceiro: srv ? impCat('impactoFinanceiro', 'financeiro') : '',
    impactoNegocio: srv ? impCat('impactoNegocio', 'negocio') || t(impObj['negócio'], LIMITES.descricao) : '',
    imagens: (Array.isArray(b.imagens) ? b.imagens : [])
      .map((i: any) => {
        const sec = i?.secao === 'resultadoAtual' ? 'resultadoObtido' : i?.secao;
        return {
          numero: Number(i?.numero),
          legenda: texto(i?.legenda, LIMITES.legenda, avisos),
          secao: (SECOES_IMAGEM as readonly string[]).includes(sec) ? (sec as SecaoImagem) : 'evidencias',
        };
      })
      .filter((i: ImagemCitada) => Number.isInteger(i.numero) && numerosImagens.has(i.numero))
      .filter((i: ImagemCitada, idx: number, arr: ImagemCitada[]) => arr.findIndex((x) => x.numero === i.numero) === idx)
      .slice(0, 10),
  };
  // Documentacao so tem ARTEFATOS e a descricao do problema: print em outra secao vai para a descricao.
  if (doc) {
    for (const i of conteudo.imagens) if (i.secao !== 'artefatos') i.secao = 'resultadoObtido';
  }
  // Servico so tem a secao EVIDENCIAS: todo print vai para la.
  if (srv) for (const i of conteudo.imagens) i.secao = 'evidencias';

  // Segregacao: passo da simulacao repetido nos passos do cliente e removido.
  if (conteudo.simulacao.passos.length) {
    const daSimulacao = new Set(conteudo.simulacao.passos.map((p) => p.toLowerCase()));
    const antes = conteudo.passos.length;
    conteudo.passos = conteudo.passos.filter((p) => !daSimulacao.has(p.toLowerCase()));
    if (conteudo.passos.length < antes) avisos.add('Passos da simulação interna foram retirados dos passos do cliente.');
  }

  const pendencias = pendenciasDe(tipo, conteudo);
  const detalheScore = pontuar(tipo, conteudo, conteudo.imagens.length > 0 || numerosImagens.size > 0 || conteudo.evidencias.length > 0);
  const score = detalheScore.reduce((s, i) => s + i.pontos, 0);

  // Toda pendencia aparece em "o que falta": se a IA nao citou, entra o texto padrao.
  // Obrigatorias primeiro (o corte por LIMITES.perguntas nunca esconde uma obrigatoria).
  const perguntas = perguntasLimpas(b.perguntas, avisos);
  const ordenadas = [...pendencias].sort((x, y) => Number(y.obrigatoria) - Number(x.obrigatoria));
  for (const p of ordenadas) {
    if (!perguntas.some((q) => cobrePendencia(p.campo, q))) perguntas.push(perguntaPadrao(p, tipo));
  }

  return {
    tipo,
    tipoRotulo: ROTULO_TIPO[tipo],
    abertoPor,
    conteudo,
    perguntas: perguntas.slice(0, LIMITES.perguntas),
    pendencias,
    score,
    detalheScore,
    status: score >= SCORE_MINIMO && !pendencias.some((p) => p.obrigatoria) ? 'adequado' : 'incompleto',
    avisos: [...avisos],
  };
}
