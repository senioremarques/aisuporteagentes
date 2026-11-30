# Mapa dos repositórios de Remuneração (HCM X)

Este steering existe para evitar um erro recorrente: análises de código/documentação
procuravam um repositório chamado `snr-hcm-remuneration-backend` (que **não existe**) e
concluíam que o "motor de remuneração" estava ausente do workspace. O motor existe — o
nome real é `snr-remuneracao-backend` (sem o prefixo `hcm`, grafado em português).

> **Nota 14/11/2026 (reorganização de pastas):** os caminhos abaixo valem HOJE. O Evan está montando a estrutura
> `produto/módulo/repo` e vai mover os repos de remuneração para `Gestao de pessoas HCM X/Gestao de remuneracao/`
> (a pasta já existe, vazia). Não assuma 2 níveis nem este caminho fixo: localize o repo pelo NOME em qualquer
> profundidade (`localizarRepo` no Hub, `Get-Repos` nos scripts) e confira o nome no `github-repos-cache.json`.
> O nome do projeto no índice deriva do caminho real: depois de mover, o índice antigo fica órfão até a reindexação final.

## Nome correto do motor de cálculo

- **Motor de remuneração (regra Alertar/Bloquear, validação de política salarial):**
  `snr-remuneracao-backend`
  - Repositório GitHub: `git@github.com:senior-sistemas/snr-remuneracao-backend.git`
  - Localização no workspace:
    `Projetos/Repositorios/Gestao de pessoas HCM X/snr-remuneracao-backend`
  - **NÃO** procure por `snr-hcm-remuneration-backend` — esse nome não existe.

## Todos os repositórios de Remuneração

Todos vivem em `Projetos/Repositorios/Gestao de pessoas HCM X/` e em
`git@github.com:senior-sistemas/<nome>.git`.

| Repositório | Papel |
|---|---|
| `snr-remuneracao-backend` | Motor de cálculo/validação da política salarial (decisão Alertar/Bloquear). Backend "remuneration" referenciado por `RemunerationService`/`RemunerationStubImpl` do proposal-backend |
| `snr-remuneracao-frontend` | Frontend de remuneração |
| `snr-remuneracao-pre-processamento-backend` | Pré-processamento de remuneração |
| `snr-remuneration-batch-backend` | Processamento em lote (batch) |
| `snr-remuneration-e2e-test` | Testes end-to-end de remuneração |
| `snr-hcm-remuneration-proposal-backend` | Backend de propostas de revisão salarial |
| `snr-hcm-remuneration-proposal-frontend` | Frontend de propostas |
| `snr-hcm-remuneration-bonus-backend` | Backend de bônus/remuneração variável |
| `snr-hcm-remuneration-analytics-backend` | Analytics de remuneração |
| `snr-hcm-remuneration-commons` | Biblioteca comum de remuneração |
| `snr-hcm-remuneracao-dpsi-config` | Configuração DPSI de remuneração |

> Atenção à grafia inconsistente: alguns repositórios usam `remuneration` (inglês) e
> outros `remuneracao` (português); alguns têm o prefixo `snr-hcm-` e outros apenas
> `snr-`. Ao não encontrar um repositório, verifique as duas grafias antes de concluir
> que ele está ausente.

## Onde ficam os pontos-chave da regra "data limite para apresentação de propostas"

Confirmado no código de `snr-remuneracao-backend`:

- **Mensagem de erro** "Ops! A data da solicitação é posterior à data limite para
  apresentação de propostas no mês." →
  chave `hcm.remuneration.backend_exception_wage_policy_validate_closing_date` em
  `java/impl/src/main/resources/translation/hcm_remuneration_pt_BR.properties`.
- Essa mensagem pertence ao critério **`closingDate`**, que na tela é
  "Consistir dia limite para a programação de propostas?" (campo "Qual o último dia
  permitido para a programação de propostas dentro do mês?"), enum
  `CriterionExceptionType.CLOSING_DATE`. Rótulos de tela confirmados em
  `snr-remuneracao-frontend/src/locale/pt-BR.json`.
- Não confundir com:
  - `execution` = "Consistir um prazo mínimo para efetivar a proposta?";
  - `timeLimit` = prazo mínimo para aumentos (mensagem "...anterior ao prazo mínimo...");
  - `allowedClosingDate` = "Datas permitidas para efetivação".
- Os critérios são configurados **por motivo da proposta** dentro da Política Salarial
  vigente da empresa/filial do colaborador (não na Tabela Salarial).
- **Decisão Alertar x Bloquear:** `WagePolicyUtils.throwExceptionIfDeny()`
  (`java/impl/.../controller/wagepolicy/WagePolicyUtils.java`) só lança a exceção de
  bloqueio quando o critério é inválido **e** `rule == CriterionRule.DENY`. Com a regra
  configurada como **Alertar** (diferente de `DENY`), o bloqueio não é lançado por esse
  método para o critério `closingDate`.

## Como achar o catálogo completo de repositórios

A lista de todos os repositórios disponíveis no GitHub está em
`Projetos/Repositorios/github-repos-cache.json` (campos `name` e `sshUrl`). Use-o para
confirmar o nome exato de qualquer repositório antes de clonar ou concluir que está
ausente.

## Repositório "não encontrado" — automação (sem LLM)

- Agentes do Hub escrevem `REPO_NAO_ENCONTRADO: <nome>` na resposta quando não acham um repo.
- `Projetos/Repositorios/scripts/validar-e-clonar-repos.ps1` (tarefa agendada
  "Hub - Validar e clonar repos", a cada 30 min) lê essa marca nos logs de casos do Hub e
  no arquivo `scripts/logs/repos-nao-encontrados.txt`, resolve o nome real no catálogo,
  clona o que faltar, indexa no codebase-memory e regenera `Agentes/catalogo-projetos.md`.
- Uso manual: `.\validar-e-clonar-repos.ps1 -Nome <repo> [-Reindexar] [-DryRun]`.
- Não reinvente a indexação. Para chamar o codebase-memory 0.11 pelo CLI: JSON por stdin em
  UTF-8 sem BOM, saída redirecionada para arquivo (`> arquivo`), nunca por pipe (trava).
  Tool de indexação: `index_repository` (`repo_path`, `mode`). Evite `list_projects` (lento).
- O Hub de produção roda nesta VM (serviço `HubAPI`, via nssm). O prompt real dos agentes
  de código está em `Produto Hub Especialistas IA/app/api/src/services/guardrails.ts`; os
  `.md` em `Agentes/<agente>/` não são lidos pela API. A marca é gravada no log do caso por
  `app/api/src/adapters/kiro-cli-adapter.ts` (só o nome do repo). Depois de alterar:
  `npm run build` em `app/api` + `Restart-Service HubAPI`. O catálogo
  (`Agentes/catalogo-projetos.md`) é lido a cada análise, não exige restart.
