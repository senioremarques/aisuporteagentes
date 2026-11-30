# Hub de Especialistas IA — Documento do Projeto

Documento técnico completo do que foi construído: contexto, decisões,
arquitetura, como rodar, análise, logs, custo, métricas, segurança/autenticação
e próximos passos.
Última atualização: 09/10/2026 (v4).

Novidades desta versão (v4):
- **Em produção numa VM 24h** (Teste422), não mais só local. nginx + backend como
  serviços do Windows; URL fixa; detalhes em `COMPILADO-DEPLOY-VM.md`.
- **Home com 4 cards**: os agentes de consulta foram unificados em
  "Consulta de Rotina de Produto" (fontes por checkbox). Os 4 agentes de consulta
  continuam existindo no backend, roteados por combinação de fontes (seção 5).
- **Chat com contexto contínuo** nos agentes de texto (Consulta de Rotina de Produto e
  Investigador de Logs): o analista continua a conversa sem recomeçar.
- **Modelo por custo × qualidade** (`services/modelo.ts`): robusto p/ código, econômico
  p/ consulta só doc/KCS.
- **Código indexado** (atual): 444 repositórios GitHub (`snr-*`) em `Projetos/Repositorios`
  indexados no codebase-memory; o agente usa o índice + leitura direta. Migração
  GitLab→GitHub concluída (ver `MIGRACAO-GITLAB-PARA-GITHUB.md`).

> Roteiro de apresentação: `Projetos/APRESENTACAO-HUB-IA.md`.
> Guia operacional e estado atual: `Produto Hub Especialistas IA/MANUAL-HUB-IA.md`.
> Guia de navegação do projeto (para se localizar): `Produto Hub Especialistas IA/GUIA-NAVEGACAO.md`.

---

## 1. Resumo executivo

O **Hub de Especialistas IA** é uma aplicação web com agentes de IA que respondem
às dúvidas recorrentes do suporte validando nas fontes reais. A **home tem 4 cards**:

1. **Consulta de Rotina de Produto** — o que essa rotina/tela/regra faz? O analista
   escolhe as fontes (código, documentação, KCS) por checkbox. Marcar código +
   documentação ativa a validação cruzada (de-para). Internamente, roteia para um dos
   agentes de consulta (seção 5).
2. **Curadoria Sara** — a resposta da Sara Copiloto estava certa? (parecer estruturado)
3. **Investigador de Logs** — qual a causa desse erro no Kibana? (cruza com código/doc)
4. **Criador de Tarefas** — monta a tarefa do Azure a partir do ticket, no template.

Os agentes de texto (Consulta de Rotina de Produto e Investigador de Logs) funcionam em
**chat com contexto contínuo**. A análise real é feita via **Kiro CLI headless**,
consultando o código (índice ou leitura direta — ver seção 6), a documentação oficial e
a base de conhecimento. Roda **24h numa VM** (ver `COMPILADO-DEPLOY-VM.md`).

---

## 2. Como chegamos aqui (linha do tempo das decisões)

1. **Avaliação de externalização.** Concluímos que o agente Sara depende do
   runtime do Kiro (custom agent + MCP + steering). Externalizar exigiria uma
   forma de rodar o agente fora da IDE.
2. **Arquitetura com adaptador plugável.** O backend nunca conhece "como" a
   análise é feita — só a interface `AgentAdapter`. Isso permitiu evoluir o
   mecanismo sem reescrever web/backend.
3. **Modo replay (demonstração).** Primeiro MVP servia um parecer fixo, só para
   validar a experiência web.
4. **Modo fila (semi-automático).** Ponte de arquivos: a web grava o pedido, o
   agente no Kiro processa e grava o parecer. Real, porém dependia de acionar o
   agente manualmente.
5. **Descoberta do Kiro CLI headless.** Confirmamos que existe `kiro-cli` com
   `chat --no-interactive --output-format stream-json`, autenticado por API key
   (`KIRO_API_KEY`). Isso destravou a **análise real e automática**.
6. **Modo kirocli (atual).** O backend chama o `kiro-cli` headless, o agente
   analisa de verdade e o parecer volta para a web — sem intervenção manual.
7. **Robustez e observabilidade.** Corrigimos o bug de exibição (`[object
   Object]`), adicionamos logs consultáveis por ID, exibição do identificador na
   tela e medição de consumo (créditos) por chamada.
8. **Redução de consumo.** Limpeza de ruído dos PDFs + teto de tamanho + prompt
   enxuto reduziram o tamanho do prompt em ~80%.
9. **Métricas e dashboard.** Camada de métricas lendo os logs + tela Admin
   (`/admin`) + loop de feedback (curador marca se o parecer foi útil), para
   provar valor com números antes de expandir.
10. **Endurecimento de segurança.** Sanitização de identificadores, CORS
    configurável, mensagens de erro que não vazam detalhe interno, e autenticação
    opcional com **cadastro + aprovação manual**.

---

## 3. Arquitetura

