# Hub (kiro-cli headless) e MCPs de logs — pontos que já quebraram

O Hub de produção roda nesta VM (serviço `HubAPI` via nssm, conta **LocalSystem**),
chamando o `kiro-cli` headless. Abaixo, armadilhas reais já enfrentadas e como resolver.

## 1. Caminho do kiro-cli muda com atualização

- O `.env` do Hub (`app/api/.env`) tem `KIRO_CLI_BIN`. Uma atualização moveu o binário de
  `...\AppData\Local\Kiro-Cli\kiro-cli.exe` para o perfil do LocalSystem:
  `C:\Windows\System32\config\systemprofile\AppData\Local\kiro-cli\kiro-cli.exe`.
- Como o serviço roda como LocalSystem, `%LOCALAPPDATA%` dele é
  `C:\Windows\System32\config\systemprofile\AppData\Local`. É lá que o kiro-cli real fica.
- Se as análises pararem com falha de spawn, confira primeiro se `KIRO_CLI_BIN` aponta
  para um arquivo que existe. Após mudar o `.env`: `Restart-Service HubAPI`.

## 2. Prompt do agente: `file://` tem de ser RELATIVO

- A versão atual do kiro-cli recusa `file://` **absoluto** no campo `prompt`
  (`PromptFileError: Absolute file:// URIs are not allowed`).
- Use caminho relativo ao diretório do próprio `.json` (em `Projetos/.kiro/agents/`).
  Ex.: `file://../../Produto Hub Especialistas IA/Agentes/Investigador Logs/investigador-logs.md`.

## 3. Arquivos de agente NÃO podem ter BOM

- `Set-Content -Encoding UTF8` do PowerShell 5.1 grava BOM (EF BB BF). O kiro-cli rejeita:
  `AgentFileFormatError: Invalid JSON: Unexpected token ' '`.
- Sempre gravar `.kiro/agents/*.json` em **UTF-8 sem BOM**
  (`New-Object System.Text.UTF8Encoding($false)` + `[IO.File]::WriteAllText`), ou editar
  com ferramenta que não injeta BOM.

## 4. MCP `command` deve ser caminho absoluto (não depender de PATH)

- Sob LocalSystem o PATH pode diferir. Nos MCPs de logs use o python por caminho absoluto:
  `"command": "C:\\Program Files\\Python314\\python.exe"` (não `"python"`).

## 5. Dois MCPs do mesmo script colidiam nomes — resolvido com prefixo

- `logs-platform` e `logs-legacy` rodam o mesmo `mcp_server_kiro.py`. Sem prefixo, as
  ferramentas tinham nomes iguais (`search_logs`...) e o cliente mantinha só a última
  (a legacy). Resultado: buscas na Plataforma davam 0 e a análise concluía "contexto é de
  outro ambiente".
- Correção: parâmetro `--tool-prefix` no servidor; o agente passa `platform_` e `legacy_`.
  Confirme no log `...\.kiro\logs\<ts>\mcp.log` que ambos dão `mcp.connect.ok` e
  `mcp.listTools.ok`.

## 6. Modelo fraco ignora ferramentas

- Em teste headless SEM `--model`, o modelo "auto" às vezes afirma "não tenho ferramenta de
  logs" mesmo com os MCPs conectados (comprovado: mcp.log mostrava connect.ok, e o modelo
  negava). O Hub injeta o modelo robusto (sonnet-5) por execução, então o teste fiel é pela
  própria API do Hub, não por chamada manual sem `--model`.

## Onde estão as coisas

- Agentes: `Projetos/.kiro/agents/*.json` (os mesmos que o kiro-cli lê via `KIRO_CWD=...\Projetos`).
- Servidor de logs: `Projetos/mcp-logs-kiro/mcp_server_kiro.py`; ambientes em `config.json`.
- Logs do kiro-cli por execução: `<perfil>\.kiro\logs\<timestamp>\{kiro,mcp}.log`.

## 7. Análise travada "em andamento" (lock preso)

- A concorrência é um contador em memória (`services/concorrencia.ts`,
  `MAX_EXECUCOES_SIMULTANEAS`, default 2). Se um `kiro-cli` estoura o timeout (600s) ou
  morre sem liberar, o contador fica preso e novas análises recebem 503 "ocupado".
- Destravar: `Restart-Service HubAPI` (zera o contador). Confira antes que não há
  `kiro-cli.exe` vivo (`Get-Process kiro-cli`) para não derrubar análise legítima.
- Sintoma nos logs: no `logs/casos/<id>.jsonl` o caso vai de `enviando_ao_agente` direto
  para `erro exit=null` após ~10 min, e o caso seguinte aparece como `recusado_ocupado`.

## 8. Monitor de execuções (acompanhamento ao vivo)

- É uma **página Angular** (rota `/monitor`), acessível pelo card "Monitor de execuções" no
  `/admin`. O `GET /api/monitor` antigo só faz redirect 302 para `/monitor`.
- **Protegido pelo `ADMIN_SECRET`**: a página reusa o segredo de `sessionStorage['hub_admin_secret']`
  (mesma chave do console admin) e o envia por header `x-admin-secret` nos dados e por
  `?k=<segredo>` no SSE (EventSource não manda header). Sem segredo, os endpoints dão 401.
- Backend `app/api/src/monitor.ts`: só endpoints de dados (`/monitor/dados`, `/monitor/caso/:id`,
  `/monitor/stream`), somente leitura dos logs; guarda em `segredoConfere`.
- Frontend `app/web/src/app/pages/monitor/`: mostra DATA+HORA (toLocaleString pt-BR), colunas
  agente/status/modelo/tempo/créditos/início e stream ao vivo. Métodos no `HubApiService`:
  `monitorDados`, `monitorCaso`, `monitorStreamUrl`.
- Depois de mexer no front: `ng build` em `app/web` (o nginx serve `dist/web/browser`). No back:
  `npm run build` + `Restart-Service HubAPI`.
- O `caseId` (código da requisição) aparece na tela do usuário: chip no resultado da tela
  `agente` e tag "Código da requisição" na bolha do chat; no timeout (504) o backend devolve
  `caseId` no JSON para a tela mostrar. Cada log de chamada traz agente, usuário, modelo e,
  no fim, tempo/créditos/sessionId.
- Mostra em tempo real: em andamento / concluídas / erros / recusadas, a linha do tempo de
  cada caso (recebido → enviando_ao_agente → concluído/erro, com tempo e créditos) e um
  stream ao vivo do `eventos.log`.
- Código: `app/api/src/monitor.ts` (somente leitura dos logs; não altera o fluxo de análise),
  montado em `server.ts` como `/api/monitor*`.
- O stream é SSE; o `nginx` (`C:\nginx-1.30.5\conf\hub.conf`, ativo via `-c conf\hub.conf`)
  tem um `location /api/monitor/stream` com `proxy_buffering off` ANTES do `location /api/`.
