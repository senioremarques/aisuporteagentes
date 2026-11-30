# Plano: Hub seguindo a estrutura de pastas do Evan (reorg-estrutura)

Hub = `Projetos\Produto Hub Especialistas IA` (abrevio `HUB`). Repos = `Projetos\Repositorios` (abrevio `REPOS`). Steering = `Workspace\.kiro\steering`.
Regras fixas: sem ações de SO, sem ler `.env`, sem reindexar, sem mover repo, sem análise real (custo de IA zero), não mexer na tarefa agendada, responder em português.

## 0. Levantamento (lido em 13/11/2026)

Estrutura em `REPOS` (1º nível = produto; pasta sem `.git` = estrutura; pasta com `.git` = repo):

| Produto | Repos soltos na raiz | Módulos (pastas) |
|---|---|---|
| Gestao de pessoas HCM X | 408 | Admissao digital (0), Analytics (1), ATS Jov Convo (1), Cadastros Gerais (0), Folha X (54), Gestao de departamento pessoal (0), Gestao de desempenho e carreira (0), Gestao de remuneracao (0), Gestao do Ponto (2) + subpasta `Marcacao do Ponto` (3º nível, 3 repos), Integrador SST, Moods Pesquisa e clima, Offboarding, Painel de gestao, Pesquisa Salarial, Pesquisas Organizacionais, Sara no Whats App, Waapi (todos 0) |
| Gestao de pessoas HCM XT | 16 | nenhum |
| Integrador HCM | 39 | nenhum |
| Plataforma Senior X | 242 | Authenticacao, Tecnologia, Usuario, Visoes Dinamicas (todos 0) |
| Wiipo | 0 | nenhum (vazio) |

Pastas a ignorar na descoberta (não são produto): `scripts`, qualquer nome começando com `.` (`.github`, `.idea`, `.vscode`), `node_modules`, `logs`. `.github` tem subpasta `agents` sem `.git`; sem a regra do ponto ela viraria "produto".
Arquivos soltos em `REPOS`: github-repos-cache.json, github-repos-equipes.json, repos-status.json, repos-clonados.csv, .ignore, taxonomia.json e manifest-movimentacao.csv (os dois últimos são restos do workflow abortado: NÃO usar, documentar como obsoletos, não apagar).

Pontos do código que assumem `REPOS\<grupo>\<repo>` (todos lidos):
- `HUB\app\api\src\indexacao.ts`: `GRUPOS_PRIORIDADE` (l.37, inclui 'Gestao de pessoas HCM Folha X', que não existe mais), `descobrirRepos` (l.133, só 2 níveis), `gerarCatalogoCompacto` (l.160), `enfileirar` (l.343, `join(raiz, atual.grupo, atual.repo)`), `verificacaoAutomatica` (l.371), `priorizarRepoPorCaminho` (l.393, `resto[0]`/`resto[1]`), `sugerirGrupo` (l.783, devolve grupos fixos), `statusRemoto`/`progressoDownloads`/`iniciarVigiaResultados` (l.809-880), `registrarPedidos` (l.907), `montarCatalogo` (l.944; `grupos` = GRUPOS_PRIORIDADE + discos), rotas `/indice/status|reindexar|solicitar|catalogo|pedidos|parar` (l.1015+; `solicitar` usa `join(raiz, l.grupo, l.repo)` e valida `grupo` contra `cat.grupos`).
- `services/repos-alvo.ts`: parser do catálogo (`^## (.+?) \(\d+\)`, l.58), `gruposCitados` por grupo ≤60 (l.144), `project()` = `raiz/grupo/nome` (l.151).
- `services/pistas-codigo.ts`: `gruposDisponiveis` lê nível 2 como "grupo" (l.111; no layout novo vira módulo OU repo), `repoDe` `slice(0,2)` (l.353), literal "588 repos" (l.391), comentário com grupos (l.37-40).
- `services/mapa-arquivos.ts`: `OcorrenciaRepo.repo = partes[0]/partes[1]`, descarta `partes.length < 3` (l.144-147); cache `data/lista-arquivos.txt` com caminhos antigos dos 58 repos movidos.
- `services/filtro-resposta.ts`: `Repositorios\/[^/]+\/(.+)` (l.71), `Repositorios\/[^/]+\/([^/]+)\/(.*)` (l.81), `limparAbsolutos` (l.111-117) tiram só 1 nível.
- `services/guardrails.ts` l.39 ("grupos: HCM X, HCM Folha X..."), l.55 ("588 repositorios"), l.112-114 ("grupo HCM Folha X"). Prompt NÃO pode crescer: só trocar texto por texto de tamanho igual ou menor.
- `adapters/kiro-cli-adapter.ts` l.700: chama `priorizarRepoPorCaminho` (assinatura mantida).
- Scripts em `REPOS\scripts`: `processar-pedidos-hub.ps1` (`$GruposValidos` só 1º nível l.54; clone em `<grupo>\<repo>` l.106; `atualizar` procura só `<grupo>\<nome>` l.115; status l.156-170 itera 2 níveis e grava `grupo`), `validar-e-clonar-repos.ps1` (destino = pasta `HCM X$` l.143; `$emDisco` 2 níveis l.151-155; chama `gerar-catalogo-disco.ps1` e `gerar-mapa-servicos.ps1` do Hub), `clonar-repos-github.ps1` (fixo nos 5 grupos antigos, uso manual: marcar como legado e não usar), `atualizar-repositorios*.ps1` (genéricos por .git, só revisar), `gerar-equipes-github.ps1` (não depende de pasta; sem mudança).
- Scripts em `HUB\scripts`: `gerar-catalogo-disco.ps1` (já faz BFS por .git, mas `grupo` = pasta PAI imediata), `gerar-mapa-servicos.ps1` (l.73-78: só 2 níveis; `produto` = 1º nível), `indexar-repositorios.ps1` (BFS genérico; só documentar que não deve ser usado agora), `hub-admin.ps1`.
- Front: `HUB\app\web\src\app\pages\indice\indice.ts` (único arquivo, template inline; `gruposCat`, `grupoDe`, `escolherGrupo`, `st.atual.grupo`, coluna Grupo, "agrupar por equipe") e `core\hub-api.service.ts` (l.273-292: `indiceReindexar`, `indiceSolicitar`, `indiceCatalogo`).
- Sem framework de testes no `app/api` (scripts: `dev`, `build`=`tsc -p tsconfig.json`, `start`, `lint`). Testes sem IA = scripts `tsx` descartáveis em `HUB\app\api\tmp\`, rodados com `npx tsx`.

Decisão: NÃO decompor em FEATs. As mudanças dependem todas de um módulo único (`estrutura-repos.ts`) e de um contrato de campos novo; separar em passos paralelos geraria retrabalho. O loop `build-loop` existente (`review.json` com `verdict=APPROVED`) fica como está.

## 1. Decisões de projeto

1. **Ponto único de descoberta**: `HUB\app\api\src\services\estrutura-repos.ts`, sem dependência de `indexacao.ts` (evita import circular). Todo o resto importa dele. Nenhuma lista fixa de grupos/módulos no código.
2. **Definições**: repo = pasta com `.git` (não desce dentro dele). Pasta de estrutura = pasta sem `.git`, nome não começa com `.`, não é `scripts`/`node_modules`/`logs`. Produto = 1º nível. Módulo = caminho entre o produto e o repo (0 a N níveis; Evan já tem 3º nível). `rel` = caminho relativo a `REPOS` com `/` (ex. `Gestao de pessoas HCM X/Folha X/snr-hcm-payroll-backend`).
3. **`nomeProjeto` continua derivado do caminho REAL** (`indexacao.ts:101`); mover a função para `estrutura-repos.ts` e reexportar em `indexacao.ts` (mesma fórmula; `repos-alvo.ts` também usa). Consequência aceita: os 58 repos movidos ficam com `.db` órfão; `indiceExistente(caminhoReal)` dá `null` => o catálogo não marca `[I]` (requisito já satisfeito pela fórmula; só testar).
4. **Destino do clone**: o Hub só aceita pasta que EXISTE na árvore devolvida por `/indice/estrutura` (seletor mostra todas). O script da conta do Evan valida de novo (defesa em profundidade) e cria a pasta apenas se faltar e se ficar dentro de `REPOS`.
5. **Pausa da indexação automática**: arquivo `HUB\app\api\data\indexacao-auto-pausada.json` `{motivo, desde}`, existe = pausado. Lido a cada tick (sem cache longo, `existsSync`). Não depende de `.env`, sobrevive a restart.
6. **Compatibilidade de campos**: manter `grupo` (= produto, 1º nível) em `ItemFila`, `Resultado`, linhas do catálogo, `repos-status.json` e pedidos, para a UI antiga e para o script não quebrarem; adicionar `pasta`, `caminhoRel`, `modulo`.

## 2. Módulo compartilhado `services/estrutura-repos.ts` (item 1, tudo depende dele)

Exporta (síncrono, cache em memória com TTL 20 s e `invalidarEstrutura()`; varredura só lista diretórios e testa `.git`, ~800 `existsSync`, sem ler repos):
- `raizRepositorios(): string` (`join(KIRO_CWD || default, 'Repositorios')`; respeitar `FONTES_DIR` como em `pistas-codigo.ts`).
- `nomeProjeto(caminho)`.
- `interface RepoDescoberto { repo; caminho (abs); rel; pasta (rel da pasta que contém o repo, '' impossível: no mínimo o produto); produto; modulo (string|null, segmentos 2..n-1 juntos com ' > '); niveis: string[] }`.
- `descobrirRepos(): RepoDescoberto[]` (ordenado: produtos por prioridade suave via palavras-chave `hcm x`, `plataforma`, `xt`, `integrador`, depois os demais; dentro, por `rel`). Profundidade máxima de varredura 6; pula symlink/junction.
- `localizarRepo(nome): RepoDescoberto | null` (case-insensitive, qualquer profundidade; em nome duplicado devolve o mais raso e registra em `duplicados()`).
- `repoDoCaminho(caminhoAbsOuRelativo): RepoDescoberto | null` (maior prefixo que é repo; aceita `\` e `/`; usado em priorizar, pistas, mapa, filtro).
- `arvoreEstrutura(): { raiz; geradoEm; totalRepos; arvore: PastaNo[]; pastas: PastaPlana[]; duplicados }` onde `PastaNo = { rel; nome; nivel; repos; reposTotal; filhos: PastaNo[] }` e `PastaPlana = { rel; nome; nivel; repos; reposTotal; rotulo }` (rotulo = `Produto / Modulo / Sub`; lista achatada em ordem de árvore, inclui produto vazio como Wiipo e módulos vazios).
- `validarPastaDestino(rel): { ok:true; rel; abs } | { ok:false; erro }`: rejeita vazio, `..`, `.`, caminho absoluto, `:`, `\` (a API usa só `/`), segmento começando com `.`, `scripts`, caracteres fora de `[\p{L}\p{N} ._()-]`, pasta inexistente na árvore, pasta que está dentro de um repo.
- `sugerirPastaPadrao(nome, equipes, mapaEquipePasta)`: devolve a RAIZ DO PRODUTO (1º nível) da equipe mais específica (lógica atual de `sugerirGrupo`, linhas 783-803, mas só com produtos existentes). Regra por nome sem hard-code de grupo: casar palavras do nome do repo com nomes de pastas existentes (`folha|payroll` → pasta cujo nome normalizado contém `folha`, se existir; `integra|legacy|g5` → produto contendo `integrador`; `-xt-` → produto terminado em `XT`; `platform|plataforma|seniorflow|bpm` → produto contendo `plataforma`); fallback = produto com mais repos.
- `assinaturaEstrutura(): string` (hash curto de todos os `rel` de repos; usado pelo mapa de arquivos).

## 3. Mudanças arquivo a arquivo (back)

Ordem de implementação = ordem numérica (cada item deixa `npm run build` verde).

**3.1 `services/estrutura-repos.ts`** (novo, seção 2). Verificar: `npm run build` em `HUB\app\api` + teste tsx (seção 7, T1).

**3.2 `indexacao.ts`**
- Remover `GRUPOS_PRIORIDADE`, `raizRepositorios`, `nomeProjeto` locais; importar de `estrutura-repos` e `export { nomeProjeto }` (outros módulos importam daqui).
- `ItemFila` ganha `pasta`, `rel`; `descobrirRepos()` vira wrapper que mapeia `RepoDescoberto` -> `ItemFila` (`grupo` = produto). `estado.atual` ganha `caminho`; `enfileirar` l.343 usa `estado.atual.caminho` (corrige o `join(grupo, repo)` que quebra com módulo).
- `gerarCatalogoCompacto`: seções por PASTA: `## <pasta rel> (<n repos diretos>)` e a linha de repos como hoje (`nome[I]`). Troca a linha "CAMINHO de um repo" por `<base>/Repositorios/<pasta do título>/<repo>` (mesmo tamanho). `[I]` só se `indiceExistente(caminho real)`. Cabeçalho mostra produtos/pastas contados.
- Pausa: `indexacaoAutoPausada(): {pausada; motivo?; desde?}` (lê o JSON; JSON inválido = pausada, fail-safe), `definirIndexacaoAuto(pausar, motivo)` (grava/remove o arquivo, evento `indexacao_auto_pausada|retomada` no log, `salvarEstado`). Guardas no início de: `verificacaoAutomatica` (grava `ultimaVerificacaoResumo` = "Pausada pelo Evan: <motivo>", não enfileira), corpo do `setInterval` de `iniciarVigiaResultados` (marca os resultados como vistos para não reenfileirar tudo ao retomar? NÃO: não marcar; ao retomar, só o que chegar depois; documentar) e `priorizarRepoPorCaminho` (também enfileira sozinho a partir do uso do agente). `/indice/reindexar` e `reindexar` de `/indice/solicitar` continuam funcionando, com campo `aviso` na resposta quando pausada (e 'moderate' inalterado).
- `priorizarRepoPorCaminho`: `repoDoCaminho(caminhoQualquer)` em vez de `resto[0]/resto[1]`.
- `sugerirGrupo` -> `sugerirPastaPadrao` (3.1); `gruposPorEquipe` passa a contar produto do clone.
- `statusRemoto`, `progressoDownloads`, `iniciarVigiaResultados`: comparar por nome de repo (chave já é nome), sem path; `iniciarVigiaResultados` usa `localizarRepo`. Em `ResultadoHub`/`PedidoHub` adicionar `pasta?`, `caminhoRel?`.
- `montarCatalogo`: linha ganha `produto`, `modulo`, `pasta`, `caminhoRel`, `pastaSugerida` (mantém `grupo`, `grupoSugerido` = produto/raiz sugerida). Retorna também `grupos` (produtos existentes na ordem da árvore) e `pastas` (lista achatada de `PastaPlana`). `desatualizado`/`indexadoEm` usam o caminho real.
- Rotas:
  - `POST /indice/solicitar`: item `{acao, repo, pasta?, grupo?}`. `clonar`: `pasta` (rel) ou `grupo` (legado) ou `pastaSugerida`; passa por `validarPastaDestino`; se `localizarRepo(repo)` já existir, recusa "já clonado em <caminhoRel>". `atualizar`/`reindexar` usam `localizarRepo` (qualquer profundidade). `registrarPedidos` grava `pasta` (rel com `/`) e `grupo` (= 1º segmento).
  - `GET /indice/estrutura` (NOVO) e `POST /indice/auto` (NOVO) e `GET /indice/status` com `indexacaoAuto` (ver seção 4).
  - `reindexar` com `grupos`: casa por produto OU qualquer segmento/prefixo de `pasta` (case-insensitive).
