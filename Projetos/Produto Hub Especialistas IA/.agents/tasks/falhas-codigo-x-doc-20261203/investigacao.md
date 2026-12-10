# Investigação: erros do agente "Analista de Código x Documentação" (01 a 08/12/2026)

Casos reportados: fabbb802, 3073d132, 3f064712 (2º relato) e 3a41c344, 21855e6f, 2b86af63, 7cae72cd, 24064047, 11f52543 (1º relato).
Fonte de tudo: `app/api/logs/eventos.log` (lido por inteiro de 01/12 a 08/12 17:29) e o código em `app/api/src`. Nada foi alterado.

## Resumo

1. O erro dominante é **timeout de 180 s**. Das 18 primeiras mensagens do agente em 01-08/12, 7 (39%) precisaram de mais de 180 s: 4 foram cortadas com erro 504 e 3 passaram do teto e só foram entregues porque o processo não morreu.
2. O teto de 180 s é contado **desde o spawn do kiro-cli** e inclui a partida (mediana 58 s, de 30 a 139 s). Sobram de 68 a 150 s para pesquisar, raciocinar e escrever, e a carga típica de uma 1ª mensagem soma 120 a 200 s.
3. O corte é **destrutivo e não determinístico**: joga fora respostas que já estavam escritas (1,8 a 5,1 mil caracteres em 3 dos 4 timeouts recentes) e, em 3 execuções, o processo sobreviveu ao "kill" e entregou a resposta 21 a 125 s depois do "timeout".
4. O limite de "12 chamadas / 6 rodadas" existe **só no prompt** e o modelo não cumpre (23 chamadas em fabbb802).
5. A correção de 04/12 (`project=` malformado) **está em produção e funcionou** (0 `search_graph` com projeto inexistente depois dela, contra 11+ antes). A parte "orçamento por prompt" **não resolveu**. Os casos novos não são "corrigido mas não implantado": são a causa B persistindo.

## 1. Antes ou depois do restart

Não consegui ler a hora de início do processo do serviço: o shell da sessão travou (a 1ª tentativa de `Get-CimInstance` foi recusada e as seguintes não retornaram). Por isso a conclusão abaixo é **inferida dos logs**, e precisa ser confirmada com `Get-CimInstance Win32_Process` (nome `node.exe`, dono do serviço HubAPI) quando o shell responder.

Evidências:

- `app/api/src/services/repos-alvo.ts` e `guardrails.ts` foram editados em 04/12 10:44-10:45. O `dist` (todos os arquivos) está com data 07/12 17:40, e `dist/services/guardrails.js` contém "6a rodada" e `dist/services/repos-alvo.js` contém "ex.: project=". Ou seja, a correção está **compilada**.
- Contadores de indexação no `eventos.log` (reiniciam com o processo): 04/12 19:02 "137 ok, 30 com erro"; 07/12 20:55 "1 ok, 3 com erro". O processo foi reiniciado entre 04/12 19:17 e 07/12 (antes de 17:33, porque a indexação iniciada às 17:33 já terminou como "3 com erro"). Portanto o processo atual **foi iniciado depois da edição de 04/12 10:45**, e carrega a correção. Ele **não** carrega o build de 07/12 17:40 (a indexação iniciada às 17:33 continuou no mesmo processo até 20:55).
- Classificação por caso:

| Caso | Quando | Código que rodou | Leitura |
|---|---|---|---|
| 3a41c344, 21855e6f, 2b86af63, 7cae72cd, 24064047, 11f52543 | 02-03/12 | anterior à correção | Causas A (`project=`) e B (orçamento), já descritas em `falhas-casos-20261203.md` |
| 3f064712 | 04/12 10:55 | anterior (o restart foi depois) | Causa B. Nenhum `project=` inválido nesse caso |
| 3073d132 | 07/12 17:34 | **com** a correção | Causa B: partida de 112 s |
| fabbb802 | 08/12 16:29 | **com** a correção | Causa B: 23 chamadas, 17+ rodadas |
| 1d0fd589, a466d689, 4f4c1b5b | 08/12 | **com** a correção | 1d0fd589 e a466d689 passaram do teto (306 s e 191,7 s) |

