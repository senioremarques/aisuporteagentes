# Lista de repositórios não atualiza após "Atualizar do GitHub (pull)" — diagnóstico e plano

Data da análise: 01/12/2026 (~10:10 BRT). Somente leitura; nenhum código alterado, nada reiniciado.
Observação: o terminal desta sessão não respondeu (todo comando dava timeout), então `hub-admin.ps1 -Acao status/pedidos`
NÃO foi executado. Os números abaixo vêm da leitura direta dos arquivos (estado em disco do Hub e logs).

## 1. Diagnóstico (comprovado com dados reais)

O pull funciona. A lista e os quadros não acompanham por **cinco causas somadas**: duas no front/back do Hub e três na
tarefa/fila que alimentam a tela.

### C1. A lista de repositórios só é buscada uma vez (front) — causa direta do "não atualiza a lista abaixo"
- `app/web/src/app/pages/indice/indice.ts`:
  - `ngOnInit` → `setInterval(() => this.carregar(), 10_000)` (linha ~1070). `carregar()` (linha ~1077) só chama
    `indiceStatus` e, a cada 3 ciclos, `carregarPedidos()`. **Nunca chama `carregarCatalogo()`.**
  - `carregarCatalogo()` (linha ~957) só roda ao clicar "Carregar a lista"/"Atualizar lista", em `verLista()` quando o
    catálogo está vazio, e uma vez logo após `solicitar()` (linha ~934).
