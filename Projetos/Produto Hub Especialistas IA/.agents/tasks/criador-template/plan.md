# Implementation Plan - Criador de Tarefas no TEMPLATE NOVO (Senior X, 12/11/2026)

Raiz do projeto (usada em todos os caminhos): `P = C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Produto Hub Especialistas IA`

Tudo foi lido antes de planejar: `domain/tarefa.ts`, `services/prompt-tarefa.ts`, `routes.ts` (rota `/tarefa/gerar` e helpers `isolarJson` / `completarComInformados`), `domain/agentes.ts`, `core/models.ts`, `core/hub-api.service.ts` (`gerarTarefa`), `pages/tarefa/{tarefa.ts,tarefa.html,template-tarefa.ts}` e o template de referencia.
Comandos reais do projeto: back `npm run typecheck` e `npm run build` (em `P\app\api`, tsc); front `ng build` (em `P\app\web`). NAO existe framework de testes (so `tsx` como devDependency), por isso a verificacao da logica e feita por um script temporario sem IA (item 8).

## Decisoes de projeto (tomadas aqui, nao deixar para o implementador)

D1. Tipos. `TipoTarefa = 'incidente' | 'erro' | 'servico' | 'documentacao'`. As 3 opcoes da tela (Incidente/Erro, Servico, Documentacao) mapeiam assim: opcao "Incidente/Erro" + toggle => `incidente` ou `erro`; opcao Servico => `servico`; opcao Documentacao => `documentacao`. Motivo: o toggle vira o campo "Tipo" na saida e o titulo, e o backend (que ja decide o tipo, nunca a IA) precisa saber. Helper novo `usaTemplateIncidente(t) = t !== 'documentacao'` substitui todos os `tipo === 'incidente'` (hoje em `domain/tarefa.ts: temSimulacao`, `validarTarefa` e em `routes.ts` nos campos `simulacao` e na chamada de `completarComInformados`). `normalizarTipo` aceita: `incidente`->incidente; `erro`->erro (antes virava incidente; agora e preservado); `incidente_duvida`->incidente; `servico`->servico; `documentacao`->documentacao; qualquer outro => `undefined`. Retrocompatibilidade garantida.
D2. Servico usa o MESMO template de Incidente/Erro (TODO explicito: `// TODO(template-servico): ...` em `tarefa.ts`, `template-tarefa.ts` e texto da tela "template de Servico em validacao"). Cabecalho de topo do Servico continua `[######### USE QUANDO FOR INCIDENTE/ERRO ##########]` (e o que a macro entrega).
D3. Pendencias em duas classes. `Pendencia` ganha `obrigatoria: boolean`. So as obrigatorias (as marcadas "Obrigatorio" no template + resultado esperado/obtido + impacto) afetam `status` e `score`. As demais (severidade, frequencia, desde quando, tentativas, navegador, data/hora, contorno, analista responsavel) aparecem como `(pendente)` no texto e entram em "O que falta", mas NAO derrubam o status "adequado". Motivo: exigir 100% desses campos tornaria o status "adequado" inatingivel, e o Evan pediu so que nao se invente. Chip da tela passa a mostrar total de pendencias (obrigatorias + demais).
D4. Integracao: se vazia, a secao e emitida com "Nao se aplica." (a secao do template existe, mas e "quando aplicavel"). Nunca vira pendencia.
D5. `usuarioPerfil` da simulacao sai do contrato (o template nao tem o campo): a IA o inclui no texto de `ambiente`. `conclusao` e substituido por tres campos do template (validadoDescartado, motivoNaoSimulou, faltaTestar).
D6. Custo de IA: continua 1 chamada por analise. O contrato cresce ~10 chaves curtas; em compensacao enxuga-se os EXEMPLOS (few-shot) e as regras 1-13 nao ganham texto novo alem de 2 linhas. Nenhuma rodada extra; timeout 180 s intocado.
D7. `Aberto por`: em Incidente/Erro/Servico entra na secao IDENTIFICACAO; em Documentacao fica logo abaixo do cabecalho (como o template). O "Tipo: Incidente|Erro|Servico" sai como 1a linha abaixo do cabecalho de topo, fora das secoes do template (campo pedido pelo Evan).

