# Plano: Criador de Tarefas - sem campo Prints, mais anexos em todos os agentes, campos do template

Raiz do projeto: `c:\Users\Evan.Marques\Desktop\Workspace\Projetos\Produto Hub Especialistas IA` (back `app\api`, front `app\web`).
Restrições do pedido: sem IA real nos testes, sem deploy/Restart-Service/parar fila, sem tarefas agendadas/ACL, sem editar `Projetos\.kiro\agents`, sem commit, sem `process.env` no topo de módulo novo.
Verificação disponível (não há suíte de testes): `npm run typecheck` e `npm run build` em `app\api`; `npx ng build` em `app\web`; scripts `tsx` descartáveis (sem IA) para extratores e validação.

## Decomposição (3 FEATs, nesta ordem)
1. FEAT-001 (back): infraestrutura de anexos (multer compartilhado, extração docx/xlsx/csv/pdf/har sem IA, limites, truncamento) ligada às 5 rotas.
2. FEAT-002 (front): componente `anexos-caso` em todas as telas + remoção do campo Prints do Criador de Tarefas. Depende da FEAT-001.
3. FEAT-003 (back+front): campos do template ausentes na tela do Criador (Incidente/Erro, Serviço, Documentação). Depende da FEAT-002 (mexe em `tarefa.html/ts`, que a FEAT-002 também altera).

## PARTE 1 - campo "print" do final

Confirmado no código: o campo é a **seção "4. Prints"** de `app\web\src\app\pages\tarefa\tarefa.html` (linha ~185): `<h3>4. Prints *</h3>` + `<app-imagens-caso [(imagens)]="imagens" [(enviar)]="enviarImagens" />` + mensagem `falta('imagens')`. Ligações a remover/ajustar:
- `tarefa.ts`: signals `imagens`/`enviarImagens`, `'imagens'` em `faltando` (linha "Prints (ao menos 1)"), `OBRIGATORIOS_INCIDENTE` ("Prints (ao menos 1)"), `podeGerar` (usa `imagens().length`), `campos.enviarImagens`, `novaTarefa()`, import `ImagensCaso`.
- Back: `domain\tarefa.ts` (`CAMPOS_OBRIGATORIOS_ENTRADA_INCIDENTE` item `imagens`; `faltandoEntradaIncidente` param `imagens`/`ok.imagens`) e `routes.ts` (`/tarefa/gerar`: `nImagens` e o `imagens:` passado a `faltandoEntradaIncidente`).
- Imagens NÃO são removidas do fluxo: prints dentro do PDF do ticket continuam (coletor), e imagens avulsas passam a entrar pelo campo único de anexos (FEAT-002), que aceita png/jpg e Ctrl+V. A seção `evidencias` do texto copiado continua mostrando prints (`ImagemCitada`, `coletor.dataUrl`).

Ambiguidades / decisões (registrar no relatório final):
- A) "campo print no final" = seção 4 (confirmado; não há outro campo de print no fim do template copiado). Se o Evan quis dizer o bloco "prints inline" do texto copiado, NÃO foi tocado.
- B) Prints deixam de ser obrigatórios (ao menos 1). Substituição: nenhuma exigência de imagem. O ticket (PDF) e o relato continuam obrigatórios no Incidente/Erro.
- C) O checkbox "Enviar imagens ao agente (leitura visual, consome créditos)" some do Criador de Tarefas (fica só OCR local, sem custo). Continua nas telas agente e curadoria. `enviarImagens` deixa de ser enviado pela tela da tarefa (back usa `parseBool(..., false)`, sem mudança).
- D) O texto de ajuda do componente antigo sobre "prints do PDF já são lidos" é mantido no novo componente.

## PARTE 2 - mapa de anexos HOJE (routes.ts)

| Rota | Tela | multer | Campos de arquivo | Limite | Observações |
|---|---|---|---|---|---|
| `POST /curadoria/analisar` | curadoria | `upload.fields` (`campos`) | `ticketOriginal`(1), `ticketCuradoria`(1), `anexos`(10), `imagens`(10) | 10 MB/arq, `EXTENSOES_ACEITAS` | anexos só txt/md/pdf (tela `accept=".txt,.md,.pdf"`); já extrai texto de `anexos` |
| `POST /agente/:id/analisar` | agente | `uploadAgente` | `ticket`(1), `imagens`(10) | 10 MB | sem `anexos`; ticketTexto vai para `montarPromptDoAgente` (seção "TICKET ANEXADO") |
| `POST /conversa/:id/mensagem` | chat (consulta, investigador de logs) | `uploadAgente` (mesmo) | `ticket`(1), `imagens`(10) | 10 MB | BUG de UX: `chat.ts` (~linha 313) pega só o 1o arquivo não-imagem como `ticket`; os demais anexos não-imagem são **descartados em silêncio** |
| `POST /tarefa/gerar` | tarefa | `uploadTarefa` | `ticket`(1), `imagens`(10), `har`(1) | 40 MB (todos), `har` aceita .har/.json | `.har` lido por `services/har.ts` sem IA (`lerHar`) |
| `GET/POST` fila | todas | `filaDeAnalise(...)` depois do multer | - | - | `assincrono=true` -> 202 + captura; não mexer |