```
  Usuario/Curador (navegador)
        |
        |  1. (opcional) cadastro + token          [tela /acesso]
        |  2. upload dos 2 tickets + opcoes         [tela Curador Sara]
        v
+-------------------------------------------------------------+
|  Interface Web (Angular)                                    |
|   - interceptor injeta "Authorization: Bearer <token>"      |
+-------------------------------------------------------------+
        |  HTTP  (porta 3333)
        v
+-------------------------------------------------------------+
|  API Backend (Node/Express + TypeScript)                    |
|   [CORS] -> [Auth: exige usuario aprovado?] -> rota         |
|   extrai texto (pdfjs) + limpa ruido + monta prompt         |
|   registra LOG do caso (do inicio a entrega)                |
+-------------------------------------------------------------+
        |
        v
   AgentAdapter   <-- UNICO ponto que decide COMO analisar
        |
        +-- kirocli : Kiro CLI headless (ANALISE REAL, atual)
        +-- fila    : ponte de arquivos com o agente na IDE (semi-automatico)
        +-- replay  : parecer fixo (demonstracao)
        +-- llm     : API de LLM corporativa (futuro/multiusuario)
        v
   Parecer (contrato JSON unico)
        |
        v
   Web exibe em cartoes  +  curador da feedback (util? 👍/👎)
        |
        v
   LOGS  --agregados-->  Painel de Metricas (/admin)
```

Fluxo de autenticação (quando `AUTH_ENABLED=true`):

```
Colega abre o app -> tela de LOGIN
        |  (nao tem conta?) -> CADASTRO (nome+email+senha) -> volta ao login
        v                                   |
   login (email+senha)                      v
        |                            usuario fica PENDENTE
        |                                   |
        |   <----- VOCE aprova (admin) <-----+
        v
   login aprovado -> recebe token de sessao -> acessa os recursos
```

Aprovação (na sua máquina, via PowerShell):
```
GET  /api/admin/usuarios              (header x-admin-secret: <ADMIN_SECRET>)  # lista
POST /api/admin/usuarios/<id>/aprovar (header x-admin-secret: <ADMIN_SECRET>)  # aprova
```

Estrutura de pastas (caminhos para referência):

```
Produto Hub Especialistas IA/
├── Agentes/
│   ├── Consulta Codigo/        # agente 1
│   ├── Consulta Documentacao/  # agente 2
│   ├── Consulta KCS/           # agente 3
│   ├── Sara curadoria/         # agente 4 + processo, guia KCS e templates
│   ├── Codigo x Documentacao/  # agente 5
│   ├── Investigador Logs/      # complementar
│   └── Base KCS/               # artigos KCS exportados (sem Zendesk)
├── scripts/
│   └── indexar-repositorios.ps1 # indexa os fontes no codebase-memory
├── metricas/
│   └── indicadores.md          # dicionario dos indicadores
├── docs/
│   ├── PROJETO.md              # ESTE documento
│   ├── externalizacao.md       # modos de conexao com o agente
│   └── guardrails.md           # guardrails do produto
└── app/
    ├── api/                    # backend
    │   ├── src/
    │   │   ├── server.ts           # sobe o Express, CORS, monta rotas
    │   │   ├── routes.ts           # rotas de curadoria/metricas/log/feedback
    │   │   ├── auth.ts             # rotas de cadastro/aprovacao + middleware
    │   │   ├── config.ts           # escolhe o adaptador (AGENT_ADAPTER)
    │   │   ├── domain/             # parecer.ts (contrato), agentes.ts
    │   │   ├── adapters/           # kiro-cli, fila, replay, llm
    │   │   └── services/
    │   │       ├── extracao.ts     # extrai PDF + limpa ruido + teto de tamanho
    │   │       ├── guardrails.ts        # regras comuns a todos os agentes
    │   │       ├── prompt-agentes.ts    # agentes 1, 2, 3 e 5
    │   │       ├── prompt-curadoria.ts  # curadoria Sara (Parecer JSON)
    │   │       ├── prompt-investigador-logs.ts
    │   │       ├── limite.ts            # cota diaria por usuario
    │   │       ├── concorrencia.ts      # limite de analises simultaneas
    │   │       ├── log.ts          # grava/le logs por caso
    │   │       ├── metricas.ts     # agrega os logs -> indicadores
    │   │       ├── usuarios.ts     # cadastro/aprovacao (arquivo JSON)
    │   │       └── seguranca.ts    # sanitizacao de caseId (anti path traversal)
    │   ├── logs/               # logs gerados (eventos.log + casos/<id>.jsonl)
    │   ├── data/               # usuarios cadastrados (gerado; no .gitignore)
    │   └── fila/               # pendentes/prontos/erros (modo fila)
    └── web/                    # frontend Angular 20 (standalone + signals)
        └── src/app/
            ├── core/           # models, hub-api.service, auth.service, auth.guard, interceptor
            └── pages/          # home, curadoria, admin, admin-usuarios, login, cadastro, em-breve
```

---

## 4. Modos de operação (AGENT_ADAPTER no .env)

| Modo | O que faz | Quando usar |
|------|-----------|-------------|
| **kirocli** | Chama o `kiro-cli` headless; o agente Sara analisa de verdade e devolve o parecer. **Automatico.** | Uso real (atual). |
| **fila** | A web grava o pedido; o agente no Kiro processa quando acionado. Semi-automatico. | Alternativa local sem CLI. |
| **replay** | Devolve um parecer fixo. Nao analisa. | Demonstracao de interface. |
| **llm** | Reimplementa o agente sobre uma API de LLM corporativa. | Futuro/multiusuario 24x7. |

Trocar de modo = mudar `AGENT_ADAPTER` no `.env`. Nada mais muda.

---

## 5. Agentes

Cada agente individual tem **fontes fixas** (sempre consultadas, travadas na tela) e
**fontes opcionais** (o analista liga quando quiser cruzar). A Curadoria Sara recebe
todas as opções; nenhuma opção de curadoria aparece nos demais.