## Contrato JSON novo (IA -> backend). Todas as chaves sempre presentes, vazias = ""/[]

```json
{
  "resumo": "Breve resumo do problema (1-2 frases)",
  "analistaResponsavel": "",
  "modulo": "Produto / Modulo / Tela",
  "artefato": "rotina, tela, relatorio, processo ou servico",
  "chamadas": ["METODO /rest/... -> status | erro: msg"],
  "impacto": "",
  "severidade": "",
  "justificativaSeveridade": "",
  "contorno": "",
  "passos": ["acao unica e reproduzivel"],
  "motivoSemPassos": "",
  "resultadoEsperado": "",
  "resultadoObtido": "",
  "ambiente": "Producao | Homologacao | Outro | \"\"",
  "tenant": "",
  "cliente": { "nome": "NOME /codigo/", "codigo": "" },
  "navegador": "",
  "frequencia": "Pontual | Aleatoria/Intermitente | Continua | \"\"",
  "desdeQuando": "",
  "tentativas": "",
  "evidencias": ["lista dos anexos/logs citados"],
  "dataHora": "",
  "evidenciaNaoObtida": "",
  "integracao": "",
  "comportamentoIntegracao": "",
  "simulacao": {
    "realizada": "sim | nao | \"\"",
    "ambiente": "", "tenant": "",
    "passos": [""],
    "resultado": "", "etapaParou": "", "validadoDescartado": "",
    "motivoNaoSimulou": "", "faltaTestar": ""
  },
  "paginaDocumentacao": "", "novaDocumentacao": "", "solucao": "", "origem": "",
  "imagens": [{ "numero": 1, "legenda": "...", "secao": "artefatos|impacto|passos|resultadoObtido|resultadoEsperado|chamadas|evidencias|simulacao" }],
  "perguntas": ["o que falta (frase curta)"]
}
```
Mapeamento de nomes antigos (aceitar na validacao para nao quebrar caso a IA devolva o formato velho): `resultadoAtual`->`resultadoObtido`, `contexto`->`modulo`, `simulacao.conclusao`->`simulacao.validadoDescartado`. Para Documentacao: `artefato` (obrigatorio), descricao do problema = `resultadoObtido` (reaproveitado, rotulado como "DESCRICAO DO PROBLEMA DA DOCUMENTACAO"), `novaDocumentacao`, `solucao`, `origem`. `resultadoEsperado` NAO e usado em Documentacao (vazio). `paginaDocumentacao` continua opcional e sai dentro de [ARTEFATOS].

Obrigatorias por tipo (classe D3 "obrigatoria = true"):
- Incidente/Erro/Servico: `artefato`, `impacto`, `passos` (ou `motivoSemPassos`), `resultadoEsperado`, `resultadoObtido`, `ambiente`, `tenant` ou `cliente`, `simulacao.realizada`, e (se realizada=sim) `simulacao.ambiente`/`passos`/`resultado`, ou (se realizada=nao) `simulacao.motivoNaoSimulou`.
- Documentacao: `artefato`, `resultadoObtido` (descricao do problema).
- Nao obrigatorias (so "O que falta"): resumo, analistaResponsavel, modulo, severidade, justificativaSeveridade, contorno, navegador, frequencia, desdeQuando, tentativas, dataHora, evidencias (se ha anexos a lista e preenchida pelo backend, ver item 3), simulacao.etapaParou, simulacao.validadoDescartado, simulacao.faltaTestar, chamadas. Integracao nunca.

## Itens (em ordem de dependencia; cada um deixa o projeto compilando)

