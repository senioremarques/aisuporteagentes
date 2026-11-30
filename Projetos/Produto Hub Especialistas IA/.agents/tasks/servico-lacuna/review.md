# Template de Serviço Senior X e alerta de lacuna de código no console admin

A mudança troca o template provisório de Serviço por uma estrutura própria (USE QUANDO FOR SERVIÇO, Identificação, Origem, Descrição, Impacto em 4 categorias, Evidências), com prompt menor que o do Incidente. Também adiciona a detecção, sem IA, de respostas em que o agente achou o repo-base mas não a regra. Essas respostas viram alerta no console admin (aba Índice, selo do cabeçalho, Monitor). A pasta não é repositório git, então a revisão leu os arquivos finais direto e cruzou com `plan.md` e `verification.md`.

Watch for: (1) rotas HTTP, ligação no adaptador e telas só foram verificadas por compilação e leitura, sem execução (confirmed, declarado na evidência); (2) o selo refaz a varredura de disco (`descobrirRepos`) a cada consulta de status (confirmed, custo baixo); (3) o fallback por frase pode gerar falso positivo raro (possible).

**Verdict**: APPROVED

## High-level view

O Serviço agora tem domínio, prompt e texto copiado próprios, na ordem literal do template recebido. O prompt de Serviço tem 2803 caracteres contra 7537 do Incidente. Incidente/Erro e Documentação mantêm o fluxo anterior; a evidência mostra campos de Serviço vazios nesses tipos.

A detecção de lacuna roda depois da resposta pronta, dentro de try/catch, com sinal forte (linha `LACUNA_CODIGO`) e fallback por frase de lacuna mais termo de código na mesma linha. Respostas com `REPO_NAO_ENCONTRADO`, confirmadas ou só sobre documentação não disparam. A linha técnica é removida do texto exibido, exceto no Criador de Tarefas.

A persistência é append-only em `logs/lacunas.jsonl` e no log do caso. O endpoint `/api/indice/pedidos` devolve `{pedidos, lacunas}` e há `POST /indice/lacunas/:id/tratar`. O selo reaproveita a consulta de status de 5 min, sem chamada nova. Não há rodada extra de IA.

<details>
<summary>Issues (4)</summary>

1. **Varredura de disco duplicada no status** (confirmed, baixo) — `lacunasPendentes()` chama `catalogoParaLacunas()`, que roda `descobrirRepos()` de novo dentro de `/indice/status`, que já o chamava. Curto-circuitar quando `lacunas.jsonl` não existe ou está vazio, ou reaproveitar o `repos` já calculado.
2. **Catálogo montado em toda resposta de agente** (confirmed, baixo) — o adaptador monta o catálogo (varredura de disco) antes de saber se há lacuna. Tornar a montagem preguiçosa, só depois de detectar o trecho.
3. **Falso positivo residual do fallback por frase** (possible) — frase de lacuna com o termo genérico "serviço" ou "regra" na mesma linha (ex.: "não foi possível confirmar o impacto no serviço X") pode disparar. É mitigado pelo "Marcar como tratada" e pela linha forte do prompt. Observar nas primeiras execuções reais.
4. **Verificação de rotas e telas não executada** (confirmed) — `/indice/pedidos`, `/indice/lacunas/:id/tratar`, o texto copiado do Serviço e as telas só compilam. Validar visualmente após o deploy, antes de confiar no alerta.

</details>

<details>
<summary>Details</summary>

## Template de Serviço: ordem, formato e limpeza

`template-tarefa.ts` tem ramo próprio para `servico`, antes do ramo Incidente. A ordem confere com o pedido: título `[######### USE QUANDO FOR SERVIÇO ##########]` (com os 10 `#` finais do original) mais "Aberto por"; depois IDENTIFICAÇÃO (Tenant do Cliente, Nome do Cliente "NOME /código/"), ORIGEM DO PROBLEMA, DESCRIÇÃO DO SERVIÇO SOLICITADO, IMPACTO AO CLIENTE e EVIDÊNCIAS. Categoria de impacto vazia sai como `(pendente)`, e o texto livre do analista só entra como linha "sem classificação" quando as quatro estão vazias.