Prova de que A foi corrigida: depois de 04/12, nos 5 casos de código que li, todas as chamadas `search_graph` usam `...Painel-de-gestao-snr-hcm-backend` (com o hífen). Antes (02-03/12) houve pelo menos 11 chamadas com `...Painel-de-gestaosnr-...` que falharam em 18 a 56 s.

## 2. Tabela dos casos do agente codigo-x-documentacao (01-08/12, 23 execuções)

Duração = do spawn do kiro-cli ao fim. "Partida" = do spawn ao 1º evento do modelo. "Chars" = caracteres da resposta já escritos no corte. HTTP: 200 entregue, 504 timeout, 500 erro. `promptChars` é o prompt inicial enviado; o `Request payload` do `kiro.log` interno **não foi lido** (sem acesso ao perfil do serviço; não alterei ACL).

| Id | Data/hora | Rodada | Desfecho | Duração | Partida | Ferram. | Última ação / observação | Créd. | HTTP | promptChars | repos_alvo |
|---|---|---|---|---|---|---|---|---|---|---|---|
| d32b9737 | 12/01 09:43 | início | **timeout** | 180 s | 94 s | 9 | 44 s pensando após a última ferramenta, 0 chars | n/m | 504 | 17.718 | sim |
| c2c67c1f | 12/01 10:41 | início | concluído | 175 s | 55 s | n/d | web_fetch política salarial | 1,01 | 200 | 15.462 | sim |
| 35c8a39d | 12/01 10:47 | início | concluído | 170 s | 54 s | n/d | web_fetch cartas de reconhecimento | 3,00 | 200 | 37.399 | n/d |
| 8160b333 | 12/01 11:43 | início | concluído | 171 s | n/d | n/d | | 1,19 | 200 | 17.718 | sim |
| 4fe488df | 12/01 11:47 | início | concluído | 96 s | n/d | n/d | | 1,11 | 200 | 17.718 | sim |
| 6cc98f61 | 12/01 14:01 | início | concluído | 143 s | n/d | n/d | pistas 28,5 s | 1,69 | 200 | 23.716 | sim |
| 97c58392 | 12/01 15:09 | continuação | concluído | 85 s | n/d | n/d | | 1,40 | 200 | 2.158 | n/a |
| 28953a21 | 12/01 17:44 | início | concluído | 110 s | n/d | n/d | OCR 5,6 s | 1,13 | 200 | 23.936 | sim |
| c618b64c | 12/02 09:16 | início | **timeout registrado aos 180 s, mas entregue aos 202 s** | 202 s | n/d | 9 | 5.101 chars escritos no corte; processo sobreviveu 21 s | 1,79 | 200 | 28.825 | sim |
| 2709ad1a | 12/02 11:19 | início | concluído | 125 s | n/d | n/d | | 1,25 | 200 | 19.138 | sim |
| 683e4042 | 12/03 16:24 | início | concluído | 118 s | n/d | n/d | OCR 21,7 s, pistas 26 s | 1,67 | 200 | 28.620 | sim |
| cc1e5dd1 | 12/04 08:22 | início | **timeout registrado aos 180 s, mas entregue aos 215 s** | 215 s | n/d | 13 | 5.110 chars no corte; processo sobreviveu 33 s | 2,18 | 200 | 31.494 | sim |
| 42f2b91c | 12/04 10:54 | início | **erro kiro-cli exit=1** (stderr só mostra o aviso "running as Administrator") | 51 s | sem evento do modelo | 0 | morreu antes de o modelo responder; o usuário reenviou 22 s depois (3f064712) | n/m | 500 | 34.664 | sim |
| 3f064712 | 12/04 10:56 | início | **timeout** | 180 s | 79 s | 10 | 38 s pensando, depois 15 s escrevendo: **4.474 chars jogados fora** | n/m | 504 | 32.017 | sim |
| 0a4542de | 12/04 11:01 | início | concluído | 161 s | 30 s | n/d | | 2,30 | 200 | 32.163 | sim |
| f9b7a8df | 12/04 11:41 | continuação | concluído | 133 s | 80 s | n/d | | 1,03 | 200 | 570 | n/a |
| 978bf1c5 | 12/04 11:45 | continuação | concluído | 113 s | 71 s | n/d | | 0,70 | 200 | 638 | n/a |
| 75bd96be | 12/04 12:37 | continuação | concluído | 77 s | 33 s | n/d | | 0,85 | 200 | 7.622 | n/a |
| 4828b51b | 12/04 12:40 | continuação | concluído | 77 s | 51 s | n/d | | 0,57 | 200 | 686 | n/a |
| 527c5843 | 12/04 16:03 | início | concluído | 137 s | 34 s | n/d | OCR 18 s | 1,89 | 200 | 23.708 | sim |
| 3073d132 | 12/07 17:35 | início | **timeout** | 180 s | **112 s** | 16 (5 são "Tool Load") | 1.788 chars escritos no corte; OCR 33 s + pistas 12 s antes do spawn | n/m | 504 | 25.189 | sim |
| a466d689 | 12/08 09:07 | início | concluído **aos 192 s, sem evento de timeout** | 192 s | 72 s | n/d | o timer de 180 s não disparou (causa desconhecida) | 2,09 | 200 | 25.767 | sim |
| fabbb802 | 12/08 16:31 | início | **timeout** | 180 s | 58 s | **23** | 0 chars; 3 `Read File` falhos, 9 `List Directory` em sequência, mesma URL do `web_fetch` aberta 3 vezes; OCR 99 s + pistas 20 s antes do spawn (espera total 5 min 2 s) | n/m | 504 | 31.293 | sim |