- [ ] 1. Reescrever o dominio `P\app\api\src\domain\tarefa.ts` (nucleo; todos os demais itens dependem dele).
      O que mudar:
      a) `TipoTarefa`/`TIPOS_TAREFA`/`ROTULO_TIPO` (D1) com rotulos "Incidente", "Erro", "Serviço", "Documentação"; `normalizarTipo` (D1); novo `usaTemplateIncidente`; remover `temSimulacao`.
      b) `SECOES_IMAGEM` = `['artefatos','impacto','passos','resultadoObtido','resultadoEsperado','chamadas','evidencias','simulacao']`; alias de entrada `resultadoAtual`->`resultadoObtido`; secao invalida => `evidencias`. Em Documentacao, `simulacao`/`chamadas`/`impacto`/`passos`/`resultadoEsperado` => `resultadoObtido`.
      c) `ConteudoTarefa` e `SimulacaoInterna` conforme o contrato acima (sem `usuarioPerfil`, `conclusao`, `justificativa`; `contexto` vira `modulo`; `resultadoAtual` vira `resultadoObtido`; novos campos todos `string`/`string[]`). `LIMITES` ganha `resumo: 400`; reaproveitar `curto`/`descricao`/`passo`.
      d) `validarTarefa(bruto, tipo, abertoPor, numerosImagens)`: manter assinatura. Ler com `texto()`/`lista()` existentes (mantem mascara de credenciais, "nao informado"=vazio, remocao de linguagem promissoria, truncamento). Normalizar: `ambiente` -> "Produção"/"Homologação"/"Outro"/pendente; `frequencia` -> "Pontual"/"Aleatória/Intermitente"/"Contínua" (regex em `pont|aleat|intermit|cont[ií]nu`; senao ''); `severidade` mantida como texto curto; `simulacao.realizada` -> 'sim'|'nao'|'' (e inferir 'sim' se vier passos+resultado e 'nao' se vier so motivoNaoSimulou). Manter a regra de segregacao (passo da simulacao removido dos passos do cliente). Em Documentacao zerar campos exclusivos de incidente.
      e) `Pendencia` ganha `obrigatoria`; reescrever `ROTULOS`, `obrigatorios()` (lista completa com `obrigatoria` true/false conforme secao "Obrigatorias"), `pontuar()` (rubrica 100 pts: tipo 10, artefato 10, impacto 10, ambiente 5, tenant/cliente 10, passos 15, resultado obtido 10, resultado esperado 10, simulacao 10, chamadas 5, evidencia 5 = 100; Documentacao: tipo 10, artefato 25, descricao do problema 40, nova doc/solucao 15, origem/pagina 10), `cobrePendencia()` (palavras-chave dos novos campos: severidade, frequencia, desde, tentad, navegador, contorno, hor[aá]rio|data, etc.) e `perguntaPadrao()` (uma frase por campo novo). `status = adequado` somente se `score >= SCORE_MINIMO` e nenhuma pendencia com `obrigatoria=true`.
      e) Adicionar `// TODO(template-servico)` em `ROTULO_TIPO`/`usaTemplateIncidente`.
      f) Atualizar o comentario de cabecalho do arquivo (revisao 12/11/2026).
      Files: `P\app\api\src\domain\tarefa.ts`
      Verify: em `P\app\api` rodar `npm run typecheck`. Vai falhar em `routes.ts`/`prompt-tarefa.ts` ate os itens 2-3; esse e o unico erro aceito neste ponto (sao os consumidores). Se preferir manter cada item compilando, fazer 1+2+3 em sequencia e so entao rodar o typecheck final (tratar 1-3 como um bloco).

- [ ] 2. Atualizar o prompt `P\app\api\src\services\prompt-tarefa.ts`.
      O que mudar:
      a) `CamposInformados`: acrescentar `contorno?`, `tenantInterno?`; renomear nada alem disso (`contexto` continua sendo o campo da tela e vira "modulo" no prompt).
      b) `CONTRATO` = contrato novo acima. `ESPECIFICO` por tipo: `incidente`/`erro`/`servico` (texto unico parametrizado pelo tipo, citando o rotulo) e `documentacao` (campos artefato, resultadoObtido=descricao do problema, novaDocumentacao, solucao, origem; demais vazios).
      c) Regras: PRESERVAR 1-13 (incluindo 12 sem emojis/"IMAGEM n"/"lido por OCR" e 13 "nao afirmar"). Ajustes minimos: regra 3 menciona "ambiente do cliente" vs "simulacao interna" (como o template exige); regra 4 lista os campos novos da simulacao; regra 10 lista as secoes novas; regra 9 (perguntas) idem. Acrescentar UMA regra 14 curta: "Severidade, frequencia, desde quando, tentativas, navegador, ambiente, data/hora e integracao: extraia SO se o texto afirmar; senao \"\". Evidencias: liste os anexos e logs citados (ticket, prints, .har, contextId). Nao invente." (sem aumentar mais que ~6 linhas no total do prompt).
      d) `EXEMPLOS`: reescrever os 2 exemplos curtos nas chaves novas (manter ficticios e curtos; objetivo e nao aumentar o payload).
      e) `informados`: incluir `Contorno temporario` e `Tenant interno` quando existirem; `Contexto` -> "Modulo".
      Files: `P\app\api\src\services\prompt-tarefa.ts`
      Verify: junto do item 1 (typecheck do bloco). Conferir o tamanho: no script do item 8 imprimir `montarPromptTarefa(...).length` com entrada vazia e confirmar que nao passa de ~110% do tamanho atual (medir antes: rodar o mesmo calculo no codigo atual com `git stash` NAO; usar a contagem do arquivo antes da edicao: anotar `length` no inicio do item 2 chamando o script do item 8 sobre o prompt antigo ou, mais simples, contar os caracteres de `CONTRATO+ESPECIFICO+EXEMPLOS` antes de editar).

