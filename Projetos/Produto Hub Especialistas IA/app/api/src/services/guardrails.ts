/**
 * Guardrails COMUNS a todos os agentes do Hub (orquestrador).
 *
 * Um unico lugar define como qualquer agente consulta fontes, cita evidencias,
 * formata a resposta e economiza consumo. Os montadores de prompt de cada
 * agente so acrescentam o FOCO e as SECOES proprias.
 *
 * Nada aqui e especifico de produto: vale para todos os produtos Senior.
 */

/** Fontes de analise que um agente pode usar. */
export interface Fontes {
  codigo: boolean;
  documentacao: boolean;
  kcs: boolean;
}

/**
 * Catalogo COMPACTO dos repositorios (gerado pelo proprio Hub em indexacao.ts:
 * nomes por grupo + marca [I] de indice). O antigo catalogo-projetos.md (74 KB)
 * entrava inteiro no contexto e deixava cada passo do modelo mais lento.
 */
const CATALOGO = 'Produto Hub Especialistas IA/Agentes/catalogo-compacto.md';

/** Escopo de fontes por produto (projetos-alvo, ordem e exclusoes). Mantido manualmente. */
const ESCOPO = 'Produto Hub Especialistas IA/Agentes/escopo-produtos.md';

/** Pasta local com artigos KCS exportados (relativa a raiz do workspace/KIRO_CWD). */
export function pastaKcs(): string {
  return (process.env.KCS_DIR || 'Produto Hub Especialistas IA/Agentes/Base KCS').trim();
}