- Verificar: `npm run build`; teste T2 (rotas via tsx importando o router com `segredoConfere` falso/real não, ver seção 7).

**3.3 `services/repos-alvo.ts`**: `Repo.grupo` -> `pasta` (rel, vem do título `## ...` do catálogo; a regex atual já aceita `/` e espaços). `project()` = `nomeProjeto(base/Repositorios/<pasta>/<nome>)` importando de `estrutura-repos`. `gruposCitados` -> `pastasCitadas`: para cada pasta com repos diretos, casar pelo último segmento normalizado (≥6 chars, já existente) e `qtd <= 60`; texto "Grupo citado" mostra `pasta` e o prefixo do project. Produto = 1º segmento da pasta onde `produto` for usado em ranking. Não aumentar o bloco injetado.

**3.4 `services/pistas-codigo.ts`**: `gruposDisponiveis` passa a usar `arvoreEstrutura().pastas` (nome = último segmento, caminho abs) + nomes de produto; assim "Folha X", "Marcacao do Ponto" e "Integrador HCM" casam como pasta de escopo, e o `rg` roda sobre a pasta (qualquer profundidade). `repoDe` = `repoDoCaminho(relative(raiz, arq))?.rel ?? 2 primeiros segmentos`. Literal "588 repos" -> `${totalRepos} repos` (número vivo). Atualizar comentário l.37-40. Argumentos do `spawn` do rg continuam em array (espaços ok).