- [ ] 3. Atualizar `P\app\api\src\routes.ts` (so a rota `/tarefa/gerar` e helpers).
      a) Mensagem 400 do tipo: "Escolha o tipo da tarefa: Incidente, Erro, Serviço ou Documentação."
      b) `campos`: acrescentar `contorno: limpo(body.contorno, LIMITES.descricao)` e `tenantInterno: limpo(body.tenantInterno, LIMITES.curto)`; `simulacao: usaTemplateIncidente(tipo) ? limpo(body.simulacao, LIMITES.mensagem) : ''`; importar `usaTemplateIncidente`.
      c) `completarComInformados(bruto, campos, usaTemplateIncidente(tipo) ? har?.linhas : undefined)`: preencher quando a IA deixou vazio: `ambiente`, `tenant`, `modulo` (a partir de `c.contexto`), `impacto`, `contorno`, `paginaDocumentacao`, `cliente.nome/codigo`, `simulacao.tenant` (de `tenantInterno`), `chamadas` (do .har). Aceitar tambem o alias antigo (`contexto`->`modulo`).
      d) Evidencias anexadas (sem IA, deterministico): depois da extracao, montar lista de anexos reais `["Ticket do Zendesk (<nome>)", "Arquivo .har (N chamadas)", "N print(s)"]` e, se `bruto.evidencias` vier vazio, usar essa lista (a IA complementa com logs/contextId quando citados). Usar `ticketFile`, `har`, `coletor.resumo()`.
      e) Log `tipoTarefa: tipo` continua; nao mexer em fila, limite diario, OCR, timeout, `isolarJson`.
      Files: `P\app\api\src\routes.ts`
      Verify: em `P\app\api` `npm run typecheck` e `npm run build` passam sem erros (fim do bloco 1-3).

- [ ] 4. Descricao do agente em `P\app\api\src\domain\agentes.ts` (entrada `ID_CRIADOR_TAREFAS`): trocar o texto para "Monta a tarefa do Azure a partir do ticket do Zendesk no template novo da manutencao (Incidente, Erro, Servico ou Documentacao)...". Sem mudar id/campos.
      Files: `P\app\api\src\domain\agentes.ts`
      Verify: `npm run typecheck` em `P\app\api`.

- [ ] 5. Modelos do front `P\app\web\src\app\core\models.ts` (espelho do dominio).
      Atualizar `TipoTarefa`, `SecaoImagem`, `ConteudoTarefa` (campos novos exatamente como no item 1c), `RascunhoTarefa.pendencias` com `obrigatoria: boolean`. `ImagemTarefa`/`RespostaTarefa` inalterados. `hub-api.service.ts` NAO precisa mudar (o `gerarTarefa` ja envia `Record<string, ...>` generico; so confirmar que `contorno` e `tenantInterno` seguem pelo FormData).
      Files: `P\app\web\src\app\core\models.ts`
      Verify: junto com o item 6 (`ng build`).