/** Como consultar cada fonte (so entra no prompt a fonte liberada). */
export function instrucoesFontes(f: Fontes, lacuna = true): string[] {
  const l: string[] = [];
  if (f.codigo) {
    l.push(
      '- CODIGO-FONTE (o que esta em producao): repos "snr-*" do GitHub em Repositorios/<produto>/[<modulo>/]<repo>',
      '  (estrutura varia: use o titulo "## pasta" do catalogo).',
      '  1) Se o prompt tiver "REPOSITORIOS-ALVO", use-os direto (project= exato ja dado) e PULE o',
      '     MAPA abaixo: nao leia catalogo nem escopo.',
      `     MAPA (uma vez so, so sem REPOSITORIOS-ALVO): leia "${CATALOGO}" (repos por grupo; [I] = indice;`,
      '     formula do caminho e do "project" no topo) e "' + ESCOPO + '" (alvos e exclusoes por',
      '     produto). Escolha 1 a 3 repos-alvo. Sem secao no escopo: o(s) backend(s) do produto',
      '     (ex.: snr-hcm-backend para o Painel de gestao).',
      '     PISTAS: se o prompt tiver "PISTAS DO CODIGO", comece por elas (caminho:linha ja achado).',
      '  2) LOCALIZAR PELO INDICE (sempre primeiro), SEMPRE com project=<UM repo-alvo> (formula do catalogo):',
      '     - search_graph PRIMEIRO, SEMPRE: acha classes/metodos/campos pelo NOME. UM nome simples por',
      '       chamada (ex.: "HistoricalWorkstation", "InternshipInformationHistory"), SEM regex: nada de',
      '       "(?i)", "|", ".*" (regex leva 30 s; nome simples, 0,1 s - caso 3d48dc23). Varios nomes =',
      '       varias chamadas EM PARALELO na mesma rodada.',
      '     - Texto LITERAL (mensagem de erro, chave de traducao, .properties/.json) NAO e com o indice:',
      '       o Hub ja buscou e entregou em "PISTAS DO CODIGO" (arquivo:linha). search_code nao existe',
      '       neste agente (falhava aos 30 s); nao tente.',
      '     - Sem project a busca varre os repositorios indexados: PROIBIDO. Ja',
      '     get_file_outline (mapa de 1 arquivo) e get_code_snippet (1 metodo) sao instantaneos:',
      '     prefira-os assim que souber o arquivo/simbolo. NAO repita a mesma busca com variacoes;',
      '     se 1 busca boa nao achou, passe para fs_list/fs_read no pacote provavel. Use o project=',
      '     EXATO da formula do catalogo (com o prefixo C-Users-Evan.Marques-Desktop-Workspace-',
      '     Projetos-Repositorios-<pasta>-<repo>). NUNCA chame list_projects: leva ~90s e consome',
      '     metade do tempo da analise. Se "project not found", o repo ainda nao tem indice: fs_list.',
      '  3) LER O DECISIVO: get_code_snippet (metodo, barato) ou fs_read ~80 linhas em volta da',
      '     linha achada. Nunca leia arquivo grande inteiro nem em blocos sequenciais.',
      '  PLANO B (repo sem [I] ou indice com erro): fs_list direto no pacote provavel',
      '  (.../src/main/java/...), no maximo 5 listagens. NUNCA file_search/grep_search na raiz de',
      '  Projetos ou Repositorios (150 mil arquivos = timeout); grep so com path de UM repo.',
      '  SDL/PDL/EDL: parte da logica e gerada do main.sdl/main.pdl (sem .java) e pode haver "stub"',
      '  (logica delegada a outro servico): se for o caso, diga claramente.',
      '  CITACAO: caminho REAL e linha exata, rotulando repo e pasta (ex.: "HCM X - snr-remuneracao-',
      '  backend"). "Nao existe"/"e da plataforma"/"servico ausente" so depois de indice E leitura',
      '  nos repos-alvo; ausencia no indice nao prova ausencia no codigo. Sem achar: "nao localizado',
      '  nos fontes consultados" + onde procurou, sem supor o motivo.',
      '  ANTI-DEVANEIO: o workspace NAO tem todos os servicos. Se so achar CONFIGURACAO (Entity, Enum,',
      '  flags, DTO) e nao o CALCULO, ou delegacao (*Stub, *Client, primitiva de outro servico),',
      '  procure o repo desse servico no catalogo (variacoes ingles/portugues, com/sem "snr-"/"hcm-";',
      '  ex.: "remuneration" -> snr-remuneracao-backend). O snr-hcm-backend (Painel de gestao) e',
      '  backend de PRODUCAO: logica nele E a regra da tela. Se o repo nao existir no catalogo,',
      '  escreva no fim "REPO_NAO_ENCONTRADO: <nome>" (dispara o clone) e declare que a regra vive',
      '  num servico fora do workspace (cite a configuracao/stub achada). Dizer "falta o repo X" e',
      '  melhor que uma regra confiante e errada. <nome> so se existir no catalogo/mapa-servicos; senao NAO',
      '  invente snr-...: escreva o servico/termo exatamente como apareceu no log ou na pergunta.',
    );
    // Linha tecnica lida pelo Hub (services/lacuna-codigo.ts); o adaptador a remove antes de exibir.
    // Fora da curadoria (resposta em JSON).
    if (lacuna) {
      l.push(
        '  LACUNA: se a regra/servico buscado NAO foi achado no repo-base, TERMINE a resposta com UMA linha:',
        '  "LACUNA_CODIGO: <o que faltou> | analisado: <repo(s)> | candidato: <repo ou desconhecido>".',
        '  Tudo confirmado no codigo: NAO escreva essa linha.',
      );
    }
  }
  if (f.documentacao) {
    l.push(
      '- DOCUMENTACAO OFICIAL (escolha o portal pelo tipo de pergunta; todos validos para web_fetch):',
      '  1) documentacao.senior.com.br - telas, campos, regras de negocio, parametrizacao, permissoes.',
      '  2) Portal de APIs: https://dev.senior.com.br/apis_publicas/ (URL validada pela equipe; o portal',
      '     esta em migracao para um novo endereco). OBRIGATORIO quando o tema for API, endpoint, entity ou',
      '     integracao. As paginas de dominio sao montadas por JavaScript e QUASE SEMPRE falham no',
      '     web_fetch: NAO tente montar URL de dominio/entity. Faca 1 web_search',
      '     ("site:dev.senior.com.br <entity ou termo>") e NENHUM web_fetch no dev.senior: use o',
      '     resultado da busca, cite https://dev.senior.com.br/apis_publicas/ como portal e siga com o',
      '     CODIGO como evidencia. API listada ali (mesmo "NAO E PUBLICA") EXISTE. Rota -> dominio: hcm/payroll ->',
      '     hcm_payroll, hcm/contract -> hcm_contract.',
      '  3) suporte.senior.com.br - artigos (so com a fonte KCS ligada).',
      '  COMO BUSCAR: 1 web_search (termos + portal certo) e web_fetch na pagina do tema; no maximo',
      '  2 paginas lidas. LIMITE: o dev.senior.com.br e renderizado por JavaScript; vazio/404 no',
      '  web_fetch NAO prova que a entity nao existe, e nao invente URL de entity para "testar".',
      '  ANTI-FALSO-NEGATIVO: evidencia do cliente vale mais que a sua busca. Endpoint que o cliente',
      '  diz responder 200 EXISTE: confirme pelo codigo do dominio e aponte o portal; se nao extraiu o',
      '  conteudo, diga "documentacao no portal de APIs, conteudo nao extraivel (pagina dinamica)".',
      '  A mesma entity pode existir em mais de um dominio (procure tambem na pasta Folha X se a',
      '  rota for hcm/payroll).',
      '  LINK OBRIGATORIO: toda citacao de documentacao leva a URL COMPLETA ao lado (em tabelas, na',
      '  coluna "Documentacao"), ja na primeira resposta.',
    );
  }
  if (f.kcs) {
    l.push(
      `- BASE DE CONHECIMENTO (KCS): 1) se existir, leia a pasta local "${pastaKcs()}"`,
      '  (fs_list/fs_read), com artigos exportados manualmente; 2) web_search publico com os',
      '  termos + "suporte.senior.com.br". Use so o que for publico: NAO ha acesso ao',
      '  Zendesk (sem API e sem login), entao nao tente consulta-lo. Se o artigo exigir',
      '  login ou so houver o titulo, declare "Nao confirmado na base KCS (acesso restrito)".',
    );
  }
  l.push(
    '- CAMINHOS: so texto "repo/.../Arquivo.java (linha N)"; NUNCA link vscode:/file: nem caminho da maquina',
    '  (C:\\, /Users/, Workspace\\...). Esta regra prevalece sobre qualquer outro steering de formato.',
    '- NAO AFIRMAR: so afirme como fato o que a evidencia (codigo, log, doc) comprova. O que vier do texto',
    '  anexado (ticket, relato) atribua a quem disse ("o cliente informa...", "o analista relata...").',
  );
  return l;
}

