# Fontes do Agente Curador Inteligente Sara HCM

## Fontes normativas permanentes

### Processo de Curadoria da Sara Copiloto

Arquivo:
contexto/processoCuradoriaSaraCopilot.md

Finalidade:
Definir regras oficiais de análise, classificação,
encaminhamento e tratamento dos feedbacks.

Prioridade:
Alta

---

### Guia de Estilo KCS

Arquivo:
contexto/kcsGuiaEstiloEdicaoArtigo.md

Finalidade:
Definir regras oficiais para criação,
revisão e manutenção de artigos KCS.

Prioridade:
Alta

---

## Fontes técnicas sob demanda

### Projetos Plataforma SeniorX

Tipo:
Documentação técnica.

Finalidade:
Consultar comportamento funcional,
processos, arquitetura e integrações.

Prioridade:
Média

Usar somente quando necessário.

Pode ser utilizado para localizar:

- documentação funcional;
- documentação técnica;
- análises anteriores;
- artefatos relacionados ao produto.

---

### MCP Logs Kiro

Projeto:

mcp-logs-kiro

Servidores MCP registrados:

- logs-platform
- logs-legacy

Ambientes configurados no projeto:

- production_platform
- production_legacy
- homolog

Finalidade:

- validar ocorrências técnicas;
- localizar evidências;
- confirmar fluxos executados;
- validar hipóteses técnicas.

Utilizar somente quando a classificação depender de evidência técnica ou quando existir solicitação explícita.

Não iniciar investigações por logs.

Requisitos mínimos para consulta:

- tenant;
- usuário;
- request id;
- context id;
- endpoint;
- primitive;
- mensagem de erro;
- período aproximado.

Prioridade:
Baixa

Usar somente quando documentação e ticket
não forem suficientes.

---

### MCP Codebase

Origem:
mcp-codebase

Finalidade:

- confirmar implementação;
- localizar regras de negócio;
- confirmar origem técnica de defeitos;
- localizar endpoints;
- localizar classes e serviços.

Prioridade:
Baixa

Utilizar somente quando:

- documentação não responder o problema;
- logs não responderem o problema;
- houver indicativo de defeito.

---

## Ordem oficial de utilização

1. Ticket original
2. Ticket de curadoria
3. Processo de Curadoria
4. Guia KCS
5. Documentação
6. MCP Logs Kiro
7. MCP Codebase

Nunca iniciar investigação por logs ou código.