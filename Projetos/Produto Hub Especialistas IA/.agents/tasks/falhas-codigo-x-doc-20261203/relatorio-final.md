# Relatório final: timeouts do Analista de Código x Documentação

Casos: 3a41c344, 21855e6f, 2b86af63, 7cae72cd, 24064047, 11f52543, fabbb802, 3073d132, 3f064712. Detalhes em `investigacao.md` e `plano.md`.

## Causa raiz
1. 39% das 1ªs mensagens precisam de mais de 180 s: partida mediana de 58 s, 6 a 10 rodadas de ~11 s e escrita de 20 a 40 s.
2. O teto de 180 s é decisão do Evan e não mudou.
3. No corte, o adaptador descartava o texto já escrito (1,7 a 6,3 mil caracteres em 5 de 10 timeouts) e devolvia erro seco.
4. O adaptador esperava o evento `close` do processo, que atrasou de 21 a 125 s em 3 casos (c618b64c, cc1e5dd1, 1d0fd589).
5. O limite de chamadas existia só no prompt e foi ignorado pelo modelo. Havia também um bug no `project=` do `repos-alvo.ts` (caso 42 do steering), que gerava buscas inválidas.

## O que mudou por arquivo (em `app/`)
- `api/src/services/resposta-parcial.ts` (novo): extrai a resposta parcial, define o aviso fixo e resume a pesquisa sem caminho local.
- `api/src/adapters/kiro-cli-adapter.ts`: entrega e falha idempotentes, sem esperar o `close`. Graça de 5 s após `runFinished`. Resposta parcial no teto. `TimeoutKiroError` com `sessionId` e `pesquisa`. Kill com conferência e nova tentativa. Eventos `partida`, `timeout_kill`, `resposta_parcial`, `timeout_ignorado` e `runfinished_sem_close`.
- `api/src/adapters/agent-adapter.ts`: campo `parcial`.
- `api/src/routes.ts`: `parcial` no JSON e 504 com `sessionId` e `pesquisa`.
- `api/src/services/repos-alvo.ts`: correção do `project=`.
- `api/src/services/guardrails.ts`: orçamento avisa a partida e manda parar na 6ª rodada.
- `api/src/services/indexacao-falhas.ts` (novo) e `api/src/indexacao.ts`: suspende o reenfileiramento automático após falhas repetidas e baixa a prioridade do processo filho.
- `web/src/app/pages/chat/*` e `core/hub-api.service.ts`: botão "Continuar de onde parou" e diagnóstico na bolha do 504.
- Steering `hub-kiro-cli-e-logs.md`: seções 42 e 43.

## Evidências
- `npm run build` em `app/api` (tsc): código 0 (reexecutado nesta etapa).
- `npx ng build` em `app/web`: código 0 (reexecutado nesta etapa; só avisos de budget de scss).
- `review.json`: verdict APPROVED na iteração 3, com 6 achados de severidade baixa.
- Testes sem IA, executados na revisão (kiro-cli falso em Node) e mantidos em `tests/`:
  - `node tests/teste-parcial.mjs`: 16/16.
  - `node tests/teste-indexacao-falhas.mjs`: 8/8.
  - `node tests/teste-adaptador.mjs`: "Todos os cenários OK" (normal, parcial, sem texto, runFinished sem close, exit 1, criador-tarefas rejeitando parcial).
- Estes três testes não foram reexecutados nesta etapa final.

## Não testado
- Retomar sessão cortada com `--resume-id` (botão Continuar e pergunta após resposta parcial).
- Efeito do indexador (prioridade e suspensão) sobre a partida. É só hipótese.
- Eficácia sobre os casos reais: só uma análise real mostra se o corte devolve parcial ou diagnóstico.
- Timer de 20 s do consumo quando o `close` nunca vem, sem teste.

## Achados baixos da revisão, sem ajuste
- `AVISO_PARCIAL` cita "3 minutos", mas o investigador-logs usa 5.
- O timer de 20 s do consumo só é armado em `entregar()`, não em `falhar()`.
- Comentários do front afirmam que o botão "retoma" a sessão, o que não foi validado.
- `taskkill` com 128 (processo já encerrado) aparece como `ok=nao` no log.
- O corte do resumo de ferramentas subiu de 160 para 400 caracteres.
- `indexacao.ts` mistura mudanças de outras tarefas, o que exige `git add -p` ao commitar.

## Ficou sem tratar (ver `plano.md`)
Partida de 58 s sem decomposição; corte durante a pesquisa (sem texto); orçamento de chamadas só em prompt (hook `PreToolUse` depende do aval do Evan); `--effort low` e regra 9 (teste A/B); Tool Load; `exit=1` intermitente; OCR e pistas antes do spawn; timer que não disparou em a466d689; créditos de execuções cortadas; steering `formato-resposta-codigo.md`.

## Implantação (pendente, do orquestrador/Evan)
O `Restart-Service HubAPI` NÃO foi feito. Rotina da seção 20 do steering:
1. `POST /api/indice/parar` e esperar `rodando=false`.
2. Conferir que `Get-Process kiro-cli` está vazio.
3. Avisar e executar `Restart-Service HubAPI`.
4. Conferir `/api/health`.
5. Rodar `scripts\hub-admin.ps1 -Acao teste-fila`.

Depois, validação manual com 1 análise real (gasta crédito, precisa do aval do Evan): repetir uma pergunta pesada (fabbb802 ou 3f064712), conferir no Monitor os eventos `partida` e `resposta_parcial`, e testar o botão Continuar uma vez.

## Git
Nenhum commit. O `git status` mostra muitas mudanças de outras tarefas nos mesmos diretórios (criador de tarefas, anexos, steering, `indexacao.ts`, `routes.ts`, `chat.*`, entre outros). Arquivos desta tarefa, para commit seletivo (`git add -p` em `indexacao.ts`, `routes.ts`, `kiro-cli-adapter.ts`, `guardrails.ts`, `repos-alvo.ts`, `chat.*`, `hub-api.service.ts`):
- `app/api/src/services/resposta-parcial.ts`
- `app/api/src/services/indexacao-falhas.ts`
- `app/api/src/adapters/agent-adapter.ts`
- `.agents/tasks/falhas-codigo-x-doc-20261203/`
- `.agents/tasks/falhas-casos-20261203.md`

`ngbuild.txt` na raiz do produto é untracked e não foi removido, porque não sei se é desta tarefa.