- Efeito: logo após pedir os pulls, a tela recarrega a lista UMA vez (todas as linhas ficam "Atualização solicitada —
  aguardando sua tarefa", `situacaoRepo`) e congela assim. Os pulls que terminam depois não aparecem, nem a coluna
  "Tem atualização no GitHub", até o Evan clicar "Atualizar lista". Se a aba foi reaberta, a seção mostra só o link
  "Carregar a lista de repositórios" (catálogo vazio), que foi o que o Evan viu.

### C2. Pedidos duplicados: a mesma lista foi pedida 2 vezes, e a linha mostra o pedido MAIS NOVO (ainda pendente)
- `Repositorios/scripts/logs/pedidos-hub.jsonl`: linhas 1130–1329 = **200 pedidos "atualizar" de 2026-12-01T11:08:47Z**
  (08:08 BRT) e, a partir da linha 1330, **os mesmos 200 repos de novo às 11:43:14Z** (08:43 BRT). Ex.: `snr-agentx` aparece
  com id `mx4lgcvt-1bk3qw` (08:08) e `mx4monxt-znmh12` (08:43). Total 400 pedidos → 18 resultados → **"faltam 382"**.
- `eventos.log`: `08:08:47 pedido_hub` + `08:08:58 tarefa_acionada`; `08:43:14 pedido_hub` + `08:43:28 tarefa_acionada`.
  O Evan repetiu o pedido porque a 1ª vez "não aconteceu nada" (ver C3: a tarefa estava ocupada até ~08:13 e o
  `schtasks /Run` foi ignorado, `MultipleInstances=IgnoreNew`).
- Back: `registrarPedidos()` / `POST /indice/solicitar` (`app/api/src/indexacao.ts` ~938 e ~1165) não verifica se já
  existe pedido PENDENTE igual. `pedidosPorRepo()` (~795) guarda o ÚLTIMO pedido por repo → mesmo depois que o 1º pull deu
  `ok`, a linha continua "aguardando sua tarefa" porque o 2º pedido (duplicado) ainda não tem resultado. A tarefa vai fazer
  os 200 pulls de novo (a maioria sem nada novo, mas cada um custa minutos — ver C5).

### C3. "Conferido em 30/11/2026 07:09:51" não muda: a validação com o GitHub NUNCA termina
- `Repositorios/repos-status.json`: `geradoEm 2026-11-30T07:09:51-03:00`, `verificados 832`, `atrasados 370`.
- `Repositorios/scripts/logs/pedidos-hub-2026-12-01.log`: a validação começou **6 vezes** na madrugada
  (01:14, 02:42, 04:13, 05:43, 07:13…) e em TODAS parou no meio, sem linha "Validacao concluida":
  - 01:14 → último progresso 02:00 "550 repos"; 02:42 → 03:25 "550"; 04:13 → 05:11 "550"; 05:43 → 06:39 "600";
    07:13 → 08:00 "550". Cada rodada leva ~50–60 min para ~550–600 dos 832 repos.
- Causa: `processar-pedidos-hub.ps1`, seção "2) validacao com o GitHub": o laço de `git ls-remote` não respeita
  `-MinutosMaximo` (só a seção de pedidos respeita, linha ~95) e grava `repos-status.json` e `ultima-validacao-github.txt`
  **só no fim**. A tarefa do Windows tem limite de 1 h (steering seção 23) e mata o script antes do fim → nada é gravado →
  `ultima-validacao` fica velha → a próxima execução recomeça do zero. Isso também ocupa a tarefa a noite inteira
  (por isso o `schtasks /Run` de 08:08 foi ignorado e os pulls só começaram 08:42).
- Consequência na tela: o "352" só cai pelo desconto de `statusRemoto()`; a lista do GitHub nunca é reconferida.

### C4. O contador 352 ESTÁ correto e cai devagar (não é bug de casamento de nome/caminho)
- `statusRemoto()` (`indexacao.ts` ~837): `atrasados` do arquivo (370) menos repos com resultado `ok` depois de
  `geradoEm`. Resultados de hoje: linhas 1129–1147 de `pedidos-hub-resultados.jsonl` (19 `ok`; 18 até 09:36).
  **370 − 18 = 352**, exatamente o valor da tela. Casamento é por `repo` (nome), e `caminhoRel` antigo não interfere.
- Ou seja: hipóteses "resultado ok não casa nome/caminho", "resultados descartados pelo filtro de data" e "cache do
  catálogo" foram verificadas e **descartadas** (`lerJsonCache` invalida por mtime; `GET /indice/catalogo` monta na hora).
  O número só parece parado porque cada pull leva minutos (C5) e porque a lista não recarrega (C1).

### C5. Fila de indexação travada há mais de 1h28 + loop noturno de 20 min (explica "Nenhum repositório processado")
- `app/api/logs/indexacao.json` (estado em disco): `rodando: true`, `resultados: []`, `atual.repo =
  snr-gestao-pessoas-fontes` **desde 2026-12-01T11:41:16Z (08:41 BRT)**, 21 repos na fila (os baixados hoje),
  `ultimaVerificacao 13:09Z`. O limite por repo é 20 min (`timeoutRepoMs`), mas desde 08:41 não há `indexacao_erro`
  nem `indexacao_ok` no `eventos.log` → o `taskkill` do `indexarUm()` disparou (ou deveria) e o evento `close` do
  processo nunca chegou, então `processarFila()` ficou preso no `await`. Os 21 repos baixados não são indexados e a tabela
  "Últimos repositórios processados" fica vazia (`ultimos: estado.resultados.slice(-30)`).
  - SUPOSIÇÃO (não verificável sem terminal): o `codebase-memory-mcp` desse repo não morreu com o `taskkill /T /F`, ou o
    `taskkill` falhou. O código hoje depende 100% do `close` para seguir.
- Antes disso, a noite toda: `snr-gestao-pessoas-fontes` entrou a cada 30 min pela "Verificacao automatica (repo
  atualizado)" e falhou com 1200 s ("passou de 20 min") de 00:15 a 08:15 (contador "0 ok, 467…483 com erro"). Como o
  índice nunca fica pronto, `indiceDesatualizado()` sempre volta `true` e `verificacaoAutomatica()` (~401) o reenfileira
  para sempre, ocupando 20 de cada 30 min da fila.
- Efeito colateral provável (não medido): o processo de indexação preso disputa disco/CPU com os pulls, que hoje levaram
  de 6 s a 8 min cada (`snr-agentx` 08:42→08:50; `snr-authorization-frontend` 09:50→09:55).

## 2. Plano de correção mínimo

Princípios: sem IA, sem tarefa nova do Windows, sem mexer em ACL; arquivos append-only continuam append-only; scripts da
conta do Evan só leem/escrevem os arquivos que já usam. Sem framework de testes no projeto: verificação = `npm run
typecheck`/`npm run build` (api), `npx ng build` (web), roteiros com `npx tsx` sobre cópias em pasta temporária, e
`-DryRun` no script.

- [ ] 1. **Front: recarregar a lista sozinha quando houver novidade (C1).**
      Em `carregar()`, depois de `this.s.set(st)`: se `catalogo().length > 0` (lista já aberta) e mudou a "assinatura"
      `st.downloads.ultimoResultadoEm + '|' + st.downloads.pendentes + '|' + st.alertas.atualizadosNoGitHub +
      '|' + st.naFila`, chamar `carregarCatalogo()` em modo silencioso (sem mexer em `carregandoCat` para não piscar o
      botão, preservando `marcados`, filtros e `limite`), no máximo 1 vez a cada 30 s e nunca com outro GET em curso.
      Mostrar ao lado do botão "Atualizar lista" o texto "lista atualizada às HH:MM:SS". Não carregar o catálogo se a
      lista nunca foi aberta (continua sob demanda; o GET monta 2836 linhas).
      Files: `app/web/src/app/pages/indice/indice.ts`
      Verify: `npx ng build` em `app/web` sem erros. Teste manual pelo Evan (front não exige restart): abrir a lista,
      pedir 1 pull e ver a linha sair de "aguardando sua tarefa" sem clicar em nada (até ~40 s após o `ok`).

- [ ] 2. **Back: não registrar pedido duplicado pendente (C2).**
      Em `POST /indice/solicitar`, antes de `registrarPedidos`, montar o conjunto de pedidos pendentes (pedido em
      `pedidos-hub.jsonl` sem resultado em `pedidos-hub-resultados.jsonl`, mesma lógica de `progressoDownloads()`;
      extrair helper `pedidosPendentes()` reaproveitado pelas duas). Item `clonar`/`atualizar` cujo repo já tem pedido
      pendente da MESMA ação vai para nova lista `jaPendentes` (não grava linha). Resposta ganha
      `jaPendentes: string[]` e a `mensagem` diz "N já estavam aguardando a tarefa (não repetidos)". Front (`solicitar()`
      em `indice.ts`) inclui esse texto na mensagem de sucesso. Os pedidos duplicados já gravados hoje NÃO são apagados
      (arquivo append-only); a tarefa os processa (pull sem novidade).
      Files: `app/api/src/indexacao.ts`, `app/web/src/app/pages/indice/indice.ts`, `app/web/src/app/core/hub-api.service.ts`
      (só o tipo da resposta, se tipado).
      Verify: `npm run typecheck` em `app/api` e `npx ng build`. Roteiro `npx tsx` com `HUB_NAO_ACIONAR_TAREFA=1` e raiz de
      repositórios apontando para pasta temporária com `pedidos-hub.jsonl` falso: 2ª chamada com o mesmo repo devolve
      `jaPendentes:[repo]` e o arquivo ganha só 1 linha.

- [ ] 3. **Back: linha mostra o resultado mais recente, não o pedido duplicado (C2, efeito na lista).**
      Em `pedidosPorRepo()`: quando o pedido mais novo de um repo está pendente (`solicitado`) e um pedido ANTERIOR da
      mesma ação já tem resultado, usar o pedido com resultado (status/detalhe/quando dele) e marcar
      `pendenteDuplicado: true`. Na tela (`situacaoRepo`), `ok` + `pendenteDuplicado` = "Atualizado (pedido repetido
      ainda na fila)". Sem isso, hoje as 200 linhas continuam "aguardando" até a 2ª leva rodar.
      Files: `app/api/src/indexacao.ts`, `app/web/src/app/pages/indice/indice.ts` (`situacaoRepo`).
      Verify: `npm run typecheck`; roteiro `npx tsx` com 2 pedidos iguais + 1 resultado `ok` do 1º → linha `status:'ok'`.

- [ ] 4. **Back: destravar a fila quando o processo não fecha após o timeout (C5).**
      Em `indexarUm()`: guarda `let finalizado = false` em `finalizar` (ignora 2ª chamada). No `setTimeout` do limite,
      depois do `taskkill`, armar um 2º temporizador de 60 s: se o `close` não veio, `finalizar(false, 'passou de N min;
      o processo nao respondeu ao encerramento (fila liberada)')` e registrar `log({caso:'indexacao', status:
      'indexacao_processo_preso', repo, pid})`. Também tratar `error` do `spawn('taskkill')` com `.on('error')` (hoje um
      erro assíncrono do taskkill não é capturado pelo try/catch).
      Files: `app/api/src/indexacao.ts`
      Verify: `npm run typecheck`; roteiro `npx tsx` com `CBM_TIMEOUT_REPO_MS=2000` e `CBM_BIN` apontando para um script
      que ignora o kill (ex.: `node -e "setInterval(()=>{},1000)"` via `.cmd`) → a Promise resolve em ~62 s com `ok:false`.

- [ ] 5. **Back: não reenfileirar para sempre o repo que estoura o tempo (C5).**
      Guardar em memória (e no `indexacao.json` via `salvarEstado`) `falhasTimeout: Record<caminhoLower, {quando, mtimeGit}>`
      quando `indexarUm` termina por limite. Em `verificacaoAutomatica()`, retirar de `desatualizados`/`semIndice` os repos
      com falha por tempo nas últimas 24 h cujo `.git` não mudou desde a falha (mesmo mtime usado em `indiceDesatualizado`).
      Reindexar pela tela ("Reindexar agora") continua permitido. `ultimaVerificacaoResumo` passa a dizer
      "N ignorado(s) por estourar o tempo (24 h)". Não mexe no limite de 20 min.
      Files: `app/api/src/indexacao.ts`
      Verify: `npm run typecheck`; roteiro `npx tsx` simulando 1 falha por tempo → próxima verificação não enfileira o repo.

