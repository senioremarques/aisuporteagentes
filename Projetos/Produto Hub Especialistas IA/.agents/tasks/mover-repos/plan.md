# Plano - Botao "Mover para pasta" (aba Indice de codigo)

Data do plano: 14/11/2026. So planejamento: nenhum codigo foi alterado. Sem IA, sem reindexar, sem retomar a indexacao automatica, sem purgar indice, sem mexer em ACL/tarefa/servico.

## 1. Decisao A x B (com a evidencia)

**Escolha: Opcao A - o proprio Hub move com `fs.renameSync`, com uma "sonda" de permissao antes de tocar em qualquer repo.**

Evidencia (leitura com `icacls`, 14/11):
- `Repositorios`, `Repositorios\Gestao de pessoas HCM X\Folha X` e `...\snr-hcm-backend` mostram o mesmo conjunto de ACEs, todas `(I)(OI)(CI)(F)` (herdadas, controle total, valem para pastas e subpastas): `NT AUTHORITY\SYSTEM`, `BUILTIN\Administrators`, `SENIOR\Evan.Marques`, `SENIOR\alexandre.rocha`.
- O HubAPI roda como LocalSystem = `NT AUTHORITY\SYSTEM` (steering secao 1). Renomear/mover uma pasta no mesmo volume exige DELETE/FILE_DELETE_CHILD na origem e ADD_SUBDIRECTORY no destino; "Full control" herdado cobre isso, nas pastas de modulo (destino) e no repo (origem). Nenhuma ACL precisa mudar.
- O Hub ja escreve dentro de `Repositorios` hoje: `indexacao.ts:registrarPedidos` faz `mkdirSync` + `appendFileSync` em `Repositorios/scripts/logs/pedidos-hub.jsonl`.
- Mover pasta nao precisa de SSH (so clone/pull precisam); por isso nao ha motivo para passar pela conta do Evan.
- Mesmo volume: renomear pasta e atomica e instantanea (nao copia). Nao ha estado "meio movido".

Limite honesto: a ACL prova permissao, nao prova que nao ha arquivo em uso (editor, terminal com cwd no repo, antivirus/SentinelAgent, git). Isso so aparece na hora (EBUSY/EPERM/EACCES). Tratamento: erro claro por repo, nada fica pela metade (rename e atomico).

**Sonda de permissao (certeza em tempo de execucao, antes do 1o repo de cada pedido):** o Hub cria uma pasta vazia oculta `Repositorios/.hub-sonda-<id>`, renomeia para `.hub-sonda-<id>-b` e remove essa pasta vazia com `rmdirSync` (so remove diretorio vazio criado por ele mesmo; nunca repo). Nomes com `.` sao ignorados por `varrer()`. Se falhar (EPERM/EACCES), o pedido inteiro devolve 500 com a mensagem "O servico do Hub nao tem permissao de renomear dentro de Repositorios (rodando como LocalSystem). Nada foi movido." e grava `movimento_recusado`.
- Plano B (NAO implementar agora; so se a sonda falhar na pratica): `POST /indice/mover` grava `{acao:'mover', repo, destino}` em `Repositorios/scripts/logs/pedidos-hub.jsonl` via `registrarPedidos` e `processar-pedidos-hub.ps1` executa `Move-Item` na conta do Evan (mesmo canal do clone; `acionarTarefaAgora`). Exigiria alterar o tipo `PedidoHub` e o script. Fica descrito na secao 41 do steering como contingencia.

## 2. Backend

### 2.1 Novo arquivo `app/api/src/services/mover-repos.ts` (toda a logica; `indexacao.ts` so liga a rota)

Imports: `node:fs` (`renameSync, existsSync, mkdirSync, rmdirSync, appendFileSync, readFileSync`), `node:path`, `node:child_process` (`execFileSync`), `./estrutura-repos.js` (`localizarRepo, validarPastaDestino, invalidarEstrutura, raizRepositorios, descobrirRepos`), `./concorrencia.js` (`analisesEmExecucao`), `./log.js` (`log`).