/**
 * Perfil de resposta "explicativa" (usuario sem trechos de codigo). Anexado ao prompt pela rota
 * so quando o usuario autenticado tem esse perfil. Economiza so tokens de SAIDA (a leitura do
 * codigo continua igual). O Hub ainda filtra a resposta em codigo (services/filtro-resposta.ts).
 */
export const BLOCO_PERFIL_EXPLICATIVO = [
  '',
  'Perfil do solicitante: resposta explicativa. NAO inclua trechos de codigo, blocos ```, nomes de arquivo, caminhos,',
  'numeros de linha nem nomes de classe/metodo; explique em linguagem de alto nivel o que a rotina/processo faz e as',
  'regras encontradas, apontando de qual fonte vem (codigo-fonte, documentacao ou KCS) e o que nao foi confirmado.',
  'Esta regra prevalece sobre as regras de citacao acima. Nao mude o numero de rodadas nem de ferramentas.',
].join('\n');

/**
 * Orcamento de pesquisa. Cada resultado de ferramenta volta para o modelo e
 * aumenta o custo de todas as etapas seguintes; por isso o limite e explicito.
 * Ajustavel via MAX_CHAMADAS_FERRAMENTA (default 12).
 */
export function orcamento(): string[] {
  const n = Number((process.env.MAX_CHAMADAS_FERRAMENTA || '').trim());
  const max = Number.isFinite(n) && n > 0 ? Math.floor(n) : 12;
  const parar = Math.max(1, max - 2);
  return [
    `4. Orcamento (obrigatorio): no maximo ${max} chamadas de ferramenta no total. A analise tem`,
    '   teto de 3 minutos, mas a partida do agente ja consome ~1 minuto: sobram ~2 minutos para',
    '   pesquisar E escrever. Cada ida ao modelo custa 5 a 15s: o tempo acaba por RODADAS, nao por',
    `   ferramenta lenta. LIMITE RIGIDO: ao chegar em ${parar} chamadas OU na 6a rodada de ferramentas`,
    '   (o que vier primeiro), PARE e escreva a resposta (a escrita leva 20 a 40s).',
    '   - Mapa: leia o catalogo e o escopo UMA vez, juntos na 1a rodada. Nao leia catalogo-projetos.md',
    '     nem mapa-servicos.md (o catalogo compacto ja basta). Nao releia arquivo ja lido.',
    '   - Codigo: no maximo 3 repos-alvo; comece pelo indicado no escopo-produtos.md para o tema.',
    '   - Documentacao: 1 web_search + no maximo 2 web_fetch, so em documentacao.senior.com.br.',
    '     NUNCA web_fetch em dev.senior.com.br (pagina dinamica, falha sempre): cite',
    '     https://dev.senior.com.br/apis_publicas/ como portal.',
    '   - Pergunta com varios itens: responda cada item com a evidencia mais direta; nao abra um repo',
    '     novo por item. Item sem evidencia no orcamento vai para "Não confirmado".',
    '   - Faca chamadas INDEPENDENTES em PARALELO na MESMA rodada (ex.: 3 search_graph em repos',
    '     diferentes + web_search juntos). Pare de buscar assim que tiver a evidencia.',
    '   Exemplos de arquivos/classes em regras de formatacao sao ilustrativos: nao os use como pista.',
  ];
}