Observações:

- `grep_search`, `file_search` e `Glob`: **0 ocorrências** em todo dezembro. A causa antiga de 150 mil arquivos não se repete.
- Chamadas lentas (> 20 s) em dezembro: só as 11 do `project=` malformado (02-03/12) e 1 `search_graph` de 24,7 s no investigador (07/12). Os casos de 04-08/12 não têm ferramenta lenta.
- `n/m` = não medido (o Kiro não informa o consumo de execução cortada). `n/d` = não coletado. Os créditos das 4 execuções cortadas são gastos reais que não aparecem na conta do Hub.
- Não houve nenhum `exit=3` (MCP), `recusado_ocupado`, erro de parse nem resposta vazia para este agente em dezembro. Houve 4 `fila_recusada_usuario` em 08/12 08:59-09:00 (luis.fraga reenviou enquanto 1d0fd589 ainda rodava, preso até 306 s).

## 3. Categorias (23 execuções do agente; 18 são 1ªs mensagens)

| Categoria | Execuções | % de 23 | % de 18 (1ªs mensagens) |
|---|---|---|---|
| Concluído dentro de 180 s | 15 | 65% | 10 de 18 = 56% |
| Passou do teto (timeout registrado ou timer atrasado) mas a resposta foi entregue (202-306 s) | 3 (c618b64c, cc1e5dd1, a466d689) | 13% | 17% |
| Timeout de 180 s sem resposta (504) | 4 (d32b9737, 3f064712, 3073d132, fabbb802) | 17% | 22% |
| Erro do kiro-cli, exit 1 | 1 (42f2b91c) | 4% | 6% |
| MCP/exit 3, Hub ocupado, parse, resposta vazia | 0 | 0% | 0% |

- Falhas visíveis: 5 de 23 (22%), sendo 80% timeout. Todas são 1ªs mensagens: **5 de 18 = 28%** de falha, e **7 de 18 = 39%** precisaram de mais de 180 s.
- As 5 continuações (chat com `--resume-id`) concluíram em 77 a 133 s.
- Nas 10 primeiras mensagens concluídas dentro do teto: mediana 140 s, e 4 ficaram a 20 s ou menos do limite (161, 170, 171, 175 s).
- Se somar os 6 casos do 1º relato (consulta-codigo, todos timeout), o quadro é o mesmo: a categoria dominante é timeout de 180 s.

## 4. Onde o tempo vai (medido nos logs)

| Fase | Medido | Fonte |
|---|---|---|
| Partida (spawn até 1º evento do modelo), agente com MCP de código | mediana 58 s; 30 a 139 s (n=17) | `spawn_kirocli` e 1º `pensando` |
| Mesma fase, `criador-tarefas` (sem MCP) | 25 a 49 s | casos 12/08 |
| Mesma fase, extração de logs (2 MCPs Python) | 24 a 31 s | casos 12/07 e 12/08 |
| Pesquisa (ferramentas + rodadas) | 51 a 118 s nos 4 timeouts | log dos casos |
| Raciocínio antes de começar a escrever | 2 a 47 s (d32b9737 44 s, 3f064712 38 s, 3a41c344 33 s) | evento `escrevendo_resposta` ("N s após a última ferramenta") |
| Escrita da resposta | 15 a 40 s para 4,5 a 6 mil chars | `escrevendo_resposta` até corte/fim |