- [ ] 6. **Script da conta do Evan: validação que cabe em 1 h e grava progresso (C3).**
      Em `Repositorios/scripts/processar-pedidos-hub.ps1`, seção 2b:
      - Ler o `repos-status.json` anterior e começar pelos repos com conferência mais antiga (novo campo por repo
        `conferidoEm`; sem campo = mais antigo). Repos que sumiram do disco saem do arquivo.
      - Parar quando `(Get-Date) - $inicioScript` passar de `$MinutosMaximo` (o mesmo 50 min; usar o início do script, não
        da validação) e **gravar mesmo assim** (UTF-8 sem BOM, como hoje), mesclando os conferidos agora com os anteriores.
      - `geradoEm` = hora desta gravação; novo campo `completo` (true só quando todos foram conferidos nesta passada) e
        `ultima-validacao-github.txt` só é gravado quando `completo` (assim o ciclo continua de onde parou na próxima
        execução, em vez de esperar 3 h com metade conferida).
      - `atrasados` do topo = contagem sobre o arquivo mesclado.
      Files: `Repositorios/scripts/processar-pedidos-hub.ps1`
      Verify: `powershell -NoProfile -File processar-pedidos-hub.ps1 -DryRun -ForcarValidacao -MinutosMaximo 1` termina em
      ~1 min com log "Validacao parcial: X de Y conferidos" e não grava nada (DryRun). Execução real fica para a tarefa
      existente (não rodar `schtasks`).

- [ ] 7. **Back: desconto por repo usando `conferidoEm` (casa com o item 6).**
      Em `statusRemoto()`, o corte do desconto passa a ser `v.conferidoEm ?? s.geradoEm` por repo (resultado `ok` depois da
      conferência daquele repo tira o atraso). Sem isso, uma gravação parcial nova "ressuscitaria" atrasos de repos já
      baixados antes dela mas conferidos antes ainda. Tela: `validadoGitHubEm` mostra "(conferido em …, parcial X/Y)" quando
      `completo === false` (campo novo opcional em `alertas`).
      Files: `app/api/src/indexacao.ts`, `app/web/src/app/pages/indice/indice.ts`
      Verify: `npm run typecheck` e `npx ng build`; roteiro `npx tsx` com `repos-status.json` falso (2 repos, `conferidoEm`
      diferentes) + resultados → contagem esperada.

- [ ] 8. **Implantação (feita pelo Evan ou com aval dele; este plano não executa).**
      Front: `npx ng build` em `app/web` (não para nada). Back: `npm run build` em `app/api` → `POST /api/indice/parar` e
      esperar `rodando=false` (ATENÇÃO: hoje a fila está presa; se `parar` não liberar, o restart resolve, pois a fila é em
      memória e a verificação automática a remonta em ~2 min) → `Get-Process kiro-cli` vazio → `Restart-Service HubAPI` →
      `/api/health`. Conferir depois: `indexacao.json` com `resultados` crescendo e eventos `indexacao_ok` dos repos baixados;
      após a próxima execução da tarefa, `repos-status.json` com `geradoEm` novo.
      Verify: `scripts\hub-admin.ps1 -Acao status` mostra fila andando e "conferido em" de hoje.

## 3. Ação imediata possível SEM código (só com aval do Evan)
- A fila presa (C5) só destrava com `Restart-Service HubAPI` (regra: checar `Get-Process kiro-cli` antes). Sem isso, os 21
  repos baixados hoje não serão indexados.
- Os 200 pedidos duplicados vão rodar de novo (pull sem novidade); não há como cancelar sem editar arquivo append-only.
- Para ver o efeito dos pulls na lista agora: clicar "Atualizar lista" (o 352 já está correto; a lista só estava velha).

## 4. Pendências / não verificado
- Por que o `close` do processo de indexação não chegou desde 08:41 (terminal indisponível nesta sessão para checar
  `Get-Process codebase-memory-mcp`). O item 4 resolve o efeito sem depender da causa.
- Lentidão de cada pull (6 s a 8 min): pode ser disputa com o processo preso + antivírus; medir de novo após o item 8.