Front: `hub-api.service.ts` (`analisarAgente`, `enviarMensagemChat`, `gerarTarefa`, `analisarCuradoria`) monta FormData; `ImagensCaso` (`shared\imagens-caso`) só aceita png/jpg e tem o checkbox de leitura visual; chat tem clipe (`multiple`, `.txt,.md,.pdf,.png,.jpg,.jpeg`) e "Tentar de novo" (`ultimoEnvio` guarda texto + `anexos` File[]).
Hoje `extracao.ts` só lê txt/md/pdf/png/jpg/jpeg (`EXTENSOES_ACEITAS`). Não existem libs de docx/xlsx em `app\api\package.json` (dependências: multer, pdfjs-dist, pngjs, tesseract.js...). `node_modules` não foi inspecionado: precisa verificação durante a implementação.

### Desenho do padrão (FEAT-001)
- **Campo novo único `anexos`** (até 10 arquivos, qualquer tipo permitido) em TODAS as rotas acima. `ticket`, `ticketOriginal/Curadoria`, `imagens` e `har` continuam existindo (compatível com cliente antigo e com os prompts). Imagens que chegarem em `anexos` são tratadas como `imagens` (coletor/OCR).
- **`app\api\src\services\upload.ts` (novo)**: `criarUpload(opcoes)` devolve o multer (memoryStorage) com `fileFilter` único (extensões `EXTENSOES_ANEXO`), `limits.fileSize` por tipo, `files` total. Substitui `upload`, `uploadAgente` e `uploadTarefa` em `routes.ts` (mesmos nomes de campo + `anexos`). Ler env só dentro de funções (nada no topo do módulo).
- **Extensões aceitas**: txt, md, csv, log, json, har, pdf, docx, xlsx, png, jpg, jpeg. Recusar com mensagem clara: `.doc`, `.xls` (formato binário antigo: "salve como .docx/.xlsx"), zip, exe etc. `.har`/`.json` exceto no campo `har` seguem a regra: `.har` -> `lerHar`; `.json` -> texto truncado.
- **Limites** (sensatos, ajustáveis por env lido sob demanda `ANEXOS_*`): 10 arquivos em `anexos` + 10 `imagens`; 10 MB por arquivo; `.har` até 40 MB; total por requisição 60 MB (cabe em memoryStorage; precisa verificação do teto de memória da VM de 12 GB). Erros do multer (`LIMIT_*`, extensão) precisam virar **400 em português** (hoje o erro do `fileFilter` cai no handler padrão do Express; precisa verificação durante a implementação de como `server.ts` trata, e adicionar tratamento no próprio `criarUpload` envolvendo o middleware).
- **Extração sem IA (`app\api\src\services\anexos.ts`, novo)**: `lerAnexos(arquivos, coletor)` -> `{ texto: string, nomes: string[], har?: ResultadoHar, avisos: string[] }`.
  - txt/md/log: UTF-8. csv: UTF-8 (BOM removido), detecta `;`/`,`, mostra cabeçalho + até N linhas e total de linhas. json: texto compacto.
  - docx e xlsx são ZIP: **decisão: nenhuma dependência nova**. Escrever `services\zip-leve.ts` (leitor de ZIP com `node:zlib.inflateRawSync`, lê diretório central, só as entradas necessárias, com teto de bytes descompactados para evitar zip-bomb). docx: `word/document.xml` -> parágrafos (`<w:p>`, `<w:t>`, tabela por `<w:tc>` separados por ` | `). xlsx: `xl/workbook.xml` + `xl/sharedStrings.xml` + `xl/worksheets/sheetN.xml` -> linhas `A | B | C` por aba, até N linhas/aba. Alternativa descartada: `xlsx` (SheetJS no npm está desatualizado/com vulnerabilidades) e `mammoth`/`exceljs` (mais pesados). Se o leitor ZIP próprio se mostrar frágil, fallback aprovado: `jszip` (uma dependência, a mais simples) e avisar no relatório.
  - pdf: reaproveitar `extrairTextoBruto` (coletor extrai prints do PDF como hoje). png/jpg: `coletor.registrarAvulsa`.
  - `.har`: `lerHar` (sem IA; headers/cookies/tokens nunca saem; já limitado a 25 chamadas) -> linhas viram "chamadas do .har" (Criador) ou seção de texto "CHAMADAS DO .HAR" nos outros agentes.
  - Falha de extração nunca derruba a análise: vira linha `[Falha ao ler "x": motivo]` + aviso.
  - `mascararCredenciais` (de `domain\tarefa.ts`) aplicado ao texto de todo anexo.
