# Hub de Especialistas IA — Manual Objetivo

Guia rápido e direto: o que é, como rodar, onde configurar, como funciona a
autenticação e como explicar.

Raiz do produto: `Produto Hub Especialistas IA/`
Backend: `Produto Hub Especialistas IA/app/api/`
Frontend: `Produto Hub Especialistas IA/app/web/`

### Mapa da documentação (qual arquivo ler para quê)

| Preciso de... | Arquivo |
|---|---|
| Visão rápida / apresentar o projeto | `Projetos/APRESENTACAO-HUB-IA.md` |
| Operar o Hub + estado atual (seção 8) | este arquivo (`MANUAL-HUB-IA.md`) |
| **Me localizar no projeto / dados brutos / como validar** | `GUIA-NAVEGACAO.md` |
| Como o deploy foi feito na VM | `Projetos/COMPILADO-DEPLOY-VM.md` |
| Detalhe técnico (agentes, guardrails, custo) | `docs/PROJETO.md` |
| Regras dos agentes (IDs) | `docs/guardrails.md` |
| O que falta (roadmap) | `docs/roadmap.md` |

---

## 1. O que é (em uma frase)

Plataforma web com agentes de IA que respondem às dúvidas do suporte validando no
código-fonte, na documentação oficial e na base de conhecimento, via Kiro CLI headless.

### Os agentes

A home mostra **4 cards** (os agentes de consulta foram unificados num só):

| Card na home | Use quando | Fontes |
|---|---|---|
| Consulta de Rotina de Produto | "O que essa rotina/tela faz? Está documentado? Existe artigo?" | Código, Documentação e/ou KCS — você escolhe por checkbox (nada fixo) |
| Curadoria Sara | "A resposta da Sara estava certa?" | Todas (você escolhe) |
| Investigador de Logs | "Qual a causa desse erro no Kibana?" | Logs (cruza com código e documentação automaticamente) |
| Criador de Tarefas | "Montar a tarefa do Azure a partir do ticket" | Fluxo próprio (template validado) |

**Card unificado "Consulta de Rotina de Produto":** substitui os quatro agentes de
consulta que antes eram cards separados (Consulta de Código-fonte, Consulta de
Documentação, Consulta de Base de Conhecimento e Validação Código × Documentação).
Nada vem marcado: o analista liga as fontes que precisar. O backend resolve, pela
combinação escolhida, qual agente especialista executa — os quatro continuam
existindo internamente (ver "Agentes internos" abaixo), apenas não aparecem como
card. Exige ao menos uma fonte marcada para liberar a análise.

**Agentes internos (roteados pelo card unificado):**

| Combinação de fontes marcadas | Agente executado |
|---|---|
| Código + Documentação | `codigo-x-documentacao` (de-para) |
| Código (com ou sem KCS) | `consulta-codigo` |
| Documentação (sem código) | `consulta-documentacao` |
| Apenas KCS | `consulta-kcs` |

**Não há acesso ao Zendesk**: a base KCS usa a pasta `Agentes/Base KCS` (artigos
exportados) e páginas públicas de `suporte.senior.com.br`.

### Seleção de modelo (custo × qualidade)

O modelo da LLM é escolhido **por agente/fonte**, de forma automática (centralizado em
`app/api/src/services/modelo.ts`):

| Agente / situação | Modelo | Custo |
|---|---|---|
| Consulta que envolve **código** | `claude-sonnet-5` (robusto) | 1.30x |
| Consulta **só documentação/KCS** (sem código) | `claude-haiku-4.5` (econômico) | 0.40x |
| Curadoria Sara, Investigador de Logs, Criador de Tarefas | `claude-sonnet-5` (robusto) | 1.30x |

Regra: análise que toca código exige o modelo robusto; leitura só de documentação/KCS
usa o econômico sem perda relevante. Para **forçar um único modelo** em todo o Hub,
preencha `KIRO_MODEL` no `.env` (ele vence a regra por-fonte); vazio = regra automática.

## 2. Como rodar (2 terminais)

**Backend** (porta 3333):
```
cd "Produto Hub Especialistas IA/app/api"
npm install          # 1a vez
npm run dev
```
**Frontend** (porta 4200):
```
cd "Produto Hub Especialistas IA/app/web"
npm install          # 1a vez
npm start            # local
npm run start:rede   # para colegas acessarem pela rede
```
Acesso local: `http://localhost:4200` · Rede: `http://SEU_IP:4200`

