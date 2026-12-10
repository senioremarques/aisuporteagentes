# Plano: corrigir os timeouts do agente Código x Documentação

Base: `investigacao.md` (mesma pasta). O teto de 180 s **não muda** (decisão do Evan). Regras firmes: sem Restart-Service, sem tarefa agendada/serviço/ACL, sem análise real com IA, sem ler/gravar segredos (`.env` não é tocado).

## Decisões (com motivo)

1. **Mecanismo em código, não mais uma regra de prompt.** O limite de "12 chamadas / 6 rodadas" já está em produção e foi ignorado (23 chamadas em fabbb802). O que o Hub controla de verdade é o que acontece **quando o tempo acaba**.
2. **No timeout, devolver o que existe.** Em 5 dos 10 timeouts de dezembro havia de 1,7 a 6,3 mil caracteres de resposta já escritos (o adaptador já conta esse texto e o descarta). Salvar esse texto como "resposta parcial" é gratuito (sem IA, sem crédito extra) e não aumenta o teto.
3. **Encerramento determinístico.** A resposta passa a ser entregue em no máximo 180 s + 5 s. O Hub deixa de esperar o evento `close` do processo (que levou 21 a 125 s a mais em 3 casos).
4. **Quando não há texto (corte durante a pesquisa), dar diagnóstico e caminho de continuação**, em vez de "erro seco": lista do que foi consultado e o `sessionId` para o botão "Continuar de onde parou". **Não testado** se uma sessão cortada retoma (ver "Validação manual").
5. **Só para agentes de texto** (codigo-x-documentacao, consulta-codigo, consulta-documentacao, consulta-kcs, investigador-logs). Criador de Tarefas e curadoria devolvem JSON: resposta parcial quebraria o parse, então continuam com erro.
6. **Instrumentar a partida** (58 s mediana, 30 a 139 s), que é a maior fatia fixa e não está decomposta, para decidir o próximo passo com número e não com palpite.
7. **Higiene do indexador (hipótese, baixo risco).** O laço de indexação do repo gigante é medido e inútil (falha toda vez). O efeito na partida **não está provado**. Cortar o laço e baixar a prioridade do processo filho não muda comportamento de análise.
8. Alternativas descartadas agora: aumentar o teto (vetado); parada forçada por contagem de chamadas via kill + nova sessão (a 2ª partida passa de 30 a 80 s e estoura o teto); hook `PreToolUse` que bloqueia chamadas acima do orçamento (viável, mas roda um script dentro do kiro-cli sob SYSTEM e precisa de aprovação do Evan; ver "Fica sem tratar").

## Mudanças por arquivo

Todos os caminhos são relativos a `Projetos/Produto Hub Especialistas IA/`.

### FEAT-001 (back): corte determinístico, resposta parcial e diagnóstico

- `app/api/src/services/resposta-parcial.ts` (novo, funções puras):
  - `extrairParcial(texto, minChars)`: pega o texto escrito depois da última ferramenta, descarta o que vem antes do 1º título Markdown (`^#{1,3}\s`), exige `minChars` (padrão 600) depois do título, remove a última linha se estiver incompleta (linha de tabela sem `|` final ou sem pontuação). Devolve `null` se não atingir o mínimo.
  - `AVISO_PARCIAL`: texto fixo em pt-BR, sem emoji: "Resposta parcial: o tempo limite de 3 minutos acabou enquanto a resposta era escrita, então o final pode estar incompleto. O que não está acima deve ser tratado como não confirmado. Para completar, use o botão Continuar de onde parou ou envie de novo com menos anexos."
  - `resumirPesquisa(ferramentas)`: lista em Markdown o que foi consultado antes do corte (repositórios consultados, páginas abertas, arquivos lidos, contagem de chamadas), a partir das `descricao` já registradas por `descreverFerramenta`. Passa por `removerCaminhoLocal` (`services/filtro-resposta.ts`) para nunca expor caminho da máquina.