- [ ] 6. Tela: `P\app\web\src\app\pages\tarefa\tarefa.ts` e `tarefa.html` (e `tarefa.scss` para o toggle).
      a) `TIPOS` com 3 opcoes: `incidente-erro` ("Incidente / Erro"), `servico` ("Serviço", descricao "template de Serviço em validação: por enquanto usa a estrutura de Incidente/Erro"; `// TODO(template-servico)`), `documentacao`. Novo signal `opcao` (as 3 opcoes) e signal `subtipo` ('incidente'|'erro', padrao 'incidente') exibido como toggle (`role="radiogroup"` com 2 botoes) quando `opcao === 'incidente-erro'`. Computed `tipo()` = tipo efetivo enviado ao backend (`incidente`|`erro`|`servico`|`documentacao`); `temSimulacao` = `tipo() !== 'documentacao'`.
      b) Titulo `<h1>`: "Criador de tarefas - <nome da opcao>" (sem opcao escolhida: "Criador de tarefas"). Texto de ajuda do toggle: "Escolha Incidente ou Erro: vira o campo Tipo da tarefa."
      c) Novos campos no formulario: `contorno` (textarea curta, `maxlength 2000`, rotulo "Existe contorno temporário? (texto curto)"), `tenantInterno` (input, rotulo "Tenant interno da simulação", dentro do bloco da simulacao). Enviar em `gerar()`: `contorno`, `tenantInterno`; `novaTarefa()` limpa os dois. Renomear o rotulo "Contexto (produto / módulo / tela)" para "Módulo (produto / módulo / tela)" mantendo o signal `contexto`. Preservar contador `x/5000` do Relato.
      d) `obrigatorios` das opcoes atualizados (lista do item "Obrigatorias"); a lista de chips usa `rascunho.pendencias.length` (todas) e o texto "obrigatórias: N" quando houver.
      e) Estilo: reaproveitar classe `.tipo` para o toggle (so variaveis de tema; NAO usar cor fixa).
      Files: `P\app\web\src\app\pages\tarefa\tarefa.ts`, `...\tarefa.html`, `...\tarefa.scss`
      Verify: junto com o item 7.

- [ ] 7. Geracao HTML/texto: reescrever `P\app\web\src\app\pages\tarefa\template-tarefa.ts` (funcao `blocos`, `tarefaHtml`, `tarefaTexto`).
      Modelo: `blocos()` continua produzindo a lista de blocos; novos tipos de bloco: `secao` (cabecalho `[######### TITULO #########]` em NEGRITO, literal, `<p><strong>`), `campo` (linha `-Rotulo: valor`, valor vazio => `(pendente)`), `lista` numerada (`<ol>` / "1. ..."), `texto`, `imagem`, `espaco`. Escapar tudo com `esc()` (mantido); sem Markdown `##`; sem emojis; imagens inline seguem com `dataUrlSegura` e legenda via `rotuloImagem` (sem "IMAGEM n"/"OCR").
      Ordem exata para Incidente/Erro/Servico (cabecalho de topo = `[######### USE QUANDO FOR INCIDENTE/ERRO ##########]`, depois `Tipo: <rotulo>`):
        1. IDENTIFICAÇÃO: Aberto por / Analista técnico responsável / Breve resumo do problema / Módulo.
        2. ARTEFATOS (Obrigatório): Artefato, rotina ou local / Primitivas/chamadas envolvidas (lista; vazio => "(pendente: anexar o .har ou os prints do F12)"); prints `artefatos` e `chamadas`.
        3. IMPACTO NO CLIENTE, SEVERIDADE E JUSTIFICATIVA: Impacto / Severidade selecionada / Justificativa / Existe contorno temporário?; prints `impacto`.
        4. DETALHAMENTO EM FORMATO PASSO A PASSO DA SITUAÇÃO NO CLIENTE: Processo (lista numerada; se vazio mostra `motivoSemPassos` ou `(pendente)`), Resultado esperado, Resultado obtido; prints `passos`, `resultadoEsperado`, `resultadoObtido` logo abaixo de cada item.
        5. AMBIENTE DO CLIENTE: Ambiente do cliente (`(X) Produção ( ) Homologação ( ) Outro`), Tenant do cliente (tenant; cliente como "NOME /codigo/" sem CNPJ quando houver), Navegador.
        6. FREQUÊNCIA E AÇÕES REALIZADAS: Frequência (`(X) Pontual ( ) Aleatória/Intermitente ( ) Contínua`), Desde quando ocorre, O que já foi tentado.
        7. LOGS E EVIDÊNCIAS: Quais foram as evidências anexadas (lista), Data e horário aproximado, Evidência não obtida e justificativa (omitir a linha se vazia); prints `evidencias` (default das imagens sem secao valida).
        8. INTEGRAÇÃO (quando aplicável): Integração envolvida / Comportamento esperado na integração; sem dado => "Não se aplica." (D4).
        9. SIMULAÇÃO INTERNA E ACESSO À BASE (Obrigatório): Foi realizada simulação interna? (Sim/Não), Ambiente interno utilizado/tenant (`ambiente / tenant`), Passo a passo (lista), Resultado da simulação, Em qual etapa o teste parou ou apresentou comportamento diferente?, O que foi validado ou descartado?, Se não foi possível simular (motivo; so aparece quando realizada=nao ou motivo preenchido), O que ainda precisa ser testado?; prints `simulacao`.
      Documentacao: cabecalho `[########## use quando for erro ou melhoria na DOCUMENTAÇÃO ##########]`, `Aberto por: <nome>`, depois `[ARTEFATOS] (Obrigatório)` (artefato + pagina), `[DESCRIÇÃO DO PROBLEMA DA DOCUMENTAÇÃO] (Obrigatório)`, `[NOVA DOCUMENTAÇÃO/MELHORIA] (Opcional)`, `[SOLUÇÃO] (Opcional)`, `[ORIGEM] (Opcional)` (opcionais vazias sao omitidas). Os titulos da Documentacao tambem em negrito, literais.
      `tarefaTexto()` segue a mesma lista de blocos (cabecalhos em texto puro, passos "1. ...", prints como `[legenda]`). `copiarHtml(html, texto)` de `core/markdown.ts` NAO muda.
      Files: `P\app\web\src\app\pages\tarefa\template-tarefa.ts`
      Verify (itens 5-7): em `P\app\web` rodar `ng build` e confirmar "Application bundle generation complete" sem erros; depois executar o script do item 8.

