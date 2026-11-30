# Design técnico — Reorganização física de Repositorios (Fases 1 e 2 + roteiro das Fases 3–4)

Data: 13/11/2026. Entrada: `brief.md`, `plan.md` (Fase 0) e `fase0.json` (**gate = OK**, então o design segue completo).
**Revisão 3** (14/11/2026): incorpora o `design-review.json` da revisão 2 (0 HIGH, 6 MEDIUM, 6 NIT, achados numerados 1–12). Respostas a cada achado em §14 (a tabela da revisão 2 foi mantida como §14.2). A numeração "#" da §14.2 refere-se à revisão anterior.
Nada foi executado nem alterado nesta etapa, só este arquivo foi escrito.

Raízes usadas abaixo:
- `HUB` = `c:/Users/Evan.Marques/Desktop/Workspace/Projetos/Produto Hub Especialistas IA`
- `REPOS` = `c:/Users/Evan.Marques/Desktop/Workspace/Projetos/Repositorios`
- `ART` = `HUB/.agents/tasks/reorg-repos`

---

## 0. Visão geral e decisões-chave

Hoje o Hub assume **exatamente 2 níveis** (`Repositorios/<grupo>/<repo>`) em código TypeScript, scripts PowerShell, prompts e UI. O alvo é `Repositorios/<Produto>/<Modulo>/<repo>` (3 níveis). A solução tem 5 pilares:

1. **Fonte única em código: `app/api/src/services/taxonomia.ts`.** Separa duas verdades que hoje estão misturadas:
   - **ONDE O CLONE ESTÁ AGORA** = verdade do **disco** (varredura que funciona nos DOIS layouts: 2 níveis e 3 níveis).
   - **ONDE ELE DEVE FICAR** = verdade do **`taxonomia.json`** (somente leitura para o Hub).
   Consequência importante: o código novo funciona antes, durante (com lock) e depois da movimentação, e também após um rollback. Não há "big bang" de código.
2. **Espelho em PowerShell: `REPOS/scripts/lib-taxonomia.ps1`** (dot-sourced pelos scripts) com as mesmas funções (lock, varredura, destino). Um teste compara TS x PS nos 757 clones.
3. **Lock `REPOS/scripts/mover.lock`** respeitado por scripts E pelo próprio Hub (loops em segundo plano, rotas de escrita, mapa de arquivos).
4. **Movimentação por rename** (`Move-Item` no mesmo volume = rename de diretório, O(1), sem copiar nem apagar) em lotes de 50, com verificação por lote e script de reversão gerado ANTES de mover.
5. **Índice novo + purga de órfãos pelo Hub**, em quarentena reversível (não apaga na hora).

### Ordem dos passos da Fase 2 difere do brief (decisão deliberada)
O brief faz "criar lock → mover → restart do HubAPI". Verifiquei no código que isso é inseguro: o HubAPI **em execução com o código antigo não conhece o lock**. `verificacaoAutomatica` (a cada 15 min, `indexacao.ts` l.371) chama `enfileirar`, que **religa a fila sozinha** mesmo depois de `parar-fila` (`enfileirar`: `if (!estado.rodando && estado.fila.length) … processarFila()`), e `iniciarVigiaResultados` (60 s) também enfileira. Indexar durante a movimentação gera `.db` para caminhos que somem. Portanto, a ordem correta é: **build → teste de integração (§9) → criar lock → parar-fila → Restart-Service HubAPI (já com código lock-aware) → snapshot (já com lock) → mover → verificar → liberar lock → `pos-movimentacao`**. O snapshot vem **depois** do lock para que nenhum `pull` da tarefa agendada altere HEADs entre o snapshot e a verificação (achado 1 da revisão). O restart "final" do brief deixa de ser necessário (substituído por um endpoint de pós-movimentação, §7.2 passo 10), o que evita perder a fila recém-iniciada.

### Stack (travada com a aprovação)
TypeScript ESM (imports com sufixo `.js`, `node:` prefix) em `app/api`, compilado com `npx tsc -p tsconfig.json`; Angular standalone em `app/web` (`npm run build`); PowerShell 5.1 (UTF-8 sem BOM ao gravar). **Sem novas dependências** (npm/pip). Sem IA em nenhum passo.

### Suposições verificadas no código (e o que NÃO pôde ser verificado)
Verificado lendo o código:
- `nomeProjeto` (indexacao.ts l.101) é `caminho.replace(/:/g,'').replace(/[\\/ ]+/g,'-').replace(/-+$/,'')`; `repos-alvo.ts:project()` duplica com `[/\\ ]`→`-` (sem colapsar); equivalentes para caminhos sem espaço (todos os novos).
- `descobrirRepos()` (l.133) varre 1 nível de grupo; `enfileirar` l.344 monta `join(raiz, estado.atual.grupo, estado.atual.repo)` (quebra em 3 níveis); `priorizarRepoPorCaminho` (l.393) usa `resto[0], resto[1]`; `/indice/solicitar` valida `grupo` contra `cat.grupos` e `reindexar` usa `join(raiz, l.grupo, l.repo)` (l.~1136).
- `pistas-codigo.ts:gruposDisponiveis` lê 2 níveis e devolve o **nível 2 (os repos)** como "grupos"; `join(raiz, r)` em `pastas = escolhidos.map(...)` e `repoDe()` com `.slice(0, 2)`; o texto do prompt tem o literal "todos os 588 repos".
- `mapa-arquivos.ts:reposPorTermo` usa `partes[0]/partes[1]` e exige `partes.length >= 3`.
- `filtro-resposta.ts` tem 4 regexes de 1 nível (`Repositorios/[^/]+/...`), linhas 71, 81, 111, 115, 117.
- `processar-pedidos-hub.ps1`: `$GruposValidos` (1 nível), `Join-Path (Join-Path $RepoRoot $grupo) $nome`, `atualizar` varre 1 nível, bloco `repos-status.json` varre `$g\*`. `validar-e-clonar-repos.ps1`: destino padrão `-match 'HCM X$'` e varredura de exatamente 2 níveis (l.143–155).
- `hub-admin.ps1`: `[ValidateSet(...)]` fixo com 9 ações, `switch ($Acao)`.
- Front: `indice.ts` usa `r.grupo`, `grupoSugerido`, `gruposCat` (select simples), `st.atual.grupo`.
- `taxonomia.json` (dry-run) tem por repo: `nome, produto, modulo, origem_grupo_antigo, clonado, camada, confianca, sugestao, motivo, arquivado, descricao`; **não tem** lista de módulos nem versão. O CSV usa `c:` minúsculo no novo e `C:` maiúsculo no antigo.

NÃO verificado (o implementador deve checar e registrar):
- Se o `codebase-memory` (daemon do Hub ou o do Evan) mantém *file watcher* ou handle aberto dentro dos repos (causaria "em uso" no rename). Mitigação em §8.4.
- Formato exato dos arquivos da pasta do índice (extensões além de `.db`, `-wal`, `-shm`, subpastas); a pasta é ilegível para o usuário. Por isso a purga só toca `*.db` (+ `-wal/-shm` homônimos) com prefixo do projeto e começa com **dry-run que imprime o histograma de extensões** (§6).
- Código de `gerar-catalogo-disco.ps1`, `gerar-catalogo-projetos.ps1`, `gerar-mapa-servicos.ps1`, `atualizar-repositorios*.ps1`, `clonar-repos-github.ps1`, `fila.ts` (middleware) e o formato interno do `escopo-produtos.md`: não li o corpo; o plan os classifica como tipo A. O implementador lê cada um antes de editar.
- Tempo real da movimentação e da reindexação (estimativas abaixo são suposições).

---

## 1. `taxonomia.json` (formato v2) e `manifest`

### 1.1 Alteração do arquivo existente (uma única vez, na Fase 1)
Um script temporário (apagado depois) lê o dry-run atual e grava a v2 em UTF-8 **sem BOM** (o loader TS também remove U+FEFF por defesa). Mudanças: `versao: 2`, `modo: "pendente-movimentacao"` (vira `"aplicado"` ao fim da Fase 2, escrito pelo script de mover), novos blocos `produtos` e `prioridade`. Os campos por repo permanecem; `clonado` passa a ser **informativo** (valor no momento da geração; o código nunca decide por ele, usa o disco).

```json
{
  "versao": 2,
  "geradoEm": "2026-11-13T21:34:19",
  "modo": "pendente-movimentacao",
  "raiz": "c:\\Users\\Evan.Marques\\Desktop\\Workspace\\Projetos\\Repositorios",
  "total": 2833,
  "produtos": {
    "HCM-X": { "modulos": ["Admissao-Digital","Folha-X","Gestao-DP","Desempenho-Carreira","ATS-Senior","ATS-Job-Convo","Remuneracao","Integrador-SST","Marcacao-Ponto","Ponto-X","Moods","Painel-Gestao","Sara-WhatsApp","Social","Waapi","Pesquisa-Salarial","Offboarding","Pesquisas-Organizacionais","Analytics-Insights","Visoes-Dinamicas","Cadastros-Gerais","Diversidade-Inclusao","Abrangencias-Configuracoes","Implantacao-Importacao","Integracoes-HCM-X","Papeis-Permissoes","Mobilidade","eSocial","Compartilhados","A-Classificar"] },
    "HCM-XT": { "modulos": ["Core","Frontend","BI","Bridge","Telemetria","IaC","Tools","Documentacao","A-Classificar"] },
    "Integrador-HCM": { "modulos": ["Core","Manager","Orquestracao","Extractors","Replication","Database","Shared","A-Classificar"] },
    "Tecnologia-Senior-X": { "modulos": ["Identity-Autenticacao","Autorizacao-Papeis","Usuarios","Tenants-Plataforma","Customizacao","Analytics-Data","GED-ECM","BPM-Workflow","Senior-Flow","Connect-Integracoes","License-Server","Observability","Design-System","IA-AgentX-MCP","Assinatura","Infra-IaC","LGPD","A-Classificar"] },
    "Engenharia-Compartilhada": { "modulos": ["MCP","Testes","K8s-Manifests","Libs","Tooling","Documentacao","A-Classificar"] }
  },
  "prioridade": [
    "HCM-X/Admissao-Digital","HCM-X/Painel-Gestao","HCM-X/Moods","HCM-X/Remuneracao","HCM-X/Ponto-X","HCM-X/Desempenho-Carreira",
    "Integrador-HCM/*",
    "Tecnologia-Senior-X/Identity-Autenticacao","Tecnologia-Senior-X/Autorizacao-Papeis","Tecnologia-Senior-X/Customizacao",
    "HCM-X/*","Tecnologia-Senior-X/*","HCM-XT/*","Engenharia-Compartilhada/*"
  ],
  "repos": [ { "nome": "...", "produto": "...", "modulo": "...", "origem_grupo_antigo": "...|null", "camada": "...", "confianca": "alta|media|baixa", "sugestao": "...", "motivo": "...", "arquivado": false, "descricao": "...", "clonado": true } ]
}
```
**Bloco `movimentacao` (novo, achado 3 da revisão 2).** Campo opcional na raiz: `"movimentacao": { "iniciadoEm": "<ISO com fuso>", "concluidaEm": "<ISO>" | null }`. Escrito **apenas** por `mover-repositorios.ps1`: `-Fase lock` grava `iniciadoEm` (e `concluidaEm:null`); `-Fase verificar` grava `concluidaEm` junto de `modo:"aplicado"`. Gravação por arquivo temporário na mesma pasta + `Move-Item -Force` sobre o original (atômico; UTF-8 sem BOM; cópia anterior preservada em `ART/`). `taxonomia.ts` expõe `movimentacao(): {iniciadoEm?: string; concluidaEm?: string|null}`; é a **única fonte** do marco temporal da purga (§6, condição 3). O arquivo `ART/preflight.json` NÃO é fonte para o Hub (o serviço não conhece `ART`).