- `app/api/src/adapters/agent-adapter.ts`: `AgenteResultado` ganha `parcial?: boolean`.
- `app/api/src/adapters/kiro-cli-adapter.ts`:
  - Em `estadoEscrita`/`acompanharFerramenta`: guardar `textoRodada` (texto de `agent_message_chunk` desde o último `tool_call`, limite 80 mil chars), `finalTexto` (de `runFinished.data.finalText`) e o instante do 1º evento do modelo. Novo parâmetro `aoRunFinished` chamado quando o `runFinished` chega.
  - Em `rodarKiroCli`: flag `resolvido` com `entregar()`/`falhar()` idempotentes (substituem `resolve`/`reject` diretos nos handlers `error` e `close`). Timer de 180 s:
    1. Se `finalTexto` existe: entrega na hora como resposta completa (log `timeout_ignorado`), mata a árvore em segundo plano.
    2. Senão: mata a árvore com resultado registrado (`execFile('taskkill', ...)` com callback que loga `timeout_kill` com código de saída e stderr; segunda tentativa após 3 s se o processo ainda existir, conferido com `process.kill(pid, 0)` em try/catch). **Não espera o `close`.**
    3. Se o agente está na lista `AGENTES_COM_RESPOSTA_PARCIAL` e `extrairParcial(textoRodada)` devolve texto: entrega `{finalText, parcial: true, sessionId}` (log `resposta_parcial` com chars).
    4. Senão: rejeita com `TimeoutKiroError` (classe nova que estende `Error`, mensagem continua começando por `KIRO_TIMEOUT`) com `sessionId` e `pesquisa` (resumo).
  - Quando o `runFinished` chega antes do `close`: espera até `KIRO_RUNFINISHED_GRACA_MS` (padrão 5000, lido na hora de usar) pelo `close`; passado esse prazo entrega e mata a árvore. Hoje o `close` pode demorar 2 minutos (1d0fd589).
  - `close` depois de entregue: só registra o consumo (`registrarConsumo('concluido'|'timeout')`) e garante `matarArvore`. Um timer de segurança de 20 s registra o consumo se o `close` nunca vier.
  - Instrumentação da partida: novo evento `partida` (`seg` desde o spawn até o 1º `agent_message_chunk`/`agent_thought_chunk`/`tool_call`; `primeiroByteSeg` até o 1º dado no stdout; `agenteKiro`). Também acrescentar `partidaSeg` no log `timeout`.
  - `executarAgente`: se `r.parcial`, anexa `AVISO_PARCIAL` ao texto depois dos filtros, loga `concluido` com `parcial=sim`, retorna `{texto, sessionId, parcial: true}`.
- `app/api/src/routes.ts` (rotas `/agente/:id/analisar`, perto da linha 488, e `/conversa/:id/mensagem`, perto da linha 707): incluir `parcial: true` no JSON quando `resultado.parcial`; nos `catch` de timeout, o 504 passa a levar `sessionId` e `pesquisa` quando o erro for `TimeoutKiroError`. `MSG_TIMEOUT` mantém o texto atual.
- Documentação: nova seção 43 em `C:/Users/Evan.Marques/Desktop/Workspace/.kiro/steering/hub-kiro-cli-e-logs.md` com a causa, o novo comportamento e como ler os eventos `partida`, `timeout_kill`, `resposta_parcial`.

### FEAT-002 (front): "Continuar de onde parou" e diagnóstico na bolha de timeout

- `app/web/src/app/pages/chat/chat.ts`, `chat.html`, `chat.scss`: no `error` do `enviarMensagemChat`, quando for timeout e vier `error.sessionId`, guardar `retomada = {sessionId, texto}` (signal próprio, **sem** mexer em `sessionId()` para não transformar o "Tentar de novo" em continuação sem prompt), mostrar `error.pesquisa` na bolha de falha e **não** apagar a pergunta do usuário. Novo botão "Continuar de onde parou" (mesmo estilo de `.btn-retentar`): usa o `sessionId` guardado e envia o texto fixo "Conclua a análise agora: escreva a resposta final com o que você já pesquisou, com no máximo 2 consultas novas e marcando como Não confirmado o que faltar." com as mesmas fontes marcadas.
- `app/web/src/app/core/models.ts`/`HubApiService`: tipar `parcial?: boolean` na resposta e `sessionId`/`pesquisa` no erro, se o tipo atual exigir.
- A resposta parcial já traz o aviso no texto, então a tela não precisa de mudança para exibi-la.