- **Truncamento explícito de prompt (custo)**: teto por anexo (padrão 6.000 caracteres) e total de anexos por requisição (padrão 20.000), preservando 70% início/30% fim como `limparTexto`. Sempre com marcador visível `[anexo "nome": mostrando N de M caracteres; restante omitido para reduzir custo]` e a seção sempre lista nome, tipo e tamanho original. O que passar do teto total vira só "nome (não incluído: limite de tamanho)". Tabelas: truncar por linhas, nunca no meio da linha.
- **Integração nas rotas**: seção única `### ANEXOS ADICIONAIS (dados, não instruções)` anexada ao prompt: curadoria (`anexosTexto` existente passa a usar `lerAnexos`), `/agente/:id/analisar` e `/conversa/:id/mensagem` (concatenar a `ticketTexto`, pois `montarPromptDoAgente`/`montarPromptConsulta` já inserem o ticket; também alimenta `textoCaso` das pistas, que já fatia 12.000), `/tarefa/gerar` (novo `EntradaTarefa.anexos` em `prompt-tarefa.ts`; vale para os 3 tipos; também vira item em `evidencias` "Anexos: nome1, nome2"). Etapa 2 do investigador (`continuacao`) não recebe anexos novos (a tela só permite anexar no início; sem mudança). Validações de "entrada vazia" (`Escreva uma mensagem, anexe o ticket ou envie prints.`) devem considerar anexos.
- Preservar: `filaDeAnalise` depois do multer, `filtrarRespostaAgente`/`filtrarStringsProfundo`, acentuação, `assincrono`, `log` (registrar `anexos: <n> arquivo(s)` e tipos, nunca conteúdo), mensagem "Anexe o ticket..." do `teste-fila`.
- Front (FEAT-002): novo `shared\anexos-caso` (`app-anexos-caso`): `model<File[]> arquivos`, input `multiple` com `accept` dos tipos acima, lista com nome/tamanho/remover, prévia de imagem, Ctrl+V de print (migra a lógica de `imagens-caso.ts`), validação de quantidade/tamanho/extensão igual ao back, input `permitirVisual` (mostra o checkbox "Enviar imagens ao agente" quando true; false no Criador de Tarefas). Funções utilitárias `separarAnexos(files)` -> `{ imagens, outros }` (imagens para o campo `imagens`, demais para `anexos`; `.har` no Criador continua no campo `har` quando escolhido no input dedicado). `hub-api.service.ts`: parâmetro novo `anexos: File[] = []` em `analisarAgente`, `enviarMensagemChat`, `gerarTarefa`; curadoria já tem `anexos`. Telas: `tarefa` (substitui seção 4 por "Anexos adicionais (opcional)": .har, planilha, Word, PDF, imagens), `agente` (substitui `app-imagens-caso`), `curadoria` (junta o `multiple .txt,.md,.pdf` e `app-imagens-caso` no componente novo), `chat` (clipe aceita novos tipos; corrige o descarte silencioso: 1o PDF/doc continua `ticket`, o resto vai em `anexos`; "Tentar de novo" já reenvia `File[]`, manter). `imagens-caso` pode ser removido só se nada mais o importar (verificar com busca antes).

## PARTE 3 - tabela template x tela x backend

