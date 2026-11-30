# Arquitetura

## Arquitetura Atual

Kiro IDE
↓
Agente
↓
MCP
↓
Documentação
↓
Resposta

## Arquitetura Futuro

Portal Web
↓
Orquestrador
↓
Especialistas
↓
MCPs
↓
Resposta

## Papel do Orquestrador (implementado)

O orquestrador (backend `app/api`) concentra duas decisões, mantendo o front
simples e os especialistas focados:

1. **Roteamento por fonte** — o card "Consulta de Rotina de Produto" não fixa
   fonte; o orquestrador traduz a combinação marcada (código / documentação /
   KCS) para o agente especialista adequado (`services/prompt-agentes.ts` →
   `resolverAgenteConsulta`). Os quatro agentes de consulta seguem existindo
   internamente; apenas não aparecem como cards (`domain/agentes.ts`,
   `ocultoNaHome`).

2. **Seleção de modelo (custo × qualidade)** — resolve o modelo por agente/fonte
   (`services/modelo.ts`): robusto quando toca código; econômico para consulta só
   documentação/KCS. `KIRO_MODEL` no `.env`, se preenchido, força um modelo único.

Os guardrails comuns (evidência obrigatória, anti-devaneio, orçamento de busca,
somente leitura) ficam centralizados em `services/guardrails.ts` e valem para
todos os especialistas. Ver `docs/guardrails.md` (COD-005, ORQ-001, ORQ-002).

## Despliegue na VM (produção interna)

Portal servido por nginx (porta 80, URL fixa) → proxy `/api` → backend Node
(serviço Windows HubAPI) → kiro-cli headless (API key) → MCPs/fontes.
Backend e nginx rodam como serviços (nssm): HubAPI e HubNginx. Ver
`COMPILADO-DEPLOY-VM.md` na raiz do workspace.