- [ ] 8. Script de teste TEMPORARIO, sem IA e sem credito: `P\app\api\tmp\teste-criador-template.ts` (executar com `npx tsx` a partir de `P\app\api`; se `node_modules\.bin\tsx.cmd` nao existir, NAO instalar nada: compilar com `npm run build` e importar de `dist\domain\tarefa.js`, e para o template do front usar um `tsc` de arquivo unico fora do bundle ou, se inviavel, validar o template pela inspecao do HTML gerado no browser - registrar a limitacao). O front-template importa so tipos de `core/models` (apagados em runtime), entao `tsx` consegue importa-lo por caminho relativo `..\..\web\src\app\pages\tarefa\template-tarefa.ts`.
      Casos (asserts simples com `node:assert/strict`, saida em portugues, exit code != 0 se falhar):
        1. `normalizarTipo`: incidente/erro/servico/documentacao/incidente_duvida/lixo/undefined.
        2. `validarTarefa` com JSON completo de Incidente => status adequado, sem pendencia obrigatoria; com JSON vazio => pendencias obrigatorias presentes, `perguntas` contem uma frase por pendencia, status incompleto; com JSON no formato ANTIGO (`resultadoAtual`, `contexto`, `simulacao.conclusao`) => campos migrados.
        3. Credencial no texto vira `••••••`; "nao informado" vira vazio; frase "vou publicar" removida.
        4. Imagem com secao antiga/invalida cai em `evidencias` (ou `resultadoObtido` no Documentacao); numero inexistente descartado.
        5. `tarefaTexto` e `tarefaHtml` para `incidente`, `erro`, `servico`, `documentacao` com 2 imagens `dataUrl` PNG minimo (1x1): (a) os titulos aparecem na ORDEM exata do template (indices crescentes de cada `[######### ... #########]`); (b) HTML tem os titulos em `<strong>` e NAO contem `##` fora dos colchetes literais nem `<h`; (c) nao contem emoji (regex `\p{Extended_Pictographic}`), nem "IMAGEM", nem "OCR"; (d) `<img` aparece dentro da secao esperada (entre o titulo da secao e o proximo titulo); (e) conteudo malicioso `<script>` e escapado; (f) Tipo e Aberto por presentes; (g) campo vazio => "(pendente)"; (h) Servico tem o mesmo esqueleto de Incidente com `Tipo: Serviço`.
        6. `montarPromptTarefa` para os 4 tipos nao lanca erro, contem o contrato novo e as regras 12-13, e imprime o tamanho (comparar com o anterior: nao pode crescer mais de ~10%).
        7. Imprimir, ao final, uma amostra do texto simples de Incidente para o Evan conferir visualmente.
      Nenhuma chamada a API, ao Kiro ou ao Hub; nao toca o `.env`.
      Files: `P\app\api\tmp\teste-criador-template.ts` (criar)
      Verify: `npx tsx tmp\teste-criador-template.ts` (em `P\app\api`) imprime todos os casos como OK e termina com exit code 0. Depois do resultado, APAGAR o arquivo (e a pasta `tmp` so se estiver vazia; a pasta `app\api\tmp` ja contem `backup-agentes-20261111`, nao mexer nela) e informar que foi removido.