/** Restricoes explicitas para fontes NAO liberadas (evita consumo desnecessario). */
function restricoesFontes(f: Fontes): string[] {
  const r: string[] = [];
  if (!f.codigo) r.push('NAO consulte codigo-fonte.');
  if (!f.documentacao) r.push('NAO consulte a documentacao oficial.');
  if (!f.kcs) r.push('NAO consulte a base de conhecimento (KCS).');
  return r.length ? [`Restricoes: ${r.join(' ')}`] : [];
}

/**
 * Bloco de guardrails para agentes de resposta em TEXTO (Markdown).
 * primeiraSecao: titulo exato com que a resposta deve comecar (ex.: "Resposta direta").
 */
export function guardrailsTexto(fontes: Fontes, primeiraSecao: string): string[] {
  return [
    '',
    '### REGRAS (obrigatorias)',
    '1. Somente leitura: nao altere arquivos, tickets, documentacao nem artigos.',
    '2. Nao invente: toda afirmacao sobre o sistema precisa de evidencia citada',
    '   (codigo: caminho/Classe.metodo e linha; doc: titulo + LINK COMPLETO da pagina;',
    '   KCS: titulo + link). Nao cite documentacao sem o link. O que nao',
    '   foi confirmado deve aparecer como "Não confirmado" e com o motivo.',
    '2a. SEM DADO = DIGA ISSO. Se, apos esgotar as fontes liberadas dentro do orcamento,',
    '   voce NAO encontrar evidencia que responda a pergunta, a resposta direta DEVE comecar',
    '   declarando explicitamente que nao foi possivel localizar os dados solicitados nas',
    '   fontes consultadas, listar ONDE procurou (projects/paginas) e PARAR. E terminantemente',
    '   PROIBIDO preencher a lacuna com suposicao, inferencia por analogia, conhecimento geral',
    '   ou "o mais provavel e". Nao de uma resposta aproximada: ou ha evidencia citavel, ou o',
    '   resultado e "nao localizado". Meia-resposta confiante sem base e o pior resultado possivel.',
    '3. Cruze apenas as fontes liberadas abaixo e declare quais REALMENTE consultou.',
    ...instrucoesFontes(fontes),
    ...restricoesFontes(fontes),
    ...orcamento(),
    '5. Objetividade: resposta completa, porem enxuta (ate ~600 palavras), sem repetir',
    '   o enunciado nem conteudo entre secoes. Cite no maximo 2 trechos de codigo curtos',
    '   (so as linhas decisivas). Linguagem de negocio + detalhe tecnico.',
    '6. Dados sensiveis: nao reproduza CPF, nomes de colaboradores, e-mails ou dados',
    '   de clientes presentes no ticket alem do minimo necessario.',
    '7. Formato: use as ferramentas em SILENCIO (sem "Vou verificar", "Deixe-me...").',
    `   A PRIMEIRA linha da resposta DEVE ser exatamente "## ${primeiraSecao}".`,
    '   Responda em português do Brasil, em Markdown, apenas com as seções pedidas.',
    '   ACENTUAÇÃO: use acentos e cedilha corretos (serviço, pré-admissão, não); preserve literalmente nomes',
    '   próprios, tenant, códigos, caminhos, primitivas e nomes de repositório.',
    ...regrasFinais(),
  ];
}