**3.5 `services/mapa-arquivos.ts`**: `reposPorTermo` usa `repoDoCaminho(caminho)`; entradas cujo repo não existe mais no disco são descartadas; chave `repo` = `rel` do repo. Cache: gravar `data/lista-arquivos.sig` (`assinaturaEstrutura()`); no `iniciarMapaArquivos` e a cada 3 h, se a assinatura mudou, regenerar em segundo plano (já é `rg --files`, ~25 s, sem custo de IA); enquanto isso servir o cache antigo (filtrado pelo item acima). Verificar `REPOS\.ignore`: padrões atuais são só de pasta/extensão, sem âncora de grupo (lido; sem mudança).

**3.6 `services/etapa2-investigador.ts`, `services/sugestao-repos.ts`, `services/lacuna-codigo.ts`**: auditar por grep (`grupo`, `Repositorios`, `slice`); esperado: sem mudança (usam nomes de repo, e `catalogoParaLacunas` vem de `descobrirRepos`). Corrigir só se aparecer caminho de 1 nível. `etapa2` lê `catalogo-compacto.md` pelo parser do `repos-alvo` (coberto em 3.3).

**3.7 `services/filtro-resposta.ts`**: nova `reduzirAoRepo(caminhoPlano)`: após `Repositorios/`, consome segmentos até achar o primeiro que é repo (`repoDoCaminho`, fallback regex `snr-[\w.-]+`, fallback 1 nível como hoje) e devolve `repo/resto`. Usar em `cortarAteRepo` (l.70), `referenciaDoDestino` (l.80; regexes passam a aceitar N níveis) e trocar os 3 `replace` de `limparAbsolutos` com `Repositorios[\\/][^\\/...]+[\\/]` por `replace(regex, (m) => ...)` que remove todos os segmentos de estrutura. Cobrir espaços nos nomes de pasta (`Gestao de pessoas HCM X`). `REPO_NAO_ENCONTRADO`, `LACUNA_CODIGO`, acentos e `Cliente 'NOME /codigo/'` intactos. Fica em try/catch como hoje.