| # | Agente (id) | Pergunta que responde | Fixas | Opcionais | Saída |
|---|---|---|---|---|---|
| 1 | Consulta de Código-fonte (`consulta-codigo`) | O que a rotina/tela/regra faz hoje? | Código | Documentação, KCS | Markdown |
| 2 | Consulta de Documentação (`consulta-documentacao`) | Está documentado? O que a doc diz? | Documentação | Código, KCS | Markdown |
| 3 | Consulta de Base de Conhecimento (`consulta-kcs`) | Existe artigo? Revisar ou criar? (gera rascunho se pedido) | KCS | Código, Documentação | Markdown |
| 4 | Curadoria Sara (`curadoria-sara`) | A resposta da Sara atendeu? Qual a causa? | — | Código, Documentação, KCS, Código × Doc, Logs, Proposta KCS | Parecer JSON |
| 5 | Validação Código × Documentação (`codigo-x-documentacao`) | O que o código faz está documentado? | Código, Documentação | KCS | Markdown (tabela de-para) |
| — | Investigador de Logs (`investigador-logs`) | Qual a causa desse erro no Kibana? | Logs, Código, Documentação | — | Markdown |

Entradas comuns dos agentes 1, 2, 3 e 5: pergunta/assunto **ou** ticket anexado,
produto/módulo (opcional), página da documentação (quando a doc entra) e observações.
O agente 3 escolhe ainda "verificar" ou "verificar e gerar rascunho" e o tipo (Dúvida/Incidente).

**Como cada fonte é consultada (sem API externa):**
- **Código:** MCP codebase-memory, com os 444 repositórios GitHub (`snr-*`) de
  `Projetos/Repositorios` indexados (HCM X/Folha/XT, Integrador, Plataforma Senior X).
  O agente descobre os projetos do produto pela pergunta (search_graph exige `project`).
- **Documentação:** `web_search` + `web_fetch` em `documentacao.senior.com.br` (público).
- **Base KCS:** pasta local `Agentes/Base KCS` (artigos exportados) + páginas públicas de
  `suporte.senior.com.br`. **Não há acesso ao Zendesk** (sem API e sem login); artigo que
  exige login é reportado como "Não confirmado na base KCS (acesso restrito)".

### Pistas do código e pontos do analista (todos os agentes com código)

- **Pistas do código** (`services/pistas-codigo.ts`): antes da análise, o Hub extrai do caso os
  textos exatos (mensagens de erro, labels entre aspas, classes do stack trace, tabelas como
  `R046ICO`) e procura no disco com ripgrep, sem custo de IA. Texto achado em arquivo de
  tradução vira busca pela chave (rota tela → código). O agente recebe `caminho:linha` e abre
  direto. Escopo: pastas de grupo citadas no caso + `Pastas de busca textual` do
  `escopo-produtos.md`; sem produto identificado, todos os fontes (limite de 25 s).
  Motivo: o índice do MCP não tem todas as classes e a busca textual do MCP não lê pastas com
  acento (`root_exists=false`).
- **Pontos que a resposta precisa cobrir**: campo opcional nos agentes e na curadoria. São
  direções, não fatos: o agente confirma nas fontes ou marca "Não confirmado".
- **Regras finais** (guardrails): execução sem interação (não pede autorização nem oferece
  "posso abrir X") e autochecagem antes de responder. Critérios de decisão explícitos no
  de-para (veredito), na consulta de documentação e na classificação da curadoria.

### Benchmark (`benchmark/`)

Casos reais com gabarito (`casos.json`) e executor (`rodar.mjs`), para medir nota, créditos e
tempo antes e depois de cada mudança: `node benchmark/rodar.mjs <rotulo>` (com a API no ar).
`--reavaliar <rotulo>` recalcula notas sem chamar a API. Resultados em `benchmark/resultados/`.

### Criador de Tarefas (`criador-tarefas`, tela `/tarefa`)

Monta o rascunho da tarefa do Azure a partir do ticket do Zendesk, no template do time.
Não consulta código, documentação nem web, e não publica nada: o analista revisa e copia.

- **Tipo escolhido pelo analista:** Erro (reproduzido internamente), Incidente/Dúvida (não
  reproduzido), Documentação, Serviço. Cada tipo mostra os campos obrigatórios.
- **Rodadas na mesma tela:** o agente pergunta o que faltou; o analista responde (pode
  anexar prints) e o rascunho é atualizado. Cada rodada reenvia ticket, rascunho e histórico
  (sem memória no servidor). Máximo de 10 rodadas; o OCR dos prints fica em cache por 2 h.
- **Validado pelo backend** (`domain/tarefa.ts`), não pela IA: obrigatórios por tipo,
  nota por rubrica fixa (45 pontos comuns + 55 do tipo), status "adequado para cópia" com
  nota ≥ 85 e sem pendências, máscara de senhas/tokens na entrada e na saída, limites de
  tamanho (mensagem 5.000, descrições 2.000, nomes 200, 20 passos), remoção de linguagem
  promissória, perguntas sem numeração (a tela numera) e uma pergunta para cada pendência.
- **Saída:** preview no template, "Revisar e copiar" em Rich Text (HTML + texto simples) e
  os prints citados com "Copiar imagem" e "Baixar", para anexar na tarefa.
- Só a criação conta no `LIMITE_DIARIO`; as rodadas de complemento não.