## 3. Onde configurar (arquivo .env do backend)

Arquivo: `app/api/.env` (nunca vai para o git). Principais chaves:

| Chave | Para que serve |
|-------|----------------|
| `AGENT_ADAPTER` | motor da análise: `kirocli` (real), `fila`, `replay`, `llm` |
| `KIRO_CLI_BIN` | caminho do `kiro-cli.exe` |
| `KIRO_API_KEY` | chave da conta Kiro (headless). **Só aqui, nunca no git** |
| `MAX_CHARS_TICKET` | teto de texto por ticket (menor = menos créditos) |
| `AUTH_ENABLED` | `true` exige login; `false` abre a API (dev) |
| `ADMIN_SECRET` | segredo para você aprovar usuários |
| `CORS_ORIGIN` | origens liberadas (vazio = todas, dev) |
| `KIRO_CWD` | raiz onde ficam os fontes (o agente roda a partir dela) |
| `KIRO_TIMEOUT_MS` | tempo máximo por análise (padrão 5 min) |
| `KIRO_MODEL` | FORÇA um modelo único para todo o Hub. **Vazio = modelo decidido por agente/fonte** (ver `services/modelo.ts`): robusto p/ código-logs-curadoria-tarefas, econômico p/ consulta só doc/KCS. Lista de modelos em `kiro-cli chat --list-models` |
| `LIMITE_DIARIO` | análises por usuário por dia (padrão 5; admin isento) |
| `MAX_EXECUCOES_SIMULTANEAS` | análises ao mesmo tempo (padrão 2; acima disso responde "tente em instantes") |
| `MAX_CHAMADAS_FERRAMENTA` | orçamento de consultas por análise (padrão 15; menor = mais barato) |
| `KCS_DIR` | pasta de artigos KCS exportados (padrão `Agentes/Base KCS`) |
| `LOG_DIR` / `FILA_DIR` / `USUARIOS_FILE` | pastas de dados (opcionais) |

Modelo comentado: `app/api/.env.example`.

## 4. Autenticação (login + aprovação)

Está **ligada** (`AUTH_ENABLED=true`). Fluxo:

1. O colega abre o app → **tela de login**.
2. Sem conta → botão **"Criar conta"** → cadastro (nome + email + senha).
3. Após cadastrar, volta ao login com aviso "aguarde aprovação". Fica **pendente**.
4. **Você aprova** (ver abaixo). Depois ele faz login e acessa.

### A credencial de administrador

O "admin" não é um usuário com login próprio — é um **segredo** definido no
backend, a variável `ADMIN_SECRET` no arquivo `app/api/.env`:

```
ADMIN_SECRET=troque-este-segredo
```

Troque esse valor por algo forte (ex.: uma frase longa ou uma senha aleatória) e
reinicie o backend (`npm run dev`). **Só quem tem esse segredo consegue aprovar
usuários.** Guarde-o com você.

### Console de Administração (acesso full, sem precisar de login)

Existe um **console de administração** próprio, que **não exige login** — o acesso
é controlado pelo segredo de administrador. É o seu painel de controle completo.

**Como abrir:**
1. Navegador: **`http://SEU_IP:4200/admin-usuarios`**
   (na sua máquina: `http://localhost:4200/admin-usuarios`).
   Também há o link **"Sou administrador"** na tela de login.
2. Digite o **segredo de administrador** (`ADMIN_SECRET` do `.env`) → **Entrar**.

**O que o console mostra (3 abas):**
- **Resumo** — cards: pendentes de aprovação, usuários aprovados, usuários ativos,
  total de análises, **créditos (tokens) consumidos** e tempo médio.
- **Usuários** — lista todos com status; botões **Aprovar** / **Bloquear**.
- **Uso e consumo** — **consumo por usuário** (análises, créditos, tempo, última
  data) e **consumo por agente** (análises e créditos por especialista).

Para **aprovar** um colega: aba **Usuários** → botão **Aprovar** no pendente.

**Acesso full:** ao entrar no console com o segredo, você também ganha uma sessão
de **acesso completo** — pode clicar em **"Ir para o Hub (testar agentes)"** ou no
menu **Painel** e usar as telas dos agentes (Curador Sara) com a própria
credencial de admin, sem precisar criar/aprovar um usuário à parte. No topo
aparece "Administrador" e um link **"Console admin"** para voltar.

O segredo fica guardado só na aba do navegador (sessão); ao fechar, pede de novo.

