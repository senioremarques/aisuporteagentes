import { guardrailsTexto } from './guardrails.js';

/**
 * Monta o prompt do agente Investigador de Logs (headless, via kiro-cli).
 *
 * Dois Kibanas, expostos como DOIS MCPs (ambos sempre disponiveis no agente):
 *   - logs-platform  -> OpenSearch, Kibana da Plataforma Senior X
 *                       (https://kibana.platform.senior.com.br:8443), index logstash-*,
 *                       campo de mensagem `log`, id de correlacao `contextId`. Tem Kong (kong-*).
 *   - logs-legacy    -> ElasticSearch, Kibana do Legado HCM
 *                       (https://hcm-kibana.senior.com.br:8443), index hcm-wildfly-*,
 *                       campo de mensagem `message`, id de correlacao `requestId`.
 *
 * O agente ESCOLHE o Kibana pela natureza do problema e, se nao achar, tenta o outro.
 * A `fonte` (quando o analista seleciona no formulario) e apenas a SUGESTAO DE INICIO.
 * No modo chat (texto livre) nao ha selecao: o agente decide pela pergunta.
 *
 * A resposta e TEXTO (Markdown), no formato definido no investigador-logs.md.
 */
export interface InvestigadorLogsInput {
  /** 'opensearch' (Plataforma) ou 'elastic' (Legado HCM). Apenas sugestao de inicio. */
  fonte: 'opensearch' | 'elastic';
  /** Index pattern selecionado (ex.: logstash-*, kong-*, hcm-wildfly-*). Opcional. */
  indexPattern?: string;
  /** Modo de busca. */
  modo: 'id' | 'lucene';
  /** contextId (OpenSearch) ou requestId (Elastic) — modo 'id'. */
  correlationId?: string;
  /** Tenant (reduz escopo em ambos os modos). */
  tenant?: string;
  /** Trecho da mensagem de erro — modo 'lucene'. */
  mensagemErro?: string;
  /** Periodo (ex.: 'now-24h', '11/11/2026 09:00 ate 09:30'). Opcional. */
  periodo?: string;
  /** Primitiva (campo `primitive` da Plataforma; ex.: evaluateEmployeeChangePendencies). Opcional. */
  primitiva?: string;
  /** Usuario (campo `user` do log, e-mail exato; so Plataforma). Opcional. */
  usuarioLog?: string;
  /** Observacoes livres do usuario. Opcional. */
  observacoes?: string;
  /**
   * Fontes a CRUZAR com o log (o log em si e sempre consultado). O analista
   * escolhe por checkbox. Default: codigo + documentacao (comportamento historico).
   */
  fontes?: { codigo: boolean; documentacao: boolean; kcs: boolean };
  /**
   * Etapa do fluxo em DUAS fases (evita timeout em workspace grande):
   *  - 'logs' (1a mensagem): SO busca/extrai os logs e, no fim, OFERECE ao analista
   *    analisar o codigo. Nao toca em codigo/doc aqui — rapido e sem risco de travar.
   *  - 'completa' (continuacao, apos o "sim"): cruza com codigo/doc usando os dados
   *    de log ja extraidos na etapa anterior (contexto preservado pelo chat).
   * Default 'completa' para nao mudar o comportamento de quem nao usa o fluxo em etapas.
   */
  etapa?: 'logs' | 'completa';
}