`prioridade`: lista ordenada; o 1º padrão que casar com `Produto/Modulo` do repo define sua posição (`P/*` casa qualquer módulo do produto); dentro da mesma posição o desempate é por `nome` ascendente; repo fora do manifesto vai para o fim.
Regras de validação do loader (§2): `produto`/`modulo` casam `^[A-Za-z0-9][A-Za-z0-9-]{0,40}$` (a **mesma** regex vale para cada metade de `destino`, §9) e existem em `produtos`; `nome` casa `^[A-Za-z0-9._-]{2,100}$`; `nome` único case-insensitive (o catálogo tem 1 duplicata de caixa: 2834 entradas → 2833 nomes; a 1ª vence e a repetida é descartada com contagem logada). Linha inválida é **ignorada e contada** (não derruba o carregamento).

Mapa de módulos vazios (`Waapi`, `ATS-Job-Convo`, `Visoes-Dinamicas`, `License-Server`, `LGPD`, `Documentacao`...): existem em `produtos` (aparecem na tela e nos selects), mas a **pasta só é criada quando houver um repo** (decisão recomendada pelo plan; pasta vazia não existe em disco).

### 1.2 `manifest-movimentacao.csv` (derivado, NÃO é fonte da verdade)
Colunas `"repo","caminho_antigo","caminho_novo"` (como hoje). O script de mover **recalcula o plano em tempo de execução** (taxonomia.json × varredura do disco) e grava o CSV novo em `ART/manifest-movimentacao.aplicado.csv`; o CSV do dry-run da Fase 0 serve só de conferência cruzada (diferença → aviso, não bloqueio). Motivo: o Evan pode corrigir o `taxonomia.json` (pontos de decisão do plan) entre a Fase 0 e a Fase 2, e o CSV antigo ficaria obsoleto. Comparações de caminho sempre normalizadas: `\`→`/`, minúsculas, sem barra final (o CSV mistura `C:` e `c:`).

### 1.3 Arquivos gerados na Fase 2 (em `ART/`)
`snapshot-antes.json` (por repo: nome, caminho, `head`, `branch`, `indexLen`/`indexMtime` do `.git/index`, `reparse`), `snapshot-pastas-antes.txt`, `taxonomia-aplicada.json` (cópia exata usada), `mover-progresso.jsonl` (append-only), `manifest-movimentacao.aplicado.csv`, `relatorio-movimentacao.md`, `snapshot-depois.json`. O `reverter-movimentacao.ps1` é gravado em `REPOS/scripts/` (§8.7).

---

## 2. API de `app/api/src/services/taxonomia.ts` (arquivo novo)

Sem dependência de `indexacao.ts` (evita ciclo); `indexacao.ts` importa daqui e **re-exporta** `nomeProjeto` (outros módulos que importam de lá continuam compilando).

```ts
export type Confianca = 'alta' | 'media' | 'baixa';
export interface RepoTax { nome: string; produto: string; modulo: string; origemGrupoAntigo: string | null;
  camada?: string; confianca: Confianca; sugestao?: string; arquivado?: boolean; descricao?: string; }
export interface Clone { nome: string; caminho: string /* absoluto, '/' */; produto: string | null; modulo: string | null;
  legado: boolean /* esta numa pasta de grupo antigo (2 níveis) */; grupoAtual: string /* "HCM-X/Remuneracao" ou "Gestao de pessoas HCM X" */;
  tax: RepoTax | null; noLugar: boolean /* caminho atual == caminho previsto */ }
export interface Destino { produto: string; modulo: string; confianca: Confianca; motivo: string; fonte: 'manifesto' | 'prefixo-familia' | 'padrao' }

// Raiz e nomes
export function raizRepositorios(): string;                    // KIRO_CWD || default, + '/Repositorios' (única definição; indexacao.ts usa esta)
export function nomeProjeto(caminho: string): string;          // fórmula única (movida de indexacao.ts)
export function lockMovimentacao(): { ativo: boolean; desde?: string; antigo?: boolean }; // existsSync(REPOS/scripts/mover.lock); antigo = >12 h

// Manifesto (cache por mtime; nunca lança)
export function carregarTaxonomia(): { ok: boolean; versao: number; total: number; invalidos: number; erro?: string };
export function produtos(): string[];                          // nomes dos produtos na ordem do JSON
export function modulos(produto: string): string[];
export function repoNaTaxonomia(nome: string): RepoTax | null; // case-insensitive
export function listarPorModulo(produto: string, modulo: string): RepoTax[];
export function listarPorProduto(produto: string): RepoTax[];

// Destino (onde DEVE ficar)
export function caminhoPrevisto(nome: string): string | null;  // raiz/Produto/Modulo/nome ou null se desconhecido
export function sugerirDestino(nome: string, extra?: { descricao?: string; equipes?: string[] }): Destino; // nunca lança
export function destinosValidos(): string[];                   // ["HCM-X/Remuneracao", ...] p/ select da tela e validação
export function validarDestino(destino: string): { produto: string; modulo: string } | null; // regex + existe em produtos

// Disco (onde ESTÁ)
export function descobrirClones(forcar?: boolean): { clones: Clone[]; duplicados: { nome: string; caminhos: string[] }[]; foraDoPadrao: string[] };
export function localizarClone(nome: string): Clone | null;    // via descobrirClones (cache 30 s, invalidado por lock/forcar)
export function repoDoCaminho(qualquer: string): { clone: Clone; resto: string[] } | null; // aceita caminho absoluto/relativo de arquivo dentro de um clone; layout-agnóstico
export function profundidadeRepo(relativoARaiz: string): number;  // 3 se o 1º segmento é um produto da taxonomia, senão 2 (layout legado)
export function movimentacao(): { iniciadoEm?: string; concluidaEm?: string | null }; // bloco "movimentacao" do taxonomia.json (§1.1); {} se ausente

