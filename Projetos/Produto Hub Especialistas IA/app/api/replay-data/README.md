# Pareceres de replay

Esta pasta guarda pareceres reais gerados pelo Curador Sara na IDE do Kiro,
salvos no formato JSON do contrato `Parecer` (ver `src/domain/parecer.ts`).

O `ReplayAdapter` (adaptador padrao do MVP) le estes arquivos para servir a
interface web sem depender da integracao programatica com o Kiro.

## Como adicionar um parecer

1. Gere a analise normalmente no Curador Sara dentro da IDE.
2. Converta a saida para o JSON do contrato `Parecer`.
3. Salve como:
   - `<caseId>.json` para casar com um caso especifico (ex.: `1422504.json`); ou
   - `default.json` para ser o fallback usado quando nao houver arquivo do caso.

## Selecao

O adaptador procura, nesta ordem:
1. `<caseId>.json`
2. `default.json`

A identificacao (`identificacao`) e a data sao ajustadas em tempo de execucao
para refletir o caso enviado na tela.
