# Escopo de fontes por produto

Lido pelos agentes ANTES de buscar codigo. Quando o produto/modulo da pergunta casar com uma
secao abaixo, os PROJECTS-ALVO sao os desta secao (o "project" exato de cada repositorio esta
no catalogo-projetos.md).

Estrutura atual dos fontes (clonados do GitHub, org senior-sistemas, repositorios "snr-*"),
sob a pasta `Repositorios`, em produto/modulo (ex.: HCM X/Folha X; use o titulo "## pasta" do catalogo):

- `Gestao de pessoas HCM X`      - HCM moderno/SeniorX (ponto, contratos, eSocial, cadastros,
  beneficios, remuneracao, desempenho, offboarding, moods, admissao, ATS/talentos, Analytics HCM e SST).
- `Gestao de pessoas HCM X/Folha X` - Folha de Pagamento (payroll: calculo, ferias, rescisao,
  rubricas/wage-type, provisoes) + Analytics da folha.
- `Gestao de pessoas HCM XT`     - modulos XT do HCM e tecnologia do ambiente XT (senior-xt-*,
  xt-*, bi-senior-xt, g5-soap-client).
- `Integrador HCM`               - sincronizacao G5<->G7 (snr-hcm-legacy-*-extractor,
  snr-hcm-integracao, snr-hcm-replication-*).
- `Plataforma Senior X`          - plataforma/tecnologia: platform-*, autenticacao/identidade/
  keycloak, design-system, observability, Flow (BPM/GED/SIGN/Connect/SeniorFlow), Analytics da
  plataforma/Data Studio/Datalake base, BI Senior X.

Este arquivo e OPCIONAL por produto: produto sem secao funciona com a regra geral (consultar
o backend da pasta do produto). So vale criar secao quando o produto espalha o codigo por
varios repositorios ou quando o backbone esta num repo "central" (ex.: snr-hcm-backend).
A linha "Pastas de busca textual: A; B" (nomes dos 5 grupos acima) e usada pelo Hub na busca
automatica de pistas (ripgrep) antes da analise.

## Gestao de Desempenho (e Carreira)

Sinonimos que ativam esta secao: Gestao de Desempenho, Gestao de Desempenho e Carreira,
Avaliacao por competencias, Avaliacao de desempenho, Avaliacao de resultados, Avaliacao de
potencial, Consenso, Metas, Metas compartilhadas/coletivas, Matriz de gestao (9 box),
Escala/nivel de proficiencia, Ciclo de avaliacao, PDI.

Pastas de busca textual: Gestao de pessoas HCM X

### 1. Backbone que calcula e grava a avaliacao por competencias (CONSULTAR PRIMEIRO)
- `snr-hcm-backend` - servico `hcm/management-panel` da PLATAFORMA SENIOR X (Java/Wildfly),
  na pasta `Gestao de pessoas HCM X`. E aqui que estao o ciclo (`EmployeeAppraisalCycle`), a
  avaliacao (`EmployeeCompetenciesAppraisal`), a avaliacao por foco/consenso
  (`EmployeeCompetenciesAppraisalByFocus`) e o calculo de media, media real, arredondamento
  pela escala e nivel de proficiencia.
  Os services sao muito grandes (200 a 300 KB): o indice pode nao pegar todos os metodos
  privados. Use fs_read com grep por `setPercentageOfAchievement`, `setRealResult`,
  `getRoundResult`, `getIsRealResultCompetencyAppraisal`, `CONSENSUS`, `calculate*`.
  Rotulo nas respostas: "PLATAFORMA X - snr-hcm-backend (servico hcm/management-panel, Wildfly)".
  NAO trate este projeto como "legado sem valor": para Gestao de Desempenho ele e o codigo de
  producao das telas da Plataforma X.

### 2. Demais repositorios do produto (pasta "Gestao de pessoas HCM X")
snr-hcm-performanceappraisal-collectivegoal-processor-backend,
snr-hcm-performanceappraisal-performanceappraisal-processor-backend.
(Observacao: o grosso da regra de Desempenho vive no snr-hcm-backend; os repos acima sao
processadores auxiliares.)