// Texto livre -> módulo/produto (repos-alvo)
export function modulosCitados(texto: string): { produto: string; modulo: string }[]; // só nomes de módulo ≥5 chars fora da lista de genéricos
export function produtosCitados(texto: string): string[];
export function ordemDePrioridade(c: { produto: string | null; modulo: string | null; nome: string }): number; // índice em "prioridade"; curinga "P/*" = índice do padrão; repo fora do manifesto = prioridade.length (fim). Quem ordena usa a chave (ordemDePrioridade, nome ascendente): desempate sempre por nome
export function resumo(): { totais: Record<string, { total: number; clonados: number; modulos: Record<string, { total: number; clonados: number }> }>; aClassificar: RepoTax[]; semTaxonomia: string[] }
```

### Algoritmos
**`descobrirClones`** (layout-agnóstico). Percorre `raiz`: ignora arquivos, `scripts` e pastas que começam com `.`. Para cada dir D de nível 1: se `D/.git` existe → repo solto no nível 1 (produto null; vai para `foraDoPadrao`). Senão, para cada filho C: se `C/.git` → clone de **2 níveis** (`legado=true`, `grupoAtual = D`); senão, para cada filho R de C: se `R/.git` → clone de **3 níveis** (`produto=D, modulo=C`). Nunca desce dentro de um repo. Custo ≈ 5 + ~60 + 757 `readdir/exists` (suposição: < 1–2 s; cache de 30 s; `forcar` ou mudança de lock invalida). `noLugar` = caminho atual (normalizado) igual a `caminhoPrevisto(nome)`.
**Duplicados** (mesmo nome, caso ignorado, em 2+ pastas): entra na lista `duplicados`; o clone "vencedor" é o que já está no caminho previsto, senão o de ordem alfabética do caminho. Os demais **não** são devolvidos em `clones` (não são enfileirados, não são movidos), mas aparecem em `duplicados` para a tela/`hub-admin -Acao taxonomia`. (Fase 0: 0 duplicados.)
**`sugerirDestino(nome, extra)`**: (1) se `repoNaTaxonomia` → usa produto/módulo do manifesto; se `confianca=='baixa'` → `A-Classificar` do produto (a `sugestao` vira só dica em `motivo`). (2) Senão, **herança por família de nome**: tokeniza `nome` por `-`, remove `snr`, remove sufixo de camada (`backend|frontend|service|api|ui|batch|lib|commons|test|e2e`), e para `k = nTokens … 2` procura repos do manifesto (confiança alta/média, módulo ≠ `A-Classificar`) cujo prefixo de k tokens é igual; se ≥ 2 repos e ≥ 80% concordam no par (produto, módulo) → devolve `fonte:'prefixo-familia'`, `confianca:'media'`. (3) Senão → produto da maioria dos repos que compartilham os 2 primeiros tokens (se houver) senão `Engenharia-Compartilhada`, módulo `A-Classificar`, `confianca:'baixa'`, `fonte:'padrao'`. Determinístico, sem tabela de regex duplicada (o script gerador do dry-run foi apagado na Fase 0) e testável com os 757 clones (o resultado de (2) para um repo conhecido, ocultado do índice, deve reproduzir o módulo real em ≥ 90%: teste de sanidade, não critério de bloqueio).
**`modulosCitados`**: normaliza (sem acento, minúsculo); para cada par produto/módulo gera rótulo (`Admissao-Digital`→`admissao digital`; `Ponto-X`→`ponto x`; `eSocial`→`esocial`); casa se o rótulo aparece como palavras inteiras no texto, comprimento ≥ 5 e **fora de `GENERICOS = {core, tools, libs, shared, social, testes, manager, database, frontend, bridge, usuarios, tenants, observability, assinatura, documentacao, compartilhados, a-classificar, mcp, tooling, replication, extractors}`** (evita "social"/"core" casarem à toa). "Moods" (5) e "Remuneracao" casam. `produtosCitados`: rótulos `hcm x`, `hcm xt`, `integrador hcm`, `tecnologia senior x`, `plataforma`→(Tecnologia-Senior-X) etc. (lista curta fixa no código).
**`lockMovimentacao`**: sem cache (um `existsSync` + `statSync`); `antigo` só informa (a tela mostra "trava com mais de 12 h"), **nunca remove automaticamente**.

### Erros e logs
`carregarTaxonomia` nunca lança: arquivo ausente/JSON inválido → mantém o último cache bom; sem cache → modo degradado (`caminhoPrevisto` = null; `sugerirDestino` = `Engenharia-Compartilhada/A-Classificar` baixa; `descobrirClones` continua funcionando porque só depende do disco) e **um** `log({caso:'indexacao', status:'taxonomia_erro', resumo})` por mtime. Entradas inválidas contadas em `invalidos` (visível em `/indice/taxonomia`). Falha de leitura de diretório no scan: pula a pasta, registra em `foraDoPadrao` o caminho com `(ilegivel)`, não aborta.

---

## 3. Mudanças por arquivo — Fase 1 (código, scripts, docs; nenhum repo é movido)

**Antes de qualquer edição:** copiar todos os arquivos a alterar para `HUB/app/api/tmp/backup-reorg-20261113/` (mesma prática de `backup-agentes-20261111`). Edições seguem a regra de transparência (anúncio por ação).

### 3.1 Backend `HUB/app/api/src`
| Arquivo | Mudança concreta |
|---|---|
| `services/taxonomia.ts` | **NOVO** (§2). |
| `indexacao.ts` | (a) remover `GRUPOS_PRIORIDADE`; (b) `nomeProjeto`/`raizRepositorios` passam a vir de `taxonomia.ts` (re-export de `nomeProjeto`); (c) `ItemFila`/`Resultado`/`estado.atual` ganham `produto?`, `modulo?` e `estado.atual.caminho`; `grupo` **permanece** com valor `"Produto/Modulo"` (ou nome do grupo legado) para compatibilidade com `indexacao.json`, tela e logs; (d) `descobrirRepos()` = `descobrirClones().clones` mapeado e **ordenado por `ordemDePrioridade`** (substitui a prioridade por grupo; garante que a verificação automática já enfileira na ordem pedida na Fase 3); (e) `enfileirar` l.344: usar `estado.atual.caminho` (corrige o `join(raiz, grupo, repo)`); (f) `priorizarRepoPorCaminho`: usar `repoDoCaminho(p)` em vez de `resto[0], resto[1]`; (g) `gerarCatalogoCompacto`: seções `## <Produto>/<Modulo> (N)` (em layout legado, o nome do grupo), linha `CAMINHO de um repo: ${base}/Repositorios/<Produto>/<Modulo>/<repo>`, exemplo calculado com `caminhoPrevisto('snr-remuneracao-backend')`, mantendo `PROJECT` e `[I]`; **mesmo tamanho de texto fixo (sem crescer)**; (h) `sugerirGrupo` (l.783–803) substituída por `sugerirDestino(repo, {descricao, equipes})`; (i) `LinhaCatalogo` ganha `produto`, `modulo`, `destinoSugerido`, `confianca`; `grupo` = `"Produto/Modulo"` do clone atual; `grupoSugerido` = destino sugerido (compat); `montarCatalogo().grupos` = `destinosValidos()` + novo campo `produtos: Record<string,string[]>`; (j) `/indice/solicitar`: item `clonar` aceita `destino` (`"Produto/Modulo"`), validado por `validarDestino`; **`grupo` legado é ignorado** (plan: pedidos antigos carregam grupo físico antigo); se faltar `destino` usa `sugerirDestino`; o pedido gravado em `pedidos-hub.jsonl` ganha `destino` e mantém `grupo` = `destino` (leitores antigos); item `atualizar`/`reindexar` usam `localizarClone(repo).caminho` (corrige l.~1136); (k) **lock**: ver §4; (l) novas rotas `GET /indice/taxonomia`, `GET /indice/orfaos`, `POST /indice/purgar-orfaos`, `POST /indice/restaurar-orfaos`, `POST /indice/pos-movimentacao` (§6, §7.2 passo 9); (m) `/indice/status` ganha `movimentacao:{ativa,desde,antiga}` e `indiceBate:{projetosNaPasta,validos,orfaos,semIndice}`; (n) `/indice/reindexar` aceita `produtos?: string[]`, `modulos?: string[]` ("Produto/Modulo"), e `grupos` legado (compara com `produto` ou `grupo`); sem filtro = tudo na ordem de prioridade. |
| `services/repos-alvo.ts` (ver regra de tamanho no fim da linha) | `lerCatalogo()` continua lendo `## <secao> (N)` — como a seção agora é `Produto/Modulo`, `project()` (`${raiz}/${r.grupo}/${r.nome}`) passa a gerar o caminho 3 níveis **sem mudar a fórmula**; trocar `project()` por `nomeProjeto(...)` de `taxonomia.ts` (fonte única). Substituir o bloco "grupos <= 60 repos" (l.142–148) por **UM único bloco de nomes**, escolhido nesta ordem de prioridade (o 1º que existir vence, os demais são descartados): (1) **módulo citado** (`modulosCitados`): todos os repos do módulo; (2) **produto citado** (`produtosCitados`) cujo produto tenha ≤ 60 repos (Integrador-HCM 39, HCM-XT 16); (3) **módulo inferido** = módulo do repo mais bem pontuado. *Justificativa da ordem (achado 10):* o brief diz "módulo citado/inferido, produto como fallback", mas inferência é um palpite do Hub e citação é intenção explícita do analista; por isso o produto **citado** (explícito) vence o módulo **inferido** (palpite). O produto nunca é fallback de um palpite: se nada foi citado, vale o módulo inferido; se nada foi inferido, não há bloco. **Teto total: 60 nomes** (se o módulo/produto tiver mais, ficam os 60 mais bem pontuados e, no empate, ordem alfabética). Mantém `MAX_REPOS=5`, o formato `project=` e o orçamento. Antes de editar, medir `secao.length` do código ATUAL para os 3 casos de teste (Moods, "admissão digital", "remuneração") e gravar em `ART/repos-alvo-baseline.json`. **Limite de tamanho (achado 2, corrigido):** `secao.length` novo ≤ `baseline + 1500` **e** ≤ 4000 caracteres (o baseline atual não tem bloco de nomes nesses 3 casos; o bloco do módulo, até 60 nomes, é o acréscimo esperado; 1500 cobre ~11–20 nomes de repo; o teto de 4000 é o "~1–4k chars" da seção 25 do steering). Se o limite estourar com o módulo de 60 nomes, reduzir o teto de nomes, não o limite. `escopo-produtos.md` passa a ser **gerado por script** (ver §3.4, "Geração do `escopo-produtos.md`") e `repos-alvo.ts`/`pistas-codigo.ts` continuam lendo `Sinonimos:`, repos entre crases e `Pastas de busca textual:` pelo mesmo formato de hoje. |
| `services/pistas-codigo.ts` | `gruposDisponiveis(raiz)` → `descobrirClones().clones.map(c => ({nome: c.nome, caminho: c.caminho}))` (cobre 2 e 3 níveis; hoje devolve o nível 2). `pastasDoEscopo`: aceita `Produto/Modulo` (expande para os repos do módulo) além de nome de repo. `escolhidos` do ranking ficam como **caminho relativo do repo** (3 segmentos); `pastas = escolhidos.map(r => join(raiz, r))` continua válido. `repoDe` (`.slice(0,2)`) → `repoRelativo()` via `profundidadeRepo`. `exemplo.split('/').slice(2)` → `.slice(profundidade)`. Literal "todos os 588 repos" → número real (`clones.length`), mesmo tamanho do prompt. Comentário l.36–40 atualizado. Mantém "sem produto identificado → não varre a raiz" (seção 16). |
| `services/mapa-arquivos.ts` | `reposPorTermo`: repo = primeiros `profundidadeRepo(caminho)` segmentos (2 legado / 3 novo); `partes.length < profundidade+1` → ignora. `carregarCache()`: valida amostra de 20 linhas (1º segmento existe em `raiz`; < 50% existem ⇒ descarta o cache e regenera); `atualizarMapaArquivos` e o `setInterval`: **pulam se `lockMovimentacao().ativo`** (reagenda em 1 min). `data/lista-arquivos.txt` é regenerado por `pos-movimentacao`. |
| `services/etapa2-investigador.ts` | Sem lógica de grupo (verificado: só comentários); revisar que `mapa-servicos.md` regenerado cite os nomes dos repos (não caminhos). |
| `services/guardrails.ts` | l.38–39: `Repositorios/<Produto>/<Modulo>/<repo> (produtos: HCM-X, HCM-XT, Integrador-HCM, Tecnologia-Senior-X, Engenharia-Compartilhada)` — **mesmas 2 linhas**; l.~112 "grupo HCM Folha X" → "módulo HCM-X/Folha-X". Não adicionar linhas. |
| `services/filtro-resposta.ts` | Troca das regexes de 1 nível por helper único que remove `Repositorios/` + (`<Produto conhecido>/<Modulo>/` **ou** 1 segmento de grupo legado). Produtos vêm de `produtos()` com fallback fixo aos 5 nomes. Afeta l.71 (`cortarAteRepo`), l.81 (`referenciaDoDestino`: `repo` passa a ser o segmento após o módulo), l.95 (detecção de prefixo absoluto), l.111/115/117 (`limparAbsolutos`). Testes unitários com strings novas **e** antigas (§9). Regra existente preservada: `REPO_NAO_ENCONTRADO`, `LACUNA_CODIGO`, acentos e `Cliente 'NOME /codigo/'` intactos. |
| `services/fila.ts` (middleware `filaDeAnalise`) | **Decidido (sem condicional):** no início de `filaDeAnalise`, se `lockMovimentacao().ativo`, responder `503 {erro:"Manutenção: reorganizando repositórios, volta em instantes"}` e não entrar na fila. Como o middleware é aplicado nas 4 rotas de análise (`routes.ts`: curadoria/analisar, agente/:id/analisar, conversa/:id/mensagem, tarefa/gerar), cobre todas. Ler o arquivo antes de editar só para localizar o ponto de inserção (início do middleware, antes de reservar vaga). |
| `adapters/kiro-cli-adapter.ts` | Só revisão: chamada `priorizarRepoPorCaminho(p)` continua com a mesma assinatura; comentário do `validar-e-clonar`. |
| `services/prompt-investigador-logs.ts` | **Não alterar** ("Plataforma Senior X" = ambiente de logs). |
| `monitor.ts`, `routes.ts`, `server.ts` | Sem mudança de lógica; `server.ts` já chama `iniciarVerificacaoAutomatica` e `iniciarMapaArquivos` (ambos passam a respeitar o lock internamente). |

### 3.2 Frontend `HUB/app/web/src`
- `core/hub-api.service.ts`: tipos de catálogo com `produto?`, `modulo?`, `destinoSugerido?`, `confianca?`, `produtos?`; `indiceSolicitar` item `{acao, repo, destino?}`; `indiceReindexar` corpo + `produtos?`, `modulos?`; novo `indiceTaxonomia()`. Mantém `grupo`.
- `pages/indice/indice.ts` (template inline): (1) select "Agrupar por: Nenhum | Equipe | Produto > Módulo" substituindo o checkbox atual (o modo Equipe preserva `grupos()` atual; o novo agrupa por `produto + ' > ' + modulo`, recolhível); (2) filtros novos "Produto" e "Módulo" (selects, módulo depende do produto) somados aos filtros existentes; (3) select de pasta ao clonar: `gruposCat` = `destinosValidos` com `<optgroup>` por produto; padrão = `destinoSugerido`; quando `confianca=='baixa'` o padrão é o `A-Classificar` do produto e a célula mostra "(a classificar)"; (4) `st.atual.grupo`/coluna "Grupo" exibem `Produto/Módulo` sem mudança de template; (5) faixa de aviso quando `st.movimentacao.ativa`: "Movimentação de pastas em andamento — clonar/atualizar/reindexar desativados" (botões `disabled`); (6) cartões/contagens inalterados. Tema/tokens `--senior-*`; sem cor fixa. Acessibilidade: `aria-label` nos selects novos.
- **Compatibilidade com o backend antigo (achado 6):** o front novo pode ser servido, por um intervalo, por um HubAPI que ainda não devolve `produtos`, `destinoSugerido` nem `movimentacao`. Regras obrigatórias: todo acesso a `st.movimentacao` usa `?.` (`st.movimentacao?.ativa`); `gruposCat` = `Object.keys(catalogo.produtos ?? {})`-derivado quando existir, **senão** `catalogo.grupos` (comportamento atual); o select de pasta ao clonar cai para `r.grupoSugerido`/primeira opção se `destinoSugerido` vier ausente; "Agrupar por Produto > Módulo" só aparece se `catalogo.produtos` existir. Para evitar o descompasso, o **build de produção do front só roda DEPOIS do restart do back** (§7.2 passo 4b). Na Fase 1 o front é validado com `npx ng build --output-path "%TEMP%\web-check"` (pasta apagada depois), sem tocar em `dist/web/browser` (servido pelo nginx).
- `ng build` com o aviso de budget do `chat.scss` esperado.