### FEAT-003 (back): higiene do indexador

- `app/api/src/services/indexacao-falhas.ts` (novo, puro): registro em `app/api/data/indexacao-falhas.json` (`{repo: {falhas, ultima, motivo}}`), `registrarFalha`, `registrarSucesso`, `deveReenfileirarAuto(repo, max)`. Padrão `CBM_MAX_FALHAS_AUTO=2` (lido na hora de usar).
- `app/api/src/indexacao.ts`: `finalizar(false, ...)` chama `registrarFalha`; sucesso chama `registrarSucesso`; `verificacaoAutomatica()` (linha 418) não reenfileira repo com falhas >= máximo e loga **uma vez** `indexacao_suspensa` com o motivo. Pedidos manuais da tela (`reindexar`, `solicitar`, prioridade) continuam funcionando e zeram o contador se tiverem sucesso. `GET /api/indice/status` ganha `suspensos: [{repo, falhas, desde}]` (a tela não é alterada nesta entrega).
- Mesmo arquivo, logo após o `spawn(CBM_BIN, ['cli', ...])` (linha 247): `os.setPriority(filho.pid, os.constants.priority.PRIORITY_BELOW_NORMAL)` em try/catch, para o worker de indexação não competir com a partida do kiro-cli. Loga `indexacao_prioridade` uma vez por repo.

## Testes sem IA (todos dependem só do Node e do `dist`)

Comandos: `npm run build` em `app/api` (tsc, deve sair com código 0) e `npm run build` em `app/web` (ng build) para o FEAT-002. Não há framework de teste; os testes são scripts `node` temporários em `.agents/tasks/falhas-codigo-x-doc-20261203/tests/` (apagar o que for descartável ao final, manter os scripts úteis).

