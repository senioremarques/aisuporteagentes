import { guardrailsTexto, pastaKcs, secaoPontos, type Fontes } from './guardrails.js';

/**
 * Montador UNICO dos agentes de consulta (texto Markdown):
 *  - consulta-codigo          -> o que a rotina/tela faz (codigo = fonte principal)
 *  - consulta-documentacao    -> o assunto esta documentado? (documentacao = principal)
 *  - consulta-kcs             -> existe artigo? precisa criar? (KCS = principal)
 *  - codigo-x-documentacao    -> de-para entre codigo (producao) e documentacao
 *
 * Cada agente tem fontes FIXAS (sempre consultadas) e pode receber as demais
 * fontes como opcionais. Nada aqui e especifico de produto.
 */

export type IdAgenteConsulta =
  | 'consulta-codigo'
  | 'consulta-documentacao'
  | 'consulta-kcs'
  | 'codigo-x-documentacao';

export interface ConsultaInput {
  /** Pergunta, duvida do cliente ou tema. Pode vir vazio quando ha ticket. */
  pergunta?: string;
  produtoModulo?: string;
  /** Pagina da documentacao conhecida (opcional). */
  paginaDoc?: string;
  /** Texto do ticket anexado (opcional). */
  ticket?: string;
  observacoes?: string;
  /** Pontos que a resposta precisa cobrir (dicas do analista; opcional). */
  pontos?: string;
  /** Fontes opcionais escolhidas na tela (as fixas do agente sao forcadas). */
  fontes: Fontes;
  /** Apenas consulta-kcs. */
  acaoKcs?: 'verificar' | 'verificar_gerar';
  tipoKcs?: 'auto' | 'duvida' | 'incidente';
}

/** Fontes que cada agente SEMPRE consulta (nao podem ser desmarcadas). */
export const FONTES_FIXAS: Record<IdAgenteConsulta, (keyof Fontes)[]> = {
  'consulta-codigo': ['codigo'],
  'consulta-documentacao': ['documentacao'],
  'consulta-kcs': ['kcs'],
  'codigo-x-documentacao': ['codigo', 'documentacao'],
};

/**
 * Card unificado "Consulta de Rotina de Produto": nada e fixo na tela; o analista
 * liga as fontes que quiser (codigo/documentacao/KCS). Aqui traduzimos a combinacao
 * marcada para o agente de consulta mais adequado dentre os que ja existem, mantendo
 * as demais fontes como opcionais (reaproveita os prompts testados).
 *
 * Lanca erro de validacao se nenhuma fonte for escolhida (nada a consultar).
 */
export function resolverAgenteConsulta(f: Fontes): IdAgenteConsulta {
  const { codigo, documentacao, kcs } = f;
  if (!codigo && !documentacao && !kcs) {
    throw new Error('Selecione ao menos uma fonte de análise: código, documentação ou base de conhecimento (KCS).');
  }
  // Codigo + documentacao (com ou sem KCS) -> agente de de-para dedicado.
  if (codigo && documentacao) return 'codigo-x-documentacao';
  // Qualquer combinacao que inclua codigo -> agente de codigo (demais ficam opcionais).
  if (codigo) return 'consulta-codigo';
  // Sem codigo: documentacao tem prioridade sobre KCS como fonte principal.
  if (documentacao) return 'consulta-documentacao';
  return 'consulta-kcs';
}

const TEMPLATES_KCS = 'Produto Hub Especialistas IA/Agentes/Sara curadoria/templates';
const GUIA_KCS = 'Produto Hub Especialistas IA/Agentes/Sara curadoria/contexto/kcsGuiaEstiloEdicaoArtigo.md';

interface Perfil {
  papel: string[];
  secoes: string[];
}