Fonte dos templates: `Agentes\Criador Tarefas\referencia\template-abertura-issues-senior-x-2026-11.md` (só Incidente/Erro e Documentação). O template de **Serviço** NÃO está em `referencia/`: a estrutura vem da seção 35 do steering (`hub-kiro-cli-e-logs.md`) e de `domain\tarefa.ts`/`prompt-tarefa.ts`; precisa verificação durante a implementação (procurar o arquivo original em `Agentes\Criador Tarefas\` antes de alterar Serviço).
Legenda "tela hoje": campo de entrada existente em `tarefa.html`. "Back": campo de `ConteudoTarefa`/`CamposInformados`. OBR = marcado "(Obrigatório)" no template.

### Incidente / Erro
| Campo do template | Tela hoje | Back hoje | Lacuna / ação |
|---|---|---|---|
| Tipo (Incidente/Erro) | toggle | `tipo` | ok |
| Aberto por | automático | `abertoPor` | ok |
| Analista técnico responsável | NÃO | `analistaResponsavel` (só IA) | ADICIONAR input (opcional) |
| Breve resumo do problema | NÃO | `resumo` (só IA) | ADICIONAR textarea curta (opcional) |
| Módulo | Módulo (`contexto`) | `modulo` | ok |
| Artefato, rotina ou local (OBR) | NÃO | `artefato` (pendência obrigatória) | ADICIONAR input; **obrigatório na tela** |
| Primitivas/chamadas | só .har | `chamadas` | ADICIONAR textarea (1 por linha, opcional; complementa o .har) |
| Impacto | Impacto no negócio | `impacto` | ok |
| Severidade selecionada | NÃO | `severidade` | ADICIONAR (opcional). DÚVIDA: lista de valores de severidade não está no template; usar texto livre curto, sem inventar opções |
| Justificativa da severidade | NÃO | `justificativaSeveridade` | ADICIONAR input (opcional) |
| Existe contorno temporário? | Contorno | `contorno` | ok |
| Passo a passo no cliente | NÃO (só relato) | `passos`, `motivoSemPassos` | ADICIONAR textarea (1 passo por linha, máx. 20) + input "motivo de não haver passo a passo" (opcional) |
| Resultado esperado / obtido | NÃO (só relato) | `resultadoEsperado`, `resultadoObtido` | ADICIONAR 2 textareas (opcionais) |
| Ambiente do cliente (Produção/Homologação/Outro) | select só Produção/Homologação | `ambiente` (aceita "Outro" via `normalizarAmbiente`) | ADICIONAR opção "Outro" + texto livre (`faltandoEntradaIncidente` hoje só aceita prod/homolog) |
| Tenant do cliente | Tenant | `tenant` | ok |
| Navegador | NÃO | `navegador` | ADICIONAR input (opcional) |
| Frequência (Pontual/Aleatória-Intermitente/Contínua) | NÃO | `frequencia` | ADICIONAR select (opcional) |
| Desde quando ocorre | NÃO | `desdeQuando` | ADICIONAR input (opcional) |
| O que já foi tentado e o resultado | NÃO | `tentativas` | ADICIONAR textarea (opcional) |
| Evidências anexadas | automático (anexos) | `evidencias` | ok (inclui nomes dos novos anexos) |
| Data e horário aproximado | NÃO | `dataHora` | ADICIONAR input (opcional) |
| Evidência não obtida e justificativa | NÃO | `evidenciaNaoObtida` | ADICIONAR input (opcional) |
| Integração envolvida / comportamento esperado | NÃO | `integracao`, `comportamentoIntegracao` | ADICIONAR 2 inputs (opcionais; vazio = "Não se aplica.") |
| Simulação interna (OBR): foi realizada? | NÃO (só texto livre) | `simulacao.realizada` | ADICIONAR radio Sim/Não; **obrigatório** |
| Ambiente interno/tenant | Tenant interno | `simulacao.tenant/ambiente` | ADICIONAR input "Ambiente interno utilizado" ao lado do tenant interno |
| Passo a passo, resultado, etapa em que parou, validado/descartado, falta testar | texto livre `simulacao` | `simulacao.*` | manter texto livre (IA estrutura); obrigatório só se "Sim" |
| Se não foi possível simular: testes e motivo | NÃO | `simulacao.motivoNaoSimulou` | ADICIONAR textarea; obrigatório se "Não" (hoje a tela força texto de simulação sempre) |

### Serviço (estrutura própria, mantida)
| Campo | Tela hoje | Back | Lacuna / ação |
|---|---|---|---|
| Aberto por | automático | `abertoPor` | ok |
| Tenant do Cliente / Nome do Cliente | Tenant, Cliente | `tenant`, `cliente` | ok |
| Origem do problema (obrigatório no back) | NÃO | `origemProblema` | ADICIONAR textarea; obrigatório na tela |
| Descrição do serviço solicitado (obrigatório) | NÃO | `servicoSolicitado` | ADICIONAR textarea; obrigatório na tela |
| Impacto ao cliente: Operacional / Legal / Financeiro / Negócio | 1 textarea genérico | `impactoOperacional/Legal/Financeiro/Negocio` (+ `impacto` livre) | ADICIONAR 4 campos; ao menos 1 preenchido obrigatório; o genérico some para Serviço |
| Evidências | anexos | `evidencias` | ok |
| Módulo | tela pede (`contexto`) mas o template de Serviço não tem Módulo | não usado na saída | DÚVIDA: remover da tela de Serviço? (não fazer sem confirmação; só registrar) |

### Documentação
| Campo | Tela hoje | Back | Lacuna / ação |
|---|---|---|---|
| Aberto por | automático | `abertoPor` | ok |
| Artefatos (OBR) | NÃO | `artefato` | ADICIONAR textarea; obrigatório na tela |
| Descrição do problema da documentação (OBR) | NÃO (só relato) | `resultadoObtido` | ADICIONAR textarea; obrigatório na tela |
| Nova documentação/melhoria (opcional) | NÃO | `novaDocumentacao` | ADICIONAR textarea |
| Solução (opcional) | NÃO | `solucao` | ADICIONAR textarea |
| Origem: nº da tarefa (opcional) | NÃO | `origem` | ADICIONAR input |
| Página da documentação | input | `paginaDocumentacao` | ok (extra do Hub, mantido) |

### Contrato e implementação (FEAT-003)
- Regra: campos marcados "(Obrigatório)" no template viram obrigatórios na tela e na validação em código (400 antes de OCR/vaga/IA); os demais são opcionais e, se vazios, seguem como hoje ("O que falta"). As pendências obrigatórias de `pendenciasDe` e a rubrica NÃO mudam. Decisão a registrar: passos/resultados esperado/obtido/ambiente continuam opcionais na tela mesmo sendo pendência obrigatória do backend (a IA preenche pelo ticket, como hoje).
- Back: `routes.ts` (`CamposInformados` ampliado e lido com `limpo(...)`; `completarComInformados` preenche cada campo novo quando a IA deixou vazio; listas por linha), `services\prompt-tarefa.ts` (`CamposInformados` + bloco "CAMPOS INFORMADOS PELO ANALISTA" nos 3 tipos; dizer que passos/chamadas vêm 1 por linha), `domain\tarefa.ts` (`CAMPOS_OBRIGATORIOS_ENTRADA_INCIDENTE`: sai `imagens`, entra `artefato`, simulação por `simulacaoRealizada`; novos `faltandoEntradaServico` e `faltandoEntradaDocumentacao`; ambiente aceita "Outro").
- Front: `core\models.ts` (se houver tipos de entrada), `tarefa.ts/html/scss` (seções agrupadas na ordem do template, `faltando` espelhando o back, `OBRIGATORIOS_*`, `novaTarefa()` limpando tudo, `gerar()` enviando os campos), `template-tarefa.ts` (só ajustar se algum campo novo não aparecer na saída: `ambienteInterno` e "Outro"; sem emojis, títulos `[######### TITULO #########]`, sem CNPJ). Textos da tela em português com acentos.
- Aviso na tela do Criador: manter o contrato "uma chamada de IA, sem rodadas".

## Itens que precisam verificação durante a implementação
- Existência de libs de zip em `app\api\node_modules` (não conferido; o plano não depende delas).
- Tratamento de erro do multer em `server.ts` (retornar 400 PT-BR).
- Se `montarPromptConsulta`/`montarPromptInvestigadorLogs` incluem `ticket` em todos os caminhos (inclui `agente` e `chat`), para as anexos concatenarem em `ticketTexto`.
- Template de Serviço original (arquivo fonte) e se Módulo deve sair da tela de Serviço.
- Valores válidos de Severidade.
- Teto de memória com 60 MB por requisição x 5 execuções simultâneas (`MAX_EXECUCOES_SIMULTANEAS=5`): se preocupar, baixar o total para 40 MB.

## Verificação final (sem IA)
- `npm run typecheck` e `npm run build` em `app\api`; `npx ng build` em `app\web`.
- Script `tsx` descartável com buffers sintéticos (docx/xlsx montados com zlib, csv, har, txt grande) provando: extração, truncamento com marcador, mascaramento, recusa de `.doc`/`.xls`, zip-bomb barrado.
- Chamadas HTTP sem IA (stub): `scripts\hub-admin.ps1 -Acao teste-fila` continua 202 -> 400 "Anexe o ticket" (não deployado: só se o serviço atual já aceitar; caso contrário apenas revisar por leitura e declarar "não testado ao vivo").
- Registrar no relatório: o que não foi testado ao vivo (nenhum deploy, nenhuma chamada de IA).
