# Correção das falhas de timeout do consulta-codigo (casos 3a41c344, 21855e6f, 2b86af63, 7cae72cd, 24064047, 11f52543)

Os seis casos terminaram em timeout de 180 s no `consulta-codigo`. O coder corrigiu o `project=` mal montado em `repos-alvo.ts` (Causa A) e acrescentou ao `orcamento()` do `guardrails.ts` um aviso de partida e um limite de 6 rodadas (Causa B). A correção da Causa A é pequena e está comprovada. A da Causa B é só prompt, sem prova de eficácia, e o relatório diz isso. Watch for: a Causa B pode não resolver 3a41c344 e 21855e6f (likely), e o 11f52543 segue sem causa. **Verdict**: APPROVED

## High-level view

A causa A é um bug real do Hub. `nomeProjeto()` remove o "-" final do prefixo e a linha "Pasta citada" saía como `project=<prefixo><repo>`, que o modelo copiou literalmente. A correção acrescenta `-` e um exemplo pronto, em um único bloco de `repos-alvo.ts`.

A causa B é de orçamento de tempo: partida de ~50 s mais rodadas de ~11 s não cabem em 180 s. O teto não foi alterado (`KIRO_TIMEOUT_MS=180000` no `.env`). A mitigação é texto de prompt, que o modelo já ignorou antes (21855e6f fez 22 chamadas com limite 12). O relatório lista isso em "Não verificado".

O 11f52543 não tem causa confirmada (partida de 139 s). O relatório marca como "precisa verificação" e não inventa explicação.

<details>
<summary>Issues (3)</summary>

1. **Eficácia da Causa B não provada (likely)** — o limite de 6 rodadas é só prompt. Repetir 3a41c344/21855e6f após o restart e conferir rodadas e `concluido`; se falhar, decidir parada forçada em código.
2. **Causa do 11f52543 em aberto (confirmed)** — partida de 139 s sem explicação. Ler os logs do kiro-cli do LocalSystem por quem tiver acesso.
3. **HubAPI precisa reiniciar (confirmed)** — o build existe, mas nada vale até o `Restart-Service HubAPI` pela rotina da seção 20; o restart não foi feito, como exigido.

</details>

<details>
<summary>Details</summary>

## Causa A sustentada pelos logs

Conferi `app/api/logs/casos/<id>.jsonl`: o texto `gestaosnr` (project concatenado sem "-") aparece em 24064047 (6 ocorrências), 7cae72cd (6) e 2b86af63 (4), e em nenhum dos outros três. Isso bate com a tabela do relatório. Os seis têm evento de timeout. O diff de `repos-alvo.ts` troca `...<repo>` por `...-<repo>` e inclui `ex.: project=<primeiro repo do grupo>`. É a mudança mínima. Se o grupo não tiver repo, o exemplo é omitido sem quebrar.

## Causa B: mitigação só de prompt

O `orcamento()` agora cita a partida de ~1 min e o limite "N-2 chamadas OU 6ª rodada". Cresceu 2 linhas e vale para todos os agentes de texto (inclusive curadoria), o que é aceitável pelo tamanho. Como o modelo já ignorou o limite de chamadas, a mudança pode ser insuficiente; o relatório admite e deixa a parada forçada como decisão do Evan.

## Restrições do pedido

O teto de 180 s está intacto no `.env` (`KIRO_TIMEOUT_MS=180000`, `MAX_CHAMADAS_FERRAMENTA=12`). O relatório informa que nenhum JSON de agente, `.env`, tarefa agendada, serviço ou ACL foi alterado, e que o restart não foi feito; o `git status` não mostra JSON de agente modificado e não há indício contrário. O steering ganhou a seção 42 (confirmada no arquivo). Evidência de build (`tsc` exit 0) e do teste sem IA em `montarReposAlvo` está no relatório; não reexecutei.

Observação de escopo: o working tree tem muitas outras alterações de terceiros (tarefa, indexacao, front). Elas não fazem parte desta correção e não foram avaliadas; o coder evitou commit por isso.

</details>

<details>
<summary>File map</summary>

- `app/api/src/services/repos-alvo.ts`: separador `-` e exemplo de `project=` na linha da pasta citada.
- `app/api/src/services/guardrails.ts`: aviso de partida e limite de 6 rodadas em `orcamento()`.
- `.kiro/steering/hub-kiro-cli-e-logs.md`: seção 42.
- `.agents/tasks/falhas-casos-20261203.md`: relatório do coder.

</details>
