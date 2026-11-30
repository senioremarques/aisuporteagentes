# Guardrails da Plataforma

## Princípios Gerais

### PG-001

O ser humano permanece responsável por toda decisão.

### PG-002

A IA atua como copiloto e não como tomadora de decisão final.

### PG-003

Toda recomendação deve possuir evidência rastreável.

### PG-004

O agente deve privilegiar documentação oficial antes de hipóteses.

### PG-005

Conhecimento institucional deve ser priorizado antes de buscas genéricas.

### PG-006

A especialização dos agentes deve ser preservada.

Cada agente possui uma responsabilidade específica.

Agentes não devem se transformar em especialistas genéricos.

### PG-007

A solução deve evoluir por incrementos contínuos (Kaizen).

Pequenas melhorias contínuas possuem prioridade sobre grandes reescritas.

## Guardrails Operacionais

### OP-001

Toda análise deve possuir objetivo definido.

### OP-002

O agente deve interromper a investigação
quando houver evidência suficiente para
tomada de decisão.

### OP-003

Logs não devem ser utilizados
como primeira fonte de investigação.

### OP-004

Código-fonte não deve substituir
documentação oficial.

## Guardrails de Curadoria

### CUR-001

O feedback do analista não deve ser
tratado como verdade automática.

### CUR-002

A resposta considerada correta pelo analista
deve ser validada.

### CUR-003

A classificação deve seguir exclusivamente
as qualificações previstas no processo oficial.

### CUR-004

Antes de recomendar novo KCS,
deve ser validada a existência
de artigo relacionado.

## Guardrails de KCS

### KCS-001

Nenhum artigo deve ser criado
sem justificativa documental
ou evidência suficiente.

### KCS-002

Artigos do tipo Dúvida
não devem conter seção Causa.

### KCS-003

Artigos do tipo Incidente
devem possuir causa confirmada.

### KCS-004

Não publicar artigo automaticamente.

## Guardrails de Logs

### LOG-001

Nenhuma análise de logs
deve ser executada sem tenant informado.

Tooltip sugerido:

"Se não souber o tenant do cliente,
solicite a algum analista do Senior X."

### LOG-002

A busca deve possuir ao menos um filtro:

- tenant;
- request id;
- context id;
- mensagem;
- endpoint;
- usuário.

### LOG-003

Não realizar pesquisas abrangentes
sem contexto mínimo.

## Guardrails de Código

### COD-001

Antes de consultar código-fonte:

- validar documentação;
- validar artigo KCS;
- validar existência de divergência.

### COD-002

Não utilizar código para substituir
uma análise documental.

### COD-003

A busca deve iniciar por:

- endpoint;
- serviço;
- classe;
- método;
- mensagem;
- primitiva.

### COD-004

Não percorrer todo o workspace.

### COD-005 (anti-devaneio)

Sem evidência, declare a ausência — não suponha.

Se, após esgotar as fontes liberadas dentro do orçamento de busca,
o agente não encontrar evidência que responda à pergunta, a resposta
direta deve começar declarando explicitamente que **não foi possível
localizar os dados solicitados** nas fontes consultadas, listar onde
procurou e parar.

É proibido preencher a lacuna com:

- suposição;
- inferência por analogia (ex.: tratar o legado como se fosse a regra atual);
- conhecimento geral;
- "o mais provável é".

Uma meia-resposta confiante sem base é o pior resultado possível.
Ou há evidência citável, ou o resultado é "não localizado".

## Guardrails de Orquestração

### ORQ-001 (roteamento por fonte)

O card unificado "Consulta de Rotina de Produto" não fixa fonte alguma.
O orquestrador resolve, pela combinação de fontes marcadas pelo analista,
qual agente especialista executa (código / documentação / KCS / de-para),
exigindo ao menos uma fonte selecionada.

### ORQ-002 (modelo por custo × qualidade)

O modelo da LLM é escolhido conforme a natureza da análise:

- análises que tocam **código** (consulta com código, investigador de logs,
  curadoria, criador de tarefas) usam o modelo **robusto**;
- consultas que leem **apenas documentação/KCS** usam o modelo **econômico**.

A variável `KIRO_MODEL` (quando preenchida) força um único modelo para todo
o Hub e vence a regra por-fonte. Centralizado em `services/modelo.ts`.

## Guardrails de Segurança

### SEG-001

Nenhum agente deve expor:

- senhas;
- tokens;
- chaves;
- credenciais.

### SEG-002

Todos os agentes operam
em modo somente leitura.

## Guardrails de Dados

### DAT-001

Análise Curadoria Sara exige:

- Ticket Original;
- Ticket de Curadoria.

### DAT-002

Análise de Fonte exige:

- componente;
ou
- repositório.

### DAT-003

Geração de KCS exige:

- parecer anterior;
ou
- análise previamente concluída.

## Critérios de Escalonamento

### ESC-001

Escalar para Analista Produto quando:

- existir dúvida sobre comportamento funcional;
- existir divergência entre entendimento e documentação.

### ESC-002

Escalar para Investigador Logs quando:

- existirem evidências técnicas insuficientes;
- houver necessidade de validar execução ou erro.

### ESC-003

Escalar para Investigador Causa Raiz quando:

- documentação;
- logs;
- código;

não forem suficientes para explicar o problema.

### ESC-004

Escalar para Analista de Documentação quando:

- existir suspeita de documentação ausente;
- existir suspeita de documentação inadequada;
- existir divergência entre documentação e produto.

### ESC-005

Escalar para Gerador de KCS quando:

- existir decisão formal de criar ou revisar artigo.

### ESC-006

Escalar para intervenção humana obrigatoriamente quando:

- a evidência for insuficiente;
- houver impacto regulatório;
- houver risco operacional relevante;
- existir dúvida na classificação final.