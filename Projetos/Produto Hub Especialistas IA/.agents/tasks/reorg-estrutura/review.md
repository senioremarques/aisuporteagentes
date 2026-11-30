# Hub segue a estrutura de pastas do Evan (descoberta dinâmica por `.git`)

A mudança troca a lista fixa de grupos e a profundidade de 2 níveis por um módulo único de descoberta (`services/estrutura-repos.ts`). Esse módulo alimenta indexação, catálogo, pistas, mapa de arquivos, filtro de resposta, rotas e scripts PowerShell. Também cria o seletor de pasta na tela, o interruptor persistente da indexação automática e 10 pastas vazias novas. Watch for: o front novo já está em `dist/web`, mas o back só vale após build e restart do HubAPI (confirmado). Até lá, a aba Índice chama rotas que não existem.

**Verdict**: APPROVED

## High-level view

A descoberta é única e dinâmica: repo é a pasta com `.git` em qualquer profundidade e produto é o 1º nível. `nomeProjeto` continua derivado do caminho real. Repos movidos ficam sem `[I]` no catálogo até a reindexação final, como o Evan decidiu.

O destino do clone é validado duas vezes: no Hub, contra a árvore existente, e no script da conta do Evan, que recusa `..`, caminho absoluto, `\`, pasta oculta, `scripts` e pasta dentro de repo. Nos testes os dois lados recusaram esses casos.

A pausa da indexação automática é um arquivo (`indexacao-auto-pausada.json`) com motivo e data. Ele sobrevive a restart e é respeitado por três pontos: verificação automática, vigia de resultados e priorização pelo agente. A reindexação manual segue funcionando e devolve um aviso.

<details>
<summary>Issues (3)</summary>

1. **Front adiantado em relação ao back** (confirmed, não bloqueante) — Faça o build do back e o restart do HubAPI (rotina `parar` fila, esperar, restart) logo em seguida. Antes disso o seletor de pasta fica vazio e o botão de pausa não aparece.
2. **Repos clonados durante a pausa** (confirmed, não bloqueante) — A vigia não os enfileira. Eles entram na primeira verificação depois da retomada ou por "Reindexar agora". Isso está documentado.
3. **Referências textuais a "Folha X"** (confirmed, não bloqueante) — `prompt-investigador-logs.ts` e `guardrails.ts` (linha ~112) citam "Folha X" como nome de módulo em texto de prompt. Não há lógica nem prompt maior por isso. Revisite se o módulo for renomeado.

</details>

<details>
<summary>Details</summary>

## Verificação feita nesta revisão

Foi feito só spot-check estreito, sem reexecutar as suítes registradas em `verification.md`.

- Busca por `GRUPOS_PRIORIDADE`, `slice(0,2)` de caminho e `parts[1]`/`resto[1]` em `app/api/src`: nenhum uso de código restou. Só sobraram comentários, um `slice(0,2)` de ranking em `pistas-codigo.ts` e as menções de prompt acima.
- `app/api/data/indexacao-auto-pausada.json` existe e tem `motivo` e `desde`.
- A pasta temporária `app/api/tmp/teste-estrutura` foi removida.
- `hub-admin.ps1` tem as ações `estrutura`, `pausar-indexacao` e `retomar-indexacao`. O segredo é lido do `.env` por dentro do script, sem ser exibido.
- A seção 40 existe em `hub-kiro-cli-e-logs.md`. `verification.md` registra as atualizações em `arquitetura-repositorios.md` e `repositorios-remuneracao.md` sem reescrita de histórico.

## Evidência aceita de `verification.md`

- `tsc` com exit 0 e `ng build` ok.
- 51 testes TS na árvore falsa, cobrindo 2 e 3 níveis, rejeição de `..`, absoluto e `\`, pausa, `solicitar` e `[I]` só no caminho real. Mais 25 testes PowerShell em `-DryRun`.
- Contagem real de 763 repos, igual entre TS e PowerShell. Nenhum repo movido, 10 pastas vazias criadas e nenhum uso de `taxonomia.json` ou `manifest-movimentacao.csv`.
- Nenhuma reindexação nem ação de SO. Temporários removidos.
- Os arquivos de guardrails não cresceram (3 trocas de texto).

## Limites aceitos

Clone e pull reais, a tela no navegador e o ganho de busca dos agentes não foram testados. Dependem do deploy e do uso real.

</details>

<details>
<summary>File map</summary>

Os arquivos estão listados em `.agents/tasks/reorg-estrutura/verification.md`. Os principais são `services/estrutura-repos.ts` (novo), `indexacao.ts`, `repos-alvo.ts`, `pistas-codigo.ts`, `mapa-arquivos.ts`, `filtro-resposta.ts`, `pages/indice/indice.ts`, `Repositorios/scripts/lib-estrutura.ps1` (novo), `processar-pedidos-hub.ps1`, `validar-e-clonar-repos.ps1` e `hub-admin.ps1`.

</details>