export function montarPromptInvestigadorLogs(inp: InvestigadorLogsInput): string {
  const ehOpen = inp.fonte === 'opensearch';
  const sugestao = ehOpen ? 'logs-platform (Plataforma Senior X)' : 'logs-legacy (Legado HCM)';
  const idInformado = inp.correlationId?.trim();

  const etapa = inp.etapa ?? 'completa';
  const fontesEscolhidas = inp.fontes ?? { codigo: true, documentacao: true, kcs: false };
  // ETAPA 'logs': so o log, sem cruzar nada (nem codigo nem doc). A analise de
  // codigo/doc fica para a etapa seguinte, disparada pelo analista — isso evita a
  // fase de codigo (indice/grep) travar a extracao de log, que e rapida e segura.
  const fontes = etapa === 'logs' ? { codigo: false, documentacao: false, kcs: false } : fontesEscolhidas;
  const cruzamentos = [
    fontes.codigo ? 'o codigo-fonte' : null,
    fontes.documentacao ? 'a documentacao oficial' : null,
    fontes.kcs ? 'a base de conhecimento (KCS)' : null,
  ].filter(Boolean);
  const textoCruzar = cruzamentos.length ? cruzamentos.join(', ') : 'nenhuma fonte adicional (apenas o log)';

  // Secoes condicionais conforme as fontes escolhidas.
  const extra = (cond: boolean, s: string) => (cond ? [s] : []);
  const secoes =
    etapa === 'logs'
      ? [
          'O que aconteceu',
          'Evidências do log',
          'Causa provável (pelo log)',
          'Próximo passo sugerido',
        ]
      : [
          'O que aconteceu',
          'Causa provável',
          ...extra(fontes.documentacao, 'Comportamento esperado (doc, com link)'),
          ...extra(fontes.codigo && fontes.documentacao, 'Divergência código x doc'),
          ...extra(fontes.kcs, 'Base de conhecimento (KCS)'),
          'Próximo passo sugerido',
        ];

  const objetivo =
    etapa === 'logs'
      ? 'Investiga erros nos Kibanas. NESTA ETAPA, foque APENAS em localizar e extrair os logs; NAO analise codigo-fonte nem documentacao agora.'
      : `Investiga erros nos Kibanas e explica a causa, cruzando com ${textoCruzar}.`;

  const linhas: string[] = [
    `Voce e o agente Investigador de Logs da Senior. ${objetivo}`,
    ...guardrailsTexto(fontes, 'O que aconteceu'),
    `Secoes da resposta, nesta ordem: ${secoes.map((s) => `## ${s}`).join('; ')}.`,
    '',
    '### FERRAMENTAS DE LOG (voce TEM as DUAS; use a certa e, se nao achar, tente a outra)',
    'Existem DOIS Kibanas, cada um exposto como um MCP proprio. AMBOS estao disponiveis para',
    'voce nesta sessao. NUNCA afirme que um deles "nao existe" - os dois estao configurados.',
    '',
    '1) MCP `logs-platform` — Kibana da PLATAFORMA Senior X (OpenSearch).',
    '   - Kibana: https://kibana.platform.senior.com.br:8443 | index: logstash-* (e kong-* p/ HTTP)',
    '   - campo de mensagem: `log` | id de correlacao: `contextId`',
    '   - USE para: Painel de Gestao, telas/servicos da Plataforma X (HCM X, Folha X, microservicos',
    '     snr-*), erros de API/Kong, autenticacao/keycloak, tenant SaaS. Na DUVIDA, comece por aqui.',
    '',
    '2) MCP `logs-legacy` — Kibana do LEGADO HCM (ElasticSearch/Wildfly).',
    '   - Kibana: https://hcm-kibana.senior.com.br:8443 | index: hcm-wildfly-*',
    '   - campo de mensagem: `message` | id de correlacao: `requestId`',
    '   - USE para: telas do legado (Vetorh/FR*/G5), rotinas Wildfly, processos do HCM legado.',
    '',
    'REGRA DE OURO (anti-retorno-vazio): se a busca num Kibana der 0 resultados para o',
    'tenant/usuario/erro, isso NAO encerra a investigacao - pode ser o Kibana errado. SEMPRE',
    'repita a mesma busca no OUTRO MCP antes de concluir "nao encontrei". Um problema de acesso',
    'ao Painel de Gestao, por exemplo, pode gerar log na Plataforma (keycloak/tenant) E/OU no',
    'legado. So declare "nao localizado" depois de ter buscado nos DOIS Kibanas.',
    `SUGESTAO DE INICIO (do formulario, pode trocar): ${sugestao}.`,
    '',
    '### KONG (requisicoes HTTP da Plataforma, so producao)',
    'Se o erro for HTTP (4xx/5xx, "Bad Request", timeout de API) ou houver primitiva e o Logstash',
    'nao mostrar o erro, use platform_search_kong_requests (status_range "4xx"/"5xx" ou status_code,',
    'primitive_name, tenant, time_range) e, para',
    'ligar o 500 do Kong ao log detalhado, platform_correlate_kong_logstash. Nao use Kong no legado.',
  ];

  // Busca PRONTA: o Hub (codigo, sem IA) monta a 1a chamada com os campos que o analista
  // informou (como no Kibana: periodo + tenant + primitiva + mensagem). A IA so executa,
  // sem gastar rodadas descobrindo tenant ou testando janelas de 10/15/20 dias.
  const periodo = inp.periodo?.trim();
  const msg = inp.mensagemErro?.trim();
  const temCampos = !!(idInformado || inp.tenant || inp.primitiva || inp.usuarioLog || msg);
  // L6: o modelo nao sabe a data de hoje (chegou a dizer que "11/11 e data futura"). Informa o agora de Brasilia.
  const agoraBr = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'full', timeStyle: 'short' });
  linhas.push('', `### DATA E HORA ATUAIS (Brasilia): ${agoraBr}. Datas ate hoje NAO sao futuras; use time_range relativo quando possivel.`);
  if (temCampos) {
    const argsPlat: Record<string, unknown> = { time_range: periodo || 'now-24h' };
    const argsLeg: Record<string, unknown> = { time_range: periodo || 'now-24h' };
    if (idInformado) {
      argsPlat.context_id = idInformado;
      argsLeg.request_id = idInformado;
    }
    if (inp.tenant) argsPlat.tenant = argsLeg.tenant = inp.tenant;
    if (inp.primitiva) argsPlat.primitive = inp.primitiva;
    if (inp.usuarioLog) argsPlat.user = inp.usuarioLog;
    if (msg) argsPlat.message_contains = argsLeg.message_contains = msg;
    if (!idInformado) argsPlat.log_level = argsLeg.log_level = 'ERROR';
    argsPlat.size = argsLeg.size = 20;
    argsPlat.exclude_common_errors = argsLeg.exclude_common_errors = true;
    linhas.push(
      '',
      '### PRIMEIRA BUSCA (PRONTA: campos informados pelo analista, valores EXATOS)',
      `- logs-platform -> platform_search_logs ${JSON.stringify(argsPlat)}`,
      `- logs-legacy   -> legacy_search_logs ${JSON.stringify(argsLeg)}`,
      'Faca PRIMEIRO a chamada do Kibana sugerido (ou as duas em paralelo, se nao souber qual).',
      'NAO rode discover_services_structure/analyze_patterns antes: os filtros ja estao certos.',
      'So se vier 0: remova UM filtro por vez (primeiro a mensagem, depois a primitiva) e, por',
      'ultimo, amplie o periodo; diga qual filtro zerou a busca.',
    );
  }
  if (!inp.tenant && !idInformado) {
    linhas.push(
      '',
      '### COMO DESCOBRIR O TENANT/USUARIO CERTOS (tenant nao informado)',
      'O tenant no indice costuma ser um dominio (ex.: "empresacombr"), nao o nome amigavel.',
      '1) rode analyze_patterns por `tenant` para ver os tenants reais; 2) tente variacoes (com/sem',
      '".com.br", sem pontos) e o campo `user` por prefixo do e-mail; 3) se nada, diga qual filtro',
      'falhou e o que precisa do analista (tenant exato / login), em vez de so "0 resultados".',
    );
  }

  if (inp.modo === 'id' && idInformado) {
    linhas.push('', '### BUSCA POR ID DE CORRELACAO');
    linhas.push(`- id informado: ${idInformado}`);
    linhas.push('- Busque `contextId.keyword = "<id>"` no logs-platform E `requestId.keyword = "<id>"`');
    linhas.push('  no logs-legacy (o mesmo id pode estar em qualquer um dos dois).');
    if (inp.tenant) linhas.push(`- tenant (reduz escopo): ${inp.tenant}`);
  } else {
    linhas.push('', '### BUSCA POR TENANT + MENSAGEM / SINTOMA');
    linhas.push(`- tenant: ${inp.tenant || '(nao informado — descubra pelo passo acima)'}`);
    linhas.push(`- mensagem/sintoma: ${inp.mensagemErro || '(nao informada — derive da pergunta/print)'}`);
    if (inp.primitiva) linhas.push(`- primitiva (campo primitive, so Plataforma): ${inp.primitiva}`);
    linhas.push('- Monte a expressao com o campo certo de CADA Kibana: no logs-platform use `log`,');
    linhas.push('  no logs-legacy use `message`. Ex.: tenant:"<t>" AND log:*<erro>* (platform) /');
    linhas.push('  tenant:"<t>" AND message:*<erro>* (legacy).');
  }

  if (inp.indexPattern) linhas.push(`- index pattern sugerido: ${inp.indexPattern} (ajuste ao Kibana usado)`);
  if (inp.periodo) linhas.push(`- periodo: ${inp.periodo}`);
  if (inp.observacoes) linhas.push('', '### OBSERVACOES', inp.observacoes);

  // ETAPA 'logs': extrai bem os campos e, no fim, OFERECE a analise de codigo.
  if (etapa === 'logs') {
    const querCodigo = fontesEscolhidas.codigo;
    const querDoc = fontesEscolhidas.documentacao;
    linhas.push(
      '',
      '### ESTA ETAPA = SOMENTE LOGS (rapida, nao trava)',
      'Seu trabalho agora e localizar o(s) log(s) e EXTRAIR os campos uteis, SEM abrir codigo',
      'nem documentacao. Em "Evidências do log", liste de forma objetiva, por ocorrencia:',
      '  - timestamp, level (INFO/WARN/ERROR), tenant, user;',
      '  - servico (kubernetes.labels.service), module/domain, primitive;',
      '  - contextId/requestId; e a mensagem (campo `log`/`message`) completa do erro.',
      'Em "Causa provável (pelo log)", explique o que o log indica (ex.: BAD_REQUEST, parametro',
      'de configuracao, passo de fluxo inexistente), SEM afirmar causa de codigo.',
      'Em "Próximo passo sugerido", a ULTIMA linha da resposta DEVE ser exatamente esta pergunta,',
      'em bloco separado e em negrito:',
      querCodigo || querDoc
        ? '  **Deseja que eu analise o código-fonte agora com os dados extraídos dos logs? Responda "sim" para eu localizar o serviço/primitiva no repositório e cruzar com a documentação.**'
        : '  **Deseja que eu aprofunde a investigação (ex.: outros logs, Kong, outro período)? Responda com o que precisa.**',
      'NAO comece a analisar codigo nesta mensagem mesmo que o analista tenha marcado as fontes;',
      'isso acontece so na proxima mensagem, se ele confirmar.',
    );
  }

  // T5: o log SEMPRE aponta o servico (kubernetes.labels.service), a primitiva e, as
  // vezes, a API. Use isso para MIRAR o repositorio certo em vez de varrer todos.
  // Do log ao codigo. As regras de indice/leitura/orcamento ja vem de guardrailsTexto (iguais
  // aos demais agentes); aqui so o elo log -> repo. Na etapa 2 do chat o Hub ja entrega os
  // REPOSITORIOS-ALVO resolvidos (etapa2-investigador.ts).
  if (fontes.codigo) {
    linhas.push(
      '',
      '### DO LOG AO CODIGO (nao varra todos os repos)',
      'O log da Plataforma traz o SERVICO em `kubernetes.labels.service`, o module/domain e a',
      '`primitive`; o do Legado traz a classe/thread. Se o prompt tiver "REPOSITORIOS-ALVO", use-os.',
      'Senao, ache "servico=<service-do-log>" em "Produto Hub Especialistas IA/Agentes/mapa-servicos.md"',
      '(uma leitura) e va direto ao repo. Repo fora do workspace: escreva "REPO_NAO_ENCONTRADO: <repo>".',
      'Busque a primitiva/classe pelo search_graph (nome simples) no project= desse repo.',
    );
  }

  return linhas.filter((l) => l !== undefined).join('\n');
}