- [ ] 9. Documentacao/rastro (sem codigo de producao).
      a) `P\Agentes\Criador Tarefas\referencia\template-abertura-issues-senior-x-2026-11.md`: trocar o aviso "SO PARA REFERENCIA / Ainda NAO e usado" por "Usado pelo agente desde 12/11/2026 (Incidente/Erro/Servico = template de incidente; Servico aguarda template proprio)".
      b) `P\Agentes\Criador Tarefas\criador-tarefas.md` (ler antes; atualizar so o que descrever o formato antigo de saida; o prompt real e `prompt-tarefa.ts`).
      c) Steering `C:\Users\Evan.Marques\Desktop\Workspace\.kiro\steering\hub-kiro-cli-e-logs.md`: acrescentar secao "35. Criador de Tarefas no template novo (12/11/2026)" resumindo D1-D7, o contrato, a ordem das secoes e o TODO do Servico (4-8 linhas). Anunciar a alteracao antes.
      Verify: reler os arquivos e confirmar que nao ha mais referencia a "Resultado Atual / Passos para Reproduzir" como saida vigente (leitura; sem grep como unica verificacao - o build do item 7 e a verificacao tecnica).

- [ ] 10. Publicar (SO com aval do Evan; envolve servico). Sequencia combinada no steering (secao 20):
      front: `ng build` em `P\app\web` (nao para nada; nginx serve `dist\web\browser`). Back: `npm run build` em `P\app\api`; checar `Get-Process kiro-cli` (nao derrubar analise); `scripts\hub-admin.ps1 -Acao parar-fila` e esperar `rodando=false`; `Restart-Service HubAPI` (autorizado pelo Evan, anunciando); validar `/api/health`; a verificacao automatica de indexacao retoma em ~2 min.
      Teste ponta a ponta com IA (`hub-admin.ps1 -Acao teste-analise`) gasta ~1-3 creditos: NAO rodar sem pedir; o proprio Evan pode gerar uma tarefa pela tela e validar a colagem dos prints no Azure.
      Verify: `/api/health` ok; abrir `/tarefa` e gerar um rascunho de Incidente com um ticket de teste (feito pelo Evan).

## Riscos e pontos de atencao
- `resultadoAtual` -> `resultadoObtido` e `contexto` -> `modulo`: a IA pode devolver o nome antigo nos primeiros usos; por isso o alias na validacao (item 1d).
- Colagem no Azure com `[######### ... #########]` em negrito: decisao do Evan (Decisao 3); a colagem de prints em HTML ainda esta PENDENTE de validacao no Azure (steering 29), nao confirmada por teste.
- O front espelha o dominio a mao (`models.ts`); a unica fonte de verdade e o backend. Qualquer campo novo precisa ser adicionado nos dois.
- Nao foi verificado: se `tsx` esta instalado em `app\api\node_modules` (verificar no inicio do item 8 com `Test-Path`, sem instalar).
- Fora de escopo (intocado): Investigador de Logs, outros agentes, indexacao, `.env`, rotacao de chave, `har.ts`, fila, timeout de 180 s.