### 3.3 Scripts `REPOS/scripts` e `HUB/scripts` (PowerShell 5.1; gravar sem BOM)
- **`REPOS/scripts/lib-taxonomia.ps1` (NOVO)**: `Get-RepoRoot`, `Test-MoverLock` (+ `Write-LockSkip`), `Get-Taxonomia` (lê JSON, remove BOM), `Get-ClonesNoDisco` (mesma varredura do TS), `Get-DestinoRepo -Nome` (manifesto; fallback `Engenharia-Compartilhada/A-Classificar`), `Test-DestinoValido` (regex + existe em `produtos` + caminho resolvido começa com `$RepoRoot`), `Get-CaminhoClone -Nome`.
- **`processar-pedidos-hub.ps1`**: lock **no topo, antes do mutex** (`exit 0`, grava `logs/mover-lock-ignorados.log`); `$GruposValidos` → `Test-DestinoValido`; clone: `destino` do pedido (ou `Get-DestinoRepo`) → `Join-Path` 3 níveis, cria o diretório do módulo só no clone (`New-Item -Force`), **ignora `p.grupo`**; `atualizar`: `Get-CaminhoClone` (não varre 1 nível); bloco `repos-status.json`: varre `Get-ClonesNoDisco`, grava `grupo` = `Produto/Modulo` **e** `produto`/`modulo` (o Hub só lê `atrasado`, indexado por nome).
- **`validar-e-clonar-repos.ps1`**: lock no topo (antes de chamar `processar-pedidos-hub`, que está na l.81–85); destino padrão = destino da taxonomia (não mais `-match 'HCM X$'`); `$emDisco` via `Get-ClonesNoDisco` (3 níveis); `-Destino` manual continua aceito.
- **`atualizar-repositorios.ps1`, `-v2.ps1`, `.bat`, `clonar-repos-github.ps1`**: ler antes; lock no topo; troca de varredura de 1 nível por `Get-ClonesNoDisco`. `clonar-repos-github.ps1` (define `$P_*` dos 5 grupos antigos): reescrever para a taxonomia **ou** marcar OBSOLETO no cabeçalho e sair (decidir na leitura; não pode recriar pastas antigas).
- **`HUB/scripts/gerar-catalogo-disco.ps1`, `gerar-catalogo-projetos.ps1`, `gerar-mapa-servicos.ps1`, `indexar-repositorios.ps1`**: varredura via `lib-taxonomia.ps1`; parâmetro `-IgnorarLock` (usado só pelo roteiro da Fase 2 quando o lock ainda existir); `catalogo-projetos.md` agrupa por Produto > Módulo.
- **Janela de risco aceita dos scripts (achado 12):** os `.ps1` da conta do Evan (rodados pela tarefa a cada 30 min) valem assim que editados na Fase 1, enquanto o HubAPI antigo segue no ar. Um `clonar` nesse intervalo criaria a pasta em 3 níveis, que o Hub antigo não enxerga. Aceito porque: (a) o Hub antigo é reiniciado com o código novo no §7.2 passo 4, e o código novo varre os dois layouts (o clone fica visível e entra na ordem de `prioridade`); (b) só há clone se o Evan pedir um na janela; (c) a Fase 1 e a Fase 2 acontecem na mesma noite (sexta, fora do expediente). Mitigação barata: editar os `.ps1` por último na Fase 1, logo antes do build, e não pedir clones até a Fase 2.
- **`HUB/scripts/hub-admin.ps1`**: acrescentar ao `ValidateSet` as ações `taxonomia`, `indice-novo`, `purgar-orfaos`, `restaurar-orfaos`, `pos-movimentacao`, e parâmetros `[switch]$Executar`, `[int]$Confirmar` e `[string]$Lote`. Lê o segredo por dentro como as ações existentes (ler `pedidos` como modelo). `taxonomia` e `indice-novo` somente leitura; `purgar-orfaos` é dry-run por padrão (§6).
- **NOVOS, só usados na Fase 2**: `REPOS/scripts/mover-repositorios.ps1` (§8) e (gerado por ele) `reverter-movimentacao.ps1`. Ambos com `[CmdletBinding(SupportsShouldProcess)]` e execução **simulada por padrão**.

### 3.4 Docs, agentes e steering
- Regenerar por script/Hub (tipo C): `catalogo-compacto.md`, `catalogo-projetos.md`, `mapa-servicos.md`, `lista-arquivos.txt`; `escopo-produtos.md` gerado por `gerar-escopo-produtos.ps1` (tipo C, ver abaixo; preserva as seções curadas).
- **Geração do `escopo-produtos.md` (achado 5 da revisão 2; formato verificado em `repos-alvo.ts` l.71–85 e `pistas-codigo.ts` l.127–140).** O arquivo atual tem cabeçalho (lista dos 5 grupos antigos) e seções `## <título>` curadas à mão (ex.: "Gestao de Desempenho (e Carreira)") com `Sinonimos que ativam esta secao: ...` (até a 1ª linha em branco), `Pastas de busca textual: <grupo antigo>` e repos entre crases `` `snr-...` ``. O código extrai exatamente isso (regex `Sinonimos[^:]*:([\s\S]*?)\n\s*\n`, crases `` `(snr-[\w.-]+)` ``, `Pastas de busca textual:\s*(.+)`). Decisão: **script `HUB/scripts/gerar-escopo-produtos.ps1`** (novo, usa `lib-taxonomia.ps1`, grava UTF-8 sem BOM, respeita o lock, `-WhatIf`) que regenera o arquivo em 3 partes, **sem descartar o texto curado**:
  1. **Cabeçalho** gerado da taxonomia (os 5 produtos e seus módulos com contagem de repos), substituindo a lista dos grupos antigos.
  2. **Seções curadas existentes**: preservadas integralmente (sinônimos, notas de backbone, repos em crases). O script só (a) troca o valor de `Pastas de busca textual:` pelo(s) `Produto/Modulo` equivalente(s), usando uma tabela de mapeamento versionada `HUB/Agentes/escopo-mapa-secoes.json` (`título da seção → ["HCM-X/Desempenho-Carreira"]`; criada na Fase 1 a partir da leitura das seções atuais), e (b) troca menções textuais a grupos antigos pelo caminho novo (`Gestao de pessoas HCM X` → `HCM-X`, etc., lista fechada). Seção sem entrada no mapa ⇒ o script **para** com erro listando o título (não adivinha).
  3. **Seções geradas** (uma por `Produto/Modulo` que tenha ≥ 1 repo no manifesto e **não** esteja coberta por seção curada): título `## <Produto>/<Modulo>`; `Sinonimos que ativam esta secao: <rótulo do módulo>, <rótulo sem hífen>, <sinônimos antigos preservados do mapa>.` seguido de linha em branco; `Pastas de busca textual: <Produto>/<Modulo>`; um bullet `` - `snr-...` `` por repo **clonado** do módulo (os não clonados não entram, para não induzir a leitura de pasta inexistente).
  `repos-alvo.ts` (`escopoDoCaso`) e `pistas-codigo.ts` (`pastasDoEscopo`) continuam lendo pelo mesmo formato; `pastasDoEscopo` aceita `Produto/Modulo` (expande para os repos do módulo) e nome de grupo legado. Testes (§9): `escopoDoCaso("remuneração")` devolve a seção Remuneracao com seus repos em crases; `escopoDoCaso("avaliação de desempenho")` devolve a seção curada preservada; `pastasDoEscopo` da seção Remuneracao = pastas dos 11 repos do módulo; nenhuma seção do arquivo gerado menciona `Gestao de pessoas HCM` como caminho.
- Tipo B (texto): `Agentes/Consulta Codigo/consulta-codigo.md`, `Codigo x Documentacao/codigo-x-documentacao.md`, `Investigador Logs/investigador-logs.md` (verificar se citam caminho físico), `Repositorios/.github/*`, `Repositorios/scripts/{AGENTS,README,GUIA-CONFLITOS}.md`, `Projetos/.kiro/steering/padroes-senior.md`. `Sara curadoria/*` provável tipo E (contexto KCS): conferir, não reescrever sem citação de caminho.
- `Projetos/.kiro/agents/*.json`: sem citações (grep ok); se editar, UTF-8 sem BOM. **`.ignore`: não ignorar `/Repositorios/`** (seção 17); verificar que nenhum padrão do `.ignore` está ancorado em nome de grupo antigo.
- Steering do Workspace: `arquitetura-repositorios.md` (saneamento FEITO em 13/11/2026 — **só depois** de a Fase 2 concluir, Fase 4), `repositorios-remuneracao.md` (caminho `HCM-X/Remuneracao/snr-remuneracao-backend`), `hub-kiro-cli-e-logs.md` (seção 40 e a regra de nome de projeto, Fase 4).

---

## 4. Mecanismo do lock