Assinaturas:
```ts
export interface ContextoMover {            // injetado por indexacao.ts (evita import circular)
  filaIndexacao: () => { atual?: string; fila: string[] };   // caminhos (lowercase) do repo atual e da fila
  pedidosPendentes: () => Set<string>;                       // repos (lowercase) com pedido clonar/atualizar ainda "solicitado"
  depois: () => void;                                        // callback pos-move: gerarCatalogoCompacto + regerar mapa de arquivos
  quem: string;                                              // 'console-admin' (+ ip)
}
export interface ResultadoMover { repo: string; status: 'ok'|'erro'|'ignorado'; de?: string; para?: string; motivo?: string }
export function moverRepos(repos: unknown, destino: unknown, ctx: ContextoMover):
  { http: number; corpo: { ok: boolean; destino?: string; movidos: number; erros: number; ignorados: number; resultados: ResultadoMover[]; aviso: string; erro?: string } }
export function criarPasta(pai: unknown, nome: unknown, quem: string): { http: number; corpo: { ok: boolean; rel?: string; erro?: string } }
export function nomePastaValido(nome: string): { ok: true; nome: string } | { ok: false; erro: string }
```

Fluxo de `moverRepos` (ordem importa; qualquer falha de validacao global devolve 400/409 sem mover nada):
1. Trava em memoria `movendo` (boolean de modulo): se ja ha um pedido em curso, 409 "Ja ha uma movimentacao em andamento." (`try/finally` libera).
2. Entrada: `repos` array de strings, 1..100 (400 se vazio/maior), cada nome `/^[A-Za-z0-9._-]{2,100}$/`; dedupe por `toLowerCase()`.
3. `destino` string (rel com `/`): `validarPastaDestino(destino)` (ja recusa `..`, absoluto, `\`, oculta, `scripts`/`node_modules`/`logs`, inexistente, dentro de repo). Erro -> 400 com o motivo. Isso cobre `.git` (comeca com `.`).
4. Guardas globais (409): `analisesEmExecucao() > 0` OU `tasklist` achar `kiro-cli.exe` (`execFileSync('tasklist',['/FI','IMAGENAME eq kiro-cli.exe','/NH'],{windowsHide:true,timeout:10000})`, procura "kiro-cli.exe" na saida; se o tasklist falhar, tratar como "nao sei" = recusar com mensagem) -> "Ha analise em andamento (kiro-cli). Tente quando terminar." Documentar: e o minimo; nao detecta editor/terminal do Evan.
5. Sonda de permissao (secao 1). Falhou -> 500, nada movido.
6. Por repo (sequencial, resultado independente; um erro nao aborta os outros):
   - `localizarRepo(nome)` null -> `erro: "nao esta clonado/nao encontrado"`.
   - confirma `existsSync(join(r.caminho,'.git'))` -> senao `erro: "pasta sem .git (nao e repositorio)"`.
   - `r.pasta === destino.rel` -> `ignorado: "ja esta nesta pasta"` (no-op informado).
   - alvo = `join(destino.abs, r.repo)`; `existsSync(alvo)` (case-insensitive no Windows) -> `erro: "ja existe uma pasta com este nome no destino"`.
   - destino dentro do proprio repo (alvo comeca com `r.caminho + sep`) -> erro (ja coberto por `validarPastaDestino`, defesa extra).
   - fila de indexacao: caminho do repo igual a `ctx.filaIndexacao().atual` ou presente em `.fila` -> `erro: "o repo esta sendo indexado ou esta na fila de indexacao; pare a fila (hub-admin -Acao parar-fila) e tente de novo"`.
   - `ctx.pedidosPendentes().has(nome)` ou existe `join(r.caminho,'.git','index.lock')` -> `erro: "ha clone/pull ou git em uso neste repo"`.
   - `renameSync(r.caminho, alvo)` em try/catch: `EBUSY|EPERM|EACCES|ENOTEMPTY` -> `erro: "Nao consegui mover: o repo esta em uso. Feche o editor/terminal/Explorer que esta usando <repo> e tente de novo. Nada foi alterado."`; outro codigo -> `erro: "falha ao mover (<code>)"`. Rename e atomico: se lancou, a pasta continua na origem. PROIBIDO copiar+apagar, `rm`, `Remove-Item`, `rmSync`.
   - sucesso: `appendFileSync(data/movimentacoes.jsonl, JSON.stringify({evento:'repo_movido', repo, de: r.rel, para: relNovo, quem, quando: ISO}) + '\n')` (arquivo em `resolve(process.env.HUB_DATA_DIR || join(process.cwd(),'data'), 'movimentacoes.jsonl')`, mkdir recursivo; append-only, nunca apagado) + `log({caso:'indexacao', status:'repo_movido', repo, de, para, resumo})` (aparece no eventos.log/Monitor). Falha ao gravar auditoria: loga o erro e devolve `aviso` no resultado (o rename ja aconteceu; nao tentar desfazer).
7. Se `movidos > 0`: `invalidarEstrutura()` e `ctx.depois()`. Resposta `200` mesmo com erros parciais (`ok = erros===0`); se todos falharam, ainda 200 com `ok:false` (o front mostra por repo).

Formato da resposta (`200`):
```json
{ "ok": true, "destino": "Gestao de pessoas HCM X/Folha X",
  "movidos": 2, "erros": 0, "ignorados": 0,
  "resultados": [ { "repo": "snr-hcm-payroll-backend", "status": "ok", "de": "Gestao de pessoas HCM X/snr-hcm-payroll-backend", "para": "Gestao de pessoas HCM X/Folha X/snr-hcm-payroll-backend" },
                  { "repo": "x", "status": "erro", "motivo": "ja existe uma pasta com este nome no destino" } ],
  "aviso": "O indice destes repos so volta na reindexacao final (indexacao automatica continua pausada)." }
```
Erros globais: `400 {erro}` (entrada/destino), `401`, `409 {erro}` (analise/kiro-cli/outro move), `500 {erro}` (sonda).

`criarPasta(pai, nome, quem)` (requisito 3, incluido porque e pequeno): `validarPastaDestino(pai)` (pai deve ser pasta de estrutura existente); `nomePastaValido`: trim, 1..60 chars, sem `..`, sem `/` e `\`, sem `<>:"|?*` e controles, sem terminar em `.` ou espaco, nao comecar com `.`, nao nome reservado do Windows (CON, PRN, AUX, NUL, COM1-9, LPT1-9), nao `scripts|node_modules|logs`; recusa se ja existe (case-insensitive); `mkdirSync(join(pai.abs,nome))` (nao recursivo); audita `{evento:'pasta_criada', rel, quem, quando}` no mesmo `movimentacoes.jsonl` + `log(status:'pasta_criada')`; `invalidarEstrutura()`. Resposta `{ok:true, rel}`. Pai nao pode ser a raiz (criar PRODUTO fica de fora; so subpasta de pasta existente).

### 2.2 `app/api/src/indexacao.ts` (so ligacao)
- `import { moverRepos, criarPasta } from './services/mover-repos.js'`.
- Em `criarRotasIndexacao()`, perto de `/indice/estrutura`:
  - `router.post('/indice/mover', ...)`: `segredoConfere(req)` senao 401; le `{repos, destino}` do body; monta `ctx` com `filaIndexacao: () => ({atual: estado.atual?.caminho?.toLowerCase(), fila: estado.fila.map(f => f.caminho.toLowerCase())})`, `pedidosPendentes` (le `pedidosPorRepo()` e pega os com `status === 'solicitado'`), `depois: () => { gerarCatalogoCompacto(); atualizarMapaArquivos(caminhoRg()) }` (fire-and-forget, `void`), `quem: 'console-admin ip=' + req.ip`. Responde `http`/`corpo`.
  - `router.post('/indice/pasta', ...)`: 401/validacao; chama `criarPasta(body.pai, body.nome, quem)`.
- `montarCatalogo()` ja devolve `pasta`/`caminhoRel`/`pastas`; nao precisa mudar. Nao chamar `enfileirar`, `definirIndexacaoAuto` nem nada de indexacao.
- `GET /indice/status`: sem mudanca.

### 2.3 `app/api/src/services/mapa-arquivos.ts`
- A regeneracao ja dispara pela `assinaturaMudou()` (a cada <= 1 h). Para refletir logo apos o move: `atualizarMapaArquivos(bin)` ja e exportada e tem guarda `gerando`; `indexacao.ts` a chama via `depois` com `caminhoRg()` (de `pistas-codigo.ts`, ja usado em `server.ts`). Sem alteracao de codigo no arquivo; `carregar()` e o filtro de `reposPorTermo` ja descartam entradas de repos que nao existem naquele caminho enquanto a lista nao regera.
- Efeitos colaterais conhecidos (documentar, nao tratar): `repos-status.json` e `pedidos-hub-resultados.jsonl` guardam `caminhoRel` antigo ate a proxima validacao (3 h) / sao so historico; scripts da conta do Evan acham o repo por NOME em qualquer profundidade (`Get-Repos`), entao nao quebram. `Agentes/catalogo-projetos.md` e `mapa-servicos.md` so mudam quando os scripts sem IA forem rodados (passo final do Evan). `catalogo-compacto.md` e regerado por `depois` (repo movido perde `[I]` porque o `.db` e do caminho antigo).

## 3. Front (`app/web/src/app`)

### 3.1 `core/hub-api.service.ts`
```ts
export interface ResultadoMover { repo: string; status: 'ok'|'erro'|'ignorado'; de?: string; para?: string; motivo?: string }
indiceMover(segredo: string, repos: string[], destino: string): Observable<{ ok: boolean; destino: string; movidos: number; erros: number; ignorados: number; resultados: ResultadoMover[]; aviso: string }>   // POST /indice/mover, adminHeaders
indiceNovaPasta(segredo: string, pai: string, nome: string): Observable<{ ok: boolean; rel: string }>                                              // POST /indice/pasta
```
(mesmo padrao de `indiceSolicitar`/`indiceEstrutura`).

### 3.2 `pages/indice/indice.ts` (template inline + classe)
- Barra de acao (`.barra-acao`): novo botao **"Mover para pasta"** (`sel().mover.length`, so repos CLONADOS; os nao clonados selecionados nao entram e a barra diz "N nao clonado(s) ignorado(s)"). `sel` ganha `mover: linhas.filter(r => r.clonado)`.
- `confirmando` passa a aceitar `'mover'` (tipo `'clonar'|'atualizar'|'reindexar'|'mover'`; ajustar `sel()[a]`, `textoConfirmacao` e `solicitar`: `mover` NAO usa `indiceSolicitar`).
- Fluxo em 2 passos dentro da barra (sem janela do navegador, como o resto da tela): (1) escolher destino: `<select>` em arvore reaproveitando o MESMO markup/dados do clone (`@for (p of pastasCat())` com `p.rotulo (p.reposTotal)`; opcao inicial "Escolha a pasta de destino" vazia e botao Continuar desabilitado enquanto vazio); (2) confirmacao: titulo "Mover N repositorio(s) para <rotuloPasta(destino)>?" e detalhe fixo: "O indice desses repos so volta na reindexacao final." + "Nada e copiado nem apagado: a pasta e apenas renomeada/movida. Se algum repo estiver aberto em editor ou terminal, feche antes."; botoes Confirmar/Cancelar.
- Novo estado: `destinoMover = signal('')`, `resultadoMover = signal<ResultadoMover[] | null>(null)`. Metodo `moverSelecionados()`: `enviando.set(true)`, chama `api.indiceMover(segredo, sel().mover.map(r=>r.repo), destinoMover())`; no `next`: guarda `resultadoMover`, `msg` = "X movido(s), Y com erro, Z ja estavam la." + `aviso`, limpa selecao dos que deram ok, `carregarCatalogo()` e re-busca `indiceEstrutura` (atualiza `pastasCat` com as novas contagens); no `error`: `erro.set(e.error.erro)` (409/400/500 trazem mensagem clara).
- Painel de resultado por repo (abaixo da barra, fecha com "Fechar"): tabela `repo | de | para | resultado/motivo`, linhas com erro em destaque (reusar classes `.err`, `.aviso`).
- Pasta atual de cada repo: a coluna "Pasta local" ja mostra `rotuloPasta(r.pasta || r.grupo)` (title = `caminhoRel`); manter e garantir que repo na raiz do produto aparece como o proprio produto (ex.: "Gestao de pessoas HCM X"), nao vazio.
- Filtro por pasta atual EXATA: novo `<select>` "Pasta atual" (`fPastaExata = signal('')`; opcoes: "Todas as pastas" + `@for p of pastasCat()` `p.rotulo (p.repos)` onde `p.repos` = repos diretos, isto e, a opcao do produto = soltos). Em `filtrados()` acrescentar `if (fpe && (r.pasta || '') !== fpe) return false;`. O filtro de texto existente `fPasta` (substring) permanece. Busca por nome ja existe (`fBusca`: "snr-hcm-payroll" seleciona a familia; "Selecionar todos os N desta visao" ja existe). Visao sugerida: "Clonados".
- "Nova pasta" (opcional, incluida): no passo de escolha do destino, link "Nova pasta dentro de..." abre um `<input maxlength="60">` + botao Criar; usa o destino atualmente selecionado como pai (exige destino escolhido); chama `api.indiceNovaPasta`; no sucesso recarrega `pastasCat` e seleciona a nova pasta como destino. Erros do servidor (nome invalido/existente) aparecem em `erro`. Se a UI ficar complicada, cortar esse trecho e manter so o endpoint (a decisao e do implementador, sem afetar o resto).
- Textos em portugues, sem emojis novos (o resultado usa texto "movido"/"erro"/"ja estava la"). `ng build`: aviso de budget do `chat.scss` e esperado.

## 4. `scripts/hub-admin.ps1`
- `ValidateSet` ganha `'mover'` e `'nova-pasta'` (este opcional); novos params: `[string]$Repos = ''` (nomes separados por virgula), `[string]$Destino = ''` (aceita `\` ou `/`; o script converte `\` -> `/`), `[string]$Nome = ''` para nova-pasta.
- Help (.DESCRIPTION/.EXAMPLE): `-Acao mover -Repos 'snr-a,snr-b' -Destino 'Gestao de pessoas HCM X\Folha X'`.
- Bloco `'mover'`: valida que `$Repos` e `$Destino` nao estao vazios (mensagem em portugues); monta `@{ repos = @($Repos -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ }); destino = ($Destino -replace '\\','/') }` -> `ConvertTo-Json -Compress`, `Invoke-RestMethod -Method Post -Uri "$Base/indice/mover" -Headers (Cabecalho) -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($corpo)) -TimeoutSec 120` (mesmo padrao de `pausar-indexacao`; o segredo e lido por dentro e nunca exibido). Em erro HTTP 4xx/5xx, `Invoke-RestMethod` lanca: capturar o corpo (`$_.ErrorDetails.Message`) e imprimir o `erro` em portugues. Saida: linha de resumo + uma linha por repo (`OK|ERRO|IGNORADO repo: de -> para / motivo`) + `aviso`.
- `-Acao estrutura` ja reflete a mudanca (le `/indice/estrutura`, que chama `invalidarEstrutura()`); sem alteracao.

## 5. Steering - secao 41 em `Workspace/.kiro/steering/hub-kiro-cli-e-logs.md`
Adicionar ao final: decisao A (evidencia da ACL, sonda, mesmo volume, Hub ja escreve em Repositorios), contingencia B (descrita, nao implementada), endpoints `POST /indice/mover` e `POST /indice/pasta` (formato), auditoria `app/api/data/movimentacoes.jsonl` (`repo_movido`, `pasta_criada`; append-only, nunca apagar) + eventos `repo_movido`/`pasta_criada` no eventos.log, guardas (kiro-cli vivo/analise, repo na fila de indexacao, pedido pendente, `.git/index.lock`, nome ja existente, no-op), limite 100 repos, nao detecta arquivo aberto por editor (erro claro), efeitos colaterais (perde `[I]`, `repos-status.json`/`catalogo-projetos.md`/`mapa-servicos.md` desatualizados ate rodar os scripts, `lista-arquivos` regera), reforcar que NAO reindexa nem retoma a automatica, e uso do `hub-admin.ps1 -Acao mover`.

## 6. Ordem de implementacao (cada passo deixa o build verde)
1. `services/mover-repos.ts` (+ tipos) e `tsc`.
2. Rotas em `indexacao.ts` e `tsc`.
3. `hub-api.service.ts` + `indice.ts` e `ng build`.
4. `hub-admin.ps1`.
5. Steering secao 41.
6. Testes (secao 7) e `verification.md` em `.agents/tasks/mover-repos/`.
7. Deploy so com autorizacao e rotina da secao 20 (`tsc` -> `hub-admin -Acao parar-fila` -> `Restart-Service HubAPI` via `hub-admin -Acao restart` -> `/api/health`). A fila esta sem trabalho porque a automatica esta pausada; a rotina continua obrigatoria.

## 7. Verificacao (sem IA, sem credito, sem mover repo real)
Comandos reais do projeto:
- `npx tsc -p tsconfig.json` em `app/api` -> exit 0.
- `npm run build` em `app/web` -> "Application bundle generation complete" (so o aviso de budget do `chat.scss`).

Teste TS descartavel (`npx tsx` num script temporario em `app/api/tmp/teste-mover/`, removido ao fim; mesmo estilo do teste de reorg-estrutura): arvore FALSA em `%TEMP%\teste-mover-<id>\Repositorios` com `FONTES_DIR` apontando para ela, `HUB_DATA_DIR` e `LOG_DIR` temporarios, ADMIN_SECRET de teste so no processo, Express em porta efemera (ou chamada direta a `moverRepos`). Estrutura falsa: `Prod A/` (com 3 repos soltos `snr-pay-1`, `snr-pay-2`, `snr-outro`, cada um com `.git`), `Prod A/Mod Um/Sub Dois Tres` (3 niveis, com espacos), `Prod A/Mod Um/Sub Dois Tres/snr-pay-2` NAO existe, `Prod B/` vazio, `Prod B/snr-pay-1x`.
Casos esperados:
1. Mover `snr-pay-1,snr-pay-2` para `Prod A/Mod Um/Sub Dois Tres` -> 2 ok; pastas antigas nao existem mais; `.git` presente no novo lugar; `localizarRepo` ja acha o novo `rel` (cache invalidado); `arvoreEstrutura()` com contagens novas.
2. `movimentacoes.jsonl` com 2 linhas `repo_movido` (campos repo/de/para/quem/quando) e valido em JSON; segundo move nao apaga as linhas anteriores (append-only).
3. Destino `..\x` e `../x`, `C:\x`, `/abs`, `Prod A/.git`, `Prod A/scripts`, `Prod A/Nao Existe`, destino dentro de repo -> 400, nada movido.
4. Nome ja existente no destino (criar `Prod B/snr-outro` e mover `snr-outro` de `Prod A` para `Prod B`) -> erro por repo "ja existe", origem intacta.
5. Repo inexistente -> erro por repo; lote misto (1 ok + 1 inexistente) -> `movidos=1, erros=1`.
6. Repo ja no destino -> `ignorado`.
7. Pasta sem `.git` como "repo" -> erro; lote > 100 -> 400; lista vazia -> 400; nomes invalidos -> 400; nome duplicado no lote -> deduplicado.
8. Repo "em uso": abrir um handle/cwd no repo falso (processo filho com `cwd` dentro dele) e mover -> erro EBUSY/EPERM com mensagem "feche o editor/terminal", e a pasta continua na origem (nada meio movido). Se o SO permitir o rename mesmo assim, registrar como "nao reproduzivel" (nao falhar o teste).
9. Guardas: ctx com repo na fila / `pedidosPendentes` / `.git/index.lock` criado -> erro por repo; `analisesEmExecucao` simulado >0 -> 409 sem mover.
10. Sonda: roda e remove `.hub-sonda-*` (nenhuma sobra); com `FONTES_DIR` inexistente falha com mensagem clara.
11. `criarPasta`: cria subpasta (aparece na arvore com 0 repos, auditoria `pasta_criada`); recusa `..`, `a\b`, `a/b`, `CON`, `x:`, nome de 61 chars, nome existente, pai inexistente, pai na raiz.
12. Rotas HTTP: sem `x-admin-secret` -> 401 em `/indice/mover` e `/indice/pasta`.
13. NADA de indexacao: depois dos testes, `estado.fila` continua vazia, `indexacao-auto-pausada.json` (temporario) inalterado, nenhum `.db` criado.
Teste PowerShell descartavel: `hub-admin.ps1 -Acao mover` sem `-Repos`/`-Destino` imprime a mensagem de uso; o teste real do script contra uma instancia de teste so se couber (nao contra o Hub de producao, para nao mover repo real).
Limpeza: remover `app/api/tmp/teste-mover` e `%TEMP%\teste-mover-*` e informar.
Nao testavel sem a tela/servico real (o Evan testa): permissao real do LocalSystem (a sonda responde na 1a tentativa), UI no navegador, arquivo aberto pelo editor dele.

## 8. Riscos e decisoes assumidas
- Sem prova de que LocalSystem consegue renomear ate o 1o uso: mitigado pela sonda (falha limpa, sem efeito) e pela contingencia B.
- `tasklist` pode ser bloqueado pelo ambiente: se falhar, o Hub recusa (fail-safe) em vez de seguir.
- `kiro-cli` do proprio Evan (fora do Hub) tambem conta, pois a checagem e por nome de processo.
- Repo duplicado (mesmo nome em 2 pastas): `localizarRepo` escolhe o mais raso; o plano nao trata duplicados alem disso (aparecem em `-Acao estrutura`).
- Perda de `[I]`: aceita pelo Evan (reindexacao so no fim).
- Limite de 100 por pedido e trava de um pedido por vez (evita rename concorrente).
