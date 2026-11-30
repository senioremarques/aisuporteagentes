import { ImagemTarefa, RascunhoTarefa, SecaoImagem } from '../../core/models';

/**
 * Monta a tarefa no TEMPLATE NOVO da manutencao Senior X (12/11/2026), em duas saidas geradas
 * da MESMA estrutura: HTML (preview e colagem com formatacao E prints) e texto simples.
 * Todo conteudo vindo da IA e escapado antes de virar HTML.
 *
 * Servico tem template proprio: USE QUANDO FOR SERVICO > Identificacao > Origem do problema >
 * Descricao do servico solicitado > Impacto ao cliente > Evidencias.
 *
 * Ordem das secoes (Incidente/Erro): Identificacao > Artefatos > Impacto/Severidade >
 * Detalhamento passo a passo > Ambiente do cliente > Frequencia > Logs e evidencias >
 * Integracao > Simulacao interna. Titulos literais "[######### ... #########]" em negrito;
 * sem Markdown (##) e sem emojis. Os prints aparecem DENTRO do texto, logo abaixo da secao a
 * que pertencem, no tamanho original (so encolhem se nao couberem).
 */

const CABECALHO_SERVICO = '[######### USE QUANDO FOR SERVIÇO ##########]';
const CABECALHO_INCIDENTE = '[######### USE QUANDO FOR INCIDENTE/ERRO ##########]';
const CABECALHO_DOC = '[########## use quando for erro ou melhoria na DOCUMENTAÇÃO ##########]';

type Bloco =
  | { tipo: 'titulo'; texto: string }
  | { tipo: 'linha'; texto: string }
  | { tipo: 'campo'; rotulo: string; valor: string }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'lista'; itens: string[] }
  | { tipo: 'imagem'; img: ImagemTarefa }
  | { tipo: 'espaco' };

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PENDENTE = '(pendente)';

/** So data URL de imagem (o que o Hub devolve); qualquer outra coisa e descartada. */
const dataUrlSegura = (u: string) => /^data:image\/(png|jpe?g);base64,[A-Za-z0-9+/=]+$/.test(u);

/** "( ) A  (X) B": marca a opcao escolhida. `extra` acompanha a opcao "Outro" (texto livre). */
function opcoes(escolhida: string, todas: string[], extra = ''): string {
  return todas
    .map((o) => {
      const marcada = escolhida === o;
      return `(${marcada ? 'X' : ' '}) ${o}${marcada && extra ? `: ${extra}` : ''}`;
    })
    .join('  ');
}

function blocos(r: RascunhoTarefa, imagens: ImagemTarefa[]): Bloco[] {
  const c = r.conteudo;
  const doc = r.tipo === 'documentacao';
  const b: Bloco[] = [];

  // Prints da secao, logo abaixo dela.
  const prints = (secao: SecaoImagem) => {
    for (const img of imagens.filter((i) => i.secao === secao && dataUrlSegura(i.dataUrl))) {
      b.push({ tipo: 'imagem', img });
    }
  };
  const titulo = (t: string) => b.push({ tipo: 'espaco' }, { tipo: 'titulo', texto: t });
  const campo = (rotulo: string, valor: string) => b.push({ tipo: 'campo', rotulo, valor: valor.trim() || PENDENTE });
  const itens = (l: string[]) => l.map((x) => `- ${x}`).join('\n');

  // ---------------- Documentacao ----------------
  if (doc) {
    b.push(
      { tipo: 'titulo', texto: CABECALHO_DOC },
      { tipo: 'espaco' },
      { tipo: 'linha', texto: `Aberto por: ${r.abertoPor}` },
      { tipo: 'espaco' },
      { tipo: 'titulo', texto: '[ARTEFATOS] (Obrigatório)' },
      { tipo: 'texto', texto: c.artefato || PENDENTE },
    );
    if (c.paginaDocumentacao) b.push({ tipo: 'linha', texto: `Página da documentação: ${c.paginaDocumentacao}` });
    prints('artefatos');
    titulo('[DESCRIÇÃO DO PROBLEMA DA DOCUMENTAÇÃO] (Obrigatório)');
    b.push({ tipo: 'texto', texto: c.resultadoObtido || PENDENTE });
    prints('resultadoObtido');
    if (c.novaDocumentacao) {
      titulo('[NOVA DOCUMENTAÇÃO/MELHORIA] (Opcional)');
      b.push({ tipo: 'texto', texto: c.novaDocumentacao });
    }
    if (c.solucao) {
      titulo('[SOLUÇÃO] (Opcional)');
      b.push({ tipo: 'texto', texto: c.solucao });
    }
    if (c.origem) {
      titulo('[ORIGEM] (Opcional)');
      b.push({ tipo: 'texto', texto: c.origem });
    }
    return b;
  }

  // Cliente como no Zendesk ("NOME /codigo/", sem CNPJ); codigo separado so entra se ainda nao estiver no nome.
  const cliente = [c.cliente.nome, c.cliente.codigo && !c.cliente.nome.includes(c.cliente.codigo) ? `/${c.cliente.codigo}/` : '']
    .filter(Boolean)
    .join(' ');

  // ---------------- Servico (excecao) ----------------
  if (r.tipo === 'servico') {
    b.push({ tipo: 'titulo', texto: CABECALHO_SERVICO }, { tipo: 'linha', texto: `Aberto por: ${r.abertoPor}` });

    titulo('[######### IDENTIFICAÇÃO #########]');
    campo('Tenant do Cliente', c.tenant);
    campo('Nome do Cliente', cliente);

    titulo('[######### ORIGEM DO PROBLEMA #########]');
    campo('O que causou a necessidade deste serviço', c.origemProblema);

    titulo('[######### DESCRIÇÃO DO SERVIÇO SOLICITADO #########]');
    campo('O que precisa ser realizado', c.servicoSolicitado);

    titulo('[######### IMPACTO AO CLIENTE #########]');
    const cats: [string, string][] = [
      ['Operacional', c.impactoOperacional],
      ['Legal', c.impactoLegal],
      ['Financeiro', c.impactoFinanceiro],
      ['Negócio', c.impactoNegocio],
    ];
    const linhasImpacto = cats.map(([nome, v]) => `- ${nome}: ${v.trim() || PENDENTE}`);
    if (cats.every(([, v]) => !v.trim()) && c.impacto.trim()) {
      linhasImpacto.push(`- Informado pelo analista (sem classificação): ${c.impacto.trim()}`);
    }
    campo('Informar os impactos caso a solicitação não seja atendida', linhasImpacto.join('\n'));

    titulo('[######### EVIDÊNCIAS #########]');
    const anexos = [...c.evidencias, ...c.chamadas];
    campo('Anexar', anexos.length ? itens(anexos) : '');
    prints('evidencias');
    return b;
  }

  // ---------------- Incidente / Erro ----------------

  b.push(
    { tipo: 'titulo', texto: CABECALHO_INCIDENTE },
    { tipo: 'linha', texto: `Tipo: ${r.tipoRotulo}` },
  );

  titulo('[######### IDENTIFICAÇÃO #########]');
  campo('Aberto por', r.abertoPor);
  campo('Analista técnico responsável', c.analistaResponsavel);
  campo('Breve resumo do problema', c.resumo);
  campo('Módulo', c.modulo);

  titulo('[######### ARTEFATOS (Obrigatório) #########]');
  campo('Artefato, rotina ou local', c.artefato);
  b.push({ tipo: 'campo', rotulo: 'Primitivas/chamadas envolvidas', valor: c.chamadas.length ? itens(c.chamadas) : '(pendente: anexar o .har ou os prints do F12)' });
  prints('artefatos');
  prints('chamadas');

  titulo('[######### IMPACTO NO CLIENTE, SEVERIDADE E JUSTIFICATIVA #########]');
  campo('Impacto', c.impacto);
  prints('impacto');
  campo('Severidade selecionada', c.severidade);
  campo('Justificativa', c.justificativaSeveridade);
  campo('Existe contorno temporário?', c.contorno);

  titulo('[######### DETALHAMENTO EM FORMATO PASSO A PASSO DA SITUAÇÃO NO CLIENTE #########]');
  if (c.passos.length) {
    b.push({ tipo: 'linha', texto: '-Processo:' }, { tipo: 'lista', itens: c.passos });
    if (c.motivoSemPassos) b.push({ tipo: 'campo', rotulo: 'Observação sobre o passo a passo', valor: c.motivoSemPassos });
  } else if (c.motivoSemPassos) {
    b.push({ tipo: 'campo', rotulo: 'Processo', valor: `Não foi possível registrar o passo a passo. Motivo: ${c.motivoSemPassos}` });
  } else {
    b.push({ tipo: 'campo', rotulo: 'Processo', valor: PENDENTE });
  }
  prints('passos');
  campo('Resultado esperado', c.resultadoEsperado);
  prints('resultadoEsperado');
  campo('Resultado obtido', c.resultadoObtido);
  prints('resultadoObtido');

  titulo('[######### AMBIENTE DO CLIENTE #########]');
  const outro = c.ambiente && c.ambiente !== 'Produção' && c.ambiente !== 'Homologação';
  const ambienteMarcado = outro ? 'Outro' : c.ambiente;
  b.push({
    tipo: 'campo',
    rotulo: 'Ambiente do cliente',
    valor: c.ambiente
      ? opcoes(ambienteMarcado, ['Produção', 'Homologação', 'Outro'], outro && !/^outro$/i.test(c.ambiente) ? c.ambiente : '')
      : `${opcoes('', ['Produção', 'Homologação', 'Outro'])} ${PENDENTE}`,
  });
  campo('Tenant do cliente', c.tenant && cliente ? `${c.tenant} (Cliente: ${cliente})` : c.tenant || (cliente ? `${PENDENTE} (Cliente: ${cliente})` : ''));
  campo('Navegador', c.navegador);

  titulo('[######### FREQUENCIA E AÇÕES REALIZADAS #########]');
  b.push({
    tipo: 'campo',
    rotulo: 'Frequência',
    valor: `${opcoes(c.frequencia, ['Pontual', 'Aleatória/Intermitente', 'Contínua'])}${c.frequencia ? '' : ` ${PENDENTE}`}`,
  });
  campo('Desde quando ocorre', c.desdeQuando);
  campo('O que já foi tentado no ambiente do cliente e qual foi o resultado', c.tentativas);

  titulo('[######### LOGS E EVIDÊNCIAS #########]');
  campo('Quais foram as evidências anexadas', c.evidencias.length ? itens(c.evidencias) : '');
  prints('evidencias');
  campo('Data e horário aproximado da ocorrência', c.dataHora);
  if (c.evidenciaNaoObtida) campo('Evidência não obtida e justificativa, se aplicável', c.evidenciaNaoObtida);

  titulo('[######### INTEGRAÇÃO (quando aplicável) #########]');
  if (c.integracao || c.comportamentoIntegracao) {
    campo('Integração envolvida', c.integracao);
    campo('Comportamento esperado na integração', c.comportamentoIntegracao);
  } else {
    b.push({ tipo: 'texto', texto: 'Não se aplica.' });
  }

  titulo('[######### SIMULAÇÃO INTERNA E ACESSO À BASE (Obrigatório) #########]');
  const s = c.simulacao;
  const simulou = s.realizada === 'sim';
  const naoSimulou = s.realizada === 'nao';
  campo('Foi realizada simulação interna?', simulou ? 'Sim' : naoSimulou ? 'Não' : '');
  campo('Ambiente interno utilizado/tenant', [s.ambiente, s.tenant].filter(Boolean).join(' / '));
  if (!naoSimulou) {
    b.push({ tipo: 'linha', texto: '-Passo a passo executado na simulação interna:' });
    b.push(s.passos.length ? { tipo: 'lista', itens: s.passos } : { tipo: 'texto', texto: PENDENTE });
    campo('Resultado da simulação', s.resultado);
    campo('Em qual etapa o teste parou ou apresentou comportamento diferente?', s.etapaParou);
  }
  campo('O que foi validado ou descartado?', s.validadoDescartado);
  if (naoSimulou || s.motivoNaoSimulou) {
    campo('Se não foi possível simular, descreva os testes realizados e o motivo', s.motivoNaoSimulou);
  }
  campo('O que ainda precisa ser testado?', s.faltaTestar);
  prints('simulacao');
  return b;
}

