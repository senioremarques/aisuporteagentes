import type { CuradoriaRequest } from '../adapters/agent-adapter.js';
import { guardrailsCuradoria, secaoPontos } from './guardrails.js';

/**
 * Monta o prompt do agente Sara curadoria (headless, via kiro-cli).
 *
 * A curadoria reune as opcoes de TODOS os agentes de consulta (codigo,
 * documentacao, base KCS, de-para codigo x documentacao, logs e proposta de KCS),
 * mas responde no contrato JSON Parecer. As secoes condicionais so entram
 * conforme as opcoes marcadas.
 */
export function montarPromptCuradoria(req: CuradoriaRequest): string {
  const c = req.config;
  // De-para exige olhar codigo e documentacao.
  const codigo = c.permitirCodigo || c.permitirDeParaCodigoDoc;
  const documentacao = c.permitirDocumentacao || c.permitirDeParaCodigoDoc;
  const kcs = c.permitirBaseConhecimento || c.resultado === 'parecer_kcs';

  const cond: string[] = [];
  if (documentacao) cond.push('analiseDocumentacao{texto,documentos[]}');
  if (codigo) cond.push('analiseCodigo{texto,trechos[]}');
  if (c.permitirDeParaCodigoDoc) cond.push('deParaCodigoDocumentacao{texto}');
  if (c.resultado === 'parecer_kcs') cond.push('propostaKcs{tipo,titulo?,rascunho?,justificativa}');

  return [
    'Voce e o agente Sara curadoria. Analise o caso e responda APENAS com um JSON do contrato Parecer (sem texto fora do JSON, sem cercas ```).',
    '',
    ...guardrailsCuradoria({ codigo, documentacao, kcs }),
    c.permitirLogs ? '- LOGS: permitidos somente se o ticket trouxer parametros minimos (contextId/requestId ou tenant + periodo).' : 'NAO consulte logs.',
    '',
    'Chaves de topo: caseId, classificacao, confianca(alto|medio|baixo), necessidadeKcs(nenhuma|revisar_existente|criar_novo|nao_determinado), identificacao{ticketOriginal?,ticketCuradoria?,produto?,moduloOuAplicacao?,tenantOuCliente?,ambiente?,dataAnalise}, secoes{...}, origem{adaptador:"kirocli",observacao}.',
    'secoes SEMPRE: resumoExecutivo, comparacaoProblemaConsulta, referencias[], causaProvavel, acaoRecomendada, orientacaoAvaliador, novaConsultaSugerida, proximaValidacao, conclusaoFinal.',
    'Todos os campos de secoes sao STRING (Markdown), EXCETO referencias[] e os arrays internos. Nunca use objeto aninhado num campo de texto.',
    'referencia = {titulo, tipo(Artigo KCS|Documentação oficial|Outra fonte), linkOuArquivo?, efetivamenteConsultada(bool), aderencia(Aderente|Parcialmente aderente|Não aderente), observacao?}.',
    cond.length ? `secoes TAMBEM (opcoes marcadas): ${cond.join(', ')}.` : 'Nao inclua analiseDocumentacao/analiseCodigo/deParaCodigoDocumentacao/propostaKcs.',
    codigo
      ? 'Em analiseCodigo.texto declare se REALMENTE consultou codigo nesta execucao, o que procurou e o que achou (e se e LEGADO ou PLATAFORMA X); em trechos liste so trechos vistos (caminho, linha, observacao) ou [].'
      : '',
    c.permitirDeParaCodigoDoc
      ? 'Em deParaCodigoDocumentacao.texto: veredito (aderente|parcialmente aderente|divergente) + tabela Markdown "Comportamento | Codigo | Documentacao | Situacao", destacando o que esta no codigo e nao esta documentado.'
      : '',
    'classificacao EXATA entre: Artigo Inexistente | Artigo Incompleto/Inadequado | Documentação Inexistente | Documentação Incompleta/Inadequada | Contexto Insuficiente/Incorreto | Falha Cognitiva da IA | Falha Técnica do APP | Feedback alterado para Positivo | Não determinado.',
    'Como decidir a classificacao (aplique na ordem e pare na primeira que se confirmar com evidencia):',
    '1. Erro/indisponibilidade da ferramenta Sara (sem resposta, erro tecnico) -> Falha Técnica do APP.',
    '2. A pergunta enviada a Sara nao tinha os dados minimos do caso (produto, tela, mensagem, cenario) ou estava errada -> Contexto Insuficiente/Incorreto.',
    '3. Existe fonte oficial (artigo ou documentacao) completa e correta para o caso, mas a Sara respondeu errado ou incompleto -> Falha Cognitiva da IA.',
    '4. Artigo KCS existe mas nao cobre o cenario -> Artigo Incompleto/Inadequado; nao existe artigo -> Artigo Inexistente.',
    '5. A lacuna e da documentacao oficial (nao do KCS) -> Documentação Incompleta/Inadequada ou Documentação Inexistente.',
    'Sem evidencia suficiente para nenhuma -> Não determinado (diga o que faltou). confianca "alto" so com fonte lida que sustente a classe.',
    `caseId = ${req.caseId}.`,
    '',
    '### TICKET ORIGINAL',
    req.ticketOriginal,
    '',
    '### TICKET CURADORIA',
    req.ticketCuradoria,
    req.pontos ? `\n${secaoPontos(req.pontos).join('\n')}` : '',
    req.observacoes ? `\n### OBSERVACOES\n${req.observacoes}` : '',
    req.anexos && req.anexos.length ? `\n### ANEXOS: ${req.anexos.join(', ')}` : '',
    req.anexosTexto ? `\n### CONTEUDO DOS ANEXOS\n${req.anexosTexto}` : '',
    req.imagens || '',
    codigo ? req.pistas || '' : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
}
