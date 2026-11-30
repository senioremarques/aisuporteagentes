# Guia de Navegação do Projeto — para você se achar

Documento feito **para você (Evan)** entender onde está cada coisa, inspecionar os
dados brutos e validar o que a LLM alterou. Não é para apresentação; é o seu mapa.

Três partes:
1. **Mapa do projeto** — o que é cada pasta/arquivo.
2. **Dados brutos** — onde o kiro-cli e os serviços guardam estado/logs e como olhar.
3. **Como validar** — conferir os arquivos principais, os guardrails e o que mudou.

Raiz de tudo na VM: `C:\Users\Evan.Marques\Desktop\Workspace\Projetos`
(no texto abaixo, chamo de **RAIZ**).

---

## 1. Mapa do projeto

```
RAIZ\
├── APRESENTACAO-HUB-IA.md         # pitch do projeto (gestão)
├── COMPILADO-DEPLOY-VM.md         # como o deploy foi feito na VM
├── .kiro\                         # config do Kiro NESTE workspace
│   ├── agents\*.json              # DEFINIÇÃO dos agentes (ferramentas, MCP, prompt)
│   └── steering\*.md              # regras sempre ativas (padrões Senior, design, formato)
├── mcp-codebase\                  # instalador do MCP de código (install.ps1)
├── mcp-logs-kiro\                 # MCP de logs do Kibana (mcp_server_kiro.py)
├── Repositorios\                  # os 444 repos de produto (clonados do GitHub, snr-*)
│   └── <Produto>\<repo>\          # 5 pastas: Gestao de pessoas HCM X / Folha X / XT /
│                                  #           Integrador HCM / Plataforma Senior X
│                                  # (SEM acento: o codebase-memory exige caminho sem acento)
└── Produto Hub Especialistas IA\  # O HUB EM SI
    ├── MANUAL-HUB-IA.md           # guia operacional + estado atual (seção 8)
    ├── GUIA-NAVEGACAO.md          # ESTE arquivo
    ├── Agentes\                   # PROMPTS e material dos agentes
    │   ├── Consulta Codigo\consulta-codigo.md       # o "cérebro" (prompt) do agente
    │   ├── Consulta Documentacao\, Consulta KCS\, Codigo x Documentacao\
    │   ├── Investigador Logs\, Criador Tarefas\, Sara curadoria\
    │   ├── Base KCS\              # artigos KCS exportados (sem Zendesk)
    │   ├── catalogo-projetos.md   # MAPA dos repos no disco (usado na busca de código)
    │   └── escopo-produtos.md     # quais repos cada produto usa (alvos e exclusões)
    ├── docs\
    │   ├── PROJETO.md             # documento técnico completo (agentes, guardrails, custo)
    │   ├── arquitetura.md         # arquitetura + papel do orquestrador
    │   ├── guardrails.md          # as REGRAS dos agentes (IDs: COD, ORQ, SEG...)
    │   └── roadmap.md             # o que foi feito e o que falta
    ├── scripts\
    │   ├── gerar-catalogo-disco.ps1       # gera o catálogo A PARTIR DO DISCO (rápido; é o usado)
    │   ├── indexar-repositorios.ps1       # indexa os repos no codebase-memory (chama o de disco no fim)
    │   └── gerar-catalogo-projetos.ps1    # gera o catálogo a partir do ÍNDICE (lento; legado)
    └── app\
        ├── api\                   # BACKEND (Node/TypeScript) — o orquestrador
        │   ├── .env               # TODA a configuração (chaves, modelo, limites)
        │   ├── src\               # código-fonte (você edita aqui)
        │   ├── dist\              # código compilado (o serviço roda ISTO)
        │   └── logs\              # logs das análises e do serviço (ver parte 2)
        ├── web\                   # FRONTEND (Angular)
        │   ├── src\app\pages\     # as telas (home, chat, curadoria, tarefa, admin)
        │   └── dist\web\browser\  # front compilado (o nginx serve ISTO)
        └── infra\nginx.conf       # config do nginx (serve o front + proxy /api)
```

### Os arquivos que mais importam (onde a lógica vive)

