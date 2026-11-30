# Plano - Reorganizacao fisica de Repositorios (FASE 0 - Descoberta, somente leitura)

Data: 13/11/2026. Gate da Fase 0: **OK** (ver `fase0.json`). Nada foi movido, nada no registro/SO foi alterado.
Artefatos gerados (dry-run): `Repositorios/taxonomia.json`, `Repositorios/manifest-movimentacao.csv`, `a-classificar.md` (esta pasta).

## (a) Inventario de Repositorios

Raiz `Projetos/Repositorios/`:

| Item | Detalhe |
|---|---|
| Grupos fisicos (5) | HCM X = 412, Plataforma Senior X = 240, HCM Folha X = 54, Integrador HCM = 35, HCM XT = 16 -> **757 pastas, todas com `.git`** |
| Nao-repo na raiz | `scripts/` (so-nao-repo, tem logs), `.github/` (copilot-instructions, agents, 2 .md), `.idea/`, `.vscode/` (vazias), `.ignore`, `github-repos-cache.json`, `github-repos-equipes.json`, `repos-status.json`, `repos-clonados.csv`, `Projetos Plataforma SeniorX.sln` |
| Arquivos soltos dentro dos grupos | nenhum |
| Pastas sem `.git` | nenhuma |
| Nomes duplicados entre grupos (case-insensitive) | **nenhum** (sem colisao de destino no manifesto) |
| Nomes fora do padrao `snr-*` | nenhum |
| `snr-gestao-pessoas-fontes` (grupo XT) | **HEAD invalido**: `git rev-parse HEAD` falha (repo vazio/sem commit). No snapshot da Fase 2 tolerar e comparar so a existencia da pasta + `.git`. Fica em `HCM-XT/A-Classificar` (sugestao: Core, baixa) |
| Catalogo `github-repos-cache.json` | 2834 entradas (2833 nomes unicos ignorando maiuscula); 757 clonados, **2076 nao clonados** |
| `repos-status.json` | 757 verificados, 74 atrasados (gerado 13/11 18:47) |
| `.sln` | referencia pastas "Plataforma Senior X - Arquitetura\..." (legado, pasta que nao existe hoje); nao afetado pela mudanca |
| `repos-clonados.csv` | caminhos fisicos antigos (756+ linhas); sera regenerado (ou marcado historico) |

## (b) Mapa de referencias aos caminhos antigos (arquivo - tipo de ajuste)

Tipos: **A** = logica de descoberta/escopo (reescrever para taxonomia), **B** = texto de prompt/doc com grupo/caminho (reescrever), **C** = gerado por script (so regenerar), **D** = historico (marcar, nao reescrever), **E** = comentario/rotulo.

### Backend `app/api/src`
| Arquivo | Ajuste |
|---|---|
| `indexacao.ts` (82 mencoes) | **A**: `GRUPOS_PRIORIDADE` (l.37-44), `descobrirRepos` (varre so 1 nivel de grupo, l.134-159), `enfileirar` (l.343 usa `grupo/repo`), `priorizarRepoPorCaminho` (`resto[0],resto[1]`, l.394-410), `gerarCatalogoCompacto` (texto "CAMINHO ... <grupo>/<repo>" + exemplo com `Gestao de pessoas HCM X`, l.161-200), `montarCatalogo`/`linhaDe`/`grupos` (l.944-1006), sugestao de pasta ao clonar `grupoSugerido` (l.796-803: regex por nome -> 5 grupos), acao `reindexar` (`join(raiz,l.grupo,l.repo)`, l.1136), `solicitar` (campo `grupo` do pedido), `statusRemoto` (`repos-status.json`). Adicionar: purga de orfaos, respeito ao `mover.lock` (verificacao automatica, vigia de resultados, `acionarTarefaAgora`) |
| `services/repos-alvo.ts` (15) | **A**: le `catalogo-compacto.md` por `## <grupo> (N)`; `project()` = `raiz/<grupo>/<repo>`; "grupos <= 60 repos" (l.142-148) -> modulos/produtos da taxonomia |
| `services/pistas-codigo.ts` (12) | **A**: `gruposDisponiveis(raiz)` varre exatamente 2 niveis (raiz/grupo/repo) - passa a 3 niveis; comentario l.36-40 (**E**) |
| `services/mapa-arquivos.ts` (1+) | **A**: `OcorrenciaRepo.repo = "<grupo>/<repo>"`; cache `app/api/data/lista-arquivos.txt` com prefixos do grupo antigo -> regenerar (`rg --files`, ~25 s) |
| `services/etapa2-investigador.ts` | **A/B**: resolve repo via `mapa-servicos.md` + catalogo; ajustar caminho/`project=` |
| `services/guardrails.ts` (7) | **B**: l.38-39 "Repositorios/<grupo>/<repo> (grupos: HCM X, ...)"; manter prompt sem crescer >3 linhas; instrucoes de `project=` e `path=` |
| `services/filtro-resposta.ts` (3) | **A**: regex `Repositorios/[^/]+/(.+)$` e `Repositorios/[^/]+/([^/]+)/(.*)$` assumem 1 nivel de grupo -> ficar com 2 niveis (`Produto/Modulo`) |
| `services/prompt-investigador-logs.ts` (3) | **E**: "Plataforma Senior X" aqui e o ambiente de logs (Kibana), NAO e caminho; **nao alterar** |
| `adapters/kiro-cli-adapter.ts` (1) | **E**: comentario do validar-e-clonar; revisar tambem uso de `priorizarRepoPorCaminho` |
| `server.ts`/`routes.ts`/`monitor.ts` | revisar chamadas de `/indice/*` (nao apareceu citacao direta de caminho) |
| `data/lista-arquivos.txt` | **C**: regenerar |