> Isso resolve o "ovo e a galinha": você administra tudo (inclusive aprovar o
> primeiro usuário) sem precisar estar logado antes.

### Alternativa — aprovar pelo PowerShell (se preferir)
```powershell
$adm = @{ 'x-admin-secret' = 'SEU_ADMIN_SECRET' }   # valor do .env
# listar (pega o "id" do pendente):
(Invoke-WebRequest -Uri "http://localhost:3333/api/admin/usuarios" -Headers $adm -UseBasicParsing).Content
# aprovar:
Invoke-WebRequest -Uri "http://localhost:3333/api/admin/usuarios/<id>/aprovar" -Method Post -Headers $adm -UseBasicParsing
```

Enquanto pendente: login responde 403. Sem login: rotas sensíveis respondem 401.

Segurança: senha guardada como hash scrypt+salt; token de sessão guardado como
hash; tudo em `app/api/data/usuarios.json` (fora do git).

## 5. O que foi construído (resumo)

- **Frontend Angular** (`app/web`): home com **4 cards** (Consulta de Rotina de
  Produto unificado, Curadoria Sara, Investigador de Logs, Criador de Tarefas),
  tela da Curadoria Sara (upload → parecer em cartões → export), tela única dos
  agentes de consulta (fontes por checkbox, resultado em seções), painel `/admin`,
  login e cadastro.
- **Backend Node/Express** (`app/api`): orquestrador com guardrails comuns, rotas de
  análise, métricas, log, feedback, autenticação; adaptador plugável (kirocli/fila/replay/llm).
- **Análise real** via `kiro-cli` headless, autenticada por API key, com o código dos
  444 repositórios (clonados do GitHub, org `senior-sistemas`, repos `snr-*`), na pasta
  `Projetos/Repositorios`, indexado no codebase-memory.
- **Travas**: 5 análises/dia por usuário, 2 simultâneas, timeout de 5 min, agentes
  somente leitura, respostas com evidência ou "Não confirmado".
- **Métricas** lidas dos logs + painel + feedback de qualidade (👍/👎).
- **Segurança**: login com aprovação, sanitização de ids, CORS configurável,
  erros sem vazamento, segredos só no `.env`.

## 6. Onde mexer (mapa rápido)

| Quero... | Arquivo |
|----------|---------|
| Trocar o motor da análise | `app/api/.env` (`AGENT_ADAPTER`) e `app/api/src/config.ts` |
| Regras comuns a todos os agentes | `app/api/src/services/guardrails.ts` |
| Prompt dos agentes individuais | `app/api/src/services/prompt-agentes.ts` |
| Prompt da curadoria | `app/api/src/services/prompt-curadoria.ts` |
| Catálogo (nomes, fontes fixas/opcionais) | `app/api/src/domain/agentes.ts` |
| Ferramentas de cada agente (headless) | `Projetos/.kiro/agents/*.json` |
| Atualizar o índice de código | `scripts/indexar-repositorios.ps1` (regera o catálogo no fim) |
| Só regerar o catálogo de projetos | `scripts/gerar-catalogo-disco.ps1` (rápido, do disco) |
| Dar artigos KCS aos agentes | `Agentes/Base KCS/` (ver README da pasta) |
| Mudar limpeza/limite de texto | `app/api/src/services/extracao.ts` |
| Ver/estender as rotas da API | `app/api/src/routes.ts` |
| Mexer em login/cadastro/aprovação | `app/api/src/auth.ts`, `services/usuarios.ts` |
| Ajustar telas de login/cadastro | `app/web/src/app/pages/login/`, `.../cadastro/` |
| Ajustar o painel de métricas | `app/web/src/app/pages/admin/`, `app/api/src/services/metricas.ts` |
| Ver os logs de uma análise | `app/api/logs/casos/<id>.jsonl` |
| Definir indicadores | `Produto Hub Especialistas IA/metricas/indicadores.md` |

## 7. Como explicar em 30 segundos

"É uma plataforma web de especialistas de IA para o suporte. O analista pergunta o que
uma rotina faz, se algo está documentado, se existe artigo, ou pede a curadoria de uma
resposta da Sara — e recebe a resposta validada no código de produção, na documentação
oficial e na base de conhecimento, com a evidência de cada afirmação. Os agentes são
somente leitura, o acesso é por login com aprovação, há cota diária de uso e a
plataforma mede o próprio uso e qualidade num painel."

Situação: **MVP piloto** para uso interno controlado. Para o time inteiro faltam
hospedagem 24x7, conta de serviço e testes automatizados (ver `docs/PROJETO.md`, seção 16).