function perfil(id: IdAgenteConsulta, inp: ConsultaInput, f: Fontes): Perfil {
  const extra = (cond: boolean, s: string) => (cond ? [s] : []);
  switch (id) {
    case 'consulta-codigo':
      return {
        papel: [
          'Voce e o agente Consulta de Codigo-fonte da Senior. Explique o que a rotina,',
          'tela ou regra faz HOJE, validando no codigo-fonte (o que esta em producao).',
        ],
        secoes: [
          'Resposta direta',
          'Como o código faz (fluxo, regras e condições, com trechos)',
          ...extra(f.documentacao, 'O que a documentação diz'),
          ...extra(f.kcs, 'Base de conhecimento'),
          'Lacunas e pontos não confirmados',
          'Próximo passo sugerido',
        ],
      };
    case 'consulta-documentacao':
      return {
        papel: [
          'Voce e o agente Consulta de Documentacao da Senior. Diga se o que o cliente',
          'pergunta/quer esta documentado na documentacao oficial, e o que ela diz.',
          'Criterio: "Sim" = uma pagina lida responde a pergunta inteira; "Parcialmente" = responde',
          'so parte (diga qual parte falta); "Nao" = nenhuma pagina lida trata o assunto.',
        ],
        secoes: [
          'Resposta direta',
          'Está documentado? (Sim, Parcialmente ou Não, com os links)',
          'O que a documentação diz',
          ...extra(f.codigo, 'Confirmação no código'),
          ...extra(f.kcs, 'Base de conhecimento'),
          'Lacunas e próximo passo',
        ],
      };
    case 'consulta-kcs': {
      const gerar = inp.acaoKcs === 'verificar_gerar';
      const tipo =
        inp.tipoKcs === 'duvida' ? 'Duvida' : inp.tipoKcs === 'incidente' ? 'Incidente' : 'Duvida ou Incidente (decida pelo conteudo)';
      return {
        papel: [
          'Voce e o agente Consulta de Base de Conhecimento (KCS) da Senior. Verifique se',
          'ja existe artigo que responde ao assunto e se ele esta adequado.',
          ...(gerar
            ? [
                `Se NAO existir artigo adequado, gere um RASCUNHO de artigo KCS do tipo ${tipo},`,
                `seguindo o template em "${TEMPLATES_KCS}" (templateKcsDuvida.md ou`,
                `templateKcsIncidente.md) e o guia "${GUIA_KCS}". Leia so o template do tipo usado.`,
              ]
            : ['Nao gere rascunho de artigo; apenas diagnostique a base.']),
        ],
        secoes: [
          'Resposta direta',
          'Artigos encontrados (título, link, aderência)',
          'Necessidade de KCS (nenhuma, revisar existente ou criar novo, com justificativa)',
          ...extra(f.codigo || f.documentacao, 'Evidências em código/documentação'),
          ...extra(gerar, 'Rascunho do artigo (somente se a necessidade for criar ou revisar)'),
          'Lacunas e pontos não confirmados',
        ],
      };
    }
    case 'codigo-x-documentacao':
      return {
        papel: [
          'Voce e o agente Validacao Codigo x Documentacao da Senior. Faca o de-para entre',
          'o que o codigo-fonte faz (producao) e o que a documentacao oficial descreve.',
          'Criterio do veredito (decida so DEPOIS de montar a tabela, mesmo que ela venha depois',
          'na resposta): "aderente" = nenhuma linha divergente nem lacuna relevante; "parcialmente',
          'aderente" = ha lacuna (doc omite ou descreve de forma incompleta algo que o codigo faz,',
          'ou afirma algo que a tela nao mostra); "divergente" = doc e codigo se contradizem.',
          'Compare frase a frase as afirmacoes da doc sobre o que e "exibido/mostrado em tela" com',
          'o que o codigo grava e a tela exibe. Cada linha da tabela DEVE trazer o LINK COMPLETO',
          'da pagina de documentacao consultada na coluna "Documentacao" (URL real, nao titulo sem link).',
        ],
        secoes: [
          'Resumo (veredito: aderente, parcialmente aderente ou divergente)',
          'De-para (tabela Markdown: Comportamento | Código | Documentação (com link) | Situação)',
          'Divergências',
          'Comportamentos sem documentação',
          ...extra(f.kcs, 'Base de conhecimento'),
          'Sugestão de atualização da documentação (para validação humana)',
        ],
      };
  }
}

/** Monta o prompt completo do agente de consulta. */
export function montarPromptConsulta(id: IdAgenteConsulta, inp: ConsultaInput): string {
  // Forca as fontes fixas do agente, independentemente do que veio da tela.
  const f: Fontes = { ...inp.fontes };
  for (const fixa of FONTES_FIXAS[id]) f[fixa] = true;

  const p = perfil(id, inp, f);
  const linhas: string[] = [
    ...p.papel,
    ...guardrailsTexto(f, p.secoes[0]),
    `Secoes da resposta, nesta ordem: ${p.secoes.map((s) => `## ${s}`).join('; ')}.`,
  ];

  if (id === 'consulta-kcs' && f.kcs) {
    linhas.push(`Pasta local de artigos KCS: ${pastaKcs()}`);
  }

  if (inp.pergunta) linhas.push('', '### PERGUNTA / ASSUNTO', inp.pergunta);
  if (inp.produtoModulo) linhas.push('', `### PRODUTO/MODULO: ${inp.produtoModulo}`);
  if (inp.paginaDoc) linhas.push('', `### PAGINA DA DOCUMENTACAO INFORMADA: ${inp.paginaDoc}`);
  if (inp.pontos) linhas.push('', ...secaoPontos(inp.pontos));
  if (inp.ticket) linhas.push('', '### TICKET ANEXADO', inp.ticket);
  if (inp.observacoes) linhas.push('', '### OBSERVACOES', inp.observacoes);

  return linhas.join('\n');
}