### Frontend `app/web/src`
| Arquivo | Ajuste |
|---|---|
| `app/pages/indice/indice.ts` (24) (+ `.html`) | **A**: filtro/agrupar por Produto > Modulo, sugestao de pasta ao clonar (2 niveis), A-Classificar como padrao |
| `app/core/hub-api.service.ts` (4) | **A**: tipos `grupo` -> `produto`/`modulo` (manter `grupo` por compatibilidade) |
| `styles.scss` (1), `chat.html`, `tarefa.html/.scss` (1 cada) | **E/D**: citam "Plataforma Senior X" como marca/paleta; sem ajuste fisico |

### Scripts do Hub (`Produto Hub Especialistas IA/scripts`)
| Arquivo | Ajuste |
|---|---|
| `gerar-catalogo-disco.ps1` (16) | **A**: varre grupo/repo; ler taxonomia |
| `gerar-catalogo-projetos.ps1` (13) | **A/C**: regenera `catalogo-projetos.md` |
| `gerar-mapa-servicos.ps1` (1) | **A**: caminho dos repos |
| `indexar-repositorios.ps1` (1) | **A** (legado; `validar-e-clonar` usa `-IndexarLocal` manual) |
| `hub-admin.ps1` | adicionar `-Acao purgar-orfaos`, `indice-novo`, `taxonomia` (nao tem citacao antiga) |
| `indexacao*.log` | **D** historico (nao tocar) |

### Scripts de `Repositorios/scripts`
| Arquivo | Ajuste |
|---|---|
| `validar-e-clonar-repos.ps1` | **A**: l.143 destino padrao = pasta que casa `HCM X$`; l.151-155 varre exatamente 2 niveis (`$d\$r`) -> 3 niveis; honrar `mover.lock` |
| `processar-pedidos-hub.ps1` | **A**: `$GruposValidos` (l.54, 1 nivel); `clonar` -> `Join-Path (Join-Path $RepoRoot $grupo) $nome` (l.106); `repos-status.json` guarda `grupo` (l.156-167); honrar `mover.lock` |
| `clonar-repos-github.ps1` (11) | **A/D**: define `$P_*` dos 5 grupos antigos; script legado de clone em massa - reescrever p/ taxonomia ou marcar obsoleto |
| `atualizar-repositorios.ps1`, `atualizar-repositorios-v2.ps1`, `.bat` | revisar (varrem pastas): **A** se assumem 1 nivel |
| `gerar-equipes-github.ps1` (1), `gerar_relatorio_assinatura.py` (1) | **E** (mencao em texto) |
| `AGENTS.md` (5), `README.md` (2), `GUIA-CONFLITOS.md` | **B**: doc dos scripts |
| `logs/*` (pedidos-hub*.jsonl, relatorio-*, clone-*) | **D** historico, append-only: nao reescrever. `pedidos-hub.jsonl` carrega `grupo` antigo: a taxonomia deve ignorar `grupo` do pedido e decidir pela tabela |
| `Repositorios/.github/*` (3 arquivos) | **B**: textos citam grupos/caminhos |
| `Repositorios/.ignore` | sem ajuste (nao ignora a raiz; ver secao 17) |