/** Texto com linhas "- item" vira lista; demais linhas, paragrafos. */
function textoParaHtml(texto: string): string {
  const out: string[] = [];
  let itens: string[] = [];
  const fechar = () => {
    if (itens.length) out.push(`<ul>${itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`);
    itens = [];
  };
  for (const linha of texto.split('\n')) {
    const t = linha.trim();
    const item = t.match(/^[-*•]\s+(.*)$/);
    if (item) {
      itens.push(item[1]);
      continue;
    }
    fechar();
    if (t) out.push(`<p>${esc(t)}</p>`);
  }
  fechar();
  return out.join('');
}

// So a legenda; sem "IMAGEM n", sem origem/"lido por OCR" (melhorias-new T9).
const rotuloImagem = (i: ImagemTarefa) => (i.legenda || '').replace(/\s*\(?\s*lid[oa] por OCR\s*\)?/gi, '').trim();

/** Valor com varias linhas ou lista ("- item") fica abaixo do rotulo. */
const multilinha = (valor: string) => valor.includes('\n') || valor.startsWith('- ');

/** "-Rotulo:" como no template; perguntas ("-Existe contorno temporário?") ficam sem dois-pontos. */
const prefixo = (rotulo: string) => `-${rotulo}${rotulo.endsWith('?') ? '' : ':'}`;