**Arquivo:** `REPOS/scripts/mover.lock`. **Criação** só pelo `mover-repositorios.ps1`, de forma atômica e sem sobrescrever: `[IO.File]::Open($path, 'CreateNew', 'Write', 'None')`; se já existir → aborta ("já existe uma movimentação/lock; investigue"). Conteúdo (informativo; a existência é o que vale):
```json
{ "iniciadoEm": "2026-11-13T18:40:00-03:00", "pid": 1234, "motivo": "reorganizacao-repositorios", "fase": "preparando|movendo|verificando|concluida-aguardando-liberacao" }
```
**Quem respeita (sai sem agir; scripts com `exit 0` e linha em `scripts/logs/mover-lock-ignorados.log` "movimentacao em andamento"):** `validar-e-clonar-repos.ps1`, `processar-pedidos-hub.ps1` (inclusive `-DryRun`/`-SoLista`), `atualizar-repositorios*.ps1/.bat`, `clonar-repos-github.ps1`, `gerar-catalogo-disco.ps1`, `gerar-catalogo-projetos.ps1`, `gerar-mapa-servicos.ps1`, `indexar-repositorios.ps1`.
**Hub (`indexacao.ts`, `mapa-arquivos.ts`, rotas):**
| Ponto | Comportamento com lock |
|---|---|
| `processarFila` (loop) | **pausa** como já faz com análises (`estado.pausada`, motivo "movimentação de pastas"), checa a cada 10 s; retoma sozinho. Não indexa nem tira da fila. |
| `enfileirar` | aceita enfileirar mas **não dispara** `processarFila` com lock (a fila liga quando o lock cair, pelo `pos-movimentacao`/próxima verificação). |
| `verificacaoAutomatica`, `priorizarRepoPorCaminho`, `gerarCatalogoCompacto` | retornam sem fazer nada (registram 1 linha por transição, não a cada 15 min). |
| `iniciarVigiaResultados` | não consome resultados (não os marca como vistos; processa depois). |
| `acionarTarefaAgora` / `registrarPedidos` | não aciona o `schtasks`; a rota `/indice/solicitar` com itens `clonar`/`atualizar`/`reindexar` responde **423** `{erro:"Movimentação de pastas em andamento..."}`. |
| `/indice/reindexar`, `/indice/purgar-orfaos` | 423. |
| `mapa-arquivos` | não regenera (reagenda em 1 min). |
| `/indice/status`, `/taxonomia`, `/pedidos`, `/catalogo` | continuam respondendo (leitura). |
**Liberação:** só pelo `mover-repositorios.ps1` ao fim bem-sucedido **após** `-LiberarLock` explícito do roteiro (§7), ou manualmente pelo Evan. Falha/interrupção **mantém** o lock de propósito: estado meio-movido não deve ser tocado por scripts. Lock com > 12 h: apenas sinalizado (`antigo:true`) na tela e no `hub-admin -Acao taxonomia`; nunca removido automaticamente.
**Corrida conhecida:** a tarefa agendada "Hub - Validar e clonar repos" (conta do Evan, a cada 30 min) pode estar em execução quando o lock é criado. **Não se consulta a tarefa agendada** (o brief só permite ler o valor `LongPathsEnabled`; consultar tarefa já gerou alerta da infra). O preflight usa só: (a) `hub-admin -Acao status` → `downloads.trabalhandoAgora = não`; (b) `Get-CimInstance Win32_Process` (leitura) sem processo `powershell`/`pwsh`/`git` cuja `CommandLine` contenha `processar-pedidos-hub`, `validar-e-clonar` ou o caminho de `REPOS`; (c) `scripts/logs/mover-lock-ignorados.log` mostra se a tarefa já bateu no lock. Como o lock é criado ANTES do snapshot, uma execução da tarefa que começou antes do lock pode ainda terminar um `pull`; por isso o snapshot só é tirado depois do lock + restart e, se houver processo de pull vivo, aguarda-se (até 15 min) a ausência dele. Se o Evan quiser consultar a tarefa, é pedido de autorização explícita (fora do escopo deste design). A tarefa **não é alterada**.

---

## 5. Varredura e caminhos longos
- O rename de diretório só depende do comprimento do **caminho do próprio diretório** (≤ ~200 caracteres no destino mais longo, abaixo de 260), não dos arquivos dentro. A checagem pré-movimentação rejeita destino com `Length > 240` (hoje o maior é ~153; projetado ≤ ~170).
- Depois da movimentação, git/rg/node dependem de `LongPathsEnabled=1` (confirmado na Fase 0) como já ocorre hoje (caminho de arquivo máximo ~425; projetado ≤ atual). Não há nova checagem de arquivo individual (já feita no plan).
- Reparse points (junção/symlink) na origem: **não movidos**, listados.

---

## 6. Purga de índice órfão (somente o Hub apaga)