**3.8 `services/guardrails.ts`**: l.39 troca por "Repositorios/<produto>/[<modulo>/]<repo> (estrutura varia: use o titulo '## pasta' do catalogo)"; l.55 "588" -> sem número; l.112-114 remove "grupo HCM Folha X" -> "pasta Folha X". Tamanho do texto final <= atual. Conferir `prompt-investigador-logs.ts` (só cita "Folha X" como módulo do produto, sem mudança).

**3.9 `kiro-cli-adapter.ts`**: sem mudança (usa a assinatura de `priorizarRepoPorCaminho`). `monitor.ts`/`admin-visao.ts`: grep de `grupo`; esperado nenhuma.

**3.10 Obsoletos**: grep de `taxonomia.json|manifest-movimentacao` em `HUB` e `REPOS\scripts` deve dar 0 uso em código; documentar no steering (não apagar).

## 4. Contratos novos

`GET /api/indice/estrutura` (header `x-admin-secret`):
```json
{ "raiz": "Repositorios", "geradoEm": "ISO", "totalRepos": 600,
  "arvore": [ { "rel": "Gestao de pessoas HCM X", "nome": "Gestao de pessoas HCM X", "nivel": 1, "repos": 408, "reposTotal": 470,
                "filhos": [ { "rel": "Gestao de pessoas HCM X/Folha X", "nome": "Folha X", "nivel": 2, "repos": 54, "reposTotal": 54, "filhos": [] } ] } ],
  "pastas": [ { "rel": "Wiipo", "nome": "Wiipo", "nivel": 1, "repos": 0, "reposTotal": 0, "rotulo": "Wiipo" } ],
  "duplicados": [ { "repo": "x", "caminhos": ["a/x", "b/x"] } ] }
```
`POST /api/indice/auto` body `{ "pausar": true, "motivo": "texto opcional <=200" }` -> `{ ok, pausada, motivo, desde }`; `pausar:false` remove o arquivo (retoma no próximo tick de 15 min, sem enfileirar na hora). 401 sem segredo, 400 se `pausar` não for boolean.
`GET /api/indice/status` ganha `indexacaoAuto: { pausada, motivo, desde }`. `POST /indice/solicitar`/`reindexar` ganham `aviso` quando pausada.
Linha de `GET /api/indice/catalogo`: acrescenta `produto`, `modulo`, `pasta`, `caminhoRel`, `pastaSugerida`; resposta acrescenta `pastas`.
Pedido em `pedidos-hub.jsonl`: `{id, acao, repo, pasta, grupo, solicitadoEm}`; resultado: `{..., pasta, caminhoRel}` (script grava).
Arquivo de pausa: criar AGORA em `HUB\app\api\data\indexacao-auto-pausada.json` com `{"motivo":"Reorganizacao de pastas em andamento - reindexar no final (Evan, 13/11/2026)","desde":"<ISO atual>"}`, UTF-8 sem BOM. Como o serviço ainda roda o código antigo até o deploy, este arquivo só passa a valer depois do build + restart (passo `deploy`); registrar isso no relatório.

## 5. Front (`HUB\app\web\src\app`)

**5.1 `core/hub-api.service.ts`**: `indiceEstrutura(segredo)`, `indiceAutoAlternar(segredo, pausar, motivo?)`; tipar `indiceSolicitar` itens com `pasta?`; `indiceCatalogo` retorna também `pastas`.
**5.2 `pages/indice/indice.ts`** (template inline + classe):
- Carregar `pastas` do catálogo/estrutura; trocar o `<select>` de `gruposCat` por seletor com TODAS as pastas (`rotulo` com recuo + contagem `(n)`), valor = `rel`; padrão = `pastaSugerida` (raiz do produto sugerido). `grupoDe/escolherGrupo` -> `pastaDe/escolherPasta`; `itens` do `solicitar` mandam `pasta`. Mesmo seletor nas sugestões "Você quis dizer" (localizar o trecho que chama `indiceSolicitar` com `acao:'clonar'` para sugestões e aplicar o mesmo componente/método).
- Coluna "Pasta": mostra `caminhoRel` do repo (título = caminho completo) em vez de `r.grupo`; tabela de "últimos" mostra `u.pasta ?? u.grupo`; "Agora:" usa `st.atual.pasta ?? st.atual.grupo`.
- Novo modo "Agrupar por: Equipe | Pasta (Produto > Módulo)" reaproveitando `<details class="grupo">`; agrupamento por `pasta` real; filtro aproximado por pasta (mesmo padrão do filtro de equipe). Visões "Clonados/Indexados..." continuam.
- Botão "Indexação automática: pausada/ativa" no cartão de status (motivo e desde visíveis; confirmação antes de mudar; chama `indiceAutoAlternar`). "Reindexar agora": se pausada, texto de confirmação avisa que a reindexação manual segue valendo e que o índice antigo dos repos movidos fica órfão.
- Sem botão "Mover para pasta" (não pedido).
Verificar: `ng build` em `HUB\app\web` (sem erro de template/tipo).

## 6. Scripts, catálogos, steering