## 8. Estado na VM (deploy produção interna)

A plataforma roda na VM **Teste422** como serviços do Windows:

- **HubAPI** (nssm) — backend Node, porta 3333 interna. Automático.
- **HubNginx** (nssm) — nginx porta 80, serve o front + proxy `/api`. Automático.
- URL fixa: `http://teste422.interno.senior.com.br`. Firewall libera a porta 80.
- Raiz: `C:\Users\Evan.Marques\Desktop\Workspace\Projetos` (`KIRO_CWD`).
- Config de deploy completa: `COMPILADO-DEPLOY-VM.md` (raiz do workspace).

Comandos úteis:
```powershell
Get-Service HubAPI, HubNginx        # status
Restart-Service HubAPI              # após rebuild do backend
```

### Leva 1 (concluída) — unificação do front + modelo por fonte

- Home reduzida a 4 cards; os 4 agentes de consulta viraram o card unificado
  "Consulta de Rotina de Produto" (fontes por checkbox, nada fixo).
- Modelo escolhido por agente/fonte (`services/modelo.ts`): robusto p/ código e
  econômico p/ consulta só doc/KCS. Ver `docs/guardrails.md` (ORQ-002).
- Guardrail anti-devaneio reforçado (COD-005): sem evidência, declara "não
  localizado" em vez de supor.
- Badge "MVP · Curador Sara" removido do topo.

### Frente A (concluída) — agentes adaptados para a VM