Decomposição dos 4 timeouts recentes (segundos desde o spawn):

| Caso | Partida | Pesquisa | Raciocínio final | Escrita | Resultado no corte |
|---|---|---|---|---|---|
| d32b9737 | 94 | 75 (9 ferram.) | 44 | 0 | cortado ao começar a escrever |
| 3f064712 | 79 | 48 (10 ferram.) | 38 | 15 | 4.474 chars escritos e descartados |
| 3073d132 | 112 | 51 (16 ferram.) | ~19 | em curso | 1.788 chars descartados |
| fabbb802 | 58 | 118 (23 ferram., 17+ rodadas) | 0 | 0 | nada escrito |

Somando partida, pesquisa, raciocínio e escrita, esses casos pedem de 190 a 260 s. Não cabem em 180 s por **mais de 10 s e até 80 s**.

Não medi, por falta de acesso: o `Request payload: N chars` por rodada (log interno do kiro-cli no perfil do serviço) e a CPU durante as análises.

## 5. Causa raiz (medida) e fatores agravantes

### Causa raiz 1: orçamento de tempo incompatível com a carga, e o teto conta a partida

- Evidência: seção 3 (39% das 1ªs mensagens precisam de mais de 180 s) e seção 4 (partida consome 32 a 62% do teto nos 4 timeouts).
- Código: `app/api/src/adapters/kiro-cli-adapter.ts`, linhas 496-497 e 548-552: o `setTimeout(limiteMs)` é armado logo após o `spawn`. O teto de 180 s é decisão do Evan e **não deve mudar**.

### Causa raiz 2: o corte joga fora o trabalho e o encerramento não é determinístico

- Em `kiro-cli-adapter.ts` linhas 577-587, quando o timer dispara, o `close` só aceita a resposta se o processo saiu com código 0 e há texto; senão rejeita (linha 584). Enquanto isso, `agent_message_chunk` já recebido (a resposta em escrita) é ignorado. O adaptador **já contabiliza** esse texto (`estadoEscrita(...).textoChars`, linhas 506-520), mas só como número de diagnóstico.
- Evidência do descarte: textoChars no corte = 4.474 (3f064712), 1.788 (3073d132), 5.342 (3a41c344), 6.313 (21855e6f), 2.725 (24064047). Em 5 de 10 timeouts de dezembro havia mais de 1,7 mil caracteres de resposta já escritos.
- Evidência do não determinismo: c618b64c (timeout aos 09:19:37, `concluido` aos 09:19:58, 201,8 s), cc1e5dd1 (timeout 08:25:24, `concluido` 08:25:57, 214,6 s) e 1d0fd589 (timeout 09:02:08, `concluido` 09:04:13, 306 s; o usuário ficou preso e 4 reenvios foram recusados). Nesses 3 o `consumo` veio **medido** (`fonte=sessao_kiro`), o que só ocorre se o turno terminou. Ou o kill não pegou, ou o turno já tinha terminado e o processo demorou a sair. O log atual não distingue os dois (o resultado do `taskkill` é descartado: `execFile('taskkill', ..., () => {})`, linha 70). Em a466d689 o timer nem disparou aos 180 s (192 s sem evento).
- Consequência: 4 timeouts viram "erro seco" (504 com mensagem genérica), 3 viram resposta tardia (202-306 s), e a tela só oferece "Tentar de novo", que reenvia tudo e repete o risco de 28%.

### Causa raiz 3: o limite de rodadas/chamadas só existe no prompt

- `guardrails.ts` `orcamento()` (linhas 154-179) manda parar "em 10 chamadas ou na 6ª rodada". Está em produção (item 1). Resultado depois da correção: 23 chamadas em fabbb802, 16 em 3073d132, 13 em cc1e5dd1, 10 em 3f064712. Nada em código aplica o limite (`MAX_CHAMADAS_FERRAMENTA` só alimenta o texto do prompt: `grep` em `app/api/src` mostra que só `guardrails.ts` o usa).

### Fatores agravantes (cada um com o grau de prova)