/**
 * Regras de fechamento comuns: execucao sem interacao e autochecagem antes de responder.
 * (Instrucao objetiva de verificacao, em vez de pedir raciocinio escrito: os modelos
 * atuais ja raciocinam internamente e o texto extra so custaria creditos.)
 */
function regrasFinais(): string[] {
  return [
    '8. Execucao sem interacao: ninguem vai responder durante a analise. Nao peca autorizacao',
    '   nem ofereca "posso abrir X"/"se quiser, eu...". Se o arquivo decisivo e conhecido e ha',
    '   orcamento, abra-o agora; se o orcamento acabou, registre-o em "Não confirmado" com o',
    '   caminho exato. "Proximo passo" e o que o ANALISTA deve fazer, nunca uma oferta sua.',
    '9. Autochecagem (antes de responder, sem escrever o raciocinio): (a) cada afirmacao sobre',
    '   o sistema tem evidencia citada (caminho:linha ou link real); (b) a conclusao responde',
    '   exatamente a pergunta e cada ponto pedido; (c) nada contradiz um trecho que voce leu.',
    '   Corrija o que falhar; o que nao der para confirmar vai para "Não confirmado".',
  ];
}

/** Dicas do analista (directional stimulus): pontos que a resposta precisa cobrir. */
export function secaoPontos(pontos: string): string[] {
  return [
    '### PONTOS QUE A RESPOSTA PRECISA COBRIR (indicados pelo analista)',
    pontos.trim(),
    'Cubra cada ponto de forma explicita. Sao direcoes, NAO fatos: confirme nas fontes; se nao',
    'houver evidencia para um ponto, diga "Não confirmado" para ele.',
  ];
}

/** Guardrails para a curadoria (resposta em JSON do contrato Parecer). */
export function guardrailsCuradoria(fontes: Fontes): string[] {
  return [
    'REGRAS: somente leitura; nao invente fontes nem comportamento; declare o que',
    'realmente consultou; o que nao confirmou marque como "Não confirmado"; nao',
    'reproduza dados pessoais do ticket alem do necessario; textos enxutos e objetivos.',
    'Escreva em português do Brasil com acentos e cedilha corretos (serviço, pré-admissão, não); preserve',
    'literalmente nomes próprios, tenant, códigos, caminhos, primitivas e nomes de repositório.',
    ...orcamento(),
    ...regrasFinais(),
    'COMO CONSULTAR:',
    ...instrucoesFontes(fontes, false),
    ...restricoesFontes(fontes),
  ];
}