- MCP **codebase-memory 0.11.0** instalado em
  `C:\Users\Evan.Marques\AppData\Local\Programs\codebase-memory-mcp\`.
- **Python 3.14.5** instalado (para o MCP de logs do investigador).
- Os **7 custom agents** (`.kiro/agents/*.json`) corrigidos para os caminhos da VM
  (prompt, codebase-memory e mcp-logs). Nenhum caminho antigo (note) restante.
- Scripts de indexação/catálogo corrigidos. No `indexar-repositorios.ps1` para o CBM
  0.11: captura por arquivo (não pipe, que travava) e **UTF-8 sem BOM** (o BOM
  corrompia o JSON enviado por stdin → "repo_path is required"). O catálogo passou a
  ser gerado do DISCO (`gerar-catalogo-disco.ps1`), pois o `list_projects` do MCP é
  lento e paginado com 444 projetos.

### Leva 2 (implementada) — chat com contexto contínuo

- Backend: adapter captura/retoma `sessionId` (`--resume-id`); endpoint
  `POST /api/conversa/:id/mensagem`. Conversa inteira = 1 análise na cota.
- Frontend: tela de **chat** (`/chat/:id`) para os agentes de texto (Consulta de
  Rotina de Produto e Investigador de Logs): bolhas, anexo, barra de fontes, badge
  de modelo, "Nova conversa". Markdown renderiza tabelas e quebra URLs longas; input
  cresce com o conteúdo; placeholder orienta os dados por agente.
- Investigador de Logs ganhou checkboxes de fonte (código/doc/KCS) para cruzar.
- **Falta** (etapa seguinte): converter **Curadoria Sara** e **Criador de Tarefas**
  para chat preservando a validação estruturada (parecer / nota da tarefa) por trás.

### Migração GitLab → GitHub (2026-10-30) — CONCLUÍDA

Os fontes foram repovoados a partir do **GitHub** (org `senior-sistemas`, perfil
somente-leitura), substituindo as cópias antigas do GitLab. Detalhe completo em
`MIGRACAO-GITLAB-PARA-GITHUB.md`. Resumo:

- **444 repositórios** clonados (de 2.826 da org) — o recorte do suporte HCM — em
  `Projetos/Repositorios`, 5 pastas por produto: `Gestao de pessoas HCM X` (205),
  `Gestao de pessoas HCM Folha X` (54), `Gestao de pessoas HCM XT` (15),
  `Integrador HCM` (34), `Plataforma Senior X` (136).
- **Upgrade de disco concluído** (~200 GB livres): o incidente de disco cheio
  (índice não cabia nos 68,9 GB antigos) está resolvido.
- **Índice POPULADO**: os 444 repos foram indexados no codebase-memory (modo `fast`,
  0 falhas). O "modo ponte" (leitura direta sem índice) foi **desativado**.
- **Chave SSH nova** dedicada à VM, cadastrada no GitHub com SSO autorizado (ver
  `MIGRACAO-GITLAB-PARA-GITHUB.md`).

### Regra crítica: caminhos SEM acento

O `codebase-memory-mcp` **não indexa nem busca em caminhos com acento**. Por isso a
pasta e as subpastas foram renomeadas para versões sem acento (`Repositorios`,
`Gestao de pessoas ...`). Manter assim: acento no caminho quebra o índice.

### Estado do agente de código (índice ativo)

- O guardrail (`guardrails.ts`) **prioriza o índice** (`search_graph`/`get_code_snippet`)
  e usa leitura direta (`fs_list`/`fs_read`) como complemento.
- `search_graph` exige o parâmetro `project` — o nome de cada project está no
  `Agentes/catalogo-projetos.md` (gerado do disco por `scripts/gerar-catalogo-disco.ps1`).
- O `raizFontes()` e o `.env` (`FONTES_DIR`) apontam para `Projetos/Repositorios`.
- Validado ponta a ponta: consulta sobre cálculo de folha retornou classe, arquivo e
  linha reais do `snr-hcm-payroll-calculation-processor-backend`, com anti-devaneio ativo.

### Para atualizar os fontes no futuro

```powershell
cd "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios\scripts"
.\clonar-repos-github.ps1          # atualiza tudo (fetch + reset --hard; read-only)
cd "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Produto Hub Especialistas IA\scripts"
.\indexar-repositorios.ps1 -Raiz "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios" -Modo fast
```
A indexação regenera o catálogo (`gerar-catalogo-disco.ps1`) no final.

### Pendência (etapa seguinte)

Converter **Curadoria Sara** e **Criador de Tarefas** para chat, preservando a
validação estruturada (parecer / nota da tarefa) por trás (pode usar modelo mais robusto).

> Serviços HubAPI e HubNginx no ar e estáveis. Análise de código, documentação e KCS
> funcionando.


## 9. Segurança (proteções ativas)

Resumo do que protege o Hub hoje. Detalhe técnico em `docs/PROJETO.md` (seção 14);
como testar cada item em `GUIA-NAVEGACAO.md`.

| Proteção | Como funciona | Config (`.env`) |
|---|---|---|
| **Login + aprovação** | Só usuário cadastrado E aprovado por você acessa as rotas de análise | `AUTH_ENABLED=true`, `ADMIN_SECRET` |
| **Expiração de sessão (3h)** | Após 3h, o token expira; a próxima requisição recebe 401 e o front força novo login | `SESSAO_HORAS=3` |
| **Rotas sensíveis fechadas** | Log do caso, status e feedback exigem usuário aprovado (não vazam dados a anônimos) | — |
| **Rate limiting (anti-flood)** | Teto de requisições/min por IP: 120 geral, 20 nas rotas de análise. Acima disso = HTTP 429 | `RATE_LIMIT_GERAL`, `RATE_LIMIT_ANALISE` |
| **Limite de corpo** | JSON até 1 MB (anti-abuso de memória); uploads até 10 MB/arquivo (multer) | `BODY_LIMIT=1mb` |
| **Cota diária** | Até 50 análises/dia por usuário (admin isento) | `LIMITE_DIARIO=50` |
| **1 análise por vez** | Só 1 execução simultânea do agente; a 2ª recebe 503 sem gastar crédito | `MAX_EXECUCOES_SIMULTANEAS=1` |
| **CORS restrito** | API só aceita o front do domínio oficial | `CORS_ORIGIN` |
| **Porta 3333 fechada** | Backend só acessível via nginx; não exposto na rede | firewall |
| **Agente read-only** | Os agentes só leem (fs_read/web/MCP); não alteram nada | `.kiro/agents/*.json` |
| **Senhas e tokens com hash** | Senha: scrypt+salt; token de sessão: guardado como hash | `services/usuarios.ts` |

### Pendência de segurança (fora do código)

- **HTTPS / certificado:** hoje o tráfego é HTTP (texto puro). Dentro da rede Senior o
  risco é menor, mas tokens e conteúdo trafegam sem criptografia. **Depende da TI**
  emitir um certificado interno para `teste422.interno.senior.com.br` e configurá-lo no
  nginx (porta 443). Até lá, o acesso é só rede interna + VPN.

### O que NÃO está implementado (decisão conhecida)

- Não há papel "só leitura": todo usuário **aprovado** pode executar análises (decisão:
  todos devem poder usar a IA). O controle é o cadastro + aprovação + expiração de 3h.