**Definição.** Pasta do índice = `pastaIndiceHub()` (`CBM_CACHE_DIR` ou `~/.cache/codebase-memory-mcp`). Projeto válido = `nomeProjeto(clone.caminho)` para cada clone devolvido por `descobrirClones()`. **Comparação sempre em minúsculas nos dois lados** (`toLowerCase()`), porque o Windows ignora caixa em caminhos e o prefixo vem de `KIRO_CWD` (`C:/...`) enquanto o manifesto usa `c:`; `raizRepositorios()` é a **única origem** do prefixo. Candidato a órfão = arquivo `*.db` que cumpre **as 3 condições**: (1) nome sem extensão (minúsculo) começa com `nomeProjeto(raizRepositorios()).toLowerCase() + '-'` (só projetos sob `Repositorios`; qualquer outro `.db` — cwd do Hub, `tmpdir` etc. — **nunca** é tocado); (2) **não é igual** (case-insensitive) a `nomeProjeto(caminho)` de **nenhum** clone de `descobrirClones()`; (3) **mtime anterior a `taxonomia.movimentacao().iniciadoEm`** (§1.1; gravado no `-Fase lock`, portanto disponível ao Hub depois que o lock sai), para nunca tocar índice recém-gerado. **Sem esse campo, a purga REAL responde 409 "sem marco de movimentação"** (dry-run continua permitido e marca a condição 3 como "não avaliada"). Acompanham o `.db` homônimo `-wal`/`-shm`. Outros arquivos/pastas: ignorados.
**Rotas** (`x-admin-secret`; 401/423 como acima):
- `GET /api/indice/orfaos` → `{pasta, projetosNaPasta, validos, orfaos, bytesOrfaos, bytesValidos, bytesLivresVolume, exemplos(≤50), extensoes:{".db":N,...}, bloqueios:[...], lotesQuarentena:[{lote, arquivos, bytes}]}` (bytes = soma de `statSync().size` de `.db`+`-wal`+`-shm`; achado 11). O preflight (§7.1 item 4) exige `bytesLivresVolume ≥ max(20 GB, 1,5 × (bytesOrfaos + bytesValidos))`, pois o índice antigo (quarentena) e o novo coexistem até a aceitação.
- `POST /api/indice/restaurar-orfaos` body `{ lote: string, confirmar: string }` (achado 4): `confirmar === "RESTAURAR <n>"` com `n` = nº de arquivos do lote. Faz `rename` de `<pastaIndice>-orfaos/<lote>/*` de volta para `pastaIndice()`; **409** se algum nome já existir na pasta do índice (nada é movido; devolve a lista), **404** se o lote não existir, **423** com lock, 400 se `lote` não casar `^\d{8}-\d{6}$`. Evento `indice_restauracao` + linha em `indice-purgas.jsonl`. Só cobre lotes de **quarentena** (lote apagado não volta).
- `POST /api/indice/purgar-orfaos` body `{ dryRun?: boolean (padrão true), modo?: 'quarentena'|'apagar' (padrão 'quarentena'), confirmar?: string }`. Execução real exige `dryRun:false` **e** `confirmar === "PURGAR <n>"` onde `n` = nº de órfãos calculado na hora (divergência ⇒ 409, nada feito).
**Salvaguardas (bloqueiam a execução real, 409 com motivo):** sem `movimentacao.iniciadoEm`; lock ativo (aqui 423); taxonomia não carregada; `clones.length < 0.9 × (nº de clonados do manifesto)` (indício de leitura de disco falha: evitaria purgar tudo); `validos === 0`; qualquer duplicado em `duplicados`. (Removida a salvaguarda de "caminho reconstruível": `-`, `.` e espaço colidem na fórmula de `nomeProjeto`, então não dá para reconstruir o caminho a partir do nome; as 3 condições da definição a substituem.)
**Quarentena (padrão):** `rename` de cada arquivo para **`<pastaIndice>-orfaos/<yyyymmdd-hhmmss>/`**, ou seja, uma pasta IRMÃ **fora** da pasta monitorada pelo codebase-memory (ex.: `C:\Windows\System32\config\systemprofile\.cache\codebase-memory-mcp-orfaos\<lote>\`), no mesmo volume (rename instantâneo, reversível; permite **rollback do índice** se o Evan reverter a movimentação). A pasta irmã é criada pelo Hub (`mkdirSync recursive`), que já tem escrita no pai `.cache`; se a criação falhar (permissão), a purga em quarentena responde 500 `{erro}` sem mover nada, e o `modo:'apagar'` continua exigindo o duplo `confirmar`. Conferência após a quarentena: `hub-admin -Acao indice-novo` (válidos × órfãos restantes = 0) e, depois que algum repo já reindexado existir, um `get_file_outline` desse repo (≈0,2 s) para provar que o índice novo não foi afetado. Não se usa `list_projects` (~90 s).
**`modo:'apagar'`** só aceito quando já existir `_orfaos` com esse lote **ou** com `confirmar` duplo `"APAGAR <n>"`; `unlink` com falha `EBUSY/EPERM` é registrado e segue (resumo final: apagados, falhas).
**Log/auditoria (append-only):** evento `indice_purga` no `eventos.log` (contagens, modo, quem=console) e `app/api/data/indice-purgas.jsonl` com a lista de nomes tratados. Nunca grava segredo/caminho de usuário além do nome do projeto.
**Rollback do índice (achado 4, decisão):** a quarentena é reversível pelo Hub via `restaurar-orfaos`. **`hub-admin.ps1 -Acao restaurar-orfaos -Lote <yyyymmdd-hhmmss> [-Executar -Confirmar <n>]`** (sem `-Executar` só lista o lote e conflitos). Se o lote já foi apagado (`modo:'apagar'`), o rollback do índice é **reindexar** (~8–10 h, suposição); isso é dito na tela/relatório antes de qualquer `apagar`.
**`hub-admin.ps1 -Acao purgar-orfaos [-Executar -Confirmar <n>] [-Modo quarentena|apagar]`**: sem `-Executar` só dry-run. **`-Acao indice-novo`**: imprime `projetosNaPasta / validos (bate) / orfaos / semIndice`, e "x de y repos indexados no caminho novo".

---

## 7. Fase 2 — sequência segura e portões

Portão de entrada: revisão da Fase 1 **APROVADA** e todos os preflights abaixo verdes. Qualquer falha ⇒ **não mover**, relatório e `send_message` warning ao Evan.

### 7.1 Preflight (todos somente leitura; cada um grava resultado em `ART/preflight.json`)
1. `Get-Process kiro-cli` vazio (se vivo: aguardar até 10 min em loop de 30 s, depois PARAR e avisar). Idem `Get-Process` por `codebase-memory-mcp*` (informativo; ver §8.4), `git`, `rg` com caminho sob `REPOS`.
2. `hub-admin.ps1 -Acao status`: fila 0, `rodando=false`, downloads "nada pendente / trabalhando agora: não". Se `rodando`: `-Acao parar-fila`, que já espera até parar (até ~14 min).
3. Sem consulta à tarefa agendada (fora do permitido). Checar: `downloads.trabalhandoAgora = não`; nenhum processo `powershell`/`pwsh`/`git` com `CommandLine` (via `Get-CimInstance Win32_Process`, leitura) contendo `processar-pedidos-hub`, `validar-e-clonar` ou o caminho de `REPOS`; `scripts/logs/mover-lock-ignorados.log` (se existir) sem entradas recentes de execução em curso.
4. `LongPathsEnabled=1` (leitura do registro) e maior destino ≤ 240 caracteres; espaço livre ≥ `max(20 GB, 1,5 × (bytesOrfaos + bytesValidos))`, com os bytes vindos de `GET /indice/orfaos` (índice atual; ele coexiste com o novo até a aceitação) e o livre de `Get-PSDrive C`; mesmo volume origem/destino.
5. `taxonomia.json` válido (v2), sem colisão de destino, sem duplicados em disco, 757 clones encontrados = 757 esperados (± o que o Evan tiver clonado desde a Fase 0; diferença ⇒ aviso e entra no plano pela taxonomia).
6. Build verde (§7.2) e `hub-admin -Acao status` OK antes do restart.

### 7.2 Passos (ordem obrigatória; um comando por propósito; nunca em paralelo)
1. `npx tsc -p tsconfig.json` (app/api; o serviço só passa a usar o `dist/` novo no restart do passo 4), `npx ng build --output-path "%TEMP%\web-check"` (app/web, só validação; **não** publica no nginx) e **teste de integração em execução real (§9)**, que deve passar ANTES de qualquer lock. Nenhum restart do serviço real ainda e `dist/web/browser` intocado.
2. `hub-admin -Acao parar-fila`; esperar `rodando=false`.
3. **Criar o `mover.lock`** (`mover-repositorios.ps1 -Fase lock`; grava também `movimentacao.iniciadoEm` no `taxonomia.json`, §1.1). A partir daqui scripts e (após o restart) o Hub não agem.
4. `hub-admin -Acao restart` (já checa `Get-Process kiro-cli`); validar `/api/health` e `/api/indice/status` com `movimentacao.ativa=true`, `rodando=false`. O código novo está no ar **travado**; a fila fica em memória (vazia). Entre o passo 3 e o 4 o HubAPI antigo ainda pode religar a fila; por isso o restart vem logo em seguida e, se `rodando=true` depois dele, repetir `parar-fila` antes do snapshot.
4b. **Build de produção do front** (`npm run build` em app/web → `dist/web/browser`): só agora, com o back novo já no ar (achado 6). O front novo e o back novo passam a coexistir; o front tem fallback para o caso inverso (§3.2). Validar `/` e `/admin` pelo nginx (leitura).
5. Aguardar ausência de `git`/`powershell` de pull em curso (preflight item 3), depois **snapshot** (`mover-repositorios.ps1 -Fase snapshot`, já com lock): grava `snapshot-antes.json` (HEAD de todos os repos: este é o valor de referência, nenhum processo do Hub/tarefa escreve nos repos a partir do lock), `snapshot-pastas-antes.txt`, `lista-arquivos.txt` (contagem de linhas), `taxonomia-aplicada.json` e gera `reverter-movimentacao.ps1` **antes** de mover. Se um HEAD mudar entre este snapshot e a verificação de um lote, é tratado como divergência (§8.5), agora sem falso positivo por pull da tarefa.
6. Movimentação por lotes (§8). Em qualquer parada, o lock permanece.
7. Verificação final (§8.6) → só então remover pastas de grupo antigas **vazias** (§8.8).
8. `mover-repositorios.ps1 -Fase verificar` também grava `repos-clonados.csv` (backup do antigo como `repos-clonados.pre-reorg.csv`; colunas iguais às atuais com os caminhos novos) e `taxonomia.json` com `modo:"aplicado"` e `movimentacao.concluidaEm` (o `iniciadoEm` já foi gravado no passo 3; cópia anterior preservada em `ART/`). O `repos-clonados.csv` não é lido por nenhum código do Hub (verificado por busca); é só conferência.
9. Liberar o lock (`mover-repositorios.ps1 -Fase liberar`), depois **`hub-admin -Acao pos-movimentacao`** (chama `POST /api/indice/pos-movimentacao`): invalida cache da taxonomia, `descobrirClones(true)`, regenera `catalogo-compacto.md`, dispara `atualizarMapaArquivos` (~25 s), executa `verificacaoAutomatica()` na hora (enfileira os 757 na ordem de prioridade ⇒ **a Fase 3 começa aqui**). Em seguida os scripts `gerar-catalogo-projetos.ps1` e `gerar-mapa-servicos.ps1` (conta do Evan, sem privilégio).
10. Validar: `/api/health`; `hub-admin -Acao teste-fila` (esperado 202 → /fila → 400 "Anexe o ticket"). Sem restart extra (já houve no passo 5); se algum ajuste de build for necessário aqui, seguir a rotina "parar fila → restart" e anotar que a fila em memória é refeita pela verificação automática em ≤ 15 min (ou `pos-movimentacao` de novo).

### 7.3 Tempo (suposição, não medida)
Moves: segundos a poucos minutos no total (rename); verificação de HEAD nos 757: ~2–5 min; catálogos/mapa: ~1–2 min.

---

## 8. Algoritmo de movimentação (`mover-repositorios.ps1`)

Parâmetros: `-Fase snapshot|lock|mover|verificar|liberar` (uma fase por execução, porque o roteiro §7.2 intercala `hub-admin` e checagens entre elas; **não existe `-Tudo`**, achado 8), `-TamanhoLote 50`, `-Retomar`, `-WhatIf`/`-Confirm` (padrão **simulação**: só calcula e imprime plano). Execução real exige `-Executar`. (O parâmetro `-IgnorarAmostra` do rascunho anterior foi removido: a amostra de 5 por lote é sempre obrigatória.)

### 8.1 Plano
`plano = para cada clone do disco (Get-ClonesNoDisco): destino = RepoRoot/Produto/Modulo/nome` (taxonomia; repo fora da taxonomia ⇒ `Get-DestinoRepo` ⇒ `<Produto>/A-Classificar` com aviso). Classificação de cada item:
- `jaNoLugar` (origem == destino) → pula (idempotente; permite `-Retomar`).
- `mover`.
- `bloqueado`: destino já existe e é outro diretório; origem é reparse point; nome duplicado; destino > 240; produto/módulo inválido. Entra em `bloqueados[]` com motivo; **não é movido**.
**Duplicados/repo em 2 grupos:** se o mesmo nome existir em 2+ pastas, **nenhum** dos dois é movido (os remotos podem divergir; decisão humana) e ambos vão para `bloqueados` com os 2 caminhos e os `HEAD`; o relatório indica "decidir qual manter". A pasta do grupo antigo, portanto, **não será removida** (não vazia) e isso aparece no relatório. (Fase 0: nenhum.)
**`snr-gestao-pessoas-fontes`:** HEAD inválido ⇒ `head:null` no snapshot; verificação compara só existência de pasta + `.git`; vai para `HCM-XT/A-Classificar` (conforme plan).

### 8.2 Criação de diretórios
`New-Item -ItemType Directory -Force` do `Produto/Modulo` **só** para módulos que receberão ≥ 1 repo no lote; o caminho resolvido (`[IO.Path]::GetFullPath`) deve começar com `$RepoRoot\` (guarda contra `..`). Produto/módulo já validados por regex.

### 8.3 Lotes
Lotes de 50 na ordem do plano (ordem alfabética por produto/módulo/nome; determinística). Para cada repo: `Move-Item -LiteralPath <origem> -Destination <destino>` (rename; **nunca** copiar+apagar, **nunca** `Remove-Item` em repo, nunca `-Force` sobre destino existente). Falha por `IOException`/em uso: até 3 tentativas com 5 s de intervalo (Defender/Sentinel podem travar por instantes); persistindo, registra `falha` e segue. Cada repo grava uma linha em `mover-progresso.jsonl` (`{repo, origem, destino, status: ok|falha|pulado, erro?, quando}`) — append-only; é o que o rollback usa.

### 8.4 Itens em uso (risco principal, não verificado)
Antes do lote 1 o script lista processos que podem segurar handles (`Get-CimInstance Win32_Process`, leitura, filtrando por `Name` em `idea64`, `code`, `git`, `rg`, `codebase-memory-mcp*`, `node` e `CommandLine` contendo o caminho de `REPOS`) e **avisa** (não mata nada; nenhuma ação de SO). **O Kiro IDE NÃO deve ser fechado**: o agente que executa a Fase 2 roda dentro dele. Antes da Fase 2 o Evan é avisado para fechar só IntelliJ/outros editores e terminais com cwd em `Repositorios`. Falhas de "em uso" seguem a regra de 3 tentativas e depois são registradas. Se um lote tiver **> 5 falhas** (inclusive causadas só pelo Kiro/Defender), o script **para**, **mantém o lock** e o agente envia `send_message` severity `warning` ao Evan com a lista e as causas; `-Retomar` continua depois que o Evan liberar os handles. No fim, os "ficaram" são listados com a causa.

### 8.5 Verificação por lote (portão antes do próximo lote)
Para cada repo do lote: `Test-Path destino\.git` e `-not (Test-Path origem)`. Amostra de **5 aleatórios** (seed fixa gravada no log): `git -C <novo> rev-parse HEAD` == `snapshot.head` (e `indexLen` do `.git/index` igual). **Parada obrigatória** (lock permanece; relatório; recomendação de rollback) se: qualquer divergência de HEAD, qualquer destino sem `.git`, origem ainda existente, ou **> 5 falhas** no lote. Falhas isoladas (≤ 5) não param.

### 8.6 Verificação final (somente leitura)
Todos os movidos: HEAD == snapshot (git `rev-parse HEAD`, com `GIT_OPTIONAL_LOCKS=0`), pasta + `.git` presentes; contagem total de clones por `Get-ClonesNoDisco` == snapshot (menos `bloqueados`); nenhum clone restou em pasta de grupo antigo exceto bloqueados; `snapshot-depois.json`. Contagem por produto/módulo conferida contra o plano do plan.md (456/220/39/26/16).

### 8.7 Rollback (`reverter-movimentacao.ps1`, gerado do plano antes de mover)
`[CmdletBinding(SupportsShouldProcess)]`. Lê `mover-progresso.jsonl` (só `ok`), cria o lock se não existir, e para cada item em **ordem inversa** faz `Move-Item destino → origem` (recria a pasta do grupo antigo com `New-Item`), verificando HEAD == snapshot. Não remove pastas novas (`Produto/Modulo`) exceto vazias via `Remove-Item` sem `-Recurse`. Ao final deixa o lock (o Evan libera). **Testado só com `-WhatIf` na Fase 2 (não executar).** Efeitos fora do disco: o código Fase 1 continua funcionando no layout antigo (varredura agnóstica), mas `sugerirDestino` apontaria novos clones para o layout novo; o rollback completo de código usa o backup `app/api/tmp/backup-reorg-20261113/`; o índice antigo, se a purga tiver sido em **quarentena**, volta por `hub-admin -Acao restaurar-orfaos -Lote <lote> -Executar -Confirmar <n>` (rota `POST /indice/restaurar-orfaos`, §6; feita pelo Hub, único com acesso à pasta). Se foi `apagar`, o rollback do índice é reindexar (~8–10 h, suposição).

### 8.8 Limpeza de pastas antigas
Para cada um dos 5 grupos antigos: se `(Get-ChildItem -Force).Count -eq 0` → `Remove-Item -LiteralPath` **sem `-Recurse`**; senão lista o conteúdo restante (ex.: `desktop.ini`, `Thumbs.db`, repo bloqueado) e deixa. `scripts/`, `.github/`, `.idea/`, `.vscode/`, `.ignore`, jsons e `.sln` ficam na raiz **intocados**.

---

## 9. Validação de entradas, erros e testes

**Entradas externas**
| Entrada | Regra | Falha |
|---|---|---|
| `repo` (rotas, pedidos) | `^[A-Za-z0-9._-]{2,100}$` e existir no catálogo | recusado na lista `recusados` (já existe) |
| `destino` | `^[A-Za-z0-9][A-Za-z0-9-]{0,40}/[A-Za-z0-9][A-Za-z0-9-]{0,40}$` (mesma regex de produto/módulo em cada metade) e existir em `produtos` | recusado `pasta "x" inválida`; sem `destino` ⇒ `sugerirDestino` |
| `grupo` legado | ignorado | — |
| `dryRun`, `modo`, `confirmar` (purga) | boolean; enum; string exata `PURGAR <n>` | 400 (formato) / 409 (divergência) |
| `produtos`/`modulos` (reindexar) | arrays ≤ 100 itens, cada um validado | 400 |
| `taxonomia.json` | v2, schema acima | degradado (§2), log único |
| caminho do pedido no script | caminho resolvido sob `$RepoRoot` | erro `destino fora da raiz` no resultado |
**Erros (resumo):** todo erro de purga/rotas devolve JSON `{erro}` em português (400/401/409/423/500) e grava evento; falhas de moves são **recuperáveis** (retentativas) até o limite do lote, divergência de HEAD é **fatal** (para tudo); leitura de taxonomia nunca é fatal; nunca há `throw` em caminhos de análise (`priorizarRepoPorCaminho`, filtros mantêm `try/catch`).
**Invariantes e donos:** (1) "nenhum scheduler/loop mexe no disco durante a movimentação" → dono: lock (scripts + `indexacao.ts`); (2) "nunca perder um repo" → dono: `mover-repositorios.ps1` (rename + verificação + rollback); (3) "índice só é apagado pelo Hub e só se o caminho não existe" → dono: rota de purga; (4) "o destino de um repo vem de um lugar só" → dono: `taxonomia.json` lido por `taxonomia.ts` e `lib-taxonomia.ps1`.

**Testes sem IA** (script temporário com `node:assert`, apagado depois; fixture em `%TEMP%` com `KIRO_CWD` e `CBM_CACHE_DIR` apontando para pastas falsas — **nunca** toca os repos nem o índice reais):
- Unitários (fixture com layout 2 níveis, 3 níveis e misto): `descobrirClones` (inclui duplicado, repo solto, pasta com `.git` aninhado), `caminhoPrevisto`, `repoDoCaminho`, `nomeProjeto` (novo caminho = esperado), `sugerirDestino`, `modulosCitados`/`produtosCitados` ("Moods"→Moods, "admissao digital"→Admissao-Digital, "remuneracao"→Remuneracao; "social"/"core" **não** disparam), `lockMovimentacao`.
- 10 repos de famílias diferentes (`snr-hcm-moods-*`, `snr-careers-*`, `snr-hcm-offboarding-*`, `snr-digital-hiring-*`, `snr-hcm-clocking-event-*`, `snr-pontomobile-*`, `snr-remuneracao-*`, `snr-bpm-*`, `snr-senior-x-keycloak-*`, `snr-hcm-replication-*`) → caminho FUTURO conforme o manifesto.
- `montarReposAlvo` com textos de caso: devolve repos do módulo certo e `project=` com caminho 3 níveis; `secao.length` ≤ `baseline + 1500` e ≤ 4000, um único bloco de nomes, ≤ 60 nomes.
- `gerar-escopo-produtos.ps1 -WhatIf` e geração no fixture: seções curadas preservadas, `escopoDoCaso("remuneração")` → Remuneracao, `escopoDoCaso("avaliação de desempenho")` → seção curada, `pastasDoEscopo` expande o módulo; script para com erro se uma seção curada não estiver em `escopo-mapa-secoes.json`.
- `filtro-resposta` com caminhos novos e antigos (vscode://, `C:\...`, relativo).
- Purga: fixture com `.db` válidos, órfãos, `.db` de outro prefixo (não toca), `-wal`; dry-run, 409 de confirmação errada, quarentena, 423 com lock, bloqueio por `clones < 90%`.
- Scripts com lock: criar `mover.lock` temporário no **fixture**, rodar `processar-pedidos-hub.ps1 -DryRun` e `validar-e-clonar-repos.ps1 -DryRun` apontando para o fixture (ou, nos reais, `-DryRun` com lock temporário curto) → saem sem agir e logam "movimentacao em andamento"; remover o lock.
- Paridade TS x PS: `Get-ClonesNoDisco` e `descobrirClones` listam os mesmos nomes/caminhos nos 757 clones reais (leitura).
- `mover-repositorios.ps1 -WhatIf` nos 757 reais: 0 bloqueados, 0 colisões, contagens por produto/módulo = plan.md.
- `reverter-movimentacao.ps1 -WhatIf` sobre o plano simulado.
- `npx tsc -p tsconfig.json` e `npm run build` limpos.

**Teste de integração em execução real (obrigatório antes da Fase 2; sem IA, sem tocar serviço, repos nem índice reais).** Verificado no código: a porta vem de `config.port = Number(env('PORT','3333'))`; logs de `process.env.LOG_DIR || ./logs`; dados (`usuarios.json`, `conta-kiro.json`, `lista-arquivos.txt`, `pedidos-descartados.jsonl`, `indice-purgas.jsonl` novo) são relativos a `process.cwd()` (com override por env como `MAPA_ARQUIVOS_FILE`); o índice vem de `CBM_CACHE_DIR`; o `.env` é lido de `cwd/.env`. Portanto **não é preciso alterar `server.ts`**. Procedimento:
1. Criar fixture em `%TEMP%\hub-fixture-reorg\` com: `Projetos\Repositorios\` (3 níveis, alguns repos falsos com `.git` vazio, 1 repo em layout 2 níveis, `scripts\`), `Projetos\Produto Hub Especialistas IA\Agentes\` (cópias de `escopo-produtos.md`/`catalogo-compacto.md` mínimos), pasta `indice\` com `.db` falsos (válidos, órfãos, de outro prefixo, `-wal`), `taxonomia.json` v2 reduzido, e `cwd` próprio sem `.env`.
2. Subir `node <HUB>\app\api\dist\server.js` com `cwd` = fixture e env: `PORT=3399`, `KIRO_CWD=<fixture>\Projetos`, `CBM_CACHE_DIR=<fixture>\indice`, `LOG_DIR=<fixture>\logs`, `ADMIN_SECRET=<valor de teste aleatório gerado na hora, nunca o real>`, `CBM_AQUECEDOR=false`, `CBM_AUTO_INDEX=false`, `MAPA_ARQUIVOS=false`, `KIRO_CLI_BIN` inexistente (nenhuma IA), **`CBM_BIN=<fixture>\nao-existe.exe`** (achado 1: o padrão do código é o `codebase-memory-mcp.exe` real; `CBM_AUTO_INDEX=false` só desliga o temporizador, e `pos-movimentacao` enfileira por chamada direta, então o binário precisa ser inexistente). Processo iniciado e encerrado pelo próprio teste (`Start-Process`/`Stop-Process` do PID dele; **não** é serviço do Windows).
3. Chamar com `x-admin-secret` de teste: `/api/health`; `/api/indice/status` sem lock (`movimentacao.ativa=false`); criar `mover.lock` **do fixture** → status `ativa=true`; `POST /indice/reindexar` e `/indice/purgar-orfaos` → **423**; as 4 rotas de análise → **503** "Manutenção"; remover o lock; `GET /indice/orfaos` e `POST /indice/purgar-orfaos` (dry-run) → contagens esperadas (órfãos ≠ válidos; `.db` de outro prefixo intocado); `confirmar` errado → **409**; execução real em quarentena no fixture → `.db` movidos para `indice-orfaos\<lote>\` (pasta irmã); `POST /indice/pos-movimentacao` → `catalogo-compacto.md` do fixture com seções `Produto/Modulo`; em seguida `GET /indice/status` mostra a fila com resultado `status:'erro'` e mensagem "nao consegui executar o codebase-memory" (prova de que o binário real não foi chamado); `POST /indice/restaurar-orfaos` do lote da quarentena → `.db` de volta (e 409 se repetir); purga real sem `movimentacao.iniciadoEm` no `taxonomia.json` do fixture → 409.
   **Proibido neste teste (achados 1 e 9):** `POST /indice/solicitar` com itens `clonar`/`atualizar` (chama `acionarTarefaAgora()` → `schtasks /Run` na tarefa REAL "Hub - Validar e clonar repos", nome global). Só se exercita `solicitar` com lock ativo (423, antes de qualquer `schtasks`) e a rota `reindexar`. Nenhum `schtasks` é invocado pelo teste (conferir: o log de eventos do fixture não tem `tarefa_acionada`). **Risco aceito (achado 9):** o `server.ts` escuta em `0.0.0.0:3399`; o processo dura poucos minutos, o segredo é aleatório e descartável, e os dados são do fixture.
4. Encerrar o processo, apagar a fixture e o script temporário. Falha em qualquer chamada bloqueia a Fase 2.

---

## 10. Critérios de aceite

**Fase 1**
1. `taxonomia.ts` existe, compila e carrega `taxonomia.json` v2 (2833 repos, 0 inválidos), com cache por mtime e degradação sem lançar erro.
2. Nenhuma ocorrência de `GRUPOS_PRIORIDADE`; nenhuma lógica de código assume 2 níveis (grep em `app/api/src` por `resto[0]`, `slice(0, 2)`, `partes[1]`, `[^/]+/(.+)` retorna só usos revisados).
3. `descobrirClones` devolve os 757 clones no layout atual **e** os mesmos 757 no layout fixture 3 níveis; duplicados/soltos reportados.
4. `repos-alvo`: Moods→módulo Moods; "admissão digital"→Admissao-Digital; "remuneração"→Remuneracao; `project=` correto; no máximo UM bloco de nomes, teto 60 nomes; para cada um dos 3 casos `secao.length` novo ≤ `baseline + 1500` e ≤ 4000 (baseline medido no código atual antes da edição, `ART/repos-alvo-baseline.json`); `escopo-produtos.md` gerado por script preservando as seções curadas; prompt de código cresce ≤ 3 linhas (esperado: 0).
5. Os 10 repos de famílias distintas resolvem para o caminho futuro correto.
6. Todos os scripts listados em §4 saem sem agir com `mover.lock` presente; o Hub pausa a fila, não enfileira, devolve 423 nas rotas de escrita, **as 4 rotas de análise respondem 503 "Manutenção"** e o mapa de arquivos não é regenerado com lock.
7. `POST /indice/purgar-orfaos`: dry-run por padrão, confirmação por contagem, quarentena reversível em pasta irmã fora da pasta do índice, comparação case-insensitive, órfão só se não bate com nenhum clone e mtime anterior a `movimentacao.iniciadoEm` do `taxonomia.json` (sem o campo: purga real = 409), nunca toca `.db` fora do prefixo; salvaguardas §6 testadas. `POST /indice/restaurar-orfaos` devolve o lote da quarentena (409 em conflito de nome) e `GET /indice/orfaos` informa `bytesOrfaos`/`bytesValidos`.
7b. **Teste de integração real (§9) passou** (processo `dist/server.js` em porta alternativa com fixture e `CBM_BIN` inexistente: lock, 423, 503, purga dry-run, 409, quarentena, restauração, pos-movimentacao com fila em `erro`, nenhuma chamada a `schtasks`) antes de qualquer lock real.
7c. Front validado com `ng build --output-path` temporário na Fase 1 (sem tocar `dist/web/browser`); o build de produção ocorre só após o restart do back (§7.2 passo 4b); a tela não quebra com um backend sem `produtos`/`destinoSugerido`/`movimentacao`.
8. Tela do Índice: agrupar/filtrar por Produto > Módulo, select de destino em 2 níveis com `A-Classificar` padrão quando incerto, aviso de movimentação; `ng build` ok.
9. `hub-admin -Acao taxonomia | indice-novo | purgar-orfaos` funcionam (dry-run); nenhum segredo exibido.
10. `tsc` e `ng build` limpos; testes sem IA passam; temporários apagados; backups em `app/api/tmp/backup-reorg-20261113/`.

**Fase 2**
11. Preflight completo registrado; se qualquer item falhar, 0 repos movidos e `send_message` warning.
12. Ordem respeitada: lock criado **antes** do restart do HubAPI; `status.movimentacao.ativa=true` confirmado; snapshot de HEAD tirado **depois** do lock e do restart (sem pull concorrente), tudo antes do 1º lote.
13. Cada lote verificado (existência, origem sumiu, amostra de 5 HEAD); parada correta nos casos do §8.5.
14. Ao final: 757 clones (menos bloqueados listados) nos caminhos do manifesto; HEAD de 100% igual ao snapshot (exceto `snr-gestao-pessoas-fontes`: só existência); 0 `Remove-Item` em repo; 0 cópias; pastas antigas removidas só se vazias.
15. `reverter-movimentacao.ps1` gerado antes de mover e validado com `-WhatIf`.
16. Lock removido, `pos-movimentacao` executado, `catalogo-compacto.md` com seções `Produto/Modulo`, `/api/health` ok, `teste-fila` = 202 → /fila → 400 "Anexe o ticket".
17. Nenhuma ação de SO (tarefa agendada, serviço além de `Restart-Service HubAPI/HubNginx`, ACL, registro de escrita, pip) e nenhuma leitura do `.env`.

---

## 11. Roteiro das Fases 3 e 4 (resumo)

**Fase 3 — Reindexação (pelo Hub, em segundo plano, sem esperar)**
1. `-Acao purgar-orfaos` em dry-run: conferir que os órfãos coincidem **somente** com os caminhos antigos (nomes com `Gestao-de-pessoas-HCM-X`, `Plataforma-Senior-X`, `Integrador-HCM-<repo>` antigos etc.) e que `validos` aumenta conforme a reindexação avança (a purga pode rodar já, pois órfão ≠ válido; quarentena é reversível).
2. Purga real em **quarentena** (`-Executar -Confirmar <n>`); apagar só depois da aceitação do Evan (decisão dele).
3. A fila já foi iniciada pelo `pos-movimentacao` (passo 9 da Fase 2) na ordem de `prioridade`; confirmar com `-Acao status` (rodando, na fila, atual) e registrar estimativa: **~8–10 h para 757 repos (suposição, não medida; 450 repos levaram ~5–6 h)**. Cada análise pausa a fila (já existente). Até concluir, agentes de código usam o plano B (`fs_list` no repo-alvo) e as pistas funcionam pelo mapa de arquivos (que não depende do índice).
4. A verificação automática de 15 min continua sozinha; `-Acao indice-novo` mede quantos projetos válidos já batem.

**Fase 4 — Verificação e entrega**
Contagens por produto/módulo, `A-Classificar` (lista `a-classificar.md`), não clonados com destino previsto (2076), bloqueados/ficaram sem mover e por quê; 3 testes sem IA (`-Acao taxonomia`, resolução de 10 caminhos, `-Acao indice-novo`); grep final: nenhum arquivo do Hub cita `Gestao de pessoas HCM` como caminho físico (citações históricas do steering marcadas como históricas); steering seção 40 em `hub-kiro-cli-e-logs.md` (taxonomia, fonte única `taxonomia.json`, lock, purga, reverter, A-Classificar, reindexação, regra de nome de projeto) e `arquitetura-repositorios.md` marcado FEITO em 13/11/2026; revisão final por 2º agente (APROVA ou lista bloqueios); relatório final em português com o que foi movido, pendências, estimativa da reindexação e como reverter.

---

## 12. Decisões adotadas por padrão (do plan; não bloqueiam)
1. 2076 repos não clonados **ficam** na taxonomia (só previsão de destino, sem pasta).
2. Corte Ponto-X × Marcacao-Ponto e `arp-*` em Ponto-X: como proposto (confiança média); o Evan pode editar `taxonomia.json` até a Fase 2, e o plano é recalculado na hora.
3. Módulos vazios existem no manifesto/tela, mas a pasta só nasce com o 1º repo.
4. `snr-gestao-pessoas-fontes`: mover como está; não consertar o HEAD.
5. `repos-status.json`: não regenerado na hora (a validação de 3 h o refaz com `produto/modulo`); o Hub só lê `atrasado` por nome, então o valor continua válido.

## 13. Riscos residuais
- Handles abertos por IDE/AV/daemon do codebase-memory (mitigados por retentativa, listagem e limite de falhas; não verificáveis antes).
- Quarentena de `.db` dentro da pasta do índice pode não ser ignorada pelo codebase-memory (plano B: `apagar`).
- `sugerirDestino` por família é heurística: erros caem em revisão manual (`A-Classificar`/`confianca`), nunca movem repo existente.
- Estimativas de tempo (movimentação e reindexação) são suposições.
- A pasta irmã de quarentena (`codebase-memory-mcp-orfaos`) depende de o Hub conseguir criá-la em `systemprofile\.cache` (não verificado; falha ⇒ 500 sem mover nada, e o Evan decide por `apagar`).

---

## 14. Respostas à revisão

### 14.1 Revisão 2 do design (`design-review.json` atual: 0 HIGH, 6 MEDIUM, 6 NIT) — tratada nesta revisão 3

| # | Sev. | Decisão | Onde ficou |
|---|---|---|---|
| 1 | MEDIUM | Corrigido: `CBM_BIN` inexistente no ambiente do teste; afirma fila com `status:'erro'`; proibido `solicitar` com `clonar`/`atualizar` (aciona `schtasks` real) | §9 passos 2–3, critério 7b |
| 2 | MEDIUM | Corrigido: limite `baseline + 1500` e ≤ 4000, um bloco, teto 60 | §3.1 repos-alvo, critério 4, §9 |
| 3 | MEDIUM | Corrigido: `movimentacao.iniciadoEm/concluidaEm` em `taxonomia.json`, exposto por `taxonomia.ts`; sem o campo a purga real dá 409; `preflight.json` deixa de ser fonte | §1.1, §2, §6, §7.2 passos 3 e 8 |
| 4 | MEDIUM | Corrigido: escolhida a opção (a): `POST /indice/restaurar-orfaos` + `hub-admin -Acao restaurar-orfaos`; lote apagado = reindexar | §6, §8.7, §3.1 (l), §3.3 |
| 5 | MEDIUM | Corrigido: `gerar-escopo-produtos.ps1` + `escopo-mapa-secoes.json`; seções curadas (sinônimos, backbone, crases) preservadas; formato verificado em `repos-alvo.ts` l.71–85 e `pistas-codigo.ts` l.127–140; testes de `escopoDoCaso`/`pastasDoEscopo` | §3.4, §9 |
| 6 | MEDIUM | Corrigido: Fase 1 valida o front com `--output-path` temporário; build de produção só no passo 4b (depois do restart do back); `?.` e fallbacks obrigatórios | §3.2, §7.2 passos 1 e 4b, critério 7c |
| 7 | NIT | Corrigido: mesma regex `^[A-Za-z0-9][A-Za-z0-9-]{0,40}$` em cada metade de `destino` | §1.1, §9 |
| 8 | NIT | Corrigido: `-Tudo` removido | §8 |
| 9 | NIT | Risco aceito e registrado (porta 3399, 0.0.0.0, segredo descartável, poucos minutos) | §9 passo 3 |
| 10 | NIT | Justificado: citação explícita (produto) vence palpite (módulo inferido) | §3.1 repos-alvo |
| 11 | NIT | Corrigido: `bytesOrfaos`/`bytesValidos`/`bytesLivresVolume` em `GET /indice/orfaos`; preflight `max(20 GB, 1,5 × bytes)` | §6, §7.1 item 4 |
| 12 | NIT | Risco aceito e mitigado (editar os `.ps1` por último na Fase 1; o código novo varre os dois layouts) | §3.3 |

Sobre a numeração: o `design-review.json` desta rodada reinicia em 1; a tabela abaixo (§14.2) é da rodada anterior.

### 14.2 Revisão anterior (CHANGES_REQUESTED, 8 MEDIUM): histórico

Todos os achados MEDIUM foram **corrigidos**; os NIT também. Nenhum foi ignorado ou levado ao backlog.

| # | Sev. | Decisão | Onde ficou |
|---|---|---|---|
| 1 | MEDIUM | Corrigido: ordem `parar-fila → lock → restart → aguardar sem pull → snapshot → mover`; HEAD de referência tirado já sob lock | §0, §7.2 passos 2–5, critério 12 |
| 2 | MEDIUM | Corrigido: Kiro IDE **não** é fechado; só IntelliJ/terminais; > 5 falhas por lote ⇒ para, mantém lock, `send_message` warning | §8.4 |
| 3 | MEDIUM | Corrigido: sem `Get-ScheduledTask`; usa `trabalhandoAgora`, `Win32_Process.CommandLine` e o log de lock ignorado; consulta à tarefa só com autorização explícita | §4 "Corrida conhecida", §7.1 item 3 |
| 4 | MEDIUM | Corrigido: quarentena em pasta irmã `codebase-memory-mcp-orfaos\<lote>\` fora da pasta monitorada; parágrafo de conferência reescrito (`indice-novo` + `get_file_outline`) | §6, §8.7 |
| 5 | MEDIUM | Corrigido: salvaguarda "reconstruível" removida; comparação em minúsculas com `raizRepositorios()` como única origem; órfão = `.db` ≠ `nomeProjeto` de todo clone **e** mtime anterior ao início da Fase 2 | §6 |
| 6 | MEDIUM | Corrigido: `filaDeAnalise` responde 503 com lock (sem condicional); critério 6 inclui as 4 rotas | §3.1, critério 6 |
| 7 | MEDIUM | Corrigido: um único bloco (módulo citado > produto citado ≤ 60 > módulo inferido), teto 60 nomes, baseline medido antes da edição | §3.1 repos-alvo, critério 4 |
| 8 | MEDIUM | Corrigido: teste de integração com `dist/server.js` em `PORT=3399` + fixture. Verifiquei: `PORT`, `LOG_DIR`, `CBM_CACHE_DIR`, `KIRO_CWD` e dados relativos a `cwd` já são configuráveis; **nenhuma alteração em `server.ts`** | §9, critério 7b, §7.2 passo 1 |
| 9 | NIT | Corrigido (§7.2 passo 9) | §3.1 item (l) |
| 10 | NIT | Reescrito: se `rodando`, `parar-fila` (já espera) | §7.1 item 2 |
| 11 | NIT | Trocado por `Win32_Process.CommandLine` | §8.4 |
| 12 | NIT | `-IgnorarAmostra` removido | §8 |
| 13 | NIT | `mover-repositorios.ps1 -Fase verificar` grava `repos-clonados.csv` (nenhum código o lê) | §7.2 passo 8 |
| 14 | NIT | Desempate por nome ascendente; fora do manifesto vai ao fim | §1.1, §2 |