**6.1 `REPOS\scripts\processar-pedidos-hub.ps1`**: substituir `$GruposValidos` por função `Get-Repos` (BFS por `.git`, ignora `scripts`/`.*`/`node_modules`, devolve Name, FullName, Rel, Pasta, Produto, Modulo; índice por nome em minúsculas). Funções `Resolve-Pasta($pedido)`: usa `pasta` (ou `grupo` legado), rejeita vazio, `..`, caminho absoluto/drive, segmento começando com `.`, e exige `GetFullPath(Join-Path $RepoRoot ...)` começando com `$RepoRoot + '\'`; cria a pasta com `New-Item -ItemType Directory -Force` só se faltar (e em `-DryRun` apenas loga); recusa pasta dentro de repo. `clonar`: se o nome já existe em qualquer profundidade => resultado `ok` "já estava clonado em <caminhoRel>" (sem duplicar); senão `git clone --quiet $ssh $destino` com argumentos separados (espaços ok). `atualizar`: `git -C <caminho real> pull --ff-only`. Conferência com o GitHub (l.156-170): iterar `Get-Repos` e gravar em `repos-status.json` `grupo` (= produto), `pasta`, `modulo`, `caminhoRel`. Resultado grava `pasta`/`caminhoRel`. Manter mutex, limite `-MinutosMaximo`, UTF-8.
**6.2 `REPOS\scripts\validar-e-clonar-repos.ps1`**: destino padrão deixa de ser "pasta `HCM X$`": usar parâmetro `-Destino` ou raiz do produto cujo nome casa `HCM X$` encontrada dinamicamente (mantém o comportamento atual e falha com mensagem clara se mudar); `$emDisco` (l.151-155) via mesma `Get-Repos` (dot-source de pequeno arquivo `scripts\lib-estrutura.ps1`, novo, compartilhado por 6.1 e 6.2; também usado por 6.4). Não alterar os guardrails (só clone, sem pull/delete).
**6.3 `REPOS\scripts\clonar-repos-github.ps1`**: acrescentar aviso no cabeçalho "LEGADO: 5 grupos antigos; use o Hub" e `exit` se `-Forcar` não for passado? NÃO mudar comportamento; só aviso no help (uso manual, fora do escopo).
**6.4 `HUB\scripts\gerar-catalogo-disco.ps1`**: `$grupo` = pasta rel relativa a `$raiz` (ex. `Gestao de pessoas HCM X/Folha X`), seção `## <rel>` e `prefixo do project` calculado do caminho real; sem número fixo de grupos. **`HUB\scripts\gerar-mapa-servicos.ps1`** (l.73-78): troca o laço de 2 níveis por BFS; `produto` = 1º nível, adiciona `pasta` na linha do mapa se o formato permitir sem quebrar o parser de `etapa2-investigador.ts` (verificar o parser antes; se quebrar, manter formato e só corrigir o caminho). `hub-admin.ps1` na seção 6.5.
**6.5 `HUB\scripts\hub-admin.ps1`**: `ValidateSet` ganha `estrutura`, `pausar-indexacao`, `retomar-indexacao`; parâmetro opcional `-Motivo`. `estrutura` (GET `/indice/estrutura`, só leitura): imprime a árvore recuada com `reposTotal`/`repos` por pasta e avisa duplicados. `pausar-indexacao`/`retomar-indexacao`: POST `/indice/auto`. `status` mostra a linha "INDEXACAO AUTOMATICA: pausada desde ... (motivo)". Segredo lido por dentro (como hoje).
**6.6 Agentes `.md`**: `catalogo-compacto.md` e `catalogo-projetos.md` são GERADOS (Hub e script 6.4): regenerar depois do build com a rotina existente (`gerarCatalogoCompacto` roda ao subir o serviço; `catalogo-projetos.md` pelo script, que não indexa). `mapa-servicos.md` regenerar pelo script 6.4 (sem IA). `escopo-produtos.md` (seções "Gestao de Desempenho" e "Gestao de Remuneracao", curadas): NÃO reescrever; só atualizar menções de caminho/grupo se existirem (grep `Folha X|grupo`), preservando o resto.
**6.7 Pastas de módulo a criar** (vazias, só `New-Item -ItemType Directory`, só se não existirem em nenhum nível, comparação sem acento/maiúscula/espaço; dentro de `Gestao de pessoas HCM X`, exceto as de Plataforma):

| Criar | Onde | Justificativa |
|---|---|---|
| ATS Senior | Gestao de pessoas HCM X | portal HCM X; só existe 'ATS Jov Convo' (outro produto) |
| Social | Gestao de pessoas HCM X | portal HCM X; ausente |
| Insights | Gestao de pessoas HCM X | portal, bloco Recursos; ausente |
| Censo de Diversidade e Inclusao | Gestao de pessoas HCM X | portal, bloco Recursos; ausente |
| Customizacao | Plataforma Senior X | Tecnologia Senior X; ausente |
| License Server | Plataforma Senior X | idem |
| LGPD | Plataforma Senior X | idem |
| Integracoes | Plataforma Senior X | idem |
| Administracao | Plataforma Senior X | idem |
| Configuracao | Plataforma Senior X | idem |

