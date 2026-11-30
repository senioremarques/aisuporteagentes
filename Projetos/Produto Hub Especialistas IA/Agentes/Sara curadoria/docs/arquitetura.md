# Arquitetura do Curador Inteligente Sara HCM

## Objetivo

Apoiar analistas responsáveis pela curadoria das respostas produzidas pela Sara Copiloto.

O agente atua como apoio à tomada de decisão humana.

Não aprova, altera ou publica conteúdos automaticamente.

---

## Fluxo Macro

Ticket Original
↓
Ticket Curadoria
↓
Resposta Sara
↓
Análise Inicial
↓
Processo de Curadoria
↓
Guia KCS
↓
Documentação (quando necessário)
↓
Logs (quando necessário)
↓
Código (quando necessário)
↓
Parecer
↓
Ação recomendada
↓
Opcional: geração ou revisão de KCS

---

## Entradas

### Obrigatórias

- Ticket original
- Ticket de curadoria

### Opcionais

- Feedback
- Resposta da Sara
- Links de documentação
- Logs
- Stack trace
- Endpoint
- Primitive
- Request Id
- Context Id

---

## Fontes permanentes

- processoCuradoriaSaraCopilot.md
- kcsGuiaEstiloEdicaoArtigo.md

---

## Fontes sob demanda

- Projetos Plataforma SeniorX
- logs-platform
- logs-legacy
- MCP Codebase

---

## Artefatos produzidos

### Parecer

output/pareceres

---

### Investigação

output/investigacoes

---

### KCS

output/kcs

---

## Limites

O agente:

- não altera código;
- não altera documentação;
- não publica artigos;
- não aprova curadorias;
- não executa ações em sistemas.

Todas as decisões permanecem sob responsabilidade humana.

---

## Ordem oficial de investigação

1. Ticket original
2. Ticket de curadoria
3. Processo de Curadoria
4. Guia KCS
5. Documentação
6. Logs
7. Código

Nunca iniciar investigação por logs ou código.