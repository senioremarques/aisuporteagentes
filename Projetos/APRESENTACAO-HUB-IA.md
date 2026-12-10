# Hub de Especialistas IA: apresentação e documentação geral

Documento único para apresentar o projeto e explicar **tudo o que existe no workspace**: estrutura de pastas,
arquitetura, LLM e agentes, fluxos, regras de gestão dos repositórios, regras de operação da VM, problemas já
resolvidos e pendências.

- Atualizado em: 12/2026 (baseado no código, nos agentes e nos steering do workspace).
- Fora deste documento, de propósito: senhas, tokens, segredos, conteúdo do `.env`, chaves SSH, e-mails, IDs e
  tenants de clientes, IP interno da VM e a lista de repositórios clonados.
- Convenção: **[IA]** = etapa que chama a LLM e gasta crédito; **[código]** = etapa de código fixo, sem IA e sem
  crédito. **(não testado)** = afirmação que não foi comprovada em execução real.

Outros documentos (mais detalhados por assunto):

| Assunto | Arquivo |
|---|---|
| Deploy na VM (histórico) | `Projetos/COMPILADO-DEPLOY-VM.md` |
| Manual operacional | `Projetos/Produto Hub Especialistas IA/MANUAL-HUB-IA.md` |
| Mapa de navegação para o Evan | `Projetos/Produto Hub Especialistas IA/GUIA-NAVEGACAO.md` |
| Documento técnico do projeto | `Projetos/Produto Hub Especialistas IA/docs/PROJETO.md` |
| Histórico técnico detalhado (seções 1-42) | `.kiro/steering/hub-kiro-cli-e-logs.md` |
| Versionamento no GitHub | `.kiro/README-VERSIONAMENTO-GITHUB.md` |
| Permissões do Kiro (aprovação de comandos) | `.kiro/permissoes/PERMISSOES-KIRO.md` |

---

## Índice