NÃO criar (equivalente já existe, ou é tópico de documentação e não módulo de código): Admissao Digital (= 'Admissao digital'), Folha X, Gestao de Departamento Pessoal, Gestao de Desempenho e Carreira, ATS Job Convo (= 'ATS Jov Convo'), Gestao de Remuneracao, Integrador SST, Marcacao de Ponto (= subpasta 'Marcacao do Ponto'), Gestao do Ponto X (= 'Gestao do Ponto'), Moods (= 'Moods Pesquisa e clima'), Painel de Gestao, Sara no WhatsApp (= 'Sara no Whats App'), Waapi, Pesquisa Salarial, Offboarding, Pesquisas Organizacionais, Analytics, Visoes Dinamicas (já em Plataforma), Cadastros gerais, senior X Platform (= produto 'Plataforma Senior X'), Integrador HCM (= produto 1º nível), Autenticacao/Usuario/Tecnologia (já existem). Também NÃO criadas por serem tópicos de implantação/documentação, listadas no relatório para o Evan decidir: Abrangencias, Configuracoes por Tenant, Dominios alternativos, Implantacao dos modulos, Importacao e exportacao de arquivos, Integracoes HCM X, Papeis e permissoes, Integrador X, Conceito e Arquitetura, Status dos Servicos Cloud, Instalacao, Definicoes, Criacao de Tenants pela SARA, Tech Touch.
Possíveis erros de digitação das pastas do Evan (só LISTAR no relatório, não renomear): 'ATS Jov Convo' (Job Convo), 'Authenticacao' (Autenticacao), 'Sara no Whats App' (WhatsApp), 'Admissao digital' e demais com minúscula inicial no 2º termo (padrão misto), 'Gestao do Ponto' (portal: Gestao do Ponto X). Observação: `Tecnologia` já existe como módulo em Plataforma e as novas categorias ficam no mesmo nível (decisão do pedido; se o Evan preferir dentro de `Tecnologia`, é só mover pastas vazias).
**6.8 Steering**: `arquitetura-repositorios.md`: acrescentar seção datada 13/11/2026 (estrutura do Evan, descoberta por `.git` em qualquer profundidade, módulo = pasta, produto = 1º nível, pausa e reindex pendentes, 'Folha X' agora é módulo de HCM X; não reescrever histórico). `repositorios-remuneracao.md`: nota curta com caminho de remuneração (repos seguem em `Gestao de pessoas HCM X` até o Evan mover para `Gestao de remuneracao`; usar `localizarRepo`/`github-repos-cache.json`, nunca assumir 2 níveis). `hub-kiro-cli-e-logs.md`: **seção 40** ao final (estrutura do Evan, `estrutura-repos.ts`, rotas ajustadas, arquivos de contrato, pausa, scripts, obsoletos `taxonomia.json`/`manifest-movimentacao.csv`, passo final: retomar -> purgar `.db` órfãos SÓ pelo Hub (pasta protegida do serviço) -> `parar` fila -> reindex completo -> regenerar catálogos). Em `transparencia-acoes.md` seção 8 (leituras/buscas automáticas) o Evan já pediu a regra de BUSCA; ela já consta (BUSCA automática, sem alteração); conferir se o texto cobre "busca que não altera nada" e, se faltar algo, ajustar só essa frase (pedido 4 do Evan).

## 7. Testes sem IA (nenhum chama kiro-cli, nem gasta crédito, nem reindexa)