Arquivos: catálogo `app/api/src/domain/agentes.ts`; prompts
`app/api/src/services/prompt-agentes.ts` (agentes 1, 2, 3, 5), `prompt-curadoria.ts`,
`prompt-investigador-logs.ts`, `prompt-tarefa.ts`; definições `Agentes/<agente>/*.md` e
`Projetos/.kiro/agents/*.json`.

---

## 6. Orquestrador e guardrails

O orquestrador é o backend: valida a entrada, monta o prompt, aplica as travas, chama o
agente e devolve o resultado. Todos os agentes compartilham os mesmos guardrails
(`app/api/src/services/guardrails.ts`), para a resposta ser objetiva, completa,
assertiva, rápida e barata.

> **Código indexado (atual):** os 444 repositórios GitHub (`snr-*`) estão indexados no
> codebase-memory. O guardrail de código **prioriza o índice** (`search_graph`/
> `get_code_snippet`) e usa leitura direta (`fs_list`/`fs_read`) como complemento, com
> `Agentes/catalogo-projetos.md` (gerado do disco por `scripts/gerar-catalogo-disco.ps1`)
> como mapa dos `project`/`path`. `search_graph` exige o parâmetro `project`. O
> anti-devaneio vale sempre. (O "modo ponte" sem índice foi desativado após a migração.)

| Objetivo | Guardrail | Onde |
|---|---|---|
| Assertivo | Toda afirmação com evidência (arquivo/linha ou link); o resto marcado "Não confirmado" | `guardrails.ts` |
| Assertivo | Declara quais fontes realmente consultou; fontes não liberadas são proibidas no prompt | `guardrails.ts` |
| Assertivo | Indica se o trecho é do LEGADO ou da PLATAFORMA X | `guardrails.ts` |
| Objetivo e claro | Seções fixas por agente; 1ª linha obrigatória; narração cortada no backend | `prompt-agentes.ts`, `kiro-cli-adapter.ts` (`limparPreambulo`) |
| Completo | Consulta os repositórios `snr-*` do produto (backend, frontend, processors) | `guardrails.ts` |
| Rápido | Código pelo índice (não varre pastas); para de pesquisar com evidência suficiente | `guardrails.ts` |
| Rápido e barato | Catálogo compacto dos projetos em vez do `list_projects` (lento/paginado com 444 projetos); agentes usam as ferramentas de grafo (`search_graph`, `get_code_snippet`, `trace_path`, `query_graph`) | `Agentes/catalogo-projetos.md`, `scripts/gerar-catalogo-disco.ps1`, `.kiro/agents/*.json` |
| Núcleo HCM | `snr-hcm-backend` (Painel de gestão, Wildfly) consultado em temas de HCM X; é código de produção, não "legado" | `guardrails.ts` |
| Completo e barato | Roteiro de busca em passos: um `name_pattern` amplo (prefixos + sinônimos em inglês) rodado em CADA project-alvo, legado primeiro; só depois refina e lê trechos. Proíbe concluir "não existe" antes disso | `guardrails.ts` |
| Escopo por produto | `Agentes/escopo-produtos.md` define projetos-alvo, ordem e exclusões por produto (ex.: Gestão de Desempenho usa `hcm-backend` + pasta Gestão de Desempenho e exclui o XT/Cargos e Salários). Tem prioridade sobre a regra geral do legado. Mantido à mão (o catálogo é gerado por script) | `guardrails.ts`, `escopo-produtos.md` |
| Assertivo (anti-devaneio) | Se a tela é da Plataforma X mas só há configuração/stub no disco (cálculo delegado a um serviço ausente, ex. `hcm.performance_hub` via `*StubDelegate`), o agente declara a lacuna e para; é PROIBIDO apresentar a rotina equivalente do legado como se fosse a regra de produção. O workspace não tem todos os repositórios | `guardrails.ts` |
| Barato | Orçamento de até 15 chamadas de ferramenta por análise (`MAX_CHAMADAS_FERRAMENTA`), no máximo 2 páginas web | `guardrails.ts` |
| Barato | Resposta até ~600 palavras, no máximo 2 trechos de código curtos; teto de texto de ticket/pergunta | `guardrails.ts`, `routes.ts`, `extracao.ts` |
| Barato | Até 5 análises/dia por usuário (`LIMITE_DIARIO`) | `services/limite.ts` |
| Estável | Até 2 análises simultâneas (`MAX_EXECUCOES_SIMULTANEAS`); acima → 503 sem gastar crédito nem cota | `services/concorrencia.ts` |
| Estável | Timeout de 5 min por análise (`KIRO_TIMEOUT_MS`) | `kiro-cli-adapter.ts` |
| Seguro | Somente leitura (agentes só têm `fs_read`, `fs_list`, web e MCP); `.env`/segredos negados | `.kiro/agents/*.json` |
| Seguro | Não reproduzir dados pessoais do ticket; login + aprovação; `caseId` sanitizado | `guardrails.ts`, `auth.ts`, `seguranca.ts` |

---

## 7. Pré-requisitos

- Node.js 20+ e npm.
- **Kiro CLI** (`kiro-cli`) instalado. No Windows:
  `irm 'https://cli.kiro.dev/install.ps1' | iex`
  (fica em `C:\Users\<voce>\AppData\Local\Kiro-Cli\kiro-cli.exe`).
- Uma **API key** do Kiro (configuracoes da conta → API Keys), colocada em
  `KIRO_API_KEY` no `.env`.

---

## 8. Como rodar

### Produção (VM Teste422 — atual)
Backend e nginx rodam como **serviços do Windows** (nssm); o front é buildado e
servido pelo nginx na porta 80. Não há terminal aberto. Operação:
```powershell
Get-Service HubAPI, HubNginx          # status
Restart-Service HubAPI                # após rebuild do backend (npm run build em app/api)
Restart-Service HubNginx              # após mudar o nginx.conf
```
Acesso: `http://teste422.interno.senior.com.br`. Deploy completo em
`COMPILADO-DEPLOY-VM.md`.

### Desenvolvimento (local, para desenvolver)
```
cd "app/api" && npm install && npm run dev      # backend porta 3333
cd "app/web" && npm install && npm start        # frontend porta 4200
```
Na VM, após editar o código: `npm run build` (api e/ou web) e reiniciar o serviço
correspondente — não use `npm run dev`/`ng serve` em produção.

---

## 9. Fluxo de uso

1. A home lista os 6 agentes (todos ativos).
2. **Agentes individuais (1, 2, 3, 5):** informe a pergunta ou anexe o ticket, o
   produto/módulo se souber, e ligue as fontes opcionais desejadas. O resultado vem em
   seções recolhíveis formatadas; copiar/baixar exporta o texto corrido.
3. **Curadoria Sara:** envie **ticket original** e **ticket de curadoria** (obrigatórios),
   anexos/observações (opcionais), marque as fontes (documentação, base de conhecimento,
   logs, código, de-para código × documentação) e o tipo (parecer ou parecer + KCS).
   O parecer aparece em cartões recolhíveis, com export (copiar / Markdown / JSON).
4. Cada análise mostra o **identificador do caso** para consulta no log. Tempo típico:
   1 a 3 minutos (depende de quantos projetos e páginas o agente precisa ler).

Formatos aceitos: PDF, TXT, MD, PNG, JPG, JPEG (máx. 10 MB).

**Imagens do caso** (todos os agentes e a curadoria, `services/imagens.ts`):
- O PDF exportado do Zendesk mantém o texto como texto e cada print como imagem embutida,
  na resolução original. O backend extrai os dois e marca no texto onde cada print aparece
  (`[IMAGEM n]`), com o trecho da conversa logo antes dele. O contexto não se perde.
- Prints repetidos viram uma imagem só; ícones e banners de assinatura (3+ repetições)
  são descartados.
- OCR local gratuito (tesseract.js, português) em todos os prints, sem enviar nada para fora.
- Imagens fora do PDF: campo "Imagens / prints" (selecionar ou colar com Ctrl+V).
- "Enviar imagens ao agente" (desmarcado por padrão): o agente pode abrir até
  `MAX_IMAGENS_AGENTE` prints (padrão 5) para leitura visual, escolhidos por ele pelo
  contexto e pelo OCR. Consome créditos Kiro. Os arquivos ficam numa pasta temporária
  apagada ao fim da análise. Só o adaptador `kirocli` lê imagens; os demais usam o OCR.

---

## 10. Contrato do parecer

Definido em `app/api/src/domain/parecer.ts`. Campos de topo: `caseId`,
`classificacao` (lista oficial fechada), `confianca`, `necessidadeKcs`,
`identificacao`, `secoes`, `origem`.

Seções sempre presentes: resumoExecutivo, comparacaoProblemaConsulta,
referencias[], causaProvavel, acaoRecomendada, orientacaoAvaliador,
novaConsultaSugerida, proximaValidacao, conclusaoFinal.

Seções condicionais (só quando a opção é marcada): `analiseDocumentacao`,
`analiseCodigo`, `deParaCodigoDocumentacao` (de-para código × documentação) e
`propostaKcs`.

Os agentes individuais respondem em Markdown (sem contrato JSON), com seções fixas
por agente definidas em `prompt-agentes.ts`.

---

## 11. Logs e rastreabilidade

Cada chamada é registrada em `app/api/logs/`:
- `eventos.log` — log geral (uma linha por evento).
- `casos/<caseId>.jsonl` — eventos daquele caso, do início à entrega.

Eventos por chamada: `requisicao` → `recebido` → `enviando_ao_agente` →
`resposta_recebida` → `concluido` (com tempo, classificacao, confianca e
**creditos** consumidos).

Consulta por ID:
- Endpoint: `GET http://localhost:3333/api/curadoria/log/<caseId>`
- Ou abrir o arquivo `app/api/logs/casos/<caseId>.jsonl`.

---

## 12. Consumo / custo

Cada análise consome **créditos da conta Kiro** — a unidade oficial de billing
que o `kiro-cli` reporta no stream-json (`meteringUsage`, unit `credit`). Uma
curadoria só com o texto do ticket custa ~0,07 a 0,30 crédito; com consulta ao código
indexado e à documentação (de-para completo, legado + plataforma + doc), a análise
calibrada custou ~2 créditos em ~95 s (ver tabela abaixo). **Importante:** o modo headless
NÃO expõe contagem de tokens; o número de "tokens" que aparece no chat da IDE é
outra métrica de exibição e não corresponde à cobrança. Por isso o painel fala em
"créditos", não em tokens. O log também registra `contextoPct` (uso do contexto).
Otimizações aplicadas para reduzir consumo:
- **Limpeza de ruído** dos PDFs de ticket exportados (remove rodapés, paginação,
  datas de impressão e cabeçalhos repetidos).
- **Teto de tamanho** por ticket (`MAX_CHARS_TICKET`, padrão 8000), preservando
  início (problema/consulta) e fim (feedback/links).
- **Prompt enxuto** (instruções curtas).

Efeito medido: prompt caiu de ~14.500 para ~2.800 caracteres (~80% menor) e o
tempo de ~65s para ~30s, mantendo a qualidade do parecer.

Para ajustar: `MAX_CHARS_TICKET` no `.env` (menor = mais barato; maior = mais
contexto).

**O que mais pesa no custo** (medido no stream-json do caso de teste): o número de
chamadas de ferramenta, porque cada resultado volta ao modelo e é reenviado nas etapas
seguintes. A busca textual `search_code` em repositórios grandes (legado) é a mais cara
e lenta; a busca no grafo (`search_graph`) é barata. Por isso os guardrails limitam o
orçamento de chamadas e mandam usar o grafo primeiro.

**Modelo:** `KIRO_MODEL` no `.env` escolhe o modelo do headless (vazio = `auto`, 1,0×).
Lista e multiplicadores: `kiro-cli chat --list-models` (ex.: `claude-haiku-4.5` 0,4×,
`claude-sonnet-4.6` 1,3×). Modelo mais barato reduz o custo, mas precisa ser validado em
qualidade antes de virar padrão. **Decisão: manter `auto`** (vazio). Haiku não ficou
significativamente mais barato por análise e Sonnet não melhorou a busca; o ganho real
veio da estratégia de busca (abaixo).

**Calibração da busca (caso de teste "número mínimo de metas", agente Código x
Documentação).** A regra real está no legado (`hcm-backend`,
`PerformanceManagementService`: mínimo nulo → 0).

| Configuração | Tempo | Créditos | Chamadas | Achou a regra no legado? |
|---|---|---|---|---|
| Inicial (search_code + list_projects) | 268 s | 6,79 | 25 | Só por viés do exemplo do steering |
| Catálogo compacto, só ferramentas de grafo | 249 s | 3,71 | ~20 | Não |
| "Legado primeiro" (instrução genérica) | 132 s | 2,69 | 18 | Não (buscou 1× no legado e descartou) |
| **Roteiro em passos: mesmo `name_pattern` em cada project-alvo, legado primeiro** | **95 s** | **2,00** | **11** | **Sim**, com trecho e link corretos |

Lição: o modelo tende a "presumir" onde está a regra e descartar o legado. O roteiro
obrigatório (PASSO 1 a 4 em `guardrails.ts`) força a mesma busca barata em todos os
projects-alvo antes de refinar, o que reduziu custo em ~70% e acertou a fonte.

---

## 13. Métricas e dashboard

O produto mede o próprio valor. Os dados vêm dos **logs** (nada é digitado à mão).

- **Definição dos indicadores**: `metricas/indicadores.md`.
- **Agregação**: `app/api/src/services/metricas.ts` (função `calcularMetricas`).
- **Endpoint**: `GET /api/metricas`.
- **Tela**: `/admin` (link "Painel" no topo) — `app/web/src/app/pages/admin/`.

O painel mostra: total de análises, tempo médio, créditos totais e por análise,
KCS evitados, % de pareceres úteis, e distribuições (classificações, necessidade
de KCS, confiança).

**Qualidade (feedback):** na tela do parecer há "Este parecer foi útil? 👍/👎".
O clique chama `POST /api/curadoria/feedback` e vira um evento no log; o painel
calcula o % de úteis. Enquanto houver poucos feedbacks, a qualidade é preliminar.

**Economia de tempo:** exige um *baseline* de tempo manual (a coletar com os
analistas). Marcado como pendente para não virar número inventado.

---

## 14. Segurança e travas de confiança

Esta seção responde às perguntas típicas da Engenharia. Divide-se em: o que já
protege, o que foi endurecido agora, e as limitações assumidas.

> **Hardening aplicado (v4, 2026-10-09)** — além do que já havia:
> - **Expiração de sessão (3h):** o token expira após `SESSAO_HORAS` (default 3);
>   depois disso, 401 e novo login forçado (`services/usuarios.ts`, sessão com `criadaEm`).
> - **Rotas sensíveis fechadas:** `GET /curadoria/log/:caseId`, `GET /curadoria/status/:caseId`
>   e `POST /curadoria/feedback` agora exigem usuário aprovado (antes eram abertas).
> - **Rate limiting (anti-flood):** `express-rate-limit` por IP — 120 req/min geral,
>   20 req/min nas rotas de análise; acima disso HTTP 429 (`server.ts`, `trust proxy=1`).
> - **Limite de corpo:** `express.json({ limit: '1mb' })`; uploads seguem no multer (10 MB).
> - **Cota diária ligada:** `LIMITE_DIARIO=50` por usuário (admin isento).
> - **Pendente (TI):** HTTPS/certificado para `teste422.interno.senior.com.br`. Hoje HTTP.
> Resumo operacional dessas proteções: `MANUAL-HUB-IA.md` (seção 9). Como testar:
> `GUIA-NAVEGACAO.md` (seção 3.6).

### 14.1 Travas de confiança do agente (design)

- **Somente leitura.** Os custom agents (`Projetos/.kiro/agents/*.json`) só recebem
  `fs_read`, `fs_list`, `web_search`, `web_fetch` e os MCPs de leitura (codebase-memory e
  logs). Não existe ferramenta de escrita nem de shell. `.env`, segredos, `node_modules`,
  `.git` e artefatos de build estão em `deniedPaths`.
- **Humano decide.** O parecer é **apoio**; a decisão de curadoria é do humano.
- **Fontes web restritas por instrução.** Os prompts limitam a busca a
  `documentacao.senior.com.br` e às páginas públicas de `suporte.senior.com.br`.
  Atenção: no headless isso é regra de prompt, não bloqueio técnico (o `web_search`
  do kiro-cli não tem allow-list de domínio).
- **Sem Zendesk.** Não há API nem login; nenhum agente consulta o Zendesk. A base KCS
  usa a pasta local `Agentes/Base KCS` e páginas públicas.
- **Não inventa fonte.** Regra do agente: não afirmar que consultou algo que não
  recuperou. Nos pareceres reais, ele marca "não foi possível abrir o artigo".
- **`--trust-all-tools` no kiro-cli**: necessário para rodar sem interação. É
  seguro *porque* o agente é read-only por definição — trust-all não concede
  escrita que o agente não tem.

### 14.2 Endurecimento aplicado (arquivos)

| Risco | Correção | Onde |
|-------|----------|------|
| Path traversal via `caseId` (id vira nome de arquivo) | Sanitização: só `[A-Za-z0-9_-]`, até 64 chars | `app/api/src/services/seguranca.ts`, aplicado em `routes.ts`, `log.ts`, `fila-adapter.ts` |
| CORS liberado a qualquer origem | CORS **configurável** por `CORS_ORIGIN` | `app/api/src/server.ts` |
| Erro vazando detalhe interno (stderr, caminho) | Erro genérico ao cliente; detalhe só no log | `app/api/src/routes.ts` |
| Qualquer um na rede consome créditos | **Login com senha + aprovação** (ver 14.3) | `app/api/src/auth.ts`, `services/usuarios.ts` |
| Segredo (API key) exposto | `.env` no `.gitignore`; nunca logado | `.env`, `.gitignore`, `services/log.ts` |

### 14.3 Autenticação por login + aprovação

Controlada por `AUTH_ENABLED` no `.env` (atualmente **ligada**).

- **Ligada (`true`, atual)**: exige **login** (email + senha) e usuário
  **aprovado** para acessar o app e as rotas sensíveis.
- **Desligada (`false`)**: API aberta — útil só para desenvolvimento local.

**Fluxo de login (obrigatório quando ligado):**
1. O colega abre o app → cai na tela de **login** (`/login`).
2. Se não tem conta, clica em "Criar conta" → tela de **cadastro** (`/cadastro`),
   informa nome + email + **senha**.
3. Após cadastrar, volta ao login com aviso "aguarde a aprovação". O usuário fica
   **pendente**.
4. Você **aprova** (ver abaixo). Depois o colega faz login (email + senha) e acessa.

**Credencial de admin:** não é um usuário com login; é o segredo `ADMIN_SECRET`
definido em `app/api/.env`. Troque por um valor forte e guarde-o.

**Console de administração:** pagina **`/admin-usuarios`** — publica, NAO exige
login (protegida pelo `ADMIN_SECRET`). E o acesso "full" do dono. Tem 3 abas:
- **Resumo**: pendentes, aprovados, usuarios ativos, total de analises, creditos
  (tokens) consumidos, tempo medio.
- **Usuarios**: lista + botoes **Aprovar / Bloquear**.
- **Uso e consumo**: consumo **por usuario** (analises, creditos, tempo) e **por
  agente**.

Frontend: `app/web/src/app/pages/admin-usuarios/`. Link "Sou administrador" no login.

Endpoints (protegidos por `x-admin-secret`):
```
GET  /api/admin/visao                 (resumo + uso + consumo por usuario/agente)
GET  /api/admin/usuarios              (lista de usuarios)
POST /api/admin/usuarios/<id>/aprovar
POST /api/admin/usuarios/<id>/bloquear
```
Para o consumo por usuario funcionar, cada analise carimba quem a executou
(evento de log em `routes.ts`, via `usuarioDaRequisicao` de `auth.ts`); a
agregacao esta em `app/api/src/services/admin-visao.ts`.
Sem aprovação, o login responde **403**. Sem login, rotas sensíveis respondem **401**.

**Segurança das credenciais:**
- A **senha** é guardada como hash **scrypt + salt** (nunca em claro).
- O **login** devolve um token de sessão; guardamos só o **hash** do token.
- Tudo em `app/api/data/usuarios.json` (arquivo, sem banco). Está no `.gitignore`.
- Validado ponta a ponta: cadastro→pendente, login pendente→403, após aprovar
  login→200, métricas sem token→401.

Arquivos: `app/api/src/auth.ts` (rotas), `app/api/src/services/usuarios.ts`
(senha/sessão), frontend `app/web/src/app/pages/login/` e `.../cadastro/`,
`core/auth.service.ts`, `core/auth.guard.ts`, `core/auth.interceptor.ts`.

### 14.4 Dados sensíveis

- Os tickets podem conter dados de cliente. Hoje o conteúdo é enviado ao runtime
  do Kiro para análise. **Antes de uso amplo, confirmar com Segurança da
  Informação** se isso é permitido (é a mesma base da Sara Copiloto).
- Os logs **não** guardam o conteúdo dos tickets — só metadados (id, tempo,
  classificação, créditos).

---

## 15. Limitações conhecidas (assumidas, não são bugs)

- **Local, não hospedado.** Roda na máquina de quem sobe (Kiro/kiro-cli local).
  Multiusuário 24x7 dedicado depende de hospedagem — ver roadmap.