| Fator | Prova | Efeito |
|---|---|---|
| "Tool Load" (Tool Search do kiro-cli V3 carrega as definições dos MCP sob demanda) | Medido: 2 a 5 eventos `Tool Load` por execução (3073d132 tem 5 de 16 "ferramentas") | Cada um é uma rodada extra. Não há como desligar sem `kiro-cli settings` rodando como SYSTEM (proibido) |
| Caminhos errados e listagem pasta a pasta (fabbb802) | Medido: 3 leituras falhas + 9 `List Directory` em série em `snr-hcm-database-backend`, que provavelmente não tem índice | 17+ rodadas |
| `web_fetch` repetido (fabbb802) | Medido: mesma URL 3 vezes (9,9 s, 6,4 s, 5,6 s) e leitura do arquivo `tool-outputs` | ~25 s e 3 rodadas |
| Pré-fase antes do spawn: OCR 99 s (10 imagens) + pistas 20 s | Medido (fora do teto, mas é espera do usuário: 5 min 2 s em fabbb802) | Percepção de lentidão, não causa do corte |
| Raciocínio longo antes de escrever (regra 9 "Autochecagem" do prompt) | Medido: 33 a 47 s sem texto em 3 casos. A relação com a regra 9 é **suposição** | 20 a 45 s |
| Laço de indexação 24 h por dia: o repo gigante `snr-gestao-pessoas-fontes` roda 90 min, falha, e a verificação automática o reenfileira 15 min depois (30 falhas acumuladas até 04/12 19:02, a 5.400 s cada; depois, 3 a 4 h por tentativa, terminando em crash `exit=-1073741819`) | **O laço está medido** (logs `indexacao_erro` seguidos de `indexacao_enfileirado`). **O efeito na partida não está provado**: em 01/12, antes do laço, a partida já era 54 a 94 s | Hipótese: disputa de CPU no momento da partida (4 núcleos) |
| Steering `Projetos/.kiro/steering/formato-resposta-codigo.md` (sempre carregado) manda trazer "o código exato lido do arquivo" e reler antes de citar | Lido. O efeito em rodadas é **suposição** | Pode induzir leituras extras |
| `exit=1` do kiro-cli aos 51 s (42f2b91c) | Medido 1 vez em dezembro; a mensagem do stderr só traz o aviso de "running as Administrator". Causa real não aparece no log | 1 falha de 23; sem retentativa no código |

## 6. O que não foi verificado

- Hora de início do processo do serviço e do último `Restart-Service` (shell indisponível). A conclusão da seção 1 é por inferência dos contadores de indexação.
- Por que o processo sobreviveu ao `taskkill /T /F` em 3 execuções, e por que o timer não disparou em a466d689.
- `Request payload` por rodada, CPU e tempo exato de cada fase da partida (kiro-cli, MCP, 1ª ida ao modelo).
- Se uma sessão cortada pode ser retomada com `--resume-id` (a continuação de uma sessão **concluída** funciona: 5 de 5 casos). A documentação do kiro-cli diz que a sessão é salva a cada turno, e o steering (seção 24) já registra que a sessão cortada existe, mas não foi testado.
- Se o kiro-cli roda hoje no harness V2 ou V3. Os eventos `Tool Load` indicam V3. O Hub não passa `--v2`/`--v3` (a documentação recomenda nomear o harness).
- Eficácia de `--effort low`, de hooks `PreToolUse` e de pausar a indexação sobre a partida. São hipóteses, sem teste.

## 7. Fontes consultadas

- `app/api/logs/eventos.log` (01-08/12), `app/api/src/adapters/kiro-cli-adapter.ts`, `services/guardrails.ts`, `services/repos-alvo.ts`, `routes.ts`, `monitor.ts`, `indexacao.ts`, `Projetos/.kiro/agents/codigo-x-documentacao.json`, `Projetos/.kiro/steering/formato-resposta-codigo.md`, `.agents/tasks/falhas-casos-20261203.md`.
- Documentação do kiro-cli: [modo headless](https://kiro.dev/docs/cli/headless/) (flags, `--require-mcp-startup`, eventos do stream-json, hooks no modo não interativo), [Tool Search](https://kiro.dev/docs/mcp/tool-search/) (eventos `tool_load`) e [migração de hooks](https://kiro.dev/docs/cli/v3/hooks-migration/) (formato do hook `PreToolUse`). Conteúdo parafraseado.
