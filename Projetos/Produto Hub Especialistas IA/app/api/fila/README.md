# Fila de análise (ponte web ↔ agente Kiro)

Esta pasta é a **ponte** entre a interface web e o agente Sara curadoria rodando
no Kiro nesta máquina. Usada quando `AGENT_ADAPTER=fila`.

## Estrutura

```
fila/
├── pendentes/   # a web grava aqui os pedidos a analisar (<caseId>.json)
├── prontos/     # o AGENTE grava aqui o parecer pronto (<caseId>.json)
└── erros/       # o agente grava aqui se algo impediu a análise (<caseId>.json)
```

## Fluxo

1. Usuário sobe os tickets na web e clica em "Analisar curadoria".
2. O backend extrai o texto e grava `pendentes/<caseId>.json` (com o texto dos
   tickets e as opções marcadas). A web entra em "Aguardando o agente...".
3. **O agente (no Kiro) processa** — ver o passo a passo abaixo.
4. O agente grava `prontos/<caseId>.json` no formato do contrato `Parecer`.
5. A web detecta (polling) e exibe o parecer real.

## Como o agente processa a fila (passo a passo)

No Kiro, com o agente Sara curadoria, basta pedir: **"Processe a fila de curadoria"**.
O agente deve:

1. Listar os arquivos em `app/api/fila/pendentes/`.
2. Para cada pedido:
   - ler `ticketOriginal`, `ticketCuradoria`, `anexos`, `observacoes`, `config`;
   - executar a análise conforme as regras do agente Sara curadoria;
   - respeitar as opções em `config`:
     - `permitirDocumentacao` → preencher `secoes.analiseDocumentacao`;
     - `permitirCodigo` → preencher `secoes.analiseCodigo`;
     - `resultado === 'parecer_kcs'` → preencher `secoes.propostaKcs`;
   - montar o objeto no formato do contrato `Parecer`
     (ver `src/domain/parecer.ts`), com `origem.adaptador = 'fila'`;
   - gravar em `app/api/fila/prontos/<caseId>.json`;
   - remover o arquivo de `pendentes/` (ou mover para um histórico).
3. Se não for possível analisar, gravar `erros/<caseId>.json` com a mensagem.

> Observação de honestidade: este modelo é **semi-automático e local**. A análise
> só acontece quando o Kiro está aberto e o agente é acionado. O modo 100%
> automático/multiusuário exige `AGENT_ADAPTER=llm` (ver docs/externalizacao.md).