### Docs/Agentes (`Produto Hub Especialistas IA/Agentes`)
`catalogo-compacto.md` (6) e `catalogo-projetos.md` (456) = **C** regenerar; `escopo-produtos.md` (14) = **B** refazer por produto/modulo; `mapa-servicos.md` = **C**; prompts: `Consulta Codigo/consulta-codigo.md` (6), `Codigo x Documentacao/codigo-x-documentacao.md` (1), `Investigador Logs/investigador-logs.md` (1), `Sara curadoria/sara-curadoria.md` (1), `Sara curadoria/contexto/processoCuradoriaSaraCopilot.md` (7), `kcsGuiaEstiloEdicaoArtigo.md` (1) = **B** (verificar se cada uma e caminho fisico ou nome de produto; as de curadoria sao de contexto de KCS - provavel **E**).

### Kiro / steering
| Arquivo | Ajuste |
|---|---|
| `Projetos/.kiro/agents/*.json` | **sem citacao** a `Repositorios`/grupos (grep ok); so revisar `allowedPaths` se houver (nao houve) |
| `Projetos/.kiro/steering/padroes-senior.md` (1) | **B** |
| `Workspace/.kiro/steering/arquitetura-repositorios.md` (7) | **B**: marcar saneamento FEITO |
| `.../repositorios-remuneracao.md` (4) | **B**: caminhos `Gestao de pessoas HCM X/...` -> `HCM-X/Remuneracao/...` |
| `.../hub-kiro-cli-e-logs.md` (17) | **B/D**: secoes 16-39 citam o caminho antigo como historico; adicionar secao 40 e corrigir a regra do nome de projeto |
| `.../transparencia-acoes.md` (1) | **E** |
| `Projetos/.ignore`, `Repositorios/.ignore` | sem ajuste |

## (c) Nome do projeto no indice (formula) e uso nos prompts