- **Autenticação é de MVP.** Login com senha (hash scrypt) e cadastro por arquivo
  JSON, com aprovação manual via `ADMIN_SECRET`. Suficiente para rede interna com
  poucos usuários; para produção, integrar com o SSO/IdP corporativo.
- **OCR de prints com grade pequena** (DBeaver, tabelas densas) mistura colunas; para
  conferir valores, use "Enviar imagens ao agente". PDF escaneado sem camada de texto
  é lido só pelo OCR das imagens.
- **Variabilidade do modelo**: seções condicionais podem faltar às vezes; há
  blindagem para não quebrar a tela.
- **Base KCS parcial:** sem Zendesk, artigos internos (que exigem login) só entram se
  forem exportados para `Agentes/Base KCS`. Sem isso, o agente só vê páginas públicas.
- **Índice de código precisa de atualização:** após `git pull` nos repositórios, rode
  `scripts/indexar-repositorios.ps1` (o que já está indexado é pulado; para reindexar um
  repositório alterado, remova o projeto do índice antes).
- **Restrição de domínio web é por prompt**, não técnica (ver 14.1).
- **Índice não cobre 100% do código:** o codebase-memory não gera símbolos para arquivos
  muito grandes (services do legado com 4–6 mil linhas) nem para métodos privados. A busca
  por símbolo pode não achar a regra decisiva. Mitigação: os guardrails têm um passo de
  leitura direta (`fs_list`/`fs_read` na pasta do domínio, usando o `path` do catálogo)
  quando o índice não resolve, e proíbem o agente de concluir "é da plataforma" ou "não
  existe" sem antes abrir os arquivos.
- **Busca em repositórios grandes:** alguns repositórios `snr-*` são grandes (ex.:
  `snr-hcm-backend`, `snr-hcm-payroll-calculation-processor-backend` ~12 mil nós). Buscas
  `search_graph` disparadas em paralelo pelo agente, com pouca RAM livre, podem travar o
  processo MCP do headless. Os guardrails mandam fazer uma busca por vez. Se a máquina
  estiver com pouca memória, prefira poucos apps abertos durante as análises.
- **Timeout e processos órfãos:** análises de código com ticket anexo passam de 5 min.
  O timeout padrão subiu para **8 min** (`KIRO_TIMEOUT_MS=480000`). No timeout, o backend agora
  mata a **árvore inteira** de processos (kiro-cli + MCP) via `taskkill /T /F`; antes o
  `kill()` deixava os filhos órfãos consumindo RAM, o que degradava as análises seguintes.
- **Um backend por vez:** subir dois `npm run dev` na mesma porta causa `EADDRINUSE` (o segundo
  não sobe). Antes de iniciar o backend, garanta que não há outro na porta 3333.
- **Consumo por chamada**: com consulta ao código indexado, uma análise real custou de
  0,6 a 1,5 crédito e levou de 1 a 3 minutos. Avaliar a licença Kiro para vários analistas.
- **Sem testes automatizados** no backend e no frontend (validação hoje é build + teste real).

---

## 16. Maturidade: POC ou MVP?

**Veredito: MVP piloto (uso interno controlado).** Já passou de POC, mas ainda não é um
MVP pronto para o time inteiro.

| Critério | POC | MVP piloto (hoje) | MVP para o time |
|---|---|---|---|
| Resolve o problema com dados reais | ✔ | ✔ análise real, código indexado de todos os produtos | ✔ |
| Usuários | só o autor | poucos analistas aprovados | time de suporte inteiro |
| Acesso e controle | nenhum | login + aprovação, cota diária, limite de simultâneas | SSO corporativo |
| Medição de valor | nenhuma | métricas, consumo por usuário/agente, feedback útil/não útil | baseline de tempo manual coletado |
| Disponibilidade | ad hoc | notebook local (cai quando a máquina desliga ou reinicia) | servidor 24x7 |
| Credencial do agente | pessoal | API key pessoal | conta de serviço |
| Qualidade técnica | — | build + testes manuais | testes automatizados, dados em banco |

**O que falta para virar MVP para o time:**
1. Hospedar em servidor 24x7 (ver `Projetos/HOSPEDAGEM-HUB-IA.md`).
2. Trocar a API key pessoal por conta de serviço e validar custo com a licença Kiro.
3. Validar com Segurança da Informação o envio do conteúdo de tickets ao runtime do Kiro.
4. Coletar o baseline de tempo manual e algumas semanas de feedback útil/não útil.
5. Alimentar a `Base KCS` local (ou obter acesso de leitura oficial à base de artigos).
6. Automatizar a atualização do índice de código (agendar o script de indexação).

---

## 17. Próximos passos sugeridos

Ordem recomendada:
1. **Rodar casos reais** nos 5 agentes e acompanhar o painel `/admin`.
2. Exportar os artigos KCS mais usados para `Agentes/Base KCS`.
3. Coletar o **baseline de tempo manual** com os analistas.
4. Agendar a **reindexação** do código (semanal, após atualizar os repositórios).
5. Usar o **número do ticket** como identificador do caso.
6. **Hospedagem** + SSO corporativo (itens do MVP para o time, seção 16).
7. Testes automatizados dos montadores de prompt e das rotas.
8. Medir o consumo real da leitura visual de imagens e ajustar `MAX_IMAGENS_AGENTE`.

---

> **Nota:** o roteiro de apresentação e as respostas para reuniões foram movidos
> para um documento separado, na pasta geral `Projetos/`:
> `APRESENTACAO-HUB-IA.md`. Este PROJETO.md fica focado no produto em si.