### 3. Relacionados (consultar quando o tema tocar)
- Carreira e Sucessao: ver repositorios de carreira na pasta `Gestao de pessoas HCM X`.
- Telas do colaborador/gestor: `snr-hcm-frontend`.

### 4. FORA DO ESCOPO deste produto
- O antigo legado Delphi/G5 ("gestao-pessoas-fontes") NAO esta mais neste workspace.
  Nao ha codigo legado XT de Cargos e Salarios para consultar; se a regra nao estiver no
  snr-hcm-backend nem nos processadores, declare "nao localizado nos fontes consultados".

### 5. Documentacao oficial (quando a fonte documentacao estiver liberada)
- Formas de calculo da avaliacao por competencias:
  https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-desempenho-carreira/calculos-da-avaliacao-por-competencias/
- Calculo do nivel de proficiencia:
  https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-desempenho-carreira/formas-de-calculo-proficiencia-popup/

## Gestao de Remuneracao (Politica salarial, Propostas, Tabela salarial)

Sinonimos que ativam esta secao: Remuneracao, Gestao de Remuneracao, Politica salarial,
Proposta(s) de revisao/reajuste salarial, Ciclo de remuneracao, Alertar/Bloquear, Data limite
para apresentacao de propostas, Prazo minimo para efetivar a proposta, Datas permitidas para
efetivacao, Criterios da politica, Tabela salarial, Faixa salarial, Bonus/remuneracao variavel.

Pastas de busca textual: Gestao de pessoas HCM X

### 1. MOTOR das regras da politica salarial (CONSULTAR PRIMEIRO)
- `snr-remuneracao-backend` (servico "remuneration"; ATENCAO: o nome e em portugues, SEM "hcm";
  NAO existe "snr-hcm-remuneration-backend"). E aqui a decisao ALERTAR x BLOQUEAR dos criterios:
  - `WagePolicyUtils.throwExceptionIfDeny()` (java/impl/.../controller/wagepolicy/WagePolicyUtils.java):
    so lanca o BLOQUEIO quando o criterio e invalido E `rule == CriterionRule.DENY`; com ALERTAR
    nao bloqueia.
  - Criterio "data limite para apresentacao de propostas no mes" = `closingDate`
    (`CriterionExceptionType.CLOSING_DATE`). Mensagem: chave
    `hcm.remuneration.backend_exception_wage_policy_validate_closing_date` em
    `java/impl/src/main/resources/translation/hcm_remuneration_pt_BR.properties`.
  - NAO confundir: `execution` (prazo minimo para efetivar), `timeLimit` (prazo minimo para aumentos),
    `allowedClosingDate` (datas permitidas para efetivacao).
  - Os criterios sao configurados POR MOTIVO da proposta dentro da Politica Salarial vigente da
    empresa/filial (nao na Tabela Salarial).
  Busca recomendada: search_graph com project do snr-remuneracao-backend por `WagePolicyUtils`,
  `CriterionRule`, `CriterionExceptionType`; depois get_code_snippet do metodo.

### 2. Demais repositorios do produto (pasta "Gestao de pessoas HCM X")
- `snr-hcm-remuneration-proposal-backend` - backend das PROPOSTAS (fluxo da proposta; chama o motor
  via `RemunerationService`/`RemunerationStubImpl`). A regra Alertar/Bloquear NAO esta aqui.
- `snr-remuneracao-frontend` (rotulos de tela em `src/locale/pt-BR.json`),
  `snr-hcm-remuneration-proposal-frontend`, `snr-hcm-remuneration-bonus-backend` (bonus),
  `snr-remuneracao-pre-processamento-backend`, `snr-remuneration-batch-backend`,
  `snr-hcm-remuneration-commons`.

### 3. Documentacao oficial (quando a fonte documentacao estiver liberada)
- Politica salarial (Alertar x Bloquear dos criterios):
  https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-remuneracao/politica-salarial/
- Configuracoes da remuneracao:
  https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-remuneracao/configuracoes-remuneracao/
Abra NO MAXIMO estas 2 paginas; nao pesquise outras se elas responderem.