1. [Visão geral](#1-visão-geral)
2. [Estrutura de pastas do workspace](#2-estrutura-de-pastas-do-workspace)
3. [Arquitetura](#3-arquitetura)
4. [LLM, kiro-cli e agentes](#4-llm-kiro-cli-e-agentes)
5. [Fluxos principais (o que é IA e o que é código)](#5-fluxos-principais-o-que-é-ia-e-o-que-é-código)
6. [Funções de apoio do Hub](#6-funções-de-apoio-do-hub)
7. [Regras de gestão e análise dos repositórios](#7-regras-de-gestão-e-análise-dos-repositórios)
8. [Segurança e operação da VM](#8-segurança-e-operação-da-vm)
9. [Problemas resolvidos e lições](#9-problemas-resolvidos-e-lições)
10. [Pendências conhecidas](#10-pendências-conhecidas)
11. [Glossário](#11-glossário)
12. [Perguntas prováveis na apresentação](#12-perguntas-prováveis-na-apresentação)

---

## 1. Visão geral

### O problema

O suporte gasta tempo cruzando à mão ticket, código de produção, documentação oficial, base de conhecimento (KCS)
e logs do Kibana para responder dúvidas, abrir tarefas para o desenvolvimento e curar respostas da Sara Copiloto.
O trabalho é lento e depende de quem conhece cada produto.

### A solução

Uma **plataforma web interna com especialistas de IA** que respondem consultando as fontes reais e citando a
evidência de cada afirmação (arquivo e linha, link da documentação, artigo KCS, log). Sem evidência, o agente
escreve "não localizado" ou "Não confirmado" em vez de inventar.

Cards da tela inicial (catálogo em `app/api/src/domain/agentes.ts`):

| Card | Para quê | Formato |
|---|---|---|
| **Consulta de Rotina de Produto** | O que uma rotina, tela ou regra faz hoje. O analista escolhe as fontes: código, documentação, KCS | Chat |
| **Curadoria Sara** | A resposta da Sara Copiloto estava certa? Gera parecer estruturado | Formulário + parecer (JSON) |
| **Investigador de Logs** | Causa de um erro nos Kibanas, em duas etapas (logs, depois código + documentação) | Chat |
| **Criador de Tarefas** | Monta a tarefa do Azure a partir do ticket do Zendesk (texto, prints, `.har`) no template da manutenção | Formulário + rascunho |

Por trás do card unificado de consulta existem agentes ocultos na home (`ocultoNaHome`): `consulta-codigo`,
`consulta-documentacao`, `consulta-kcs` e `codigo-x-documentacao`. O Hub escolhe qual usar pela combinação de
fontes marcada (`resolverAgenteConsulta` em `services/prompt-agentes.ts`).

### Princípios

- **Somente leitura**: nenhum agente altera ticket, KCS, documentação ou código. A decisão é sempre do analista.
- **Anti-devaneio**: toda afirmação precisa de evidência; o que não foi confirmado aparece marcado.
- **Acesso controlado**: login com senha e aprovação manual de cada usuário pelo administrador.
- **Custo controlado**: modelo por fonte, teto de tempo, orçamento de chamadas de ferramenta, fila, limite diário
  opcional e medição de créditos por execução.

### Onde roda

Numa VM Windows interna (Teste422), 24 horas, acessível pela rede e VPN por uma URL fixa interna na porta 80.
Backend e nginx rodam como serviços do Windows (`HubAPI` e `HubNginx`, via nssm).

---

## 2. Estrutura de pastas do workspace

Raiz: `C:\Users\Evan.Marques\Desktop\Workspace` (também é a raiz do Git do projeto). A árvore abaixo omite
`node_modules`, `dist`, `.git`, `__pycache__`, `.angular`, arquivos de log e o conteúdo de `Repositorios`.

```text
Workspace/
├── .gitignore                         regras do Git (ver 2.1)
├── .idea/                             configuração local da IDE JetBrains (fora do Git)
│   ├── Workspace.iml, misc.xml, modules.xml, vcs.xml, workspace.xml
├── .kiro/                             regras do Kiro para o workspace inteiro
│   ├── README-VERSIONAMENTO-GITHUB.md registro de como o projeto foi versionado no GitHub
│   ├── permissoes/
│   │   ├── permissions.yaml           cópia-fonte das regras de aprovação de comandos
│   │   └── PERMISSOES-KIRO.md         explica o que é liberado, o que pede aprovação e o que é negado
│   └── steering/                      regras sempre ativas para a LLM do Kiro IDE
│       ├── hub-kiro-cli-e-logs.md     histórico técnico do Hub (seções 1-42)
│       ├── repositorios-remuneracao.md nomes corretos dos repos de Remuneração
│       ├── arquitetura-repositorios.md decisões sobre a pasta Repositorios
│       ├── operacao-vm-seguranca.md   regras firmes de operação na VM
│       └── idioma.md                  responder sempre em português do Brasil
└── Projetos/                          valor de KIRO_CWD: pasta de trabalho do kiro-cli do Hub
    ├── .ignore                        exclusões do ripgrep (node_modules, .git, target, binários...)
    ├── .kiro/
    │   ├── agents/                    definição dos agentes do kiro-cli (JSON, UTF-8 sem BOM)
    │   │   ├── consulta-codigo.json
    │   │   ├── consulta-documentacao.json
    │   │   ├── consulta-kcs.json
    │   │   ├── codigo-x-documentacao.json (+ .bak de versão anterior)
    │   │   ├── investigador-logs.json
    │   │   ├── investigador-logs-extracao.json
    │   │   ├── criador-tarefas.json
    │   │   └── sara-curadoria.json
    │   └── steering/                  regras que o kiro-cli headless carrega em toda análise
    │       ├── padroes-senior.md      stacks da Senior X e quando consultar o Kibana
    │       ├── formato-resposta-codigo.md referência de código só em texto `repo/.../Arquivo (linha N)`
    │       └── design-system-senior.md tokens do design system (só para arquivos de front)
    ├── APRESENTACAO-HUB-IA.md         este documento
    ├── COMPILADO-DEPLOY-VM.md         como o Hub foi colocado na VM (registro histórico)
    ├── _sizes.txt                     medição antiga do tamanho das pastas
    ├── Produto                        arquivo solto: log de um build com caminho sem aspas (lixo, pode ser apagado)
    ├── mcp-codebase/
    │   └── install.ps1                instalador do MCP codebase-memory (índice de código)
    ├── mcp-logs-kiro/                 MCP de logs do Kibana (Python)
    │   ├── mcp_server_kiro.py         servidor MCP (search_logs, get_full_log_details, Kong...)
    │   ├── buscar_logs_ids.py         script avulso de busca por id de correlação
    │   ├── config.json                ambientes (Plataforma, Legado HCM, Homologação)
    │   ├── README.md                  instalação e uso no Kiro IDE
    │   ├── .kiro/settings/mcp.json    configuração de exemplo para o Kiro IDE
    │   └── logs_legacy.json           resposta real do Elasticsearch (fora do Git: pode ter dado de cliente)
    ├── ValidacaoBat/scripts/          scripts antigos (.bat/.ps1) de clonagem e atualização de repos
    ├── Repositorios/                  fontes clonados do GitHub da organização (ver seção 7; fora do Git)
    │   ├── <Produto>/<Módulo>/[<Submódulo>/]<repo>/   estrutura de pastas (repos não listados aqui)
    │   ├── .ignore                    regra `!*` + exclusões (corrige a visibilidade do ripgrep)
    │   ├── github-repos-cache.json    catálogo de todos os repos da org (name, sshUrl, descrição)
    │   ├── github-repos-equipes.json  equipes do GitHub de cada repo
    │   ├── repos-status.json          clone local x GitHub (conferido a cada 3 h)
    │   ├── taxonomia.json, manifest-movimentacao.csv   obsoletos (histórico de um workflow abortado)
    │   └── scripts/                   scripts da conta do Evan (único item de Repositorios no Git)
    │       ├── processar-pedidos-hub.ps1   executa clone/pull pedidos pela tela do Hub
    │       ├── validar-e-clonar-repos.ps1  trata REPO_NAO_ENCONTRADO e clona o que faltar
    │       ├── lib-estrutura.ps1           funções comuns (Get-Repos, Resolve-Pasta...)
    │       ├── gerar-equipes-github.ps1    gera github-repos-equipes.json (só leitura no GitHub)
    │       ├── clonar-repos-github.ps1     LEGADO (5 grupos antigos): não usar
    │       └── logs/                       pedidos-hub.jsonl, pedidos-hub-resultados.jsonl, logs (fora do Git)
    └── Produto Hub Especialistas IA/  O HUB
        ├── MANUAL-HUB-IA.md, GUIA-NAVEGACAO.md, MIGRACAO-GITLAB-PARA-GITHUB.md
        ├── .agents/tasks/             planos, verificações e revisões de cada entrega (ver 2.3)
        ├── Agentes/                   prompts-base e material de cada agente (ver 2.2)
        ├── docs/                      PROJETO.md, arquitetura.md, guardrails.md, roadmap.md
        ├── backlog/pendencias.md      pendências a validar
        ├── benchmark/                 casos e resultados de comparação de agentes
        ├── metricas/indicadores.md    dicionário dos indicadores
        ├── mockups/                   rascunhos de tela (home, curadoria, logs, kcs)
        ├── Material-Analise/          material de apoio (.docx/.pdf) usado na concepção
        ├── scripts/
        │   ├── hub-admin.ps1          comandos curtos de consulta/controle do Hub pela API
        │   ├── gerar-catalogo-disco.ps1    gera Agentes/catalogo-projetos.md a partir do disco
        │   ├── gerar-mapa-servicos.ps1     gera Agentes/mapa-servicos.md
        │   ├── gerar-catalogo-projetos.ps1 catálogo a partir do índice (legado, lento)
        │   └── indexar-repositorios.ps1    indexação antiga por script (não usar; o Hub indexa)
        └── app/
            ├── README.md
            ├── infra/nginx.conf       configuração do nginx (cópia ativa: conf\hub.conf do nginx)
            ├── api/                   BACKEND Node + TypeScript (ver 3.2)
            │   ├── .env               configuração e segredos (fora do Git; nunca lido pela LLM)
            │   ├── .env.example       modelo comentado das variáveis
            │   ├── src/               código-fonte
            │   ├── dist/              compilado (o serviço roda isto)
            │   ├── data/              estado persistente (usuários, auditorias, pausa da indexação, cache)
            │   ├── logs/              eventos.log, casos/<id>.jsonl, lacunas.jsonl, saída do serviço
            │   └── tmp/               temporários e backups (fora do Git)
            └── web/                   FRONTEND Angular (ver 3.3)
                ├── src/app/           páginas, componentes e serviços
                ├── public/marca/      logos oficiais da Senior
                └── dist/web/browser/  build servido pelo nginx
```

### 2.1 `.gitignore` da raiz (o que fica fora do Git)

| Regra | Motivo |
|---|---|
| `/Projetos/Repositorios/*` exceto `scripts/` | Os clones já estão no GitHub da empresa |
| `.env` | Credenciais do Hub |
| `node_modules/`, `dist/`, `.angular/`, `__pycache__/`, `app/api/tmp/` | Gerados e recriáveis |
| `.vscode/`, `.idea/`, `Thumbs.db`, `desktop.ini`, `*.tmp` | Configuração local e lixo de sistema |
| `mcp-logs-kiro/logs_legacy.json` | Log real do Kibana (pode ter dado de cliente) |
| `Repositorios/scripts/logs/` | Logs de execução gerados pelos scripts |

Consequência importante: o `.gitignore` escondia `Repositorios` do ripgrep. A regra `!*` no topo de
`Repositorios/.ignore` devolve a visibilidade (o ripgrep dá prioridade ao `.ignore`). Essa correção vale só na VM,
porque o arquivo está dentro de uma pasta ignorada pelo Git.

### 2.2 `Agentes/` (material lido pelos agentes)

| Item | Conteúdo |
|---|---|
| `Consulta Codigo/`, `Consulta Documentacao/`, `Consulta KCS/`, `Codigo x Documentacao/`, `Investigador Logs/`, `Criador Tarefas/`, `Sara curadoria/` | Prompt-base (`.md`) apontado pelo `prompt` de cada JSON em `Projetos/.kiro/agents` |
| `Sara curadoria/` | Também `contexto/` (processo de curadoria, guia KCS), `templates/` (parecer, KCS dúvida/incidente, ticket), `docs/`, `casos/` |
| `Criador Tarefas/referencia/` | Template oficial de abertura de issues da manutenção Senior X (11/2026) |
| `Base KCS/` | Artigos KCS exportados (sem acesso ao Zendesk) |
| `catalogo-compacto.md` | Gerado pelo Hub: repos por pasta real, com marca `[I]` = indexado. Usado nos prompts |
| `catalogo-projetos.md` | Catálogo completo gerado por `gerar-catalogo-disco.ps1` |
| `mapa-servicos.md` | Serviço do log (`kubernetes.labels.service`) → repositório |
| `escopo-produtos.md` | Quais repos cada produto usa (alvos e exclusões) |

Atenção: o prompt real enviado ao modelo é montado pelo backend (`guardrails.ts` e montadores de prompt). Os `.md`
de `Agentes/` são a base do agente; regras novas entram no código do Hub.

### 2.3 `.agents/tasks/` (histórico das entregas)

Cada entrega grande tem `plan.md`, `verification.md` e `review.md` (às vezes `design.md`, `relatorio*.md`).
Pastas existentes: `reorg-repos`, `reorg-estrutura`, `mover-repos`, `servico-lacuna`, `filtro-perfil`,
`criador-template`, `criador-anexos-campos`, `obrigatorios`, `lista-repos-atualizacao`,
`falhas-codigo-x-doc-20261203`, `integracoes-orquestracao`, além de relatórios soltos de casos e investigações
(`falhas-casos-20261203.md`, `caso-*.md`, `botoes-atualizar.md`, `docs-md-wikijs-relatorio.md`,
`erro-multi-anexos-investigador.md`, redefinição de senha).

### 2.4 Fora do workspace (só para referência)

| O quê | Onde |
|---|---|
| nginx | `C:\nginx-1.30.5` (config ativa `conf\hub.conf`) |
| nssm | `C:\Tools\nssm.exe` |
| Python do MCP de logs | `C:\Program Files\Python314\python.exe` |
| codebase-memory-mcp | `AppData\Local\Programs\codebase-memory-mcp` do usuário Evan |
| kiro-cli usado pelo serviço | perfil do LocalSystem (`systemprofile\AppData\Local\kiro-cli`), valor em `KIRO_CLI_BIN` |
| Índice de código do Hub | `systemprofile\.cache\codebase-memory-mcp` (próprio do serviço) |
| Sessões e logs do kiro-cli do serviço | `systemprofile\.kiro\sessions` e `systemprofile\.kiro\logs\<ts>\{kiro,mcp}.log` |
| Regras de permissão em vigor do Kiro IDE | `%USERPROFILE%\.kiro\workspace-roots\<hash>\permissions.yaml` |

---

## 3. Arquitetura

### 3.1 Visão de componentes

```mermaid
flowchart TD
    U[Analistas no navegador<br/>rede interna + VPN] -->|porta 80| N[nginx - serviço HubNginx]
    N -->|/ estático| W[Front Angular buildado<br/>app/web/dist/web/browser]
    N -->|/api proxy| A[Backend Node/TypeScript<br/>serviço HubAPI, porta interna]
    A --> F[Fila de análises<br/>services/fila.ts]
    F --> K[kiro-cli headless<br/>--agent --model --effort]
    K -->|LLM na nuvem do Kiro| M[(Modelo: claude-sonnet-5<br/>ou claude-haiku-4.5)]
    K --> MCP1[MCP logs-platform<br/>mcp_server_kiro.py]
    K --> MCP2[MCP logs-legacy<br/>mcp_server_kiro.py]
    K --> MCP3[MCP codebase-memory<br/>índice de código]
    K --> FS[Leitura de arquivos<br/>Projetos/Repositorios]
    K --> WEB[web_search / documentação]
    A --> L[(logs/ e data/<br/>eventos, casos, consumo, auditoria)]
    A --> IDX[Indexação automática<br/>indexacao.ts]
    IDX --> MCP3
    A -.arquivos append-only.-> T[Tarefa da conta do Evan<br/>processar-pedidos-hub.ps1<br/>clone / pull]
```

O backend não sabe "como" a IA é chamada: fala com um **adaptador** (`AGENT_ADAPTER`). Existem `kirocli`
(produção), `replay` (devolve respostas gravadas, para demo), `fila` (ponte semiautomática) e `llm` (reservado para
uma API de LLM corporativa no futuro, não implementado).

### 3.2 Backend (`app/api/src`)

| Arquivo | Papel |
|---|---|
| `server.ts` | Sobe o Express, CORS, rate limit, rotas, aquecedor do índice, verificação automática e mapa de arquivos |
| `env.ts`, `config.ts` | Carrega o `.env` e escolhe o adaptador |
| `routes.ts` | Rotas de análise: `/agentes`, `/agente/:id/analisar`, `/conversa/:id/mensagem`, `/curadoria/*`, `/tarefa/gerar`, `/fila/:id`, `/limite`, `/metricas`, `/health` |
| `auth.ts` | Cadastro, login, troca de senha, sessão de admin, gestão de usuários (`/auth/*`, `/admin/*`) |
| `monitor.ts` | Monitor de execuções (`/monitor/dados`, `/monitor/caso/:id`, `/monitor/caso/:id/encerrar`, `/monitor/stream` SSE) |
| `indexacao.ts` | Índice de código: fila de indexação, catálogo, pedidos dos agentes, lacunas, clone/pull/mover (`/indice/*`) |
| `adapters/kiro-cli-adapter.ts` | Chama o kiro-cli, acompanha ferramentas ao vivo, timeout, resposta parcial, consumo, filtros |
| `adapters/agent-adapter.ts`, `replay-adapter.ts`, `fila-adapter.ts`, `llm-adapter.ts` | Contrato e adaptadores alternativos |
| `domain/agentes.ts` | Catálogo dos cards e agentes |
| `domain/tarefa.ts` | Tipos de tarefa, pendências, score, validação e máscara de credenciais |
| `domain/parecer.ts` | Contrato JSON do parecer da curadoria |
| `domain/obrigatorios.ts` | Mensagem padrão de campos obrigatórios (400 antes de gastar IA) |

Serviços (`app/api/src/services`):

| Serviço | Papel | IA? |
|---|---|---|
| `guardrails.ts` | Regras comuns dos prompts: fontes, anti-devaneio, orçamento de ferramentas, acentuação, caminhos, marcas `REPO_NAO_ENCONTRADO`/`LACUNA_CODIGO`, perfil explicativo | Monta texto |
| `prompt-agentes.ts` | Prompt dos agentes de consulta e escolha do agente pela combinação de fontes | Monta texto |
| `prompt-investigador-logs.ts` | Prompt do investigador (etapa 1 de logs; primeira busca pronta) | Monta texto |
| `etapa2-investigador.ts` | Etapa 2: extrai serviço/primitiva da etapa 1, resolve o repo e monta o reforço | Código |
| `prompt-tarefa.ts` | Prompt do Criador de Tarefas (contratos de Incidente/Erro/Documentação e de Serviço) | Monta texto |
| `prompt-curadoria.ts` | Prompt da Curadoria Sara | Monta texto |
| `modelo.ts` | Modelo por fonte: `claude-sonnet-5` (robusto) ou `claude-haiku-4.5` (econômico); `KIRO_MODEL` força um só | Código |
| `fila.ts`, `concorrencia.ts` | Fila de espera e vagas simultâneas | Código |
| `repos-alvo.ts` | Sugere os repositórios-alvo do caso a partir do catálogo e do escopo | Código |
| `pistas-codigo.ts`, `mapa-arquivos.ts` | Busca textual do Hub (ripgrep) e mapa de nomes de arquivo | Código |
| `estrutura-repos.ts` | Descoberta dinâmica da estrutura de `Repositorios` | Código |
| `mover-repos.ts` | Mover repos entre pastas, com sonda de permissão e auditoria | Código |
| `sugestao-repos.ts` | "Você quis dizer" para nomes de repo inexistentes | Código |
| `lacuna-codigo.ts` | Detecta lacuna de código na resposta e grava alerta | Código |
| `filtro-resposta.ts`, `resposta-parcial.ts` | Remove caminho local, aplica perfil explicativo, monta resposta parcial no timeout | Código |
| `har.ts` | Lê o `.har` do F12 e lista método, rota, status e nomes de campos (nunca headers, cookies, tokens ou valores) | Código |
| `anexos.ts`, `extracao.ts`, `imagens.ts`, `upload.ts`, `zip-leve.ts` | Upload e extração de texto/imagens de txt, md, log, csv, json, pdf, docx, xlsx, png, jpg | Código |
| `usuarios.ts`, `admin-visao.ts` | Cadastro (senha com scrypt + salt), status, perfil, exclusão, visão do console | Código |
| `log.ts`, `metricas.ts`, `limite.ts`, `seguranca.ts` | Logs append-only, métricas e consumo, limite diário, sanitização de ids | Código |

### 3.3 Frontend (`app/web/src/app`)

| Rota / pasta | Tela |
|---|---|
| `/login`, `/cadastro` | Acesso e pedido de cadastro |
| `/` (`pages/home`) | "Seus especialistas" (cards) |
| `/chat/:id` | Chat com contexto contínuo (consulta e investigador) |
| `/agente/:id` | Execução de agente em página única |
| `/curadoria` | Curadoria Sara (upload + parecer) |
| `/tarefa` | Criador de Tarefas |
| `/admin-usuarios` | Console admin (protegido pelo segredo de admin): usuários, consumo, abas "Monitor de execuções" e "Índice de código" (`pages/indice`) |
| `/monitor` | Monitor de execuções avulso (também embutido no console) |
| `/admin`, `/em-breve/:id` | Telas antigas (rota mantida, sem link) |
| `core/` | `hub-api.service.ts`, `auth.service.ts`, `auth.guard.ts`, `auth.interceptor.ts`, `theme.service.ts`, `markdown.ts` (com `limparReferenciasLocais` e `copiarTexto`), `models.ts`, `obrigatorios.ts` |
| `shared/` | `icone`, `status-badge`, `specialist-card`, `anexos-caso` |

Identidade visual: tokens `--senior-*` em `src/styles.scss` com a paleta oficial (primária `#0E866A`), tema claro e
escuro (`ThemeService`, chave `hub_tema`), logos oficiais em `public/marca/`, marca d'água e rodapé da marca.

### 3.4 Infra e serviços

| Item | Detalhe |
|---|---|
| `HubAPI` | `node dist\server.js` em `app\api`, conta LocalSystem, via nssm |
| `HubNginx` | `nginx.exe -c conf\hub.conf`; serve o front e faz proxy de `/api` |
| nginx | `location /api/monitor/stream` com `proxy_buffering off` (SSE) antes de `/api/`; `proxy_read/send_timeout` 320 s |
| Build do back | `npm run build` (tsc) em `app/api` e depois restart do `HubAPI` |
| Build do front | `ng build` em `app/web` (não precisa restart) |

---

## 4. LLM, kiro-cli e agentes

### 4.1 Como o Hub chama a IA

O "motor" é o **kiro-cli headless** (sem tela), iniciado pelo backend a cada análise:

```text
kiro-cli chat --no-interactive --trust-all-tools --output-format stream-json
              [--require-mcp-startup] --agent <agente> --model <modelo>
              [--effort <low|medium|high|xhigh|max>] [--resume-id <sessionId>]
```

| Parâmetro | Origem | Observação |
|---|---|---|
| `--agent` | JSON em `Projetos/.kiro/agents` | Define ferramentas, MCPs e prompt-base |
| `--model` | `modelo.ts` | Código ou logs → `claude-sonnet-5`; só documentação/KCS → `claude-haiku-4.5`; `KIRO_MODEL` vence |
| `--effort` | `KIRO_EFFORT` | Raciocínio do modelo; valor configurado: `medium` |
| `--require-mcp-startup` | `AGENTES_ESPERAM_MCP` | Só começa com todos os MCPs prontos (evita a condição de corrida). Se o índice não subir, há 2a tentativa sem exigir |
| `--resume-id` | Chat | Continuação da conversa na mesma sessão |
| Pasta de trabalho | `KIRO_CWD` = `Projetos` | Por isso o kiro-cli lê `Projetos/.kiro/steering` e `Projetos/.ignore` |

Limites (nomes das variáveis no `.env`; valores não sensíveis):

| Variável | Valor padrão/atual | Efeito |
|---|---|---|
| `KIRO_TIMEOUT_MS` | 180 000 (3 min) | Teto por análise. Decisão do Evan: não aumentar |
| `KIRO_TIMEOUT_LOGS_MS` | 300 000 (5 min) | Teto do `investigador-logs` |
| `MAX_CHAMADAS_FERRAMENTA` | 12 | Orçamento de ferramentas no prompt (parada pedida na 10a; aviso de parar na 6a rodada) |
| `MAX_EXECUCOES_SIMULTANEAS` | 5 | Vagas de análise ao mesmo tempo (gargalo é a CPU na partida) |
| `KIRO_RUNFINISHED_GRACA_MS` | 5000 | Espera pelo fim do processo depois da resposta pronta |
| `KIRO_PARCIAL_MIN_CHARS` | 600 | Mínimo para aceitar resposta parcial no timeout |
| `KIRO_ENCERRAMENTO_GRACIOSO_MS` | 0 | Corte educado não traz consumo (testado), por isso 0 |
| `FILA_*` | tamanho 60, espera 15 min, trava 12 min, 90 s síncrono | Ver 6.1 |

Leitura do `.env`: deve ser feita na hora de usar. Ler `process.env` no topo de um módulo pega o valor antes do
`.env` carregar (bug já corrigido).

### 4.2 Agentes do kiro-cli (`Projetos/.kiro/agents`)

| Agente | Usado por | MCPs e ferramentas | Prompt-base |
|---|---|---|---|
| `consulta-codigo` | Consulta (fonte código) | codebase-memory (`search_graph`, `get_code_snippet`, `get_file_outline`, `query_graph`), `read_file`, `list_directory` | `Agentes/Consulta Codigo/consulta-codigo.md` |
| `consulta-documentacao` | Consulta (só documentação) | idem + web | `Agentes/Consulta Documentacao/...` |
| `consulta-kcs` | Consulta (só KCS) | idem + pasta `Base KCS` | `Agentes/Consulta KCS/...` |
| `codigo-x-documentacao` | Consulta (código + documentação) | idem, sem `search_code` e sem `file_search` | `Agentes/Codigo x Documentacao/...` |
| `investigador-logs-extracao` | Investigador, etapa 1 | só `logs-platform` e `logs-legacy` | `Agentes/Investigador Logs/...` |
| `investigador-logs` | Investigador, etapa 2 | logs + codebase-memory + leitura | `Agentes/Investigador Logs/...` |
| `criador-tarefas` | Criador de Tarefas | só leitura (`read`) | `Agentes/Criador Tarefas/...` |
| `sara-curadoria` | Curadoria Sara | codebase-memory + leitura | `Agentes/Sara curadoria/sara-curadoria.md` |

Padrão de ferramentas: `read_file` + `list_directory`. Nunca o grupo `read` nos agentes de código (traz busca de
arquivos no workspace inteiro e causa timeout). `search_code` e `list_projects` foram removidos (lentos).

### 4.3 MCPs

| MCP | O que faz | Detalhes |
|---|---|---|
| `logs-platform` | Logs da Plataforma Senior X (OpenSearch, índice `logstash-*`, campo `log`) | `search_logs`, `get_full_log_details`, `get_business_context`, `search_kong_requests`, `correlate_kong_logstash` |
| `logs-legacy` | Logs do Legado HCM (Elasticsearch, índice `hcm-wildfly-*`, campo `message`) | Mesmo script, ferramentas com prefixo `legacy_` |
| `codebase-memory` | Índice de código (grafo de símbolos por repositório) | `search_graph` com UM nome simples e `project=` de um repo; `get_code_snippet`/`get_file_outline` ~0,2 s |

Os dois MCPs de logs rodam o mesmo `mcp_server_kiro.py` com `--tool-prefix` (`platform_` e `legacy_`) e o Python
por caminho absoluto. O índice do Hub é próprio do serviço (LocalSystem). O catálogo de 09/12/2026 registra
832 repositórios em 20 pastas, todos com índice (`[I]`).

### 4.4 Prompts e guardrails (o que o modelo recebe)

O prompt de cada execução é montado pelo backend **[código]** e combina:

1. Steering do kiro-cli (`Projetos/.kiro/steering`): padrões Senior, formato de referência de código, regra de
   Kibana só sob demanda.
2. Prompt-base do agente (`Agentes/<agente>/*.md`).
3. Guardrails do Hub (`guardrailsTexto`, `guardrailsCuradoria`, `instrucoesFontes`, `orcamento`): como consultar
   cada fonte, nunca grep na raiz, `project=` de 1 repo, até 4 buscas no índice, 1 `web_search` com
   `site:dev.senior.com.br` e no máximo 1 `web_fetch`, acentuação correta, caminhos só relativos ao repo, marcas
   técnicas.
4. Contexto montado pelo Hub: repositórios-alvo, pistas de código, campos e anexos do caso, data/hora de Brasília
   (investigador), perfil do solicitante.

Portal de APIs validado pela equipe: `https://dev.senior.com.br/apis_publicas/`. As páginas de domínio são montadas
por JavaScript e falham no `web_fetch`.

---

## 5. Fluxos principais (o que é IA e o que é código)

### 5.1 Consulta de Rotina de Produto (chat)

| Etapa | Quem faz |
|---|---|
| Validação de campos obrigatórios (400 antes de gastar IA) | [código] |
| Fila e vaga (1 análise por analista) | [código] |
| Extração de anexos e OCR de imagens/PDF | [código] |
| Escolha do agente pelas fontes e do modelo | [código] |
| Repositórios-alvo (`repos-alvo.ts`) e pistas de código (`pistas-codigo.ts`, ~8 s) | [código] |
| Pesquisa nas fontes e escrita da resposta | **[IA]** |
| Remoção da linha `LACUNA_CODIGO`, filtro de caminho local, perfil explicativo | [código] |
| Registro de consumo, lacuna e eventos | [código] |
| Mensagens seguintes do chat (`--resume-id`) | **[IA]** (não conta de novo no limite diário) |

### 5.2 Investigador de Logs (duas etapas)

```mermaid
sequenceDiagram
    participant A as Analista
    participant H as Hub (código)
    participant E1 as investigador-logs-extracao (IA)
    participant E2 as investigador-logs (IA)
    A->>H: ID, tenant, primitiva, mensagem, período (Brasília)
    H->>H: converte período para UTC e monta a PRIMEIRA BUSCA pronta
    H->>E1: prompt etapa 1 (só MCPs de logs)
    E1-->>A: evidências (service, module, primitive, contextId) + pergunta "analisar o código?"
    A->>H: "Sim, analisar o código-fonte"
    H->>H: etapa2-investigador.ts: serviço -> repo (mapa-servicos), repos-alvo, pistas
    H->>E2: prompt etapa 2 com evidências reenviadas
    E2-->>A: causa provável com código e documentação
```

- Etapa 1 **[IA]**: só logs, sem índice de código, sobe em ~3 s e termina em cerca de 1 minuto nos testes.
- Etapa 2 **[IA]**: cruza código e documentação no repo indicado; nunca grep na raiz.
- Kong (Plataforma): `search_kong_requests` e `correlate_kong_logstash` para erros HTTP.

### 5.3 Criador de Tarefas

| Etapa | Quem faz |
|---|---|
| Tela com 3 opções (Incidente/Erro com alternância, Serviço, Documentação) e campos do template | [código] |
| Leitura do `.har` (até 40 MB) sem headers, cookies, tokens nem valores | [código] |
| Uma única chamada para estruturar o rascunho (JSON) e a simulação interna | **[IA]** |
| Validação, pendências obrigatórias e não obrigatórias, score e status | [código] |
| Montagem no template oficial `[######### TÍTULO #########]`, prints na seção indicada | [código] |
| "Revisar e copiar" (HTML + prints, com alternativa para HTTP) | [código] |
| "Ajustar campos e gerar de novo" | **[IA]** (nova chamada, conta no limite diário) |

Templates:
- **Incidente/Erro e Documentação**: Identificação, Artefatos (Ambiente, Tenant, Cliente/Código, Contexto, sem
  CNPJ), Impacto, Detalhamento, Ambiente, Frequência, Logs/Evidências, Integração, Simulação.
- **Serviço** (exceção, prompt menor): USE QUANDO FOR SERVIÇO, Identificação, Origem do problema, Descrição do
  serviço solicitado, Impacto ao cliente (Operacional, Legal, Financeiro, Negócio) e Evidências.

### 5.4 Curadoria Sara

Upload do ticket original, do ticket de curadoria e anexos **[código]** → análise contra ticket, código,
documentação e KCS **[IA]** → parecer JSON validado e exibido em cartões **[código]** → feedback do curador
(`/curadoria/feedback`) **[código]**. Não aceita resposta parcial (JSON cortado quebraria o parse).

### 5.5 Timeout e resposta parcial

Ao atingir o teto, o adaptador:
1. entrega a resposta se ela já estiver completa;
2. senão, mata a árvore de processos sem esperar o fim do processo;
3. nos agentes de texto, entrega o que já foi escrito (mínimo 600 caracteres a partir de um título) com o aviso
   "Resposta parcial";
4. senão, devolve 504 com `sessionId` e o resumo do que foi pesquisado.

Tudo isso é **[código]**. Execução cortada não traz consumo informado pelo Kiro e entra como "sem medição".

---

## 6. Funções de apoio do Hub

### 6.1 Fila e concorrência **[código]**

- Middleware `filaDeAnalise` nas rotas de análise. Com vagas cheias, espera em ordem de chegada (antes: 503).
- Uma análise por analista ao mesmo tempo (409 com mensagem clara; `FILA_UMA_POR_USUARIO=false` desliga).
- Modo assíncrono das telas: 202 com `filaId` e posição; a tela consulta `GET /api/fila/:id` a cada 2 s.
- A fila fica em memória: restart do `HubAPI` apaga quem espera (a tela pede para enviar de novo).

### 6.2 Monitor de execuções **[código]**

- Aba do console admin e rota `/monitor`, protegidos pelo segredo de admin (header; no SSE vai por `?k=`).
- Lista os 300 casos mais recentes: em andamento, concluídos, erros, recusados, interrompidos (sem atividade
  há mais de 6 min). Filtros por status, agente, usuário, período e busca aproximada.
- Linha do tempo por caso com frase em português de cada ferramenta (`ferramenta_inicio`/`fim`, marca LENTA
  acima de 20 s), eventos `pensando`, `escrevendo_resposta`, `partida`, `timeout`, `consumo`, `lacuna_codigo`.
- "Copiar (.md)" e "Marcar como encerrado" (só acrescenta o evento `encerrado_manual`).

### 6.3 Consumo de créditos e métricas **[código]**

- Fonte oficial: `usage_summary` gravado pelo kiro-cli na sessão. Toda execução grava o evento `consumo`
  (`medido=sim|nao`, fonte, desfecho).
- Console: consumo por usuário, agente e dia; valor de referência em US$ (`PRECO_CREDITO_USD`); conferência com o
  total da conta Kiro lançado à mão (diferença = uso fora do Hub).
- `GET /api/metricas` e `metricas/indicadores.md` definem os indicadores.

### 6.4 Índice de código e indexação automática **[código]**

- O Hub indexa com `codebase-memory-mcp cli index_repository`, um repo por vez (repo grande ~225 s).
- Verificação automática dentro do serviço: 2 min após subir e a cada 15 min (`CBM_VERIFICACAO_MIN`) enfileira repo
  sem índice ou atualizado. Pausa durante análises. Repo lido por um agente sem índice vai para a frente da fila.
- Interruptor persistente: arquivo `app/api/data/indexacao-auto-pausada.json` (existe = pausada). Botão na aba e
  `hub-admin.ps1 -Acao pausar-indexacao|retomar-indexacao`. No momento desta revisão o arquivo não foi encontrado
  (indexação automática ativa; não conferido pela API).
- Aquecedor (`iniciarAquecedorIndice`): mantém uma sessão do codebase-memory aberta; `CBM_AQUECEDOR=false` desliga.
- Rotas: `/indice/status`, `/indice/reindexar`, `/indice/parar`, `/indice/catalogo`, `/indice/estrutura`,
  `/indice/solicitar`, `/indice/mover`, `/indice/pasta`, `/indice/auto`, `/indice/pedidos`,
  `/indice/pedidos/descartar`, `/indice/lacunas/:id/tratar`.

### 6.5 Pedidos dos agentes e lacunas de código **[código]**

- `REPO_NAO_ENCONTRADO: <nome>` na resposta vira pedido. O Hub resolve o nome no catálogo do GitHub, mostra a
  situação (indexado, na fila, aguardando clone, não existe) e sugestões "Você quis dizer" (`sugestao-repos.ts`).
- Descarte append-only em `data/pedidos-descartados.jsonl`; o mesmo nome reaparece se for pedido de novo.
- `LACUNA_CODIGO: <faltou> | analisado: <repos> | candidato: <repo>` (ou frase de "não localizado" com termo de
  código) vira alerta "lacuna de código" em `logs/lacunas.jsonl`. A linha é removida do texto exibido. Some
  sozinha quando os candidatos faltantes forem clonados e indexados; senão, "Marcar como tratada".
- A detecção por frase é heurística: pode ter falso positivo ou negativo.

### 6.6 Filtro de resposta e perfil por usuário **[código]**

- `filtro-resposta.ts` remove links `vscode:`/`file:` e caminhos da máquina, reduzindo para
  `repo/.../Arquivo (linha N)`. O front repete a defesa (`limparReferenciasLocais`).
- Perfil `completa` ou `explicativa` por usuário (definido no console, lido do usuário autenticado). O explicativo
  pede ao modelo e filtra em código: sem blocos de código, nomes de arquivo ou linhas. Economiza só tokens de saída
  (ganho não medido). Não vale para Criador de Tarefas, curadoria e etapa 1 do investigador.

### 6.7 Usuários e acesso **[código]**

- Cadastro entra como pendente; o administrador aprova, bloqueia, redefine senha (senha temporária com troca
  obrigatória), muda o perfil de resposta ou exclui (com confirmação do nome e auditoria append-only).
- O "administrador" é o `ADMIN_SECRET` do `.env`, não um usuário cadastrado.
- Senhas guardadas com scrypt + salt. Rate limit na troca de senha. `LIMITE_DIARIO` opcional por usuário.

### 6.8 Script `hub-admin.ps1` **[código]**

Ações: `status`, `downloads`, `pedidos`, `estrutura`, `consumo` (leitura); `pausar-indexacao`,
`retomar-indexacao`, `parar-fila`, `aguardar-retomada`, `mover`, `nova-pasta`, `restart` (recusa se houver
kiro-cli rodando); `teste-fila` (sem IA) e `teste-analise` (gasta de 1 a 3 créditos). O segredo é lido por dentro e
nunca exibido.

---

## 7. Regras de gestão e análise dos repositórios

### 7.1 Estrutura

- `Projetos/Repositorios/<Produto>/<Módulo>/[<Submódulo>/]<repo>`.
- **Repo = pasta com `.git` em qualquer profundidade. Pasta sem `.git` = estrutura.** Nenhum código, script ou
  prompt pode assumir 2 níveis.
- Produtos no 1o nível: `Gestao de pessoas HCM X`, `Gestao de pessoas HCM XT`, `Integrador HCM`,
  `Plataforma Senior X`, `Wiipo`. "Folha X" é módulo de HCM X (a pasta antiga `Gestao de pessoas HCM Folha X` não
  existe mais e não deve ser recriada).
- Caminhos **sem acento** (o codebase-memory não indexa caminho com acento).
- Ignorados na descoberta: `scripts`, `node_modules`, `logs` e nomes iniciados por `.`.
- Pasta nova de módulo: criar a pasta vazia (ou pela tela, "Nova pasta"); o Hub enxerga sozinho.

### 7.2 Descoberta dinâmica

`services/estrutura-repos.ts` (`descobrirRepos`, `localizarRepo`, `repoDoCaminho`, `arvoreEstrutura`,
`validarPastaDestino`, `nomeProjeto`; cache de 20 s) é a fonte única. Indexação, catálogo, repos-alvo, pistas,
mapa de arquivos e filtro de resposta dependem dele. Nos scripts, o equivalente é `lib-estrutura.ps1`
(`Get-Repos`, `Resolve-Pasta`). Sempre localizar o repo pelo **nome**, em qualquer profundidade.

### 7.3 Nomes corretos (Remuneração e grafias)

- O motor de remuneração (validação da política salarial, decisão Alertar/Bloquear) é **`snr-remuneracao-backend`**.
  **`snr-hcm-remuneration-backend` não existe.**
- Os repos de Remuneração estão em `Gestao de pessoas HCM X/Gestao de remuneracao/` (catálogo de 09/12/2026):
  `snr-remuneracao-backend`, `snr-remuneracao-frontend`, `snr-remuneracao-pre-processamento-backend`,
  `snr-remuneration-batch-backend`, `snr-remuneration-e2e-test`, `snr-hcm-remuneration-proposal-backend`,
  `snr-hcm-remuneration-proposal-frontend`, `snr-hcm-remuneration-bonus-backend`,
  `snr-hcm-remuneration-analytics-backend`, `snr-hcm-remuneration-commons`, `snr-hcm-remuneracao-dpsi-config`.
- A grafia é inconsistente: `remuneration` (inglês) x `remuneracao` (português), prefixo `snr-hcm-` x `snr-`.
  Antes de concluir que um repo não existe, testar as duas grafias e conferir em `github-repos-cache.json`.
- Regra "data limite para apresentação de propostas": critério `closingDate` (`CriterionExceptionType.CLOSING_DATE`),
  configurado por motivo da proposta na Política Salarial. `WagePolicyUtils.throwExceptionIfDeny()` só bloqueia
  quando o critério é inválido **e** a regra é `DENY`; com "Alertar", não bloqueia.

### 7.4 Catálogos e mapas

| Arquivo | Quem gera | Uso |
|---|---|---|
| `Repositorios/github-repos-cache.json` | `processar-pedidos-hub.ps1` (no máximo a cada 3 h, só sobrescreve se vier completo) | Nome exato de qualquer repo da organização |
| `Repositorios/github-repos-equipes.json` | `gerar-equipes-github.ps1` (manual, ~5 min, só leitura) | Visão virtual por equipe na aba Índice |
| `Repositorios/repos-status.json` | `processar-pedidos-hub.ps1` (`git ls-remote`, só leitura) | "Com atualização no GitHub" |
| `Agentes/catalogo-compacto.md` | Hub | Lista por pasta real com `[I]`; vai no prompt |
| `Agentes/catalogo-projetos.md` | `gerar-catalogo-disco.ps1` | Catálogo completo |
| `Agentes/mapa-servicos.md` | `gerar-mapa-servicos.ps1` | Serviço do log → repo (aliases pt/en) |
| `app/api/data/lista-arquivos.txt` + `.sig` | `mapa-arquivos.ts` (`rg --files`, ~25 s, a cada 3 h ou quando a estrutura muda) | Pistas por nome de arquivo |

### 7.5 Marcas técnicas na resposta do agente

- `REPO_NAO_ENCONTRADO: <nome>`: só com nome que exista no catálogo ou no mapa. Se não souber, escrever o
  serviço/termo como apareceu, sem inventar `snr-`.
- `LACUNA_CODIGO: ...`: achou o repo-base, mas não a regra (ver 6.5).
- As marcas ficam em ASCII de propósito (os detectores dependem delas).

### 7.6 Regras de busca (desempenho)

- **Nunca grep na raiz** (`Projetos` ou `Repositorios`): são centenas de milhares de arquivos; o ripgrep do kiro-cli
  tem limite de ~30 s, cai num modo lento e estoura o teto.
- Sempre `path=` de **um** repo do catálogo; no índice, `project=` de um repo e `result_limit=10`.
- `search_graph` com um nome simples por chamada, sem `(?i)`, `|` ou `.*` (regex custa ~30 s).
- Não usar `list_projects` (~90 s) nem `search_code` sem `project` (varre todos os repos).
- Os arquivos `.ignore` (`Projetos/.ignore` e `Repositorios/.ignore`) não podem ser removidos. Não colocar
  `/Repositorios/` no `.ignore` (o grep do agente passaria a achar 0 arquivos).
- `nomeProjeto()` tira o "-" final: ao montar prefixo de `project=`, juntar o "-" à mão (bug já corrigido em
  `repos-alvo.ts`).

### 7.7 Repos-alvo, pistas e mapa de arquivos **[código]**

- `repos-alvo.ts`: cruza termos do caso com nomes do catálogo, seção do `escopo-produtos.md` e pasta citada;
  injeta "REPOSITÓRIOS-ALVO" com `project=` exato. É ponto de partida, não limite. Ignora URLs.
- `pistas-codigo.ts`: busca textual do Hub com o ripgrep (caminho em `RG_BIN`). Sem produto identificado, ranqueia
  repos pelos nomes de pastas/arquivos do mapa e lê o conteúdo de até 5 repos (limite de 8 s).
- `etapa2-investigador.ts` usa o mesmo caminho para o investigador.

### 7.8 Clone e atualização

- Pela tela (aba Índice > Repositórios): "Clonar e indexar" (com seletor de pasta da árvore real), "Atualizar do
  GitHub (pull)", "Reindexar agora".
- O Hub **não clona**: grava o pedido em `Repositorios/scripts/logs/pedidos-hub.jsonl`. A tarefa da conta do Evan
  ("Hub - Validar e clonar repos", a cada 30 min, com o Evan logado) roda `validar-e-clonar-repos.ps1`, que chama
  `processar-pedidos-hub.ps1`: clona exatamente na pasta escolhida, faz `pull --ff-only` (nunca descarta alteração
  local), grava o resultado em `pedidos-hub-resultados.jsonl` e para sozinho antes de 1 h.
- O Hub pode acionar a tarefa na hora (`schtasks /Run`), autorizado pelo Evan. A vigia de resultados (60 s)
  enfileira para indexação o que foi baixado.
- Uso manual: `validar-e-clonar-repos.ps1 -Nome <repo> [-Destino <pasta relativa>] [-DryRun]`.
- O Hub recusa destino com `..`, caminho absoluto, `\`, pasta oculta, `scripts`, dentro de repo ou repo já clonado.

### 7.9 Mover repos pela tela

- `services/mover-repos.ts` usa `renameSync` no mesmo volume: ou move inteiro ou não move nada. Nunca copia e
  apaga, nunca remove repo, nenhuma ACL é alterada.
- Antes, uma sonda cria e renomeia uma pasta vazia oculta para provar a permissão.
- Guardas por repo: sem `.git`, nome já existe no destino, na fila de indexação, pedido de clone/pull pendente,
  `.git/index.lock`, arquivo em uso (erro na hora do rename). Recusa tudo se houver análise rodando.
- Auditoria append-only em `app/api/data/movimentacoes.jsonl` (`repo_movido`, `pasta_criada`) e no `eventos.log`.
- A tela oferece pausar a indexação automática antes de mover (marcado por padrão).

### 7.10 Índice órfão e passo final de reindexação

- O nome do projeto no índice deriva do **caminho**. Repo movido fica com `.db` antigo (órfão) e sem `[I]` até
  ser reindexado no caminho novo.
- Passo final da reorganização: 1) parar a fila; 2) purgar `.db` órfãos **só pelo Hub** (pasta protegida do
  serviço; rotina ainda não existe); 3) retomar a indexação automática; 4) "Indexar o que falta"; 5) regenerar
  `catalogo-projetos.md` e `mapa-servicos.md`; 6) conferir `[I]` no `catalogo-compacto.md`.
- Estado em 09/12/2026: catálogo com 832/832 indexados. A purga dos órfãos não foi feita.

---

## 8. Segurança e operação da VM

Regras firmes (detalhe em `.kiro/steering/operacao-vm-seguranca.md`). A VM é monitorada pela infra da organização.

| Regra | Detalhe |
|---|---|
| Nada no SO sem autorização explícita do Evan | Proibido criar, alterar ou rodar tarefas agendadas, serviços, execução como SYSTEM, alteração de ACL/permissões e scripts privilegiados |
| Permitido sem pedir | Ler arquivos e logs, editar código e config do projeto, disparar análise pela API do Hub |
| Restart de serviço | `Restart-Service HubAPI`/`HubNginx` só quando um build ou config exigir, **avisando antes** o quê e por quê; antes conferir `Get-Process kiro-cli`, depois `/api/health` |
| Testar o Hub | Sempre pela API. O que não der pela API: pausar e pedir ao Evan para testar pela tela |
| Permissões | Basear-se só no usuário do Evan; não envolver contas de terceiros nem mexer em permissões cruzadas (tratativa da infra) |
| Segredos | Ficam no `.env` (fora do Git). A LLM do Kiro IDE é proibida de ler `**/.env` (regra `deny`) |
| Permissões do Kiro IDE | Leitura e busca liberadas; comandos que gravam, apagam, mexem em serviço, tarefa, ACL, registro, `git push/reset` ou instalam pacotes pedem aprovação |
| Rotina de build do back | `tsc` → `POST /indice/parar` e esperar `rodando=false` → restart do `HubAPI` → a verificação automática retoma em ~2 min |

Defesas no Hub: login e aprovação manual, sanitização de ids, CORS restrito, rate limit (~120 req por janela),
limite de corpo de 1 MB, logs append-only, máscara de credenciais nos textos de tarefa, `.har` sem headers e
valores, filtro de caminho local, nenhum agente com escrita.

---

## 9. Problemas resolvidos e lições

| Problema | Causa | Solução |
|---|---|---|
| Análises sem iniciar (falha de spawn) | Atualização moveu o kiro-cli para o perfil do LocalSystem | Conferir `KIRO_CLI_BIN` e reiniciar o `HubAPI` |
| `PromptFileError` no agente | kiro-cli recusa `file://` absoluto | `file://` relativo à pasta do JSON |
| `AgentFileFormatError` | `Set-Content -Encoding UTF8` do PowerShell 5.1 grava BOM | Gravar JSON de agente em UTF-8 sem BOM |
| MCP de logs não sobe como serviço | PATH do LocalSystem diferente | Python por caminho absoluto |
| Buscas na Plataforma davam 0 | Dois MCPs do mesmo script com nomes de ferramenta iguais | `--tool-prefix` (`platform_`, `legacy_`) |
| "Ferramentas de log não disponíveis" (intermitente) | Conversa começava antes de os MCPs conectarem | `--require-mcp-startup` + agente de extração só com MCPs de logs |
| Modelo dizia não ter ferramenta | Teste manual sem `--model` usava modelo fraco | Testar pela API do Hub (modelo robusto por execução) |
| Timeout do investigador | grep na raiz com ~150 mil arquivos | `.ignore` + prompt com `path=` de 1 repo + investigador em 2 etapas |
| Timeout do código x documentação | `file_search`/`grep_search` amplos; contexto crescendo por rodada; regex no índice | Ferramentas restritas no JSON, `MAX_CHAMADAS_FERRAMENTA=12`, repos-alvo, `search_code` removido |
| Modelo não terminava de responder | Raciocínio interno longo | `KIRO_EFFORT=medium`; registro de `pensando`/`escrevendo_resposta` |
| Timeout do consulta-codigo (02-03/12) | `project=` mal montado (faltava "-"); partida de ~50 s | Correção em `repos-alvo.ts`; aviso de partida e parada na 6a rodada no `orcamento()` |
| Resposta perdida no timeout | Texto já escrito era descartado; espera pelo `close` de até 2 min | Resposta parcial com aviso e corte determinístico |
| "Hub ocupado" (503) | Contador preso e `MAX_EXECUCOES_SIMULTANEAS=1` | Fila com espera, 5 vagas, 1 por analista |
| `.env` ignorado | Constantes lidas antes do `.env` carregar | Ler `process.env` na hora de usar |
| Pistas de código sempre "0 termos" | `rg.exe` não achado pelo LocalSystem | `RG_BIN` apontando para o ripgrep do Kiro IDE |
| Índice vazio para o Hub | Índice do Evan inacessível ao serviço (checagem de permissão) | Índice próprio do Hub + indexação pelo próprio serviço |
| Texto da IA sem acento | Prompts escritos sem acento; o modelo imita | Prompts e exemplos acentuados + regra de acentuação |
| Link `vscode://file/C:/Users/...` na resposta | Steering `formato-resposta-codigo.md` mandava gerar o link | Steering reescrito + filtro em código no back e no front |
| Agente inventava nome de repo | Sem validação do nome | Regra de prompt + "Você quis dizer" + descarte |
| Copiar não funcionava | `navigator.clipboard` não existe em HTTP | `copiarTexto`/`copiarHtml` com alternativa `execCommand` |
| ripgrep via só 1 arquivo em `Repositorios` | `.gitignore` da raiz escondia a pasta | `!*` no topo de `Repositorios/.ignore` |
| Clone Java com "Filename too long" | Limite de 260 caracteres do Windows | Caminhos longos habilitados |

Lições gerais:
- Regra de prompt sozinha não basta: o que trava precisa de defesa em código ou na configuração do agente.
- Mudança de formato de resposta: procurar também em `Projetos/.kiro/steering` (vence o prompt do Hub).
- Medir antes de mudar: `Request payload` no `kiro.log`, eventos `partida` e `ferramenta_*` no log do caso.

---

## 10. Pendências conhecidas

| Pendência | Situação |
|---|---|
| Botão "Continuar de onde parou" no chat após timeout | Back devolve `sessionId` e resumo; front não implementado; retomada de sessão cortada não testada |
| Higiene do indexador (suspender repo que falha sempre, prioridade baixa do processo) | Planejado em `falhas-codigo-x-doc-20261203/plano.md`, não implementado |
| Parada forçada por contagem de chamadas | Hoje só prompt; decisão do Evan |
| Purga dos `.db` órfãos do índice | Exige rotina nova pelo Hub, com autorização |
| Novo portal de APIs da Senior | Atualizar a URL quando a equipe concluir a migração |
| Notificação externa (Teams/e-mail) | Não implementada; aguarda decisão |
| Colagem do Criador de Tarefas no Azure (HTML + prints) | Validar com o Evan |
| `snr-mcp-logs` oficial | Não migrado: não cobre o Kibana legado HCM e exige instalação privilegiada |
| MCP "mission-control" | Não encontrado na organização; aguarda nome/link |
| Confirmar repositório do projeto como privado e política de uso de conta pessoal | Ver `.kiro/README-VERSIONAMENTO-GITHUB.md` |
| Arquivo solto `Projetos/Produto` | Log de build gerado por engano; pode ser apagado |
| Tons de azul antigos em algumas telas | Detalhe visual pendente da migração para a marca |
| Eficácia de regras só de prompt (acentuação, perfil explicativo, parada na 6a rodada) | Só verificável em análises reais |

---

## 11. Glossário

| Termo | Significado |
|---|---|
| IA / LLM | Modelo de linguagem que lê o pedido e escreve a resposta. Cada chamada gasta crédito da conta Kiro |
| Crédito | Unidade de cobrança do Kiro por execução |
| kiro-cli headless | Versão de linha de comando do Kiro, chamada pelo Hub sem tela |
| Agente | Configuração do kiro-cli (JSON) com prompt, ferramentas e MCPs permitidos |
| Prompt | Texto de instruções enviado ao modelo |
| Guardrail | Regra fixa do prompt que limita o comportamento do agente |
| Steering | Arquivo `.md` de regras sempre carregado pelo Kiro (IDE ou kiro-cli) |
| MCP | "Model Context Protocol": servidor que oferece ferramentas ao modelo (ex.: buscar logs) |
| Índice de código | Base pré-calculada dos símbolos do código para busca rápida (codebase-memory) |
| Índice órfão | Índice gravado com o caminho antigo de um repo que foi movido |
| ripgrep / grep | Ferramenta de busca de texto em arquivos |
| Repos-alvo / pistas | Repositórios e trechos sugeridos pelo Hub antes de chamar a IA |
| Fila | Ordem de espera das análises quando as vagas estão ocupadas |
| SSE | Canal em que o servidor envia atualizações ao navegador em tempo real (monitor) |
| `.har` | Arquivo exportado do F12 do navegador com as chamadas de rede |
| Tenant | Identificador do ambiente de um cliente na Plataforma Senior X |
| Primitiva | Nome de uma operação de API da Plataforma Senior X |
| KCS | Base de conhecimento (artigos de suporte) |
| nssm | Ferramenta que transforma um programa em serviço do Windows |
| Append-only | Arquivo em que só se acrescenta linha; nada é apagado ou reescrito |

---

## 12. Perguntas prováveis na apresentação

- **A IA altera algo?** Não. Todos os agentes são somente leitura; a decisão é do analista.
- **De onde vêm as respostas?** Do código clonado do GitHub da organização (índice e leitura direta), da
  documentação oficial, da base KCS e dos Kibanas, com a evidência citada.
- **Qualquer um usa e gasta crédito?** Não. Login com aprovação manual; consumo medido por usuário e agente.
- **E se a análise demorar?** Teto de 3 minutos (5 no investigador). Se estourar, o Hub entrega o que já estava
  escrito ou explica o que foi pesquisado.
- **Por que confiar?** O agente cita fontes reais e marca o que não confirmou; as falhas viram alertas (lacunas,
  pedidos de repo) que o administrador acompanha no console.
- **Escala para o time?** Sim, com fila e 5 vagas simultâneas. O limite prático é a CPU da VM na partida das
  análises.
