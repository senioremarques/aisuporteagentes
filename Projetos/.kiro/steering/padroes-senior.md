# Padrões Senior — contexto geral

Contexto sempre ativo para trabalho nos projetos da plataforma Senior X.
Este guia é genérico e orientado aos padrões da Senior. Ele NÃO fixa nenhum
produto, módulo, serviço, tenant ou usuário — esses dados devem vir sempre do
prompt do usuário em cada consulta.

## Convenções gerais

- Idioma de comunicação, commits e documentação: Português (Brasil).
- Não introduza bibliotecas ou padrões novos sem necessidade. Siga o que já existe
  em cada repositório.
- Antes de alterar código que você não conhece, leia os arquivos relevantes.
- Segurança por padrão: valide entradas, use consultas parametrizadas, trate erros.
- Sempre rode o build/lint/testes do repositório afetado antes de concluir.

## Stacks comuns na Senior X

- Frontend: Angular (componentes Senior G7 `@senior-gestao-pessoas/*` e
  `@seniorsistemas/*`, PrimeNG, estado com Akita, lint tslint/prettier,
  testes Karma/Jasmine). Prefira sempre os componentes prontos das libs Senior.
- Backend: Java + Maven + Lombok, com definições da plataforma Senior
  SDL (`main.sdl`), PDL (`main.pdl`) e EDL (`main.edl`). Respeite essas definições
  ao expor ou alterar primitivas e entidades.

## Observabilidade (Kibana / logs)

Dois ambientes de log disponíveis via MCP (`logs-platform` e `logs-legacy`):

- Plataforma (produção): `kibana.platform.senior.com.br` — índice `logstash-*`,
  campo de mensagem `log`. Logs estruturados de microserviços (labels Kubernetes:
  service, product, module, domain; além de user, tenant, primitive). Kong
  disponível para correlação HTTP.
- Legado HCM (produção): `hcm-kibana.senior.com.br` — índice `hcm-wildfly-*`,
  campo de mensagem `message`. Estrutura Wildfly mais simples.

### Quando consultar o Kibana (REGRA OBRIGATÓRIA)

Consulta ao Kibana é **sob demanda explícita**. NÃO consulte o Kibana por padrão.
Só faça consulta de logs quando ocorrer pelo menos uma destas condições no prompt
do usuário:

- O usuário pedir explicitamente (ex.: "valide no Kibana", "busque os logs",
  "verifique a observabilidade"); ou
- O usuário fornecer um `contextId` ou um `requestId` para investigar; ou
- O usuário fornecer um recorte concreto de busca (tenant + período, primitiva +
  período, mensagem de erro específica) e pedir a análise desses logs.

Fora desses casos, responda **apenas** com base no código-fonte e na documentação.
Não invente hipóteses a partir de logs não solicitados — isso evita conclusões
especulativas ("devaneios"). Se achar que um log ajudaria mas o usuário não pediu,
ofereça a consulta como próximo passo em vez de executá-la.

### Como consultar (quando autorizado)

Regra de ouro: os filtros de log (produto, serviço, módulo, tenant, usuário,
período) devem vir do prompt do usuário. Não presuma um produto padrão. Prefira
`exclude_common_errors` para reduzir ruído de infraestrutura.