A busca por `TODO(template-servico)` e "em validação" em `app/**/*.{ts,html}` não achou nada. A tela mostra a legenda "Serviço é tratado como exceção: justifique a necessidade", esconde Ambiente, contorno e simulação (`temSimulacao` só para incidente/erro) e renomeia o campo de impacto. Segundo a evidência, `validarTarefa` produz score 100 e `adequado` para o Serviço completo, aponta como obrigatórias `cliente, origemProblema, servicoSolicitado` e `impacto` quando faltam todas as categorias, e deixa os campos de Serviço vazios em Incidente e Documentação. Não vi o teste rodar; confio na evidência.

## Detecção de lacuna: precisão e isolamento da resposta

`lacuna-codigo.ts` não dispara em `criador-tarefas`, na extração de logs (etapa 1), em documentação sem repo citado nem com `REPO_NAO_ENCONTRADO` (sem duplicar o fluxo antigo). Frases só de documentação ou KCS exigem termo de código forte para contar. A evidência traz três variações de resposta confirmada sem alerta.

No adaptador, `registrarLacunaCodigo` fica em `try/catch` vazio e roda antes do log `concluido`, então `lacuna_codigo` não desloca o desfecho no Monitor. `monitor.ts` ignora `lacuna_tratada` ao achar o último evento. Se a remoção da linha deixasse o texto vazio, o adaptador devolve o original. A curadoria detecta por padrão, sem remover linha, e o prompt dela não recebe a linha.

O trecho e o `motivo` gravados passam por `sanearTrecho` (sem `vscode:`/`file:`, `C:\`, UNC nem credenciais; 220 e 200 caracteres no máximo).

## Persistência, endpoints e tela

`lacunas.jsonl` só recebe `appendFileSync`. A leitura é cacheada por mtime e ignora linhas ilegíveis. `tratar` valida o id por regex (400 para id inválido, 404 se não houver lacuna) e é idempotente: não regrava se já estava tratada. A auto-resolução só vale quando havia candidato faltando e agora todos estão prontos; sem candidato faltante, só some com "Marcar como tratada". Isso confere com a decisão 6 do plano.

No front, a aba Índice mostra "Copiar ID", "Ver no Monitor" (`abrirCaso` → `verNoMonitor` → `casoInicial`, validado por regex no Monitor) e "Marcar como tratada" com confirmação. O selo soma `atualizadosNoGitHub` e `lacunasCodigo` na resposta de status que já era consultada a cada 5 min, sem chamada extra. O custo adicional é a varredura de disco duplicada (Issue 1).

## Prompt, custo de IA e escopo intocado

`guardrails.ts` ganhou 3 linhas de instrução (mais comentário e `if`), dentro do limite de ~4 linhas, só para agentes markdown com código. Não há chamada nem rodada extra de IA: a detecção é regex. O prompt de Serviço é menor que o de Incidente.

Os temporários `teste-sem-ia.mjs` e `logs-teste` não existem mais (`tmp` só tem `backup-agentes-…`, `imagens` e `tesseract-cache`). O `.env` tem data de modificação de 11/11, anterior aos arquivos desta tarefa. `prompt-investigador-logs.ts` e `etapa2-investigador.ts` têm datas anteriores a `lacuna-codigo.ts`. Sem git, não consigo provar a ausência de edição; a data é indício, não prova. O build verde de api e web vem da evidência, e eu não o reexecutei.

</details>

<details>
<summary>Mapa de arquivos</summary>

API: `domain/tarefa.ts` (Serviço próprio), `services/prompt-tarefa.ts` (prompt menor), `routes.ts`, `services/guardrails.ts` (+3 linhas), `services/lacuna-codigo.ts` (novo), `adapters/kiro-cli-adapter.ts` (ligação), `indexacao.ts` (endpoints e helper), `monitor.ts` (eventos informativos).
Web: `core/models.ts`, `core/hub-api.service.ts`, `pages/tarefa/*`, `pages/indice/indice.ts`, `pages/monitor/monitor.ts`, `pages/admin-usuarios/*`, `app.ts`, `app.html`.
Não há git nesta pasta, então não existe diff; a revisão foi feita sobre o estado final dos arquivos.

</details>