Scripts descartáveis em `HUB\app\api\tmp\teste-estrutura\` (apagar ao final, informar), rodados com `npx tsx` a partir de `HUB\app\api`; usar `FONTES_DIR`/`KIRO_CWD` apontando para uma ÁRVORE FALSA em `%TEMP%` (com espaços nos nomes, repos com `.git` vazio em 2 e 3 níveis, pasta `.github`, `scripts`, repo duplicado) e depois a árvore real (somente leitura).
- **T1 estrutura**: na árvore falsa, `descobrirRepos` acha repos em 2 e 3 níveis; ignora `.github`/`scripts`; `localizarRepo`, `repoDoCaminho` (caminho com `\` e `/`), `validarPastaDestino` (aceita pasta existente; rejeita `..`, `C:\x`, `/abs`, `a\b`, inexistente, dentro de repo, `.git`). Na árvore real: totais batem com o levantamento (408/16/39/242 soltos, Folha X 54, Marcacao do Ponto 3, Wiipo 0); imprime contagem total e confere `soma = descobrirRepos().length`.
- **T2 catálogo/rotas**: monta `Express` com `criarRotasIndexacao()` e `ADMIN_SECRET` de teste definido só no processo do teste (nunca ler `.env`): `GET /indice/estrutura` 200 com árvore; sem segredo 401; `POST /indice/auto` pausar/retomar cria/remove arquivo (usar `data` temporário via `process.chdir` ou variável de caminho exposta para teste); `verificacaoAutomatica()` com arquivo existente não enfileira e com arquivo ausente enfileira (usar `CBM_BIN` falso e `estado.rodando` não iniciado: testar só a contagem da fila, sem rodar `processarFila`; atenção: `enfileirar` liga a fila, então no teste setar `CBM_BIN` para caminho inexistente e `estado` limpo ou stubar `processarFila`). `POST /indice/solicitar` clonar com `pasta` inválida => `recusados`; com pasta válida => linha em `pedidos-hub.jsonl` da árvore falsa (sem chamar `schtasks`: o teste define uma flag/env `HUB_NAO_ACIONAR_TAREFA=1` lida em `acionarTarefaAgora`; adicionar essa guarda de 1 linha na implementação).
- **T3 catálogo compacto**: gerar para a árvore falsa e conferir títulos `## pasta (n)`, ausência de `[I]` quando `.db` com nome novo não existe e presença quando existir; `repos-alvo` parseia o arquivo e `project=` bate com `nomeProjeto` do caminho real.
- **T4 filtro**: casos com `C:\Users\Evan.Marques\...\Repositorios\Gestao de pessoas HCM X\Folha X\snr-x\src\A.java:47`, links `vscode://file/...` e `[...](...)` em 1, 2 e 3 níveis -> `snr-x/src/A.java (linha 47)`; REPO_NAO_ENCONTRADO e acentos preservados; entrada sem caminho inalterada.
- **T5 pistas/mapa**: `mapa-arquivos` com lista pequena (arquivo de cache falso) mapeia termo -> repo de 3º nível; `assinaturaEstrutura` muda quando um repo muda de pasta; `pistas-codigo` escolhe escopo "Folha X" a partir do texto, com o `rg` do `RG_BIN` do ambiente de teste (se ausente, pular e reportar).
- **T6 PowerShell com -DryRun** (conta do Evan, sem clonar): criar pedidos de teste em `scripts\logs\pedidos-hub.jsonl` NÃO; em vez disso rodar `processar-pedidos-hub.ps1 -DryRun` e `validar-e-clonar-repos.ps1 -Nome <repo-existente> -DryRun`. Testar as funções de `lib-estrutura.ps1` isoladamente (dot-source) na árvore falsa: `Get-Repos`, `Resolve-Pasta` com `..`, caminho absoluto, pasta com espaços e 3 níveis. Conferir que `Get-Repos` na árvore real devolve a mesma contagem do T1.
- **T7 hub-admin** (pós-deploy, só leitura exceto pausa): `-Acao estrutura`; `-Acao pausar-indexacao` e `-Acao status` mostram "pausada"; `-Acao retomar-indexacao` NÃO executar no ambiente real (deixa o arquivo existindo). Se o deploy ainda não aconteceu, testar contra o router local do T2.
- **Build**: `npm run build` (`HUB\app\api`), `npm run lint` se estiver verde na base, `ng build` (`HUB\app\web`). Nada de `teste-analise`.
- **Criação das pastas (6.7)**: após criar, listar com `-Acao estrutura`/`Get-ChildItem` e confirmar 10 novas pastas, 0 renomeadas, 0 repos movidos (contagens do levantamento iguais).

## 8. Ordem de execução e critérios de aceite

1. Criar `estrutura-repos.ts` + T1. 2. `indexacao.ts` (3.2) + T2/T3. 3. `repos-alvo`, `pistas-codigo`, `mapa-arquivos`, `filtro-resposta`, `guardrails` + T3/T4/T5. 4. Front + `ng build`. 5. `lib-estrutura.ps1`, scripts da conta do Evan, scripts do Hub, `hub-admin` + T6. 6. Criar as 10 pastas e o arquivo de pausa. 7. Regerar `mapa-servicos.md`/`catalogo-projetos.md` (scripts sem IA e sem indexar) e conferir `[I]`. 8. Steering (6.8, seção 40) e relatório. O deploy (build + parar fila + restart + validar `/api/health`) é do passo `deploy`, com anúncio prévio, e só depois confere `indexacaoAuto.pausada=true` pelo `hub-admin -Acao status`.
Aceite: nenhum código com lista fixa de produto/módulo (grep de `Folha X`, `HCM XT` fora de comentários/prompts de exemplo = 0 em `src`), nenhum `slice(0,2)`/`[^/]+/` de 1 nível, build verde, T1-T6 verdes, nenhum repo movido, nenhum reindex, arquivo de pausa criado, seção 40 escrita, relatório em português com: pastas criadas (10), possíveis erros de digitação, itens não criados, obsoletos, e o passo final pendente (retomar, purgar órfãos pelo Hub, reindexar tudo).