1. **Funções puras** (`dist/services/resposta-parcial.js`): texto com título e 1.500 chars devolve texto; sem título devolve `null`; com 300 chars devolve `null`; tabela cortada no meio perde a última linha; `resumirPesquisa` não contém `C:\`, `C:/` nem `/Users/`.
2. **kiro-cli falso**: pasta temporária com um arquivo chamado `chat` (JS, sem extensão) e `KiroCliAdapter({ bin: process.execPath, apiKey: 'x', cwd: <pasta temporária> })`. O adaptador faz `spawn(node, ['chat', '--no-interactive', ...])` e o Node executa `./chat`. O script lê o cenário em `process.env.FAKE_CENARIO` e imprime linhas stream-json no formato que o adaptador já lê (`{"type":"sessionUpdate","data":{"sessionId":"sess_x","update":{...}}}`) e, no fim, `runFinished`. Rodar com `KIRO_TIMEOUT_MS=3000`:
   - `normal`: 2 ferramentas, texto, `runFinished`, exit 0. Esperado: resolve, sem `parcial` (regressão).
   - `parcial`: ferramenta concluída, depois 1.200 chars com título, e o processo fica dormindo. Esperado: resolve em cerca de 3 s com `parcial: true`, texto começando no título, aviso no fim, evento `resposta_parcial` no log.
   - `sem_texto`: só ferramentas e dorme. Esperado: rejeita com `KIRO_TIMEOUT`, `err.sessionId` e `err.pesquisa` preenchidos.
   - `runfinished_sem_close`: `runFinished` e depois dorme 60 s. Esperado: resolve em até ~5 s (graça), sem esperar o `close`.
   - `exit1`: sai com código 1 e só stderr. Esperado: rejeita com "kiro-cli saiu com codigo 1" (regressão).
   - `criador-tarefas` com o cenário `parcial`: Esperado: rejeita (agente JSON não aceita parcial).
3. **Rotas**: simular o erro com `TimeoutKiroError` e o resultado `parcial` chamando as funções de resposta (ou `supertest`-like com `http` e o adaptador falso), conferindo o JSON (`parcial`, `sessionId`, `pesquisa`, status 504).
4. **Indexador** (`dist/services/indexacao-falhas.js`): 2 falhas seguidas suspendem o reenfileiramento automático; um sucesso zera; `CBM_MAX_FALHAS_AUTO=0` desliga a suspensão. Arquivo de dados em pasta temporária (parametrizar o caminho).
5. **Teste de fila existente** (fim a fim sem IA): `scripts\hub-admin.ps1 -Acao teste-fila` (202 -> /fila -> 400 "Anexe o ticket"), depois do deploy.

## Validação manual depois do deploy (gasta crédito: precisa do aval do Evan)

Antes do restart: `POST /api/indice/parar`, esperar `rodando=false`, `Get-Process kiro-cli` vazio, avisar, `Restart-Service HubAPI`, `/api/health` (rotina da seção 20 do steering). O restart é do orquestrador, não dos passos de código.

1. Repetir uma pergunta pesada (ex.: a do fabbb802 ou 3f064712). Conferir no Monitor: eventos `partida`, e, se estourar, `resposta_parcial` com chars, ou o 504 com "o que foi consultado".
2. Se vier o 504 com botão: clicar em "Continuar de onde parou" **uma vez** e ver se a sessão cortada retoma e conclui. Se falhar, esconder o botão (mudança de 1 linha) e manter só o diagnóstico.
3. Anotar a `partida` e se a indexação automática estava ativa. Para separar a hipótese do indexador: pausar a indexação automática (`hub-admin.ps1 -Acao pausar-indexacao`) por um dia e comparar a `partida` mediana (hoje 58 s).

## O que fica sem tratar (e por quê)

- **Partida de 58 s (mediana)**: não está decomposta (kiro-cli, MCP codebase-memory ou 1ª ida ao modelo). A instrumentação do FEAT-001 mede; a ação depende desse número.
- **Corte durante a pesquisa** (0 chars, cerca de metade dos timeouts: d32b9737, fabbb802): continua sem resposta; o ganho é diagnóstico e o botão de continuação, **não testado**.
- **Orçamento de chamadas só em prompt**: continua desobedecido. Opção estrutural pendente de decisão: hook `PreToolUse` (retorno 2 bloqueia a ferramenta e devolve o motivo ao modelo, segundo a documentação do kiro-cli) com contador por execução. Exige script rodando dentro do kiro-cli sob o usuário do serviço (SYSTEM), por isso **não foi planejado sem o aval do Evan**; também é preciso confirmar se o harness é V2 ou V3.
- **`--effort low`** para este agente e remoção da regra 9 (autochecagem): reduzem o raciocínio final de 20 a 47 s, mas mudam a qualidade. Pedem teste A/B com 2 a 3 análises reais.
- **Tool Load** (rodadas extras do Tool Search do V3): só se desliga com `kiro-cli settings` no perfil do serviço, o que exige rodar como SYSTEM (proibido).
- **`exit=1` intermitente** (1 em 23): sem retentativa. A causa real não aparece no stderr gravado; o log guarda só 500 caracteres e eles trazem o aviso de "running as Administrator".
- **OCR de 99 s e pistas de 20 s antes do spawn**: fora do teto, mas somam à espera (5 min 2 s em fabbb802). Sem mudança nesta entrega.
- **Timer que não disparou em a466d689** (192 s sem evento): causa desconhecida; o `timeout_kill` e o `partida` ajudam a investigar.
- **Créditos de execuções cortadas** continuam "não medidos" (limitação do Kiro).
- **Steering `formato-resposta-codigo.md`** (item 1 manda reler o trecho antes de citar): possível fonte de rodadas extras, sem prova. Não alterado.

## Ordem e dependências

FEAT-001 (base) -> FEAT-002 (usa os campos novos do 504) -> FEAT-003 (independente; fica por último para não misturar riscos). Cada FEAT deixa o build verde.