- Após mudar `hub.conf`: `Restart-Service HubNginx` (o `-s reload` manual falha com "Access
  is denied" porque o serviço roda sob nssm). Valide antes com `nginx -t -c conf\hub.conf`.

## 12. CAUSA DEFINITIVA do timeout do investigador-logs (resolvida)

Comprovado nos logs internos (`<perfil>\.kiro\logs\<ts>\kiro.log`): o `grep_search` do
agente rodava ripgrep sobre a pasta inteira (`KIRO_CWD=...\Projetos` → `Repositorios` com
~150 mil arquivos incluindo node_modules/.git/target/dist de centenas de repos). O ripgrep
tem timeout interno de ~30s; estourava, caía no fallback Node.js (muito mais lento) e
consumia todo o teto de tempo. Medido: o mesmo grep que levava 120s+ cai para **0,48s** com
o `.ignore`, e **0,36s** quando mira um único repo.

Correção estrutural (duas defesas, não só instrução):
1. **`.ignore`** em `Projetos/.ignore` e `Projetos/Repositorios/.ignore` — o ripgrep lê esse
   arquivo automaticamente e pula node_modules/.git/target/dist/build/.angular/*.min.js etc.
   Vale para QUALQUER grep, independentemente do que o modelo faça. Não remover esses arquivos.
2. **Prompt** (`guardrails.ts:instrucoesFontes`): regra crítica de grep — SEMPRE passar o
   caminho do `path=` de UM repo do catálogo, nunca a raiz. O `prompt-investigador-logs.ts`
   manda usar `service`/`primitive` do log para achar o repo e buscar só nele.

Se o investigador voltar a dar timeout: confira no monitor a `ultimaAcao` do evento `timeout`;
se for "executando Grep Search", provavelmente o modelo rodou grep sem `path` — reforce o prompt
ou verifique se o `.ignore` sumiu.

## 10. Diagnóstico de timeout e causa de lentidão

- No timeout, o adaptador (`kiro-cli-adapter.ts:diagnosticarTravamento`) varre o stream-json
  parcial e registra no log de `timeout` a `ultimaAcao` (ferramenta em aberto, ou "processando
  resposta do modelo") e o total de ferramentas chamadas. A mensagem de erro passa a dizer
  onde travou, em vez de só "tempo limite".
- **Causa recorrente de lentidão do investigador-logs**: após achar o log, o agente faz
  `grep_search`, que roda ripgrep sobre o `KIRO_CWD` inteiro (`...\Projetos`, com centenas de
  repos). O ripgrep estourou e caiu no fallback Node.js (ainda mais lento), consumindo os 3 min.
  Confirmado no `<perfil>\.kiro\logs\<ts>\kiro.log` ("[TextSearch] ripgrep failed ... SIGTERM").
  Também pesa um payload grande ao modelo (~135k chars). Mitigações possíveis (a decidir):
  reduzir o escopo de busca do agente, apontar grep para o repo certo, ou enxugar o prompt.

## 9. Timeout de análise = 3 minutos, com mensagem em tela

- `KIRO_TIMEOUT_MS=180000` no `.env` (default do código também 180000 em `kiro-cli-adapter.ts`).
- Ao estourar, o adaptador aborta a árvore de processos e rejeita com a marca `TIMEOUT_TAG`
  (`KIRO_TIMEOUT`). As rotas detectam (`ehTimeout`) e respondem **504** com `{ erro, timeout:true }`
  e a mensagem `MSG_TIMEOUT` ("Tempo limite de 3 minutos atingido…").
- O front (chat) mostra isso como bolha do agente com ⏱️, além do aviso de erro do topo.
- nginx `hub.conf`: `proxy_read/send_timeout 200s` no `location /api/` (folga sobre os 180s do
  backend, para o 504 chegar antes do nginx cortar). Mudou o `.env` ou `hub.conf`:
  `Restart-Service HubAPI` e/ou `Restart-Service HubNginx`.

## 11. Tema, monitor na aba do console, timeout por agente

- **Tema claro/escuro**: `core/theme.service.ts` (signal, persiste em localStorage `hub_tema`,
  aplica `data-theme` no `<html>`). Botao no header (`app.html`/`app.ts`). O escuro vive em
  `styles.scss` sob `:root[data-theme='dark']`, invertendo a escala `--gray-*`. Componentes que
  usam as CSS vars seguem o tema; o `.stream` do monitor fica escuro de proposito nos dois.
- **Monitor é aba do console**: em `admin-usuarios` existe a aba "Monitor de execuções" que
  embute `<app-monitor [embutido]="true" [segredoExterno]="segredoAdmin()">`. O componente
  `Monitor` tem os inputs `embutido`/`segredoExterno` (sem login proprio quando embutido). A
  rota `/monitor` ainda existe (autonoma). A aba escapa do `max-width:1080px` do `.app-main`
  via `.monitor-wrap` (largura ~1600px centralizada).
- **Log em cascata**: a linha do tempo tem botao de ordem (padrao desc = desfecho no topo),
  badge de codigo HTTP por evento (200/4xx/5xx/504/429) e realce verde/vermelho do desfecho.
- **Timeout por agente**: `kiro-cli-adapter.ts` usa `timeoutDoAgente(agenteId)` —
  investigador-logs = `KIRO_TIMEOUT_LOGS_MS` (5 min); demais = `KIRO_TIMEOUT_MS` (3 min). O
  nginx (`hub.conf`) usa `proxy_read/send_timeout 320s` para cobrir os 5 min.
- **Investigador vai direto ao repo**: `prompt-investigador-logs.ts` instrui o agente a usar
  `service`/`module`/`primitive` do log achado para localizar o repo no catalogo e buscar SO
  nele (project=/path=), nunca grep na raiz de todos os repos — era a causa do timeout.

## 13. Investigador de logs em DUAS ETAPAS (resolve o timeout de vez)

Por que: a FASE DE CODIGO (grep/indice sobre ~150k arquivos) era o que travava e dava
timeout. A busca de LOGS, sozinha, e rapida e nunca trava. Entao separamos:

- **Etapa 1 (1a mensagem)** — `prompt-investigador-logs.ts` com `etapa:'logs'`: busca e extrai
  SO os logs (sem codigo/doc, sem `prepararPistas`), lista evidencias (tenant, service, module,
  primitive, contextId, mensagem) e termina OFERECENDO: "Deseja que eu analise o codigo-fonte
  agora...? Responda sim". Validado: contextId 490328d0 extraiu os 7 logs em ~65s, sem timeout.
- **Etapa 2 (continuacao, apos o "sim")** — em `routes.ts`, a continuacao do investigador recebe
  um reforco [ETAPA 2] mandando usar os logs ja extraidos, achar o repo do `service` no catalogo
  e localizar pelo INDICE (search_graph), sem grep na raiz; cruza com doc.

Controle na rota `/conversa/:id/mensagem`: `ehLogsEtapa1 = investigador-logs && !continuacao`
define `etapaLogs` e pula a preparacao de pistas de codigo na etapa 1.

PENDENTE (nao concluido): o indice do codebase-memory aparentou estar VAZIO/indisponivel numa
verificacao (list_projects vazio; daemon recusou por permissao "cache-private/DACL"). A etapa 2
depende do indice para ser rapida. Se a etapa 2 ficar lenta, investigar o estado do indice e
reindexar. A etapa 1 NAO depende do indice e ja resolve a extracao de logs com seguranca.

## 14. "Não localizou nada" intermitente = condição de corrida dos MCPs (resolvido)

Sintoma: as vezes o investigador respondia "as ferramentas logs-platform/logs-legacy nao estao
disponiveis nesta sessao" e nao achava nada, mesmo com o mcp.log mostrando `mcp.connect.ok`.
Era INTERMITENTE (umas execucoes com callTool.ok>=1, outras com 0).

Causa (comprovada por timestamps no kiro.log vs mcp.log): o kiro-cli iniciava a conversa com o
modelo ANTES de os MCPs de log terminarem de conectar (~5s de atraso). O modelo montava a lista
de ferramentas sem as de log e dizia que nao existiam.

Correcao:
1. `--require-mcp-startup` no `kiro-cli-adapter.ts`: a sessao so arranca com TODOS os MCPs
   prontos. Se algum falha, exit 3 -> mensagem clara (tratada no adaptador). Fim da corrida.
2. Etapa 1 usa um agente DEDICADO `investigador-logs-extracao` (so os 2 MCPs de logs, SEM
   codebase-memory). Motivo: o codebase-memory esta com falha de startup (permissao/indice) e,
   com `--require-mcp-startup`, ele derrubaria ate a etapa 1. Tirando-o, a etapa 1 depende so
   dos logs (sobem em ~3s, sempre). A rota troca o agenteKiro: etapa1=investigador-logs-extracao,
   etapa2=investigador-logs (completo). Validado: contextId 490328d0 -> callTool.ok=1, achou
   EDIT_STAFF_INCREASE/recruitment, concluido sem timeout.

PENDENTE: o codebase-memory precisa voltar a subir (etapa 2 depende dele). Investigar a recusa
"cache-private/DACL" do daemon e o indice vazio (list_projects). A etapa 1 nao e afetada.

## 15. Etapa 2 (codigo) dando timeout = INDICE VAZIO (pendente de decisao)

Diagnostico (05/11): a etapa 2 do investigador trava em "Grep Search" mesmo com o
codebase-memory CONECTADO (mcp.connect.ok). Causa: `list_projects` retorna VAZIO — o indice
do codebase-memory esta sem projetos. Sem indice, `search_graph` nao acha nada e o agente cai
no `grep_search`, que varre ~150k arquivos e estoura os 5 min.

Dois fatores:
1. Indice vazio (precisa reindexar). O daemon recusou antes por "cache-private/DACL" (permissao
   da pasta do usuario). Reindexar e pesado e mexe em infra — decisao do usuario.
2. Para o caso de exemplo (contextId 490328d0), o servico e `recruitment`, cujo repo NAO esta
   clonado neste workspace (ATS/recrutamento fora do escopo). Entao, mesmo com indice, a etapa 2
   desse caso cairia em REPO_NAO_ENCONTRADO.

A ETAPA 1 (logs) nao depende do indice e esta solida. UI pronta: botao "Sim, analisar o
codigo-fonte" na bolha (chat.ts confirmarEtapa2) e correcao do tema escuro (styles.scss, bloco
:root[data-theme='dark'] para telas com cores fixas: chat/agente/monitor).

## 16. Mapa serviço→repo + resiliência ao índice bloqueado (revisão de guardrails)

- **Mapa serviço→repo**: `Agentes/mapa-servicos.md` (gerado por `scripts/gerar-mapa-servicos.ps1`)
  traduz o nome do log (kubernetes.labels.service, ex.: `recruitment`) para o repo GitHub
  (`snr-recruitment-backend`). Aliases pt/en (remuneration=remuneracao etc.) e marca
  "(NAO CLONADO)" para repos fora do workspace. O investigador lê esse mapa PRIMEIRO na etapa 2.
  Regenerado automaticamente por `indexar-repositorios.ps1` e `validar-e-clonar-repos.ps1`.
- **Índice pode estar indisponível** (permissão cruzada — ver operacao-vm-seguranca.md). Por isso
  os prompts de código (guardrails.ts, prompt-investigador-logs.ts, bloco [ETAPA 2] em routes.ts)
  NÃO afirmam mais "índice populado": mandam tentar o índice e, se vier vazio/falhar, navegar o
  REPO-ALVO com fs_list/fs_read — NUNCA grep_search na raiz (150k arquivos = timeout).
- **`--require-mcp-startup`**: aplicado SÓ ao agente `investigador-logs-extracao` (etapa 1, só
  MCPs de logs confiáveis). NÃO nos agentes com codebase-memory, senão a falha de startup do
  índice derrubaria a análise. (Atenção: a flag vai por `args.push`, nunca no meio dos args —
  inserir entre `--output-format` e `stream-json` quebra com exit 2.)
- **`pistas-codigo.ts`**: quando NÃO identifica o produto, não varre mais a raiz (~150k arquivos,
  ~25s à toa) — retorna vazio e deixa o agente localizar pelo mapa/índice.
- **2 fontes na etapa 2**: o agente `investigador-logs` (completo) cruza código E documentação
  (ambas obrigatórias), só após o "Sim". Não se orquestram consulta-codigo/doc separados (custo).
- Validado via API (etapa 1, caso 24945d04): achou EDIT_STAFF_INCREASE/recruitment, ofereceu
  etapa 2, ~48s, sem timeout.

## 17. Timeouts do codigo-x-documentacao (casos 93b07676, c5eae9aa, 1cf8e60e) e log legível

- Causa: busca ampla do agente sobre o workspace inteiro (~150k arquivos). Primeiro o
  `file_search` (rg --files), depois o `grep_search`: o ripgrep do kiro-cli tem limite de 30 s,
  estoura e cai no fallback Node.js (lento), consumindo os 180 s. NÃO é problema de permissão.
- Regra de prompt sozinha NÃO basta (o modelo ignorou). No `codigo-x-documentacao.json` o grupo
  `"read"` foi trocado por `"read_file"`, `"grep_search"`, `"list_directory"` (sem `file_search`).
  Validado: toolCount 6 e nenhum file_search. `"fs_read"` em `tools` NÃO é nome válido (deixa o
  agente sem ler arquivos) — não usar ali (em `allowedTools` pode).
- NÃO resolver com `/Repositorios/` no `.ignore`: o grep do agente usa filtro a partir da raiz
  (includePattern) e passaria a achar 0 arquivos (testado em pasta simulada).
- Permissões (`permissions.rules`) são por capacidade (`fs_read`), não por ferramenta: não servem
  para bloquear só o file_search.
- Parâmetros de ferramentas que travam NÃO ficam no kiro.log nem na sessão (só as concluídas, em
  `systemprofile\.kiro\sessions\<bucket>\sess_<id>\messages.jsonl`). Por isso o adaptador agora
  registra AO VIVO cada ferramenta no log do caso (`ferramenta_inicio`/`ferramenta_fim`/
  `diagnostico_timeout`, campo `resumo` em português, marca LENTA > 20 s). O monitor (aba admin)
  mostra a frase legível em destaque (`resumoEvento`/`rotuloPasso` em `monitor.ts`).
- Índice do codebase-memory do Hub (LocalSystem): conecta, mas responde "project not found or not
  indexed" — está vazio para o Hub.

## 18. Indice de codigo DO HUB, aquecedor e custo das ferramentas (09/11)

- O Hub (LocalSystem) tem indice PROPRIO em `C:\Windows\System32\config\systemprofile\.cache\codebase-memory-mcp`.
  O indice do Evan (`C:\Users\Evan.Marques\.cache\...`, 450 repos) NAO serve: `CBM_CACHE_DIR` apontando
  para la faz o codebase-memory recusar iniciar (checagem de pasta com mais de uma conta com escrita).
- Indexacao pelo proprio Hub: `app/api/src/indexacao.ts`. Endpoints (header x-admin-secret):
  `GET /api/indice/status`, `POST /api/indice/reindexar` ({repos|grupos|forcar|modo}), `POST /api/indice/parar`.
  Roda `codebase-memory-mcp cli index_repository` (JSON por stdin sem BOM, saida em arquivo), um repo por vez
  (snr-hcm-backend: ~225 s; maioria 15-60 s). A fila e EM MEMORIA: antes de reiniciar o HubAPI, chamar `parar`
  e esperar `rodando=false`; depois, `reindexar` de novo (pula quem ja tem `.db`).
  Gera `Agentes/catalogo-compacto.md` (17 KB, com marca [I] = indexado); substitui o catalogo de 74 KB nos prompts.
- Aquecedor (`iniciarAquecedorIndice`): mede a partida do codebase-memory (~18 s) e mantem 1 sessao aberta.
  Desligar com `CBM_AQUECEDOR=false`.
- `--require-mcp-startup` agora tambem em `codigo-x-documentacao`, `consulta-codigo` e `investigador-logs`
  (senao o modelo pedia a ferramenta do indice antes de o MCP conectar e desistia dele).
- CUSTO REAL das ferramentas do indice (medido): `search_code`/`search_graph` com regex 3-17 s;
  `get_code_snippet`/`get_file_outline` ~0,2 s; **`list_projects` ~90 s (NUNCA usar; removido do agente)**.
- `codigo-x-documentacao.json`: `tools` sem `file_search` (usa read_file/grep_search/list_directory + ferramentas do indice).
- Historico: 41 analises de codigo concluidas (28/09-03/11), tempo tipico ~130 s; 12 passaram de 180 s.
  O teto de 180 s foi imposto em 04/11 e corta parte do que antes concluia. As "pistas de codigo" do Hub
  pararam de funcionar em 08/10 (chat nao traz termos para ancorar).
- Prompt de codigo enxugado em `guardrails.ts` (bloco de codigo ~70 -> ~30 linhas; documentacao ~40 -> ~20).

## 19. Indexacao automatica, pedidos dos agentes e tela (09/11)

- **Verificacao automatica DENTRO do servico** (`indexacao.ts:iniciarVerificacaoAutomatica`, NAO e tarefa
  do Windows): 2 min apos subir e depois a cada 15 min (`CBM_VERIFICACAO_MIN`), enfileira repos sem
  indice (clone novo) e os atualizados desde o indice (mtime de `.git/index|FETCH_HEAD|ORIG_HEAD|HEAD`
  maior que o `.db`). Desligar: `CBM_AUTO_INDEX=false`. Como retoma sozinha, apos restart nao precisa
  clicar em nada.
- **Pausa durante analise**: antes de cada repo a fila checa `analisesEmExecucao()` (concorrencia.ts) e
  espera (estado "Pausada" na aba). Evita a disputa de CPU que deixava search_code em 13-31 s.
- **Prioridade**: o adaptador chama `priorizarRepoPorCaminho` quando o agente le/lista um repo sem
  indice -> vai para a FRENTE da fila.
- **Pedidos dos agentes**: `GET /api/indice/pedidos` le `REPO_NAO_ENCONTRADO` no `eventos.log`, resolve
  no `Repositorios/github-repos-cache.json` (2826 repos; variacoes pt/en e com/sem hcm-) e da a
  situacao: indexado / na fila / clonado aguardando indice / aguardando clone / nao existe no GitHub.
- **Clone continua na conta do Evan** (chave SSH dele): a tarefa "Hub - Validar e clonar repos" roda
  `validar-e-clonar-repos.ps1`, que agora SO CLONA (`-IndexarLocal` reativa a indexacao antiga, so uso
  manual). Quem indexa e o Hub.
- **Tela**: console admin, aba "Indice de codigo" (progresso, botoes Indexar/Parar, pedidos dos agentes).
  Chat tem "↻ Tentar de novo" apos erro/timeout (reenvia texto + anexos). `chat.scss` usa so variaveis
  de tema (cor fixa no CSS de componente vence o override global do tema escuro e some). Cabecalho:
  "Painel" -> `/` (tela dos agentes); "Sair" do cabecalho tambem limpa `hub_admin_secret`; barra do
  console sem "Ir para o Hub"/"Sair". A pagina antiga `/admin` ficou sem link (rota mantida).
- Teto de analise: **180 s, decisao do Evan — nao aumentar**.

## 20. Monitor com filtros/encerrar/copiar e catalogo de repositorios (09/11)

- Monitor so lista ANALISES (id de 8 hex). `auth` (troca de senha), `admin`, `indexacao`, `user-*` sao eventos
  de sistema e ficavam eternamente "em andamento". Caso sem desfecho e sem atividade > 6 min = "interrompida"
  (ex.: HubAPI reiniciado no meio). `POST /api/monitor/caso/:id/encerrar` so ACRESCENTA `encerrado_manual`
  (auditavel). "Reprocessar" nao existe: o Hub nao guarda texto/anexos do pedido (o chat tem "Tentar de novo").
- Tela do monitor: filtros (status, agente, usuario, periodo, busca), coluna Usuario, "⧉ Copiar (.md)" da
  linha do tempo e "✓ Marcar como encerrado". Lista os 300 casos mais recentes.
- Equipes do GitHub: `Repositorios/scripts/gerar-equipes-github.ps1` (conta do Evan, gh read:org, SO LEITURA)
  gera `Repositorios/github-repos-equipes.json` (271 equipes, 2826 repos). Rodar de novo quando quiser
  atualizar as equipes (~5 min). O Hub so le o arquivo.
- `GET /api/indice/catalogo`: GitHub + equipes + clonado (grupo) + indexado (data) + desatualizado + na fila.
  Aba Indice: visoes Todos/Clonados/Indexados/Nao clonados/Desatualizados, filtro de equipe, busca,
  "Agrupar por equipe" (secoes recolhiveis), 200 linhas por vez.
- Rotina de build combinada com o Evan: front (`ng build`) nao para nada; back = `tsc` -> `POST /indice/parar`
  e esperar `rodando=false` -> `Restart-Service HubAPI` -> a verificacao automatica retoma a fila em ~2 min.

## 21. Clonar/atualizar pela tela + validacao com o GitHub a cada 3 h (09/11)

- Indexacao completa concluida: **450/450** no indice do Hub.
- Tela (aba Indice > Repositorios): checkbox por repo; "Clonar e indexar" (escolhe a pasta de produto;
  sugestao pela equipe mais especifica, ignorando equipes genericas de acesso), "Atualizar do GitHub — pull",
  "Reindexar agora" (o Hub faz na hora). Cartao e visao "Atualizados no GitHub". Selo laranja no
  "Console admin" do cabecalho com o numero de repos atras do GitHub (consulta a cada 5 min, so com segredo).
- Hub -> conta do Evan por ARQUIVOS append-only em `Repositorios/scripts/logs/`:
  `pedidos-hub.jsonl` (Hub grava; `POST /api/indice/solicitar`) e `pedidos-hub-resultados.jsonl` (tarefa grava).
- `Repositorios/scripts/processar-pedidos-hub.ps1` (chamado no INICIO do `validar-e-clonar-repos.ps1`, ou seja,
  pela tarefa existente a cada 30 min, so com o Evan logado — logon Interativo): executa clone/`pull --ff-only`
  (nunca descarta alteracao local) e, no maximo a cada 3 h, atualiza `github-repos-cache.json` (`gh repo list`,
  so sobrescreve se vier completo) e compara o branch atual de cada clone com o GitHub (`git ls-remote`, so
  leitura) -> `Repositorios/repos-status.json`. Tem mutex proprio e loga progresso a cada 50 repos.
  1a validacao (09/11 20:33): 450 verificados, **204 com clone atras do GitHub**, 0 falhas. Leva ~20 min.
- Notificacao externa (Teams/e-mail): NAO implementada; aguarda decisao do Evan (ver conversa de 09/11).

## 22. Portal de APIs, custo do search_code e ajustes de tela (09/11 noite)

- **Portal de APIs validado pela equipe: `https://dev.senior.com.br/apis_publicas/`** (pagina de entrada com
  pesquisa/dominios). As paginas de dominio (`/api_privada/<dominio>/`) sao montadas por JS e falham no
  web_fetch (caso 26875239: falhou nos ultimos segundos). Prompts (guardrails.ts, codigo-x-documentacao.md,
  consulta-documentacao.md) mandam: 1 web_search "site:dev.senior.com.br <termo>" + no maximo 1 web_fetch.
  **PENDENTE:** a equipe de manutencao esta MIGRANDO para um novo portal — atualizar a URL quando sair.
- **search_code SEM project varre os 450 repos** (29-40 s cada no caso 26875239). Guardrails exige
  `project=<1 repo>` + `result_limit=10` e no maximo 4 buscas no indice.
- Copiar (.md) do monitor nao funcionava: `navigator.clipboard` nao existe em HTTP (Hub aberto por IP).
  Usar SEMPRE `copiarTexto` de `core/markdown.ts` (tem fallback execCommand).
- `processar-pedidos-hub.ps1` forca UTF-8 no console (o gh devolve UTF-8; sem isso as descricoes viravam
  "permiss├Áes"). Opcao `-SoLista` regrava so a lista do GitHub.
- Pedidos dos agentes: resolvido (clonado+indexado) sai NA HORA; virou cartao de alerta "pendentes"; tabela
  so aparece se houver pendencia. Texto "clone atras" trocado por "Com atualizacao no GitHub" (codigo novo
  publicado pelas areas ainda nao baixado para a VM).
- Filtros com busca aproximada (tipo ILIKE '%x%', sem acento/maiuscula): equipe (aba Indice) e agente/
  usuario/busca (Monitor) viraram campo de texto com sugestoes (datalist).

## 23. Downloads pela conta do Evan: coerencia dos quadros e execucao imediata (09/11 noite)

- Problema: quadro "Com atualizacao no GitHub" so era recalculado a cada 3 h (ficava 204 mesmo apos os pulls);
  "Indice desatualizado" crescia porque o Hub so via os repos baixados na verificacao de 15 min; pedidos feitos
  durante uma execucao da tarefa esperavam a proxima; e a tarefa tem LIMITE DE 1 H (o script nao sabia).
- Correcoes:
  - `statusRemoto()` desconta repos com resultado `ok` gravado DEPOIS da ultima conferencia (cai na hora).
  - `iniciarVigiaResultados()` (a cada 60 s) poe na fila de indexacao o que a tarefa acabou de baixar/clonar.
  - `progressoDownloads()` no `/api/indice/status` -> quadro "Downloads pela sua conta" (pendentes, ok/erros 24h,
    trabalhando agora).
  - `acionarTarefaAgora()` (`schtasks /Run`) ao confirmar clonar/atualizar — autorizado pelo Evan. Tarefa com
    MultipleInstances=IgnoreNew: se ja rodando, ignora; a execucao em curso pega o pedido novo.
  - `processar-pedidos-hub.ps1`: rele os pedidos ate esvaziar e para sozinho em `-MinutosMaximo` (50) antes do
    corte de 1 h; validacao de 3 h e adiada se o tempo acabou.
- Downloads e indexacao rodam JUNTOS e disputam disco/CPU: o pull cai de ~10 s para ~60 s por repo. Esperado.

## 24. Consumo de creditos 1 para 1 (10/11)

- Fonte OFICIAL por execucao: `usage_summary` que o kiro-cli grava na sessao
  (`<perfil do servico>\.kiro\sessions\<bucket>\<sessionId>\messages.jsonl`, campo
  `payload.promptTurnSummaries[].usage` com `unit=credit`). Formato novo desde a atualizacao do kiro-cli no
  inicio de 11/2026; o antigo (`data.meteringUsage` no stream) ficou como fallback.
- `kiro-cli-adapter.ts`: TODA execucao (concluida, erro, timeout) grava o evento `consumo`
  (`creditos`, `medido=sim|nao`, `fonte=sessao_kiro|stream|nao_informado`, `desfecho`, `sessionId`).
  So soma turnos desta execucao (timestamp >= inicio), porque a continuacao de conversa reusa a sessao.
- **TESTADO (caso c0203388): execucao CORTADA nao tem consumo informado pelo Kiro** — nem com encerramento
  educado (taskkill sem /F). A sessao cortada so guarda `contextUsagePercentage`. Por isso o padrao de
  `KIRO_ENCERRAMENTO_GRACIOSO_MS` e 0. Cortadas entram como "sem medicao" (nunca estimadas).
- `metricas.ts`/`admin-visao.ts`: consumo passou a incluir TODAS as analises (antes so as concluidas — erros e
  timeouts sumiam da conta). Por usuario/agente/dia: analises, execucoes, creditos, US$ ref (x `PRECO_CREDITO_USD`,
  padrao 0,04), interrompidas, sem medicao; `detalhe` por analise (CSV na tela).
- Conferencia com a conta: `POST /api/admin/conta-kiro` grava `app/api/data/conta-kiro.json` (mes, consumido,
  limite) e a aba mostra "Hub mediu X de Y; fora do Hub Z". O kiro-cli NAO tem comando de consumo da conta.
- **BUG corrigido:** `KIRO_TIMEOUT_MS`/`KIRO_TIMEOUT_LOGS_MS` do `.env` eram IGNORADOS (constantes avaliadas antes
  do dotenv carregar; valia sempre o padrao 180 s/300 s). Agora sao lidos na hora de usar. Regra geral: em
  modulos importados pelo server.ts, NUNCA ler `process.env` no topo do modulo.
- MCP "mission-control": NAO encontrado nos repos visiveis da org (busca por nome, descricao e codigo em 10/11).
  O `snr-kiro` e configuracao Kiro de outra equipe (GKO/frete). Aguardando nome/link do Evan.
- `scripts/hub-admin.ps1`: acoes `consumo` (leitura) e `teste-analise` (gasta ~1-3 creditos).

## 25. Timeout do codigo-x-documentacao = CONTEXTO que cresce por rodada (10/11)

- Medido no `kiro.log` (linhas `Request payload: N chars`) do caso 65f8fad2: partida 34 s (15 s ate o
  kiro-cli criar o log + MCPs); 1a rodada 44k chars; apos ler catalogo-compacto + escopo, 77k; final
  141k chars, e o modelo nao terminou a resposta em 65 s. Ferramentas todas < 1 s (search_code 11 s).
- `MAX_CHAMADAS_FERRAMENTA` estava 35 no `.env` (ponte do indice vazio) -> agente fazia ~28 chamadas
  (caso ad97f025). Agora 12 (parada rigida em 10). Proibido web_fetch no dev.senior.com.br.
- **Repositorios-alvo pelo Hub** (`services/repos-alvo.ts`, chamado em `prepararPistas` de `routes.ts`):
  cruza termos do caso com os nomes do `catalogo-compacto.md` (nome composto, ex. "hcm_contract-database"
  -> snr-hcm-contract-database-backend), secao do `escopo-produtos.md` por sinonimos e grupo citado
  ("Integrador HCM", grupos <= 60 repos). Injeta "REPOSITORIOS-ALVO" (~1-4k chars) com project= exato e
  manda NAO ler catalogos. Evento `repos_alvo` no log do caso. Desligar: `REPOS_ALVO_HABILITADO=false`.
- Para diagnosticar lentidao: `Select-String kiro.log -Pattern 'Request payload'` mostra hora e tamanho
  de cada rodada; o intervalo entre a ultima rodada e o corte = tempo de escrita do modelo.

## 26. Pesquisa ok, mas o modelo nao termina de responder = RACIOCINIO longo (10/11)

- Caso d11dc039 (com repos-alvo): pesquisa terminou aos 99 s; depois 82 s SEM nenhum evento no
  kiro.log ate o corte (pedido final 150k chars). Sintoma de raciocinio interno longo do modelo.
- O Hub nao passava `--effort` ao kiro-cli (padrao do modelo). Agora `KIRO_EFFORT` no `.env`
  (`low|medium|high|xhigh|max`; vazio = padrao) -> `args.push('--effort', ...)`. Valor atual: medium.
- Adaptador registra ao vivo `pensando` / `escrevendo_resposta` (1o pedaco apos cada bloco de
  ferramentas, com "Ns apos a ultima ferramenta") e, no timeout, quantos caracteres de resposta e de
  pensamento chegaram (`textoChars`/`pensamentoChars`). So contagem, nunca conteudo.
- repos-alvo ignora URLs (a URL de login platform/authentication puxava 3 repos de autenticacao).

## 27. Pistas de codigo: o agente dizia "nao localizado" mas o codigo existia (10/11, tarde)

- Caso do ticket 1471605 (estagio): o agente concluiu que nao achou a extracao/replicacao. Ela existia em
  `Integrador HCM/snr-hcm-replication-contract-employment-contract` (modulo `hcm-replication-internship-information-history`),
  e o campo em `snr-hcm-contract-employment-contract-backend`. O agente olhou repos vizinhos. NAO foi falta de
  repo (o painel "Pedidos dos agentes" so registra `REPO_NAO_ENCONTRADO`, e o agente nao escreveu).
- As "pistas de codigo" (busca textual do Hub) davam sempre "0 termos": o `rg.exe` nao era achado sob
  LocalSystem. Agora `RG_BIN` no `.env` aponta para o rg do Kiro IDE (`...\Programs\Kiro\resources\app\
  node_modules.asar.unpacked\@vscode\ripgrep-universal\bin\win32-x64\rg.exe`). Se o Kiro IDE atualizar e o caminho
  mudar, as pistas voltam a 0.
- LER CONTEUDO de todos os repos (~213 mil arquivos) leva > 120 s nesta VM (antivirus). Solucao:
  `services/mapa-arquivos.ts` guarda so os NOMES de arquivo (`rg --files`, ~25 s, em segundo plano, cache
  `app/api/data/lista-arquivos.txt`, atualiza a cada 3 h; `MAPA_ARQUIVOS=false` desliga). Sem produto
  identificado, `pistas-codigo.ts` ranqueia repos pelos identificadores no NOME de pastas/arquivos (rodizio
  entre identificadores, front vale metade, termos em > 12 repos = genericos) e le o CONTEUDO so de ate 5 repos
  (limite 8 s). Total medido: ~8 s.
- `repos-alvo.ts` e PONTO DE PARTIDA, nao limite; o prompt manda ir aos repos que as pistas citarem.
- RAM da VM apos o upgrade (10/11): 12 GB (nao 16); CPU 84% com 4 nucleos (Kiro IDE, SentinelAgent, Defender).

## 28. Regex no search_graph = 30 s; search_code removido do codigo-x-documentacao (10/11)

- Caso 3d48dc23 (concluido em 180,8 s, 2,03 creditos): 2x `search_code` falharam aos 31 s e 2x `search_graph`
  com regex `(?i)a|b|c` levaram 31 s cada (~60 s perdidos). `search_graph` com nome simples: 0,1-4 s.
- `search_code` saiu de `Projetos/.kiro/agents/codigo-x-documentacao.json` (tools, allowedTools e permissions.mcp).
  O texto literal agora vem das PISTAS DO CODIGO (busca do Hub, secao 27). Reverter = recolocar as 3 linhas.
- `guardrails.ts`: search_graph com UM nome simples por chamada, sem `(?i)`, `|`, `.*`; varios nomes = chamadas
  em paralelo.
- Restante do tempo do caso: partida 36 s, OCR de 6 imagens 7 s, ~5 s de pensamento por rodada, escrita 19 s.

## 29. Criador de Tarefas - revisao 10/11/2026 (reuniao com o Rodrigo + pedido do time de desenvolvimento)

- Pedido de origem: o time de desenvolvimento usa IA para analisar Work Items e programar; quer aberturas em
  "historinha" com evidencias (caminhos, APIs, primitivas). Template novo da manutencao registrado (SO referencia,
  ainda nao usado) em `Agentes/Criador Tarefas/referencia/template-abertura-issues-senior-x-2026-11.md`.
- Tipos: `incidente` (Incidente/Erro/Servico, mesma estrutura) e `documentacao`. `normalizarTipo` aceita os antigos
  (erro, incidente_duvida, servico -> incidente).
- Artefatos na ordem Ambiente, Tenant, Cliente/Codigo, Contexto (SEM CNPJ). Campo novo `tenant`.
- Sem rodadas de perguntas: uma chamada por tarefa. `perguntas` virou a lista "O que falta" (pendencias). Para completar:
  "Ajustar campos e gerar de novo" (nova chamada, conta no limite diario).
- "Revisar e copiar" SEMPRE liberado (nota/status so informam). Copia HTML + prints (data:image embutido) pelo fallback
  `copiarHtml` (execCommand; o Hub e HTTP). Prints aparecem dentro do texto, na `secao` que a IA indicou, no tamanho
  original. PENDENTE: Evan validar se o Azure aceita os prints colados.
- Simulacao: texto livre (`simulacao`) ou nota interna do ticket; a IA estrutura (ambiente, perfil, passos, resultado,
  `conclusao`) na mesma chamada, sem credito extra.
- `.har` do F12: campo `har` (`.har`/`.json`, ate 40 MB, multer proprio `uploadTarefa`); `services/har.ts` (SEM IA) lista
  metodo + rota sem dominio/query + status + mensagem de erro + NOMES dos campos enviados. Headers, cookies, tokens e
  valores NUNCA saem. Vira `chamadas` (se a IA deixar vazio, o Hub preenche com o .har).
- Tela orienta o que anexar (prints do F12, .har com o passo a passo de exportar, resultado da Consulta de Logs no relato).
- Fora desta entrega (no radar): macro/template novo completo da manutencao; caminho do menu pela documentacao local
  (investigar TOCs em repos como `snr-hcm-xt/Content/tocs/*.yaml`); importar consulta de logs pelo codigo da requisicao.

## 30. Identidade visual do Hub (redesign 10/11/2026) - SO FRONT

- Fonte unica da identidade: tokens `--senior-*` em `app/web/src/styles.scss` (claro e `[data-theme='dark']`).
  Valores PROVISORIOS (verde-petroleo #0F6E64 no claro, #3FB8A8 no escuro), NAO oficiais: trocar pelos do Manual de
  Marca so ali. `--primary`/`--primary-hover` apontam para eles (todas as telas herdam). Fonte: `--senior-font`
  (`Aptos, 'Segoe UI', Arial`); Inter/Open Sans do Google Fonts continuam no index.html (telas antigas citam o nome).
- Texto sobre fundo verde: SEMPRE `var(--senior-on-primary)` (branco no claro, escuro no tema escuro; branco sobre o
  verde claro do escuro reprova contraste). NUNCA cravar #fff/#5b9bd5 em componente.
- Componentes novos: `shared/icone/icone.ts` (SVG por nome: livro, escudo-check, terminal-lupa, prancheta-check, sol,
  lua, seta-direita, menu, fechar), `shared/status-badge`, `shared/specialist-card`.
- Home (`pages/home`): hero compacto + "Seus especialistas" (2 colunas, 1 no celular). Textos curtos/icone/CTA por id em
  `APRESENTACAO` (home.ts); a descricao longa do backend segue nas outras telas. Rotas/abrir() inalterados.
- Header (`app.html/ts/scss`): item ativo com linha (routerLinkActive), switch de tema (role=switch), avatar com iniciais,
  menu acessivel no celular (<= 820px). Contador `alertaRepos` e `sair()` inalterados.
- Chat (`chat.scss`) migrado para os tokens. PENDENTE (detalhe, azul antigo cravado): brilho de foco e caixas de dica em
  tarefa, curadoria, login, cadastro, em-breve, agente, admin, admin-usuarios (`rgba(91,155,213,..)`/`rgba(74,143,202,..)`).

## 31. Marca OFICIAL da Senior no Hub (10/11/2026) - substitui o "provisorio" da secao 30

- Cores: paleta oficial de `Repositorios/Plataforma Senior X/snr-senior-design-tokens/lib/tokens/senior_colors.dart`
  (primaryColor #0E866A; 100 #D0EEE7, 200 #A0DCCE, 300 #71CBB6, 400 #41B99D, 500 #12A885 (logo), 700 #0B6550,
  800 #074335, 900 #04221B; degrade #5288B6 -> #00C89A). Nos tokens `--senior-*` de `app/web/src/styles.scss`.
  Claro: primaria 600, texto verde = 700 (`--senior-primary-text`, AA no fundo cinza). Escuro: primaria 400, texto 300,
  texto sobre botao = 900.
- Logos oficiais em `app/web/public/marca/` (README com a origem): `senior-logo.svg` (auth-ui), `senior-logo-branco.svg`
  (agentx-console), `senior-simbolo.svg` (2 tracos originais do simbolo, so recorte + cor). NAO redesenhar.
- Uso: simbolo no header (no lugar do "IA") e favicon; marca d'agua fixa (opacidade 5%, todas as telas); bloco do hero
  da home (degrade oficial + simbolo branco via `filter`); rodape global com logo branco + "E mais que tecnologia. E
  Senior." sobre verdes oficiais 800->600 (branco sobre o degrade claro reprova contraste; o degrade vira faixa de 4px).
- PENDENTE: banner original enviado no chat nao existe como arquivo; se o Evan salvar em `public/marca/senior-banner.png`,
  trocar o rodape.

## 32. Consistencia dos agentes + Investigador de Logs (11/11/2026)

- PADRAO de ferramentas (todos os agentes com codigo): `read_file` + `list_directory` (NUNCA o grupo `read`, que traz
  busca de arquivos no workspace inteiro = timeout, caso f1a13456), `get_file_outline` liberado, sem `search_code`.
  Backup dos JSONs antigos: `app/api/tmp/backup-agentes-20261111/`.
- `AGENTES_ESPERAM_MCP` (kiro-cli-adapter.ts) agora inclui consulta-documentacao, consulta-kcs, sara-curadoria. A curadoria
  ganhou a mesma 2a tentativa sem indice (exit 3) e passou a usar o agente `sara-curadoria` (KIRO_AGENT estava vazio =
  agente padrao do Kiro com TODAS as ferramentas).
- Investigador ETAPA 2: a tela reenvia `evidencias` (resposta da etapa 1); `services/etapa2-investigador.ts` (sem IA) extrai
  servico/primitiva, resolve repo pelo `mapa-servicos.md` + catalogo (ignora "NAO CLONADO" antigo), roda repos-alvo +
  pistas e usa as MESMAS regras (`instrucoesFontes` + `orcamento`, exportadas de guardrails.ts). Evento `repos_alvo` etapa 2.
- Investigador ETAPA 1: campos na tela (ID, tenant, primitiva, Kibana, mensagem, periodo com atalhos ou inicio/fim em
  horario de Brasilia; o servidor converte p/ UTC). O Hub monta a "PRIMEIRA BUSCA (PRONTA)" com os args exatos do
  `search_logs` (time_range, tenant, primitive, message_contains, context_id/request_id). Descoberta de tenant so sem tenant.
  Texto livre do chat agora SEMPRE vai junto (antes era descartado quando havia campos).
- Kong: ja existia no nosso servidor (producao Plataforma, kong-*); o prompt agora orienta `search_kong_requests`
  (status_range/status_code, primitive_name, tenant) e `correlate_kong_logstash`. Testado direto: 710 5xx em 15 min.
- Teste direto da busca (sem IA): tenant+primitiva 24h = 1526; tenant+mensagem 7d = 38; os 3 em 24h = 0 (erro mais antigo).
- `snr-mcp-logs` (oficial): NAO migrado. Nao tem o Kibana LEGADO HCM (hcm-wildfly, message/requestId) e exige instalar
  `fastmcp>=4` no Python de `C:\Program Files\Python314` (instalacao privilegiada = autorizacao do Evan). Ver relatorio.
- Campo de digitacao do chat com caixa visivel (borda + fundo + foco verde).

## 33. Fila de analises e 1 por analista (11/11/2026) - fim do "Hub ocupado"

- Causa do caso cf21002c (recusado): `.env` tinha MAX_EXECUCOES_SIMULTANEAS=1 (a equipe inteira com 1 vaga). Agora 5.
  Gargalo = CPU (4 nucleos) na PARTIDA das analises (a IA roda nos servidores do Kiro). Timeouts com muita gente: baixar p/ 4.
- `services/fila.ts` (sem IA): middleware `filaDeAnalise` nas 4 rotas (curadoria/analisar, agente/:id/analisar,
  conversa/:id/mensagem, tarefa/gerar). Com vagas cheias = espera em ordem de chegada (antes: 503).
  - 1 analise por analista ao mesmo tempo -> 409 com mensagem clara (FILA_UMA_POR_USUARIO=false desliga).
  - Assincrono (campo `assincrono=true`, usado pelas telas): 202 { filaId, posicao } NA HORA e a tela consulta
    `GET /api/fila/:id` a cada 2 s; a resposta da rota e capturada e entregue no fim (mesmo JSON de antes).
    O 202 TEM de sair antes de iniciar o trabalho (senao a captura engole o 202 - bug achado no teste).
  - Sincrono (scripts): segura a conexao ate abrir vaga (FILA_ESPERA_SINC_S, 90 s).
  - Limites: FILA_TAMANHO_MAX 60, FILA_ESPERA_MAX_MIN 15, FILA_TRAVA_MIN 12 (rota que nunca respondeu solta a vaga).
  - Fila EM MEMORIA: restart do HubAPI apaga quem espera (a tela recebe 404 "envie de novo").
- `concorrencia.ts`: AsyncLocalStorage `rodarComVaga` - dentro dele o `reservarExecucao()` da rota vira no-op (a vaga e da fila).
- Front: `HubApiService.naFila()` + signal `fila`; chat e Criador de Tarefas mostram "Na fila: posicao N (X de Y vagas)".
- Teste sem IA/credito: `scripts\hub-admin.ps1 -Acao teste-fila` (tarefa vazia: 202 -> /fila -> 400 "Anexe o ticket").

## 34. melhorias-new - bloco 1 (12/11/2026)

- Feito (custo zero de IA): sem emojis no template do Criador; legenda de imagem so com o que o print mostra (sem "IMAGEM n"/"lido por OCR");
  contador "x/5000" no Relato; Investigador com campo Usuario (`usuarioLog` -> `user` do `search_logs`, so Plataforma), Inicio/Fim na mesma linha,
  legenda do campo de mensagem (coluna `log`/`message`); data/hora atuais de Brasilia no prompt do Investigador (o modelo achava "11/11 data futura").
- Regras de prompt: `guardrails.ts:instrucoesFontes` (caminho so dentro do repo, nunca C:\Users\...; "nao afirmar" atribuindo ao cliente/analista) e
  `prompt-tarefa.ts` regras 12 e 13. Ainda SEM pos-processamento por regex dos caminhos locais (so prompt).
- Pendente (aguarda Evan): ordem do template, template de Servico, Markdown Zendesk->Azure (`##` vs `[####]`), modo do "continuar consulta de log",
  fonte de "Documentacao disponivel". Depois: 3 opcoes no Criador + toggle Incidente x Erro, L3/L4, G1, G4.

## 35. Criador de Tarefas no template novo Senior X (12/11/2026)

- Arquivos alterados (raiz `Produto Hub Especialistas IA`): back `app/api/src/domain/tarefa.ts`, `services/prompt-tarefa.ts`, `routes.ts` (rota `/tarefa/gerar`),
  `domain/agentes.ts` (descricao); front `app/web/src/app/core/models.ts`, `pages/tarefa/{tarefa.ts,tarefa.html,tarefa.scss,template-tarefa.ts}`;
  docs em `Agentes/Criador Tarefas/`. Plano e verificacao em `.agents/tasks/criador-template/`.
- Formato de copia: HTML com titulos `[######### TITULO #########]` em negrito, listas numeradas, sem emojis, prints inline na secao; texto simples na mesma ordem.
- Tela: 3 opcoes (Incidente/Erro, Servico, Documentacao) + toggle Incidente x Erro. Campos novos: contorno temporario e tenant interno (simulacao).
- RESOLVIDO (13/11): template de Servico recebido e implementado com estrutura PROPRIA (ver abaixo e secao 36). Sem TODO nem aviso "em validacao".

- Decisoes do Evan: segue o template a risca; "Documentacao disponivel" (G4) descartado.
- Tipos `incidente|erro|servico|documentacao` (`normalizarTipo`; `usaTemplateIncidente(t)` = so incidente/erro; `usaTemplateServico(t)` = servico). Tela: 3 opcoes + toggle Incidente x Erro.
- **Servico (excecao)**: secoes na ordem `[######### USE QUANDO FOR SERVIÇO ##########]` (+ "Aberto por"), IDENTIFICAÇÃO (Tenant do Cliente, Nome do Cliente "NOME /codigo/"),
  ORIGEM DO PROBLEMA, DESCRIÇÃO DO SERVIÇO SOLICITADO, IMPACTO AO CLIENTE (Operacional/Legal/Financeiro/Negócio) e EVIDÊNCIAS (so a secao `evidencias` recebe prints). Campos novos em
  `ConteudoTarefa`: `origemProblema`, `servicoSolicitado`, `impactoOperacional|Legal|Financeiro|Negocio`. Obrigatorias: cliente/tenant, origem, servico solicitado e impacto
  (ao menos uma categoria ou o texto livre); categorias vazias e evidencias = pendencia nao obrigatoria. Rubrica: tipo 10, tenant/cliente 15, origem 20, servico 25, impacto 20 (5 por categoria), evidencias 10.
  Prompt proprio e MENOR (`CONTRATO_SERVICO`/`REGRAS_SERVICO`, ~2,8k chars contra ~7,5k do Incidente; sem exemplos, simulacao nem ambiente). A observacao "pode ser erro de produto" entra em "O que falta", nao vira secao.
  Tela: legenda "Serviço é tratado como exceção: justifique a necessidade", sem Ambiente/contorno/simulacao, .har opcional.
- Contrato JSON novo (1 chamada, prompt +7-8%): resumo, analistaResponsavel, modulo, artefato, chamadas, impacto, severidade, contorno, passos/motivoSemPassos,
  resultadoEsperado/resultadoObtido, ambiente, tenant, navegador, frequencia, desdeQuando, tentativas, evidencias, dataHora, integracao, simulacao{realizada,
  ambiente, tenant, passos, resultado, etapaParou, validadoDescartado, motivoNaoSimulou, faltaTestar}. Nomes antigos (resultadoAtual, contexto, simulacao.conclusao) migram na validacao.
- `Pendencia.obrigatoria`: so as obrigatorias afetam score/status; as demais viram "(pendente)" + "O que falta". Evidencias anexadas sao preenchidas pelo backend (sem IA).
- Ordem de saida: Identificacao > Artefatos > Impacto > Detalhamento > Ambiente > Frequencia > Logs/Evidencias > Integracao ("Nao se aplica.") > Simulacao.
  Titulos `[######### ... #########]` em negrito, sem `##` e sem emojis; prints inline na secao. Formato de colagem no Azure: ainda a validar pelo Evan.

## 36. Alerta de LACUNA de codigo no console admin (13/11/2026)

- Problema: o agente achava o repo-base (ex.: `snr-hcm-moods-batch-backend`) mas NAO a regra, respondia "nao localizado" e NAO escrevia `REPO_NAO_ENCONTRADO`,
  entao nada aparecia no console admin. Agora vira alerta "lacuna de codigo" (so deteccao, 100% sem IA, sem custo extra).
- Deteccao: `app/api/src/services/lacuna-codigo.ts`, chamada pelo adaptador (`registrarLacunaCodigo`, em try/catch, DEPOIS da resposta pronta; nunca afeta a resposta).
  (a) sinal forte: linha `LACUNA_CODIGO: <faltou> | analisado: <repos> | candidato: <repo|desconhecido>` que o prompt (`guardrails.ts:instrucoesFontes`, +3 linhas, so agentes
  markdown; a curadoria JSON nao recebe) manda escrever no fim; o adaptador REMOVE essa linha do texto exibido (nao remove para `criador-tarefas`).
  (b) fallback por padrao de frase ("nao foi possivel localizar/confirmar", "nao estao nesse repositorio", "fora do escopo mapeado"...) + termo de codigo na MESMA linha, ou item de
  codigo na secao "Lacunas". Frases so sobre documentacao/KCS e "Nao confirmado: nenhum" NAO contam. Resposta com `REPO_NAO_ENCONTRADO` NAO e lacuna (fluxo antigo, sem duplicar).
  Escopo: consulta-codigo, codigo-x-documentacao, investigador-logs (nao a extracao da etapa 1), curadoria; doc/KCS so se citarem repo `snr-*`.
- Persistencia (append-only, nada e apagado): evento `lacuna_codigo` no log do caso (aparece no Monitor com frase em portugues) E linha em `app/api/logs/lacunas.jsonl`
  (agente, origem, analisado, candidatos, faltando, trecho saneado: sem caminho local, link `vscode:`, segredo). `lacuna_tratada` tambem (nao desloca o fim do caso no Monitor).
- Console: `GET /api/indice/pedidos` devolve `{pedidos, lacunas}`; `GET /api/indice/status` -> `alertas.lacunasCodigo`; `POST /api/indice/lacunas/:id/tratar` (x-admin-secret, idempotente).
  Aba "Indice de codigo": cartao "Pedidos dos agentes" soma repos faltando + lacunas; tabela "Lacunas de codigo pendentes" com "Copiar ID", "Ver no Monitor" (abre a aba Monitor no caso)
  e "Marcar como tratada". Selo do "Console admin" = atualizacoes no GitHub + lacunas.
- Auto-resolucao: so se havia candidato FALTANDO na VM e agora todos os faltantes estao clonados+indexados (vale reanalisar). Sem candidato faltante: so some com "Marcar como tratada".
- Retroativo NAO suportado: nenhum log guarda o TEXTO da resposta (so `chars`). O caso Moods de exemplo so seria detectado em novas execucoes.
- Aplicar: `tsc` em `app/api` + `ng build` em `app/web`; back exige `parar` fila, esperar `rodando=false`, `Restart-Service HubAPI` (rotina da secao 20). Testes sem IA: ver `.agents/tasks/servico-lacuna/verification.md`.
- IMPLANTADO em 13/11/2026 (tsc + ng build ok, fila ja parada, sem kiro-cli vivo, `Restart-Service HubAPI`, /api/health ok). Conferido: `teste-fila` = 202 -> /fila -> 400 "Anexe o ticket";
  `/api/indice/pedidos` responde com a chave `lacunas` (0 pendentes no momento).
- Conferir sem IA: `scripts\hub-admin.ps1 -Acao pedidos` (SO LEITURA; mostra pedidos de repo e lacunas pendentes; o segredo e lido por dentro e nunca exibido).
- Resumo do que ja esta descrito acima: eventos `lacuna_codigo` e `lacuna_tratada` (log do caso + `logs/lacunas.jsonl`); a linha `LACUNA_CODIGO:` e REMOVIDA do texto exibido
  (menos no `criador-tarefas`); deteccao em `services/lacuna-codigo.ts`, chamada por `kiro-cli-adapter.ts` depois da resposta pronta.
- Template de SERVICO do Criador de Tarefas: descrito na secao 35 (`domain/tarefa.ts: usaTemplateServico`, `services/prompt-tarefa.ts: CONTRATO_SERVICO`/`REGRAS_SERVICO`, tela `pages/tarefa/`).
- LIMITES: so vale daqui para frente (a lacuna depende de a resposta passar pelo adaptador apos o restart). O caso Moods de exemplo so seria detectado numa NOVA execucao; retroativo so
  seria possivel se o texto da resposta estivesse gravado, e o Hub grava apenas o tamanho (`chars`). Deteccao por frase e heuristica: pode ter falso positivo/negativo (use "Marcar como tratada").

## 37. Pedidos dos agentes: sugestoes "Voce quis dizer", descarte e "nao contar lixo" (13/11/2026)

- Problema: o agente inventava nome (ex.: `snr-platform-authorization`, `snr-hcm-sgu-sync`); o pedido ficava "Nao existe no GitHub" para sempre, o Evan nao achava o nome na lista e nao conseguia clonar.
- `services/sugestao-repos.ts` (SEM IA): `sugerirRepos(nome, catalogo, 5)` tokeniza (tira snr/hcm/senior/backend/frontend etc.), normaliza pt/en (remuneracao<->remuneration, autorizacao, plataforma...), pondera
  pelo quao RARO e o token no catalogo, aceita "familia" (authorization~authentication, sync~synchronizer) com peso 0,6 e desempata por distancia de edicao. Sem pelo menos 1 token distintivo em comum = lista vazia.
  Resultado real (cache de 2833 repos): `snr-platform-authorization` -> snr-senior-platform-authentication(-ui), snr-config-platform-k8s-authentication, snr-audit-authorization(-frontend);
  `snr-hcm-sgu-sync` -> snr-s3-sync, snr-multi-surveys-hcm-sync-backend... (nenhum repo tem "sgu": as sugestoes sao so por "sync", fracas — descartar e valido).
- `indexacao.ts:listarPedidos()` agora devolve `sugestoes` (nome, descricao, arquivado, clonado, indexado) e `conta`. `GET /api/indice/pedidos` -> `{pedidos (contam), informativos (nao existem e sem sugestao), lacunas}`.
  `GET /api/indice/status` -> `alertas.pedidosAgentes` (cache 20 s); o selo do "Console admin" passou a somar `pedidosAgentes` (antes nao somava pedidos).
- Descarte: `POST /api/indice/pedidos/descartar {pedido, motivo}` (x-admin-secret). Append-only em `app/api/data/pedidos-descartados.jsonl` (+ evento `pedido_descartado` no eventos.log). NUNCA altera o eventos.log.
  REGRA: o descarte vale ate o ultimo pedido visto (data do eventos.log). Se o MESMO nome for pedido de novo depois, REAPARECE — exceto se nao existe no GitHub e nao tem sugestao (continua escondido).
  "Clonar e indexar" numa sugestao usa `POST /api/indice/solicitar` (pasta sugerida pelo Hub) e em seguida descarta o pedido original (motivo "Clonou a sugestao X").
- Tela (`pages/indice`): "Voce quis dizer" com botao "Clonar e indexar" / "ja clonado"; "Descartar pedido" (com confirmacao); subsecao recolhida "Nomes que nao existem no GitHub (informativo)".
- Prompt (`guardrails.ts`, +2 linhas): REPO_NAO_ENCONTRADO so com nome que exista no catalogo/mapa-servicos; senao escrever o servico/termo como apareceu, sem inventar `snr-`.
- Pedidos antigos sao tratados pelas mesmas regras na leitura (sem migracao). `hub-admin.ps1 -Acao pedidos` agora lista cada pedido, sugestoes e informativos.

## 38. Texto da IA sem acentuacao (13/11/2026) - causa: PROMPTS sem acento

- Sintoma: no Criador de Tarefas (servico) o conteudo gerado pela IA vinha sem acento ("servico", "pre-admissao", "Visualizacao"),
  enquanto os titulos fixos do front (`template-tarefa.ts`) saiam corretos.
- Causa REAL (comprovada pela leitura do codigo): os prompts de saida estavam escritos SEM acento (`prompt-tarefa.ts`, `guardrails.ts`,
  `prompt-agentes.ts`, `prompt-investigador-logs.ts`, `etapa2-investigador.ts`), inclusive exemplos do contrato JSON e titulos de secao
  que o modelo copia. O modelo imita o estilo do prompt. NAO existe funcao em codigo que remova acento do conteudo exibido/copiado:
  todos os `normalize('NFD')` (`sugestao-repos`, `repos-alvo`, `pistas-codigo`, `mapa-arquivos`, `lacuna-codigo`, `monitor.ts`, `indice.ts`)
  so servem para COMPARACAO/BUSCA. `domain/tarefa.ts: texto()` so mascara credencial, tira frase promissoria e corta tamanho.
- Mudancas (so prompt; nada de pos-processamento):
  - Regra curta "ACENTUACAO: acentos e cedilha corretos (servico -> serviço, pre-admissao -> pré-admissão); preservar literalmente nomes
    proprios, tenant, codigos, caminhos, primitivas e repositorios": 1x em `REGRAS_SERVICO` e 1x no bloco do Incidente/Erro/Documentacao
    (`prompt-tarefa.ts`); 1x em `guardrailsTexto` (cobre consulta-codigo, consulta-documentacao, consulta-kcs, codigo-x-documentacao e
    investigador-logs, etapa 1 e 2) e 1x em `guardrailsCuradoria` (curadoria) em `guardrails.ts`.
  - Exemplos/rotulos que o modelo copia foram acentuados: contrato JSON e few-shots do Criador, titulos de secao em `prompt-agentes.ts`,
    `prompt-investigador-logs.ts`, `etapa2-investigador.ts`, a marca "Não confirmado" e a pergunta de oferta da etapa 2.
- Seguro para os detectores: `lacuna-codigo.ts` normaliza (sem acento) antes de comparar; o regex do chat (`ofereceEtapa2`) aceita `c[óo]digo` e
  `responda "sim"`. Marcas tecnicas continuam ASCII (`REPO_NAO_ENCONTRADO`, `LACUNA_CODIGO:`).
- Titulo `FREQUENCIA E AÇÕES REALIZADAS` fica sem acento de proposito: e literal do template oficial da manutencao (decisao: seguir a risca).
- Nao verificavel sem IA: se o modelo obedece a regra (so numa analise real). Se ainda sair sem acento, considerar pos-processamento
  barato OU reforcar; NAO usar corretor ortografico (risco de alterar tenant/primitiva). Entrada do Zendesk (nome do cliente) pode ja vir
  sem acento e deve ficar literal.
- Agentes em `Projetos/.kiro/agents/*.json` e `Agentes/<agente>/*.md` NAO foram editados (o prompt real e montado pelo Hub).

## 39. Caminho local, perfil de resposta por usuario e excluir usuario (13/11/2026)

- **Origem do link `vscode://file/C:/Users/Evan.Marques/...`**: NAO vinha do Hub (0 ocorrencias em `app/api/src`, `app/web/src`, `Agentes/`, agentes `.json`).
  Vinha do steering do workspace do kiro-cli `Projetos/.kiro/steering/formato-resposta-codigo.md`, que mandava "OBRIGATORIAMENTE" o caminho como link
  `vscode://file/...`. O kiro-cli headless roda com `KIRO_CWD=...\Projetos` e carrega esse steering; ele vencia a linha "CAMINHOS" do `guardrails.ts`.
  Reescrito: referencia so em texto `repo/.../Arquivo.java (linha N)`, sem link e sem caminho da maquina. LICAO: ao pedir mudanca de formato de resposta,
  procurar tambem em `Projetos/.kiro/steering` (prompt do Hub sozinho nao vence steering). Nao provado sem IA que o modelo obedece ao steering novo (o filtro garante a saida).
- **Filtro de caminho em codigo (sem IA)**: `app/api/src/services/filtro-resposta.ts` (`removerCaminhoLocal`, `filtrarStringsProfundo`, `filtrarRespostaAgente`),
  sempre em try/catch (falhou = devolve o original). Aplicado: no adaptador (`kiro-cli-adapter.ts`, depois de `removerLinhaLacuna`; menos `criador-tarefas`), em
  `/agente/:id/analisar`, `/conversa/:id/mensagem`, `/curadoria/analisar` + `/curadoria/status` e `/tarefa/gerar` (strings profundas do rascunho; imagens ficam fora).
  Regra: link com destino `vscode:`/`file:`/`C:\`/UNC/arquivo relativo vira so o rotulo reduzido a `repo/.../Arquivo.java (linha N)`; caminho absoluto solto e cortado
  ate `Repositorios/<grupo>/`; blocos ``` so perdem caminho absoluto. `REPO_NAO_ENCONTRADO`, `LACUNA_CODIGO`, acentos e `Cliente 'NOME /codigo/'` ficam intactos.
  Front: `core/markdown.ts:limparReferenciasLocais` (chamada em `markdownParaHtml`, `dividirEmSecoes`, chat e agente): links nao-http nunca viram `<a>` nem texto copiado.
  Linha "CAMINHOS" do `guardrails.ts` reescrita (2 linhas, mesmo tamanho).
- **Perfil de resposta por usuario**: campo `perfilResposta: 'completa' | 'explicativa'` em `usuarios.json` (ausente = `completa`, sem migracao). Escolhido string e nao
  boolean `verCodigo` para permitir novo perfil depois. Endpoint `POST /api/admin/usuarios/:id/perfil-resposta {perfil}` (x-admin-secret). Tela: aba Usuarios, coluna "Resposta"
  (select, salva na hora, mensagem de confirmacao). O perfil vem SEMPRE do usuario autenticado (`auth.ts:perfilDaRequisicao`; admin e anonimo = completa), nunca do body.
  Vale para consulta-codigo/documentacao/kcs, codigo-x-documentacao, consulta-rotina-produto e investigador-logs ETAPA 2; NAO para criador-tarefas, curadoria e etapa 1
  (`filtro-resposta.ts:perfilSeAplica`). No perfil explicativo: bloco `BLOCO_PERFIL_EXPLICATIVO` (guardrails.ts, ~4 linhas) anexado ao prompt em toda mensagem do chat + filtro em
  codigo `aplicarPerfilExplicativo` (remove blocos ```, `Arquivo.ext (linha N)`, links/inline code de arquivo; nunca devolve vazio). Log: `perfil_resposta` no evento `requisicao`
  (Monitor mostra "Perfil de resposta: ...") e evento `filtro_resposta` (so contagens; nao desloca o fim do caso no Monitor). Chat/agente mostram "Resposta explicativa (sem codigo)".
  **Economia = so tokens de SAIDA** (resposta menor). A leitura do codigo, indice, greps e contexto continuam iguais; ganho NAO medido (conferir no consumo por usuario).
  Nomes de classe/metodo em texto corrido podem escapar do filtro (so o prompt os evita).
- **Excluir usuario**: `POST /api/admin/usuarios/:id/excluir {confirmarNome}` (x-admin-secret): nome digitado deve conferir (sem acento/maiuscula); 409 se o Bearer da requisicao e do proprio alvo;
  remove o registro (as sessoes vivem nele, entao os tokens caem). NAO apaga `logs/casos`, `eventos.log` nem consumo (vem dos logs). Auditoria append-only `app/api/data/usuarios-auditoria.jsonl`
  (quando, acao, admin = console por segredo, ip, x-forwarded-for, usuarioId, nome, email, statusAnterior; nunca hash/salt/token); tambem evento `usuario_excluido` em `logs/casos/user-<id>.jsonl`.
  "Ultimo administrador": NAO se aplica, pois admin e o `ADMIN_SECRET` (nao ha registro de admin no cadastro). Sem exclusao em massa (1 id por chamada). Sessoes de admin em memoria nao sao afetadas.
- Verificacao sem IA e pendencias: `.agents/tasks/filtro-perfil/verification.md`. Deploy feito em 13/11/2026 (tsc + ng build, fila parada, sem kiro-cli vivo, `Restart-Service HubAPI`, teste-fila ok).

## 40. Hub seguindo a estrutura de pastas do Evan (reorg-estrutura, 13-14/11/2026)

- **Estrutura** (`Projetos/Repositorios`): 1o nivel = PRODUTO; pasta SEM `.git` = estrutura (modulo/submodulo, qualquer profundidade);
  pasta COM `.git` = repo. Ja existem 3 niveis (`Gestao de pessoas HCM X/Gestao do Ponto/Marcacao do Ponto`). "Folha X" agora e MODULO
  dentro de `Gestao de pessoas HCM X` (o grupo antigo `Gestao de pessoas HCM Folha X` NAO existe mais e nao deve ser recriado).
  Ignorados na descoberta: `scripts`, `node_modules`, `logs` e nomes que comecam com `.` (`.github`...). Medido em 14/11: 763 repos
  (HCM X 466 = 408 soltos + Folha X 54 + Gestao do Ponto 2 + Analytics 1 + ATS Jov Convo 1; Plataforma 242; XT 16; Integrador HCM 39).
- **Descoberta unica e dinamica (sem lista fixa)**: `app/api/src/services/estrutura-repos.ts` (`descobrirRepos`, `localizarRepo`,
  `repoDoCaminho`, `arvoreEstrutura`, `validarPastaDestino`, `sugerirPastaPadrao`, `assinaturaEstrutura`; cache 20 s). Todo o resto importa dele:
  `indexacao.ts` (fila, catalogo, pedidos, rotas), `repos-alvo.ts`, `pistas-codigo.ts`, `mapa-arquivos.ts`, `filtro-resposta.ts`.
  `nomeProjeto()` continua derivado do CAMINHO REAL (agora tambem exportado de la; `indexacao.ts` reexporta).
- **Indice orfao (aceito)**: repo que mudou de pasta tem `.db` antigo (nome do caminho antigo) e NENHUM no caminho novo; `catalogo-compacto.md`
  so marca `[I]` quando existe `.db` do caminho real (14/11: 394 de 763). Nao purgar agora.
- **Catalogo compacto**: secoes `## <pasta real> (n)` (ex.: `## Gestao de pessoas HCM X/Folha X (54)`). `repos-alvo.ts` monta `project=` com a mesma formula
  sobre `raiz/<pasta>/<repo>` e cita pastas pelo ULTIMO segmento (>= 6 letras, ate 60 repos). `pistas-codigo.ts`: escopo = qualquer pasta de
  estrutura com ate 80 repos (+ cada repo); `repoDe` usa o repo real. `mapa-arquivos.ts` guarda `data/lista-arquivos.sig` (hash dos caminhos dos repos)
  e regera a lista (`rg --files`, em segundo plano) quando a estrutura muda; enquanto isso descarta entradas de repos que nao existem mais naquele caminho.
  `filtro-resposta.ts` reduz caminho local de N niveis (com espacos, `%20` e `\`) para `repo/.../Arquivo (linha N)`.
- **Clone/pull pela tela** (aba Indice > Repositorios): seletor "Pasta local" = ARVORE REAL (`Produto > Modulo > Submodulo (n)`, inclui vazias como `Wiipo`),
  vinda de `GET /api/indice/estrutura` (e do `pastas` do catalogo). Pedido: `{acao:'clonar', repo, pasta:'Prod/Modulo'}` (`grupo` legado = produto). O Hub so aceita
  pasta que existe na arvore e recusa `..`, absoluto, `\`, oculta, `scripts`, dentro de repo e repo ja clonado em QUALQUER pasta. "Voce quis dizer" tem o mesmo seletor.
  Filtro por pasta e "Agrupar por: Equipe | Pasta" na mesma aba.
- **Scripts (conta do Evan)**: `Repositorios/scripts/lib-estrutura.ps1` (NOVO; `Get-Repos`, `Get-IndiceRepos`, `Resolve-Pasta`) dot-sourced por
  `processar-pedidos-hub.ps1` (clona EXATAMENTE em `Repositorios/<pasta escolhida>/<repo>`; `pull --ff-only` no caminho real achado por nome; `repos-status.json` e
  resultados com `pasta`/`caminhoRel` reais) e `validar-e-clonar-repos.ps1` (`-Destino` = pasta RELATIVA; rejeita `..`/absoluto; acha repo em qualquer profundidade).
  Hub: `gerar-catalogo-disco.ps1` (grupo = pasta real) e `gerar-mapa-servicos.ps1` (BFS por `.git`; formato do mapa inalterado, parser da etapa 2 intacto).
  `clonar-repos-github.ps1` = LEGADO (5 grupos antigos), `indexar-repositorios.ps1` = nao usar agora.
- **Interruptor da indexacao automatica**: arquivo `app/api/data/indexacao-auto-pausada.json` (`{motivo, desde}`; existe = PAUSADA; ilegivel = pausada).
  Respeitado por `verificacaoAutomatica`, pela vigia de resultados e por `priorizarRepoPorCaminho` (uso do agente). `POST /api/indice/auto {pausar, motivo?}`; botao na aba Indice;
  `GET /indice/status` traz `indexacaoAuto`. "Indexar o que falta"/"Reindexar agora" continuam validos (resposta com `aviso`). Resultados do que foi clonado durante a pausa
  nao sao reenfileirados pela vigia: entram na primeira verificacao automatica depois da retomada (ou manualmente). Criado em 14/11 com o motivo
  "Reorganizacao de pastas em andamento - reindexar no final". So vale apos o build + restart do HubAPI (o codigo antigo ignora o arquivo).
- **hub-admin.ps1**: `-Acao estrutura` (arvore + contagens + duplicados, leitura), `pausar-indexacao [-Motivo]`, `retomar-indexacao`; `status` mostra a linha da pausa.
- **Pastas criadas (vazias, 14/11)**: HCM X: `ATS Senior`, `Social`, `Insights`, `Censo de Diversidade e Inclusao`; Plataforma Senior X: `Customizacao`, `License Server`, `LGPD`,
  `Integracoes`, `Administracao`, `Configuracao`. Nenhuma pasta do Evan foi renomeada e nenhum repo foi movido.
- **Obsoletos (nenhum codigo usa; nao apagar)**: `Repositorios/taxonomia.json` e `Repositorios/manifest-movimentacao.csv` (restos de um workflow abortado; valem so como historico).
- **PASSO FINAL (quando o Evan terminar de baldear repos)**: 1) `hub-admin -Acao parar-fila`; 2) purgar `.db` orfaos SO pelo Hub (pasta protegida do servico; ainda nao existe rotina: criar com autorizacao);
  3) `-Acao retomar-indexacao`; 4) "Indexar o que falta" (reindex completo; `snr-hcm-backend` ~225 s) e acompanhar; 5) regenerar `catalogo-projetos.md`/`mapa-servicos.md`
  (scripts sem IA); 6) conferir `[I]` no `catalogo-compacto.md`.
- Testes (sem IA, 14/11): ver `.agents/tasks/reorg-estrutura/verification.md`.

## 41. Mover repos para outra pasta pela tela (14/11/2026)

- **Decisao A (o proprio Hub move)**: `services/mover-repos.ts` usa `fs.renameSync` no mesmo volume (atomico: ou move inteiro ou nao move nada; NUNCA copia+apaga, NUNCA remove repo).
  Evidencia: `icacls` mostrou `NT AUTHORITY\SYSTEM` (o HubAPI roda como LocalSystem) com controle total herdado `(I)(OI)(CI)(F)` em `Repositorios`, nos modulos e nos repos; o Hub ja escreve em `Repositorios`
  (`pedidos-hub.jsonl`). Nenhuma ACL foi alterada. Mover nao precisa de SSH, por isso nao passa pela conta do Evan.
- **Sonda de permissao** (antes do 1o repo de cada pedido): cria `Repositorios/.hub-sonda-<id>` (vazia, oculta), renomeia e remove so essa pasta vazia. Falhou = 500 "O servico do Hub nao tem permissao de renomear..." e nada e movido.
- **Contingencia B (NAO implementada)**: se a sonda falhar na pratica, o `POST /indice/mover` gravaria `{acao:'mover', repo, destino}` em `pedidos-hub.jsonl` e `processar-pedidos-hub.ps1` faria `Move-Item` na conta do Evan (exige alterar `PedidoHub` e o script).
- **Endpoints** (header `x-admin-secret`; sem segredo = 401):
  - `POST /api/indice/mover {repos:[ate 100], destino:"Produto/Modulo/Sub"}` -> 200 `{ok, destino, movidos, erros, ignorados, resultados:[{repo,status:ok|erro|ignorado,de,para,motivo}], aviso}`;
    400 (entrada/destino invalido: `..`, absoluto, `\`, oculta, `scripts`, inexistente, dentro de repo), 409 (analise/kiro-cli vivo ou outro mover em andamento; `tasklist` falhou = recusa), 500 (sonda).
  - `POST /api/indice/pasta {pai, nome}` -> cria subpasta de estrutura (nome valido, nao existente, pai existente; nao cria produto na raiz).
- **Guardas por repo** (erro por repo, os outros seguem): nao encontrado/sem `.git`, nome ja existente no destino, repo na fila de indexacao (parar a fila antes), pedido clonar/atualizar pendente ou `.git/index.lock`,
  rename falhou (EBUSY/EPERM/EACCES/ENOTEMPTY -> "feche o editor/terminal que esta usando o repo", nada fica meio movido). Ja no destino = "ignorado".
  Limite: nao detecta arquivo aberto por editor/terminal/antivirus; so aparece como erro na hora do rename.
- **Auditoria append-only** `app/api/data/movimentacoes.jsonl` (`repo_movido` {repo,de,para,quem,quando}, `pasta_criada` {rel,quem,quando}; nunca apagar) + eventos `repo_movido`/`pasta_criada` no `eventos.log`.
- **Efeitos colaterais**: invalida cache de estrutura, regera `catalogo-compacto.md` (repo movido perde `[I]`: o `.db` e do caminho antigo) e a lista de arquivos (`mapa-arquivos`). `repos-status.json` e `pedidos-hub-resultados.jsonl`
  guardam o `caminhoRel` antigo ate a proxima validacao (3 h); `catalogo-projetos.md` e `mapa-servicos.md` so mudam quando os scripts sem sua IA rodarem (passo final). Scripts da conta do Evan acham o repo por NOME.
- **NAO reindexa, NAO retoma a indexacao automatica, NAO purga indice.** O indice antigo dos movidos fica orfao ate a reindexacao final (secao 40).
- **Pausa da indexacao automatica (revisao 14/11)**: o mover NAO exige a pausa e NAO cria/apaga o arquivo de pausa por conta propria (o Evan pode ter retomado de proposito para testar a indexacao).
  Com a indexacao automatica ATIVA, o repo movido fica sem `.db` no caminho novo e a verificacao (a cada 15 min) pode enfileira-lo. Por isso:
  - a resposta de `POST /indice/mover` traz `aviso` com "ATENCAO: a indexacao automatica esta ATIVA..." (ou "esta pausada" quando ha pausa; o texto antigo "continua como estava" foi removido);
  - a tela (confirmacao do mover) mostra o aviso em destaque e um checkbox MARCADO por padrao "Pausar a indexacao automatica antes de mover (reindexacao fica para o final)". Marcado: o front chama
    `POST /indice/auto {pausar:true, motivo:'Reorganizacao de pastas - reindexar no final'}` ANTES do mover (se a pausa falhar, nada e movido). Desmarcado: move e o aviso aparece no resultado.
  - o servidor so LE a pausa (`ContextoMover.indexacaoAutoPausada`); quem liga/desliga e o endpoint `/indice/auto` (botao da aba).
  - Falha ao gravar a auditoria nao desfaz o move; o `aviso` da resposta (mostrado na tela) informa.
- **Tela**: aba Indice > Repositorios (visao "Clonados"): selecao multipla, filtro "Pasta atual" (exata), busca, botao "Mover para pasta (N)" -> destino em arvore (+ "Nova pasta dentro de...") -> confirmacao
  "Mover N repositorio(s) para <pasta>? O indice desses repos so volta na reindexacao final." -> (se a indexacao automatica estiver ativa: aviso + checkbox de pausar, marcado) -> resultado por repo.
- **Script**: `hub-admin.ps1 -Acao mover -Repos 'a,b' -Destino 'Produto\Modulo'` e `-Acao nova-pasta -Destino '<pai>' -Nome '<nova>'`.
- Verificacao sem IA: `.agents/tasks/mover-repos/verification.md`. So vale depois do build + restart do HubAPI (rotina da secao 20).

## 42. Timeouts do consulta-codigo em 02-03/12 (casos 24064047, 7cae72cd, 2b86af63, 3a41c344, 21855e6f, 11f52543)

- Todos timeout 180 s no `consulta-codigo` (card `consulta-rotina-produto`). Relatorio: `.agents/tasks/falhas-casos-20261203.md`.
- **Bug do `project=` (corrigido)**: `nomeProjeto()` tira o "-" final; a linha "Pasta citada no caso" do `repos-alvo.ts` saia
  `project=...-Painel-de-gestao<repo>` e o modelo chamava `...Painel-de-gestaosnr-hcm-backend` (inexistente: falha em 15-56 s por busca).
  Agora sai `...-Painel-de-gestao-<repo>, ex.: project=<exemplo real>`. Regra: ao montar prefixo com `nomeProjeto`, juntar o "-" a mao.
- **Partida ~50 s** (enviando_ao_agente -> 1o "pensando") + 6-10 rodadas de ~11 s + escrita 20-40 s nao cabe em 180 s. `orcamento()`
  (guardrails.ts) agora avisa a partida e manda parar na 6a rodada (ou N-2 chamadas). So prompt: parada FORCADA em codigo = decisao do Evan.
  Antes das pistas (`pistas_codigo`) ainda ha 13-28 s fora do teto do kiro-cli.

## 43. Corte de 180 s deterministico, resposta parcial e instrumentacao da partida (dezembro/2026)

- **Causa medida** (analise de 01-08/12 no `eventos.log`, agente codigo-x-documentacao: `.agents/tasks/falhas-codigo-x-doc-20261203/investigacao.md`):
  39% das 1as mensagens precisavam de mais de 180 s (partida mediana 58 s + pesquisa + raciocinio + escrita). O corte antigo jogava fora o texto ja
  escrito (1,7 a 6,3 mil chars em 5 de 10 timeouts) e esperava o evento `close` do processo, que chegou a atrasar 21 a 125 s (casos c618b64c, cc1e5dd1, 1d0fd589).
  O teto de 180 s NAO mudou (decisao do Evan).
- **Novo comportamento** (`adapters/kiro-cli-adapter.ts`, `services/resposta-parcial.ts`; sem IA, sem credito extra). A promessa de `rodarKiroCli` e decidida pelo Hub
  (flag `resolvido`, `entregar()`/`falhar()` idempotentes) e nunca depende de o processo sair:
  1. `runFinished` ja chegou e o processo nao saiu: espera `KIRO_RUNFINISHED_GRACA_MS` (padrao 5000) pelo `close` e entrega a resposta completa (evento `runfinished_sem_close`).
     Se o teto chegar antes, entrega igual (evento `timeout_ignorado`).
  2. Teto sem `runFinished`, agente de texto (codigo-x-documentacao, consulta-codigo, consulta-documentacao, consulta-kcs, investigador-logs) e texto escrito depois da ultima
     ferramenta com pelo menos `KIRO_PARCIAL_MIN_CHARS` (padrao 600) a partir do 1o titulo Markdown: entrega **resposta parcial** (`parcial: true` no JSON das rotas; aviso fixo
     `AVISO_PARCIAL` anexado depois dos filtros; a linha final cortada e removida; sem deteccao de lacuna). Evento `resposta_parcial` (`chars`) e `concluido` com `parcial=sim`.
  3. Sem texto aproveitavel (ou criador-tarefas/curadoria, que devolvem JSON): rejeita com `TimeoutKiroError` (mensagem ainda comeca por `KIRO_TIMEOUT`) com `sessionId` e `pesquisa`
     (resumo Markdown do que foi consultado, sem caminho local). As rotas `/agente/:id/analisar` e `/conversa/:id/mensagem` devolvem 504 `{erro, timeout, caseId, sessionId?, pesquisa?}`.
  4. A arvore de processos e morta sem esperar o `close`: evento `timeout_kill` (`tentativa`, `ok`, `exit`, `stderr`), conferencia apos 3 s (`fase=conferencia`, `vivo`) e 2a tentativa
     se ainda vivo (so olha o `filho` desta execucao, para nao atingir PID reaproveitado). No `close` tardio so se registra o consumo; se o `close` nunca vier, um timer de 20 s registra.
- **Eventos novos**: `partida` (`seg` do spawn ate o 1o sinal do modelo, `primeiroByteSeg` ate o 1o dado no stdout, `agenteKiro`; uma vez por execucao; tambem `partidaSeg` no `timeout`),
  `timeout_kill`, `resposta_parcial`, `timeout_ignorado`, `runfinished_sem_close`. Nenhum grava texto de ticket ou da resposta (so contagens, codigos de saida e nomes).
- **Consumo**: na entrega antecipada (graca/teto) o evento `consumo` sai no `close` (ou ate 20 s depois), por isso o `concluido` dessas execucoes pode vir sem `creditos`.
- **Testes sem IA**: `.agents/tasks/falhas-codigo-x-doc-20261203/tests/teste-parcial.mjs` e `teste-adaptador.mjs` (kiro-cli falso = node + arquivo `chat`; teto de teste 12 s porque o node leva 1 a 6 s para subir nesta VM).
- **Ficou sem tratar**: partida de ~58 s (agora medida pelo evento `partida`); corte durante a pesquisa (sem texto: so diagnostico e `sessionId`; se uma sessao cortada retoma com `--resume-id` NAO foi testado);
  orcamento de chamadas so no prompt; `exit=1` intermitente; `Tool Load`; OCR/pistas antes do spawn. So vale depois do build + restart do HubAPI (rotina da secao 20).