/** Espacos duplos (marcadores "( ) A  ( ) B") nao colapsam no HTML. */
const preservarEspacos = (s: string) => esc(s).replace(/ {2}/g, '\u00A0 ');

export function tarefaHtml(r: RascunhoTarefa, imagens: ImagemTarefa[]): string {
  return blocos(r, imagens)
    .map((b) => {
      switch (b.tipo) {
        case 'titulo':
          return `<p><strong>${esc(b.texto)}</strong></p>`;
        case 'linha':
          return `<p>${preservarEspacos(b.texto)}</p>`;
        case 'campo':
          // Valor de varias linhas ("- item") vira lista abaixo do rotulo.
          return multilinha(b.valor)
            ? `<p>${esc(prefixo(b.rotulo))}</p>${textoParaHtml(b.valor)}`
            : `<p>${esc(prefixo(b.rotulo))} ${preservarEspacos(b.valor)}</p>`;
        case 'texto':
          return textoParaHtml(b.texto);
        case 'lista':
          return `<ol>${b.itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
        case 'imagem':
          // Tamanho original; so encolhe para caber na largura (sem perder qualidade).
          return (
            `<p><img src="${b.img.dataUrl}" alt="${esc(rotuloImagem(b.img))}" style="max-width:100%;height:auto;" /></p>` +
            (rotuloImagem(b.img) ? `<p><em>${esc(rotuloImagem(b.img))}</em></p>` : '')
          );
        case 'espaco':
          return '<p>&nbsp;</p>';
      }
    })
    .join('\n');
}

export function tarefaTexto(r: RascunhoTarefa, imagens: ImagemTarefa[]): string {
  return blocos(r, imagens)
    .map((b) => {
      switch (b.tipo) {
        case 'titulo':
        case 'linha':
        case 'texto':
          return b.texto;
        case 'campo':
          return multilinha(b.valor) ? `${prefixo(b.rotulo)}\n${b.valor}` : `${prefixo(b.rotulo)} ${b.valor}`;
        case 'lista':
          return b.itens.map((i, n) => `${n + 1}. ${i}`).join('\n');
        case 'imagem':
          return rotuloImagem(b.img) ? `[${rotuloImagem(b.img)}]` : '';
        case 'espaco':
          return '';
      }
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}