| Quero entender... | Abra este arquivo |
|---|---|
| O que um agente é/faz (ferramentas, MCP) | `.kiro\agents\<agente>.json` |
| O "cérebro" (prompt) de um agente | `Agentes\<Pasta>\<agente>.md` |
| As regras comuns a todos (anti-devaneio, busca, custo) | `app\api\src\services\guardrails.ts` |
| Como o backend escolhe o agente por fonte | `app\api\src\services\prompt-agentes.ts` (`resolverAgenteConsulta`) |
| Qual modelo (Sonnet/Haiku) por fonte | `app\api\src\services\modelo.ts` |
| Como o backend chama o kiro-cli | `app\api\src\adapters\kiro-cli-adapter.ts` |
| As rotas da API (incl. o chat) | `app\api\src\routes.ts` |
| A tela de chat | `app\web\src\app\pages\chat\` |
| Toda a configuração | `app\api\.env` |

---

## 2. Dados brutos (kiro-cli e serviços) — onde olhar

### 2.1 kiro-cli (o motor de IA)

| O quê | Onde | Como inspecionar |
|---|---|---|
| Binário | `C:\Users\Evan.Marques\AppData\Local\Kiro-Cli\kiro-cli.exe` | `kiro-cli --version` |
| Estado/sessões/telemetria | `C:\Users\Evan.Marques\AppData\Local\kiro-cli\` (`data.sqlite3`, `run\`, `knowledge_bases\`) | é interno do CLI; não editar à mão |
| Sessões de conversa salvas | geridas pelo CLI | `kiro-cli chat --list-sessions` (lista as conversas) |
| Config do Kiro no workspace | `RAIZ\.kiro\` (`agents`, `settings`, `sessions`, `logs`) | abrir os arquivos |
| Login/credencial | `C:\Users\Evan.Marques\.aws\sso\` e `.kiro\` | gerido pelo login; não versionar |
| Modelos disponíveis | — | `kiro-cli chat --list-models` |

> Dica: para testar o motor isolado (sem o backend), rode uma pergunta trivial:
> ```powershell
> "Responda apenas OK." | & "C:\Users\Evan.Marques\AppData\Local\Kiro-Cli\kiro-cli.exe" chat --no-interactive --trust-all-tools --output-format stream-json
> ```
> Se voltar um JSON com `"finalText":"OK"`, o motor está autenticado e funcionando.

### 2.2 Índice de código (codebase-memory)

| O quê | Onde | Como inspecionar |
|---|---|---|
| Binário do MCP | `C:\Users\Evan.Marques\AppData\Local\Programs\codebase-memory-mcp\` | `codebase-memory-mcp --version` |
| Índice gerado (grafo de código) | `C:\Users\Evan.Marques\.cache\codebase-memory-mcp\` | — |
| Quais repos estão indexados | — | `codebase-memory-mcp cli --quiet list_projects` |

> **Índice POPULADO: 444 repositórios indexados** (migração GitLab→GitHub concluída).
> `list_projects` mostra os 444 projetos. O agente de código usa o índice
> (`search_graph`/`get_code_snippet`) e, como complemento, leitura direta (fs_read).
> Atenção: `search_graph` exige o parâmetro `project` (o nome está em `catalogo-projetos.md`).
> Para reindexar: `scripts\indexar-repositorios.ps1 -Raiz <...>\Repositorios -Modo fast`.

### 2.3 Logs dos serviços (o que o Hub registrou)

| O quê | Onde |
|---|---|
| Log de cada análise (por caso) | `app\api\logs\casos\<caseId>.jsonl` |
| Log geral de eventos | `app\api\logs\eventos.log` |
| Saída/erro do serviço HubAPI | `app\api\logs\service-out.log` e `service-err.log` (há versões datadas = rotação do nssm) |
| Log do nginx | `C:\nginx-1.30.5\logs\error.log` e `access.log` |
| Log da indexação | `scripts\indexacao.log` |

> Comandos úteis:
> ```powershell
> Get-Content "app\api\logs\service-out.log" -Tail 20       # últimas linhas do backend
> Get-Content "app\api\logs\casos\<caseId>.jsonl"           # o que aconteceu numa análise
> Get-Service HubAPI, HubNginx                              # status dos serviços
> ```

---

## 3. Como validar (conferir o que foi feito)

### 3.1 Serviços no ar

```powershell
Get-Service HubAPI, HubNginx                                   # devem estar Running
Invoke-RestMethod http://127.0.0.1:3333/api/health             # backend responde?
(Invoke-WebRequest http://127.0.0.1/ -UseBasicParsing).StatusCode   # front via nginx = 200?
```

### 3.2 Catálogo de agentes (o que aparece na home)

```powershell
Invoke-RestMethod http://127.0.0.1:3333/api/agentes | Format-Table id, nome, ocultoNaHome
```
Devem aparecer 4 visíveis (consulta-rotina-produto, curadoria-sara, investigador-logs,
criador-tarefas) e os 4 de consulta como `ocultoNaHome=True` (roteados por trás).

### 3.3 Validar os GUARDRAILS (as regras dos agentes)

Os guardrails são o coração do comportamento. Para conferir o que o agente é instruído
a fazer:

- **Regras comuns** (anti-devaneio, busca, custo, segurança):
  `app\api\src\services\guardrails.ts` — leia a função `instrucoesFontes` (como busca
  código/doc/KCS) e `guardrailsTexto` (regras 1 a 9). As regras também estão descritas
  em linguagem de negócio em `docs\guardrails.md` (com IDs: COD-005 anti-devaneio,
  ORQ-001/002 orquestração, SEG, etc.).
- **Prompt de cada agente**: `Agentes\<Pasta>\<agente>.md`.
- **Depois de editar um guardrail**, o backend precisa recompilar:
  ```powershell
  cd "app\api"; npm run build; Restart-Service HubAPI
  ```
  (guardrails.ts é TypeScript → vira `dist\` → o serviço roda o `dist`).

### 3.4 Validar os AGENTES (definição e caminhos)

```powershell
# Nenhum caminho antigo (do note) deve restar nos agentes:
Select-String -Path "RAIZ\.kiro\agents\*.json" -Pattern 'Workstation|\.local/bin'
# (não deve retornar nada)
```
Cada `.kiro\agents\<agente>.json` deve ter: `prompt` apontando para o `.md` em
`Workspace\Projetos\...`, e o `command` do codebase-memory em
`AppData\Local\Programs\codebase-memory-mcp\`.

### 3.5 Validar uma mudança de código (fluxo geral)

Sempre que a LLM (ou você) mudar o backend ou o front:
1. **Build**: `cd app\api; npm run build` (backend) ou `cd app\web; npm run build` (front).
   Se compilar sem erro (`exit 0`), os tipos estão coerentes.
2. **Reiniciar** o serviço afetado: `Restart-Service HubAPI` (o nginx serve o front novo
   direto do `dist`, sem reiniciar).
3. **Testar** pelo navegador (`http://teste422.interno.senior.com.br`) ou pelo health.

### 3.6 Validar as proteções de segurança

Como conferir, você mesmo, que cada defesa está ativa (PowerShell):

```powershell
# 1) Rota sensível SEM login deve ser bloqueada (401):
try { Invoke-RestMethod http://127.0.0.1:3333/api/curadoria/log/qualquer } catch { $_.Exception.Response.StatusCode.value__ }
#    -> deve imprimir 401

# 2) Rate limiting (anti-flood): dispare mais que o teto e veja o 429:
1..140 | ForEach-Object { try { Invoke-WebRequest http://127.0.0.1:3333/api/health -UseBasicParsing | Out-Null; '200' } catch { $_.Exception.Response.StatusCode.value__ } } | Group-Object | Select-Object Name, Count
#    -> deve mostrar ~120 vezes "200" e ~20 vezes "429"

# 3) Limite de corpo: um JSON gigante deve ser recusado (413):
#    (teste opcional; o limite é 1mb em express.json)
```

Onde cada proteção vive no código:
- **Rate limit, limite de corpo, CORS:** `app\api\src\server.ts`.
- **Login, expiração de sessão (3h), aprovação:** `app\api\src\auth.ts` e
  `app\api\src\services\usuarios.ts` (a sessão guarda `criadaEm`; `usuarioPorToken`
  recusa se passou de `SESSAO_HORAS`).
- **Rotas protegidas:** procure `exigirUsuarioAprovado` em `app\api\src\routes.ts`.
- **Valores ajustáveis:** `app\api\.env` (`SESSAO_HORAS`, `RATE_LIMIT_*`, `BODY_LIMIT`,
  `LIMITE_DIARIO`, `MAX_EXECUCOES_SIMULTANEAS`).

> **Expiração de 3h:** quando a sessão passa de 3h, a próxima ação do usuário recebe
> 401 e o front o manda para o login automaticamente (interceptor em
> `app\web\src\app\core\auth.interceptor.ts`). Para mudar o tempo, ajuste
> `SESSAO_HORAS` no `.env` e reinicie o HubAPI.

### 3.7 Entender o que a LLM alterou (diff)

Se o projeto estiver sob Git (recomendado), o jeito mais honesto de ver o que mudou:
```powershell
cd "RAIZ"
git status            # arquivos alterados
git diff <arquivo>    # o que exatamente mudou num arquivo
```
Assim você confere cada alteração antes de aceitar — exatamente o controle que você quer.

---

## Resumo de "onde pergunto o quê"

- **"O que o Hub faz e como está?"** → `MANUAL-HUB-IA.md` (seção 8 = estado atual).
- **"Como foi montado na VM?"** → `COMPILADO-DEPLOY-VM.md`.
- **"Detalhe técnico (agentes, guardrails, custo)?"** → `docs\PROJETO.md` + `docs\guardrails.md`.
- **"Onde fica cada arquivo e dado bruto?"** → ESTE guia.
- **"O que falta?"** → `docs\roadmap.md`.