Fonte: `indexacao.ts:nomeProjeto(caminho)`:
```
caminho.replace(/:/g, '').replace(/[\\/ ]+/g, '-').replace(/-+$/, '')
```
(remove `:`, troca qualquer sequencia de `\`, `/` e espaco por um unico `-`, tira `-` final; **pontos e acentos nao sao alterados**). Ex.: `C:/Users/Evan.Marques/Desktop/Workspace/Projetos/Repositorios/Gestao de pessoas HCM X/snr-remuneracao-backend` -> `C-Users-Evan.Marques-Desktop-Workspace-Projetos-Repositorios-Gestao-de-pessoas-HCM-X-snr-remuneracao-backend`.
Mesma formula duplicada em `repos-alvo.ts:project()` (l.151, equivalente: `[/\\ ]` cada caractere vira `-`, sem colapsar sequencia; so difere se houver `\ ` consecutivos - nao ha nos caminhos reais; **unificar na taxonomia.ts**). Em `gerarCatalogoCompacto` sai `PROJECT no indice`. Prompts (`guardrails.ts`, `catalogo-compacto.md`, REPOSITORIOS-ALVO) mandam usar o `project=` exato em `search_graph`/`get_code_snippet`/`get_file_outline`; o indice do Hub fica em `C:\Windows\System32\config\systemprofile\.cache\codebase-memory-mcp` (nao legivel pelo usuario: "Access denied" confirmado - so o Hub le/apaga). Nome novo (ex.): `...-Repositorios-HCM-X-Remuneracao-snr-remuneracao-backend`. Como o nome deriva do caminho, **todos os 757 projetos viram orfaos** e exigem reindexacao + purga. Com nomes sem espaco/acento a formula nao muda (so deixa de haver `-` vindo de espaco).

## (d) LongPathsEnabled e comprimento de caminho

- Registro `HKLM\SYSTEM\CurrentControlSet\Control\FileSystem\LongPathsEnabled` = **1** (so leitura).
- Maior pasta de repo hoje: 153 caracteres (absoluto, ate a pasta do repo).
- Maior caminho de arquivo (cache `lista-arquivos.txt`, 25 mil+ linhas > 190 chars): relativo a `Repositorios` = **363** (HCM X, `snr-remuneracao-frontend/.../collective-proposals-...component.html`); absoluto ~ 363 + 62 (prefixo `C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios\`) = **~425**. Ja passa de 260 hoje e funciona (LongPaths=1).
- Maximo por grupo (relativo): HCM X 363, Folha X 306, Integrador 301, Plataforma 264, XT 169.
- **Projetado** (troca do prefixo): HCM X -> `HCM-X/<Modulo>/` (<= 33 chars vs 24): maximo ~ 363-24+18 = **357** relativo (~419 abs; **nao piora**); Folha X ~ 290; Integrador ~ 312; Plataforma (`Tecnologia-Senior-X/Identity-Autenticacao/` = 42 vs 20) ~ 286 relativo (~348 abs). Nenhum projetado excede o maximo atual (~425 abs). **Gate: OK** (LongPaths=1; sem necessidade de nomes mais curtos). Risco residual: ferramentas sem suporte a long path (nao as atuais: git/rg/node/Move-Item funcionam hoje com 425).

## (e) Estado operacional (leitura)

- `Get-Process kiro-cli`: **nenhum processo vivo**.
- `hub-admin.ps1 -Acao status`: indice 757/757; indexacao PARADA (fila 0); downloads: 0 atualizacoes e 0 clones pendentes, 293 ok/0 erro em 24 h, **trabalhando agora: nao**; alertas: atualizacao no GitHub = 0, indice desatualizado = 1, clonados sem indice = 0.
- Disco C: livre **143,2 GB** (Move-Item no mesmo volume nao consome espaco extra; indice novo cresce ao reindexar, valor atual do indice nao medido: pasta protegida).
- Pre-requisitos da Fase 2 (parar fila, mover.lock, snapshot) nao foram executados nesta fase.

## (f) Proposta de taxonomia (contagens)

Regras: nome do repo (familias) > descricao do catalogo > grupo fisico atual; equipe so dica. **confianca baixa => `<Produto>/A-Classificar`**, com o modulo candidato em `sugestao` no `taxonomia.json`. Total no manifesto: **2833 repos (757 clonados + 2076 nao clonados)**; `manifest-movimentacao.csv` tem os **757 clonados** (repo, caminho_antigo, caminho_novo). Colisao de caminho novo: 0.

### Por produto (clonados / nao clonados com destino previsto)
| Produto | Clonados | Nao clonados |
|---|---|---|
| HCM-X | 456 | 21 (descricao cita HCM; vao a A-Classificar) |
| Tecnologia-Senior-X | 220 | 33 |
| Integrador-HCM | 39 | 0 |
| Engenharia-Compartilhada | 26 | 2022 (quase todos A-Classificar: outros produtos Senior) |
| HCM-XT | 16 | 0 |

### Por modulo (clonados)
- **HCM-X**: Ponto-X 63, Folha-X 63, ATS-Senior 48, Compartilhados 39, Desempenho-Carreira 27, Cadastros-Gerais 21, eSocial 19, Gestao-DP 17, Marcacao-Ponto 16, Admissao-Digital 13, Offboarding 13, Remuneracao 11, Papeis-Permissoes 8, Analytics-Insights 6, Mobilidade 6, Moods 6, Painel-Gestao 5, Integrador-SST 4, Pesquisa-Salarial 4, Pesquisas-Organizacionais 4, Integracoes-HCM-X 3, Diversidade-Inclusao 2, Social 2, Abrangencias-Configuracoes 1, Implantacao-Importacao 1, Sara-WhatsApp 1, **A-Classificar 53**. Sem repos hoje (modulo existe na taxonomia, vazio): Waapi, Visoes-Dinamicas, ATS-Job-Convo, Ponto-X (tem), Social (tem). Modulos sem nenhum repo: Waapi, ATS-Job-Convo, Visoes-Dinamicas.
- **HCM-XT**: Telemetria 3, Tools 3, BI 2, Bridge 2, Core 2, Frontend 2, IaC 1, A-Classificar 1 (`snr-gestao-pessoas-fontes`, HEAD invalido).
- **Integrador-HCM**: Replication 17, Extractors 12, Core 3, Shared 3, Manager 2, Database 1, Orquestracao 1.
- **Tecnologia-Senior-X**: BPM-Workflow 33, A-Classificar 38, Identity-Autenticacao 27, IA-AgentX-MCP 20, Customizacao 18, Analytics-Data 18, Connect-Integracoes 17, Senior-Flow 16, GED-ECM 10, Assinatura 9, Design-System 4, Tenants-Plataforma 3, Autorizacao-Papeis 2, Infra-IaC 2, Observability 2, Usuarios 1. Sem repos: License-Server, LGPD.
- **Engenharia-Compartilhada**: Tooling 8, Libs 5, MCP 5, K8s-Manifests 4, Testes 4 (Documentacao e A-Classificar sem repos clonados).

Totais por confianca (clonados): **alta 226, media 439, baixa 92** (a "baixa" = A-Classificar). Dos 92 em A-Classificar: HCM-X 53, Tecnologia 38, HCM-XT 1.

### Movimentos entre produtos (clonados) que o Evan deve conferir
- Plataforma -> HCM (media): `atualizador-base-hcm` (Implantacao-Importacao), `fluxo-integracoes-hcm-x` (Integracoes-HCM-X), `gestao-pessoas-acesso` (Papeis-Permissoes), `seniorflow-mobilidade-module` (Mobilidade).
- HCM X -> Integrador-HCM: 2 `hcm-legacy-clocking-event-*-extractor-back` (Extractors, alta), 2 `hcm-offboarding-replication-*` (Replication, media). Integrador cresce de 35 para 39.
- HCM X -> Engenharia-Compartilhada (media): `mcp-*` (4), `maven-*` (2), `linkeparser-java`, `gitlab-copilot-reviewer`, `script-n8n-installer`.
- HCM X -> Tecnologia: `ecm-ged-backend` (GED-ECM, media). `snr-report-backend` e `dart-mobile-authentication` foram tratados (A-Classificar / Marcacao-Ponto).
- Ponto: separei **Ponto-X** (`hcm-clocking-event-*`, `clocking-*`, `arp-*`, flexibilizacao) de **Marcacao-Ponto** (`pontomobile-*`, `ponto-mobile-*`, `gestao-ponto-*`, `dart-mobile-*`, automacao de ponto). Confianca **media**: o Evan deve validar esse corte (os dois modulos existem no portal).
- Folha: `hcm-tax-*` e `mcp-payroll-tasks-toolkit` em Folha-X (media); `payroll-admission-frontend` em Admissao-Digital (media).

### Baixa confianca (A-Classificar)
Lista completa (91+ clonados com descricao, grupo antigo e sugestao) em `a-classificar.md`. Exemplos: `onboarding-*`, `hcm-benefits-*`, `hcm-signer*`, `hcm-employee-journey*`, `entry-*`, `pendency-legacy-backend`, `hcm-advanced-filter-*`/`hcm-filter`, `one-management-flow-*`, `gdp-copilot-instructions`, `conector-*`, `platform-*`, `contact-*`, `report-*` do HCM, `senior-core`, `agro-shared-reports-backend`, `process-pdf-*`, `deadlock-killer`, `hcm-ai-assistants`/`hcm-prompts`.

### Pontos de decisao para o Evan (antes da Fase 2)
1. **2025 repos nao clonados em A-Classificar** (maioria Engenharia-Compartilhada/A-Classificar): manter na taxonomia (so previsao de destino) ou **excluir da taxonomia** (Hub so conhece o que clona)? Recomendacao: manter, sem custo (nao ha pasta ate alguem pedir o clone).
2. Corte Ponto-X x Marcacao-Ponto e `arp-*` em Ponto-X.
3. Os modulos `Waapi`, `ATS-Job-Convo`, `Visoes-Dinamicas`, `Implantacao-Importacao` (1), `Abrangencias-Configuracoes` (1) tem 0-1 repo hoje: criar a pasta so quando houver repo (recomendado) em vez de pastas vazias.
4. `snr-gestao-pessoas-fontes` (HEAD invalido): mover como esta; nao tentar consertar.

## DECISOES DO EVAN (13/11/2026, apos a Fase 0) - substituem o ponto 3 de "Pontos de decisao"

1. **Waapi**: nao fica em HCM-X. Cria-se o produto de 1o nivel **`Wiipo`** (nova plataforma mobile da organizacao) com o modulo **`Waapi`**: `Repositorios/Wiipo/Waapi/<repo>`. O Evan vai baixar os repos (pedido pelo Hub; destino vem da taxonomia). O produto passa a ser o **6o** de 1o nivel.
2. **ATS-Job-Convo**: fica no mesmo produto do ATS (HCM-X), como modulo irmao do `ATS-Senior`: `Repositorios/HCM-X/ATS-Job-Convo/<repo>` (o limite de 3 niveis impede uma subpasta dentro de `ATS-Senior`). Nenhum repo clonado hoje e dele; os repos de vagas/jobboard continuam em ATS-Senior ate o Evan indicar quais sao Job-Convo.
3. **Visoes-Dinamicas**: recurso da plataforma, entao fica em **`Tecnologia-Senior-X/Visoes-Dinamicas/<repo>`** (sai de HCM-X). Candidato ja clonado: `snr-crm-senior-views-visao-dinamica` (hoje em Customizacao, confianca media), a confirmar pelo Evan.

Aplicacao: sao modulos previstos na taxonomia (Fase 1 registra a lista de modulos no `taxonomia.json`/`taxonomia.ts`). As pastas fisicas vazias so devem ser criadas na Fase 2 (depois que os scripts de clone/varredura aceitarem 3 niveis), para o Hub nao tratar pasta vazia como grupo antigo.

## Riscos/atencoes para as proximas fases
- `validar-e-clonar-repos.ps1` e `processar-pedidos-hub.ps1` varrem **exatamente 2 niveis** (`grupo\repo`); `pistas-codigo.ts` tambem. Com 3 niveis (`Produto\Modulo\repo`) quebram se nao forem refatorados (Fase 1).
- Pedidos antigos em `pedidos-hub.jsonl` carregam `grupo` fisico antigo: ignorar esse campo e usar a taxonomia.
- Reindexacao completa: ~5-6 h (450 repos medidos antes; agora 757, estimativa maior ~8-10 h, **nao medido**). Ate acabar, agentes caem no plano B (fs_list) e as pistas continuam via mapa de arquivos.
- O indice antigo (757 `.db`) fica orfao; purga so pelo Hub (pasta protegida; confirmado "Access denied" para o usuario).
- Nomes de modulo longos (`Abrangencias-Configuracoes`) aumentam o caminho; projetado ainda <= maximo atual.

## Comandos/verificacoes feitos (Fase 0)
Somente leitura, salvo os 3 arquivos gerados e os scripts temporarios (apagados):
1. Leitura do `brief.md` e dos steering (ja carregados no contexto).
2. `Get-ChildItem` da raiz `Repositorios` (pastas, contagem de filhos).
3. Leitura de amostras de `github-repos-cache.json`, `github-repos-equipes.json`, `repos-status.json`, `repos-clonados.csv`, lista de `scripts/` e `.github/`.
4. Leitura do registro `LongPathsEnabled` (`Get-ItemProperty`, so leitura) = 1.
5. Script temporario de inventario (duplicados, sem `.git`, nao-snr, HEAD do `snr-gestao-pessoas-fontes`): apagado.
6. `rg` sobre `app/api/data/lista-arquivos.txt` (maior caminho relativo, global e por grupo).
7. `grep_search` e `Select-String` por mencoes a grupos/`Repositorios/<grupo>` em app/api/src, app/web/src, scripts, Agentes, `.kiro` (agents/steering), `Repositorios/scripts`, `.github`, `.ignore`, `.sln`. (Duas varreduras amplas com `rg` estouraram o tempo e foram refeitas por diretorio.)
8. `Get-Process kiro-cli` (nenhum) e `hub-admin.ps1 -Acao status`.
9. `Get-PSDrive C` (143,2 GB livres) e tentativa de leitura da pasta do indice (acesso negado, esperado).
10. Script temporario de taxonomia (dry-run) -> `taxonomia.json` + `manifest-movimentacao.csv`; script temporario para `a-classificar.md`; 2 execucoes (corrigi 2 regras: `dart-mobile-authentication`, `report-backend`). Scripts e saidas temporarias **removidos** (inclusive `%TEMP%\refs.txt`).
11. Nao foi alterado: registro, tarefas agendadas, servicos, ACL, `.env`, indice, nenhum repo.
