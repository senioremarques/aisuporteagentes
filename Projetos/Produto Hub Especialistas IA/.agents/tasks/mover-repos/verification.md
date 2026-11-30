# Verificacao - Mover para pasta (14/11/2026)

Sem IA, sem credito, sem restart, sem implantacao. Nenhum repo real foi movido. Nada foi reindexado nem purgado.

## Implementado
- `app/api/src/services/mover-repos.ts` (novo): `moverRepos`, `criarPasta`, `nomePastaValido`. Opcao A (`renameSync` + sonda de permissao).
- `app/api/src/indexacao.ts`: rotas `POST /indice/mover` e `POST /indice/pasta` (x-admin-secret).
- Front: `core/hub-api.service.ts` (`indiceMover`, `indiceNovaPasta`) e `pages/indice/indice.ts` (selecao multipla, filtro "Pasta atual", botao
  "Mover para pasta", destino em arvore, "Nova pasta", confirmacao, resultado por repo).
- `scripts/hub-admin.ps1`: acoes `mover` e `nova-pasta`.
- Steering: secao 41 em `.kiro/steering/hub-kiro-cli-e-logs.md`.

## Comandos e resultados
| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json` (app/api) | exit 0, sem erros |
| `npm run build` (app/web) | "Application bundle generation complete"; so o aviso de budget do `chat.scss` (esperado) |
| `hub-admin.ps1 -Acao mover` sem parametros | imprime a mensagem de uso (nao chama o Hub) |
| `node tmp/teste-mover/teste.mjs` (importa o `dist` compilado; arvore FALSA em `%TEMP%`, `FONTES_DIR`/`HUB_DATA_DIR`/`LOG_DIR` temporarios) | TODOS OS TESTES PASSARAM (ver abaixo) |

## Iteracao 2 (review: indexacao automatica nao pausada) - Opcao B, decidida pelo Evan/fluxo
- `mover-repos.ts`: `ContextoMover.indexacaoAutoPausada()` (SO leitura). `aviso` agora e `AVISO_ATIVA` ("ATENCAO: a indexacao automatica esta ATIVA...") ou `AVISO_PAUSADA`;
  texto antigo "continua como estava" removido. O servidor NAO cria nem apaga o arquivo de pausa e NAO recusa o mover (nada de 409 por isso).
- `indexacao.ts`: rota passa `indexacaoAutoPausada: () => indexacaoAutoPausada().pausada`.
- `pages/indice/indice.ts`: na confirmacao do mover, se `indexacaoAuto.pausada === false`, aviso em destaque + checkbox MARCADO "Pausar a indexacao automatica antes de mover
  (reindexacao fica para o final)". Marcado: `POST /indice/auto {pausar:true, motivo:'Reorganizacao de pastas - reindexar no final'}` ANTES do mover (falhou = nada movido).
  Desmarcado: move e o aviso aparece no resultado (a tela ja exibia `r.aviso` na mensagem, inclusive o aviso de auditoria). Status recarregado depois do mover.
- Steering secao 41 atualizada.
- Rodado de novo: `npx tsc -p tsconfig.json` exit 0; `npm run build` (web) completo, so o aviso de budget do `chat.scss`.
- Teste temporario `node tmp/teste-mover/teste.mjs` (arvore FALSA em %TEMP%; `FONTES_DIR`/`HUB_DATA_DIR`/`LOG_DIR` temporarios; mock do contexto): TODOS PASSARAM:
  mover 2 repos para `Prod A/Mod Um/Sub Dois Tres` (3 niveis com espacos) + cache de estrutura invalidado + `depois()` chamado; aviso ATIVA x pausada (sem "continua como estava");
  auditoria `repo_movido` (2 linhas); recusados `..\x`, `../x`, destino inexistente, `Prod A/../Prod A` (400, nada movido); nome ja existente no destino; repo inexistente;
  recusas nao gravam auditoria; nenhum arquivo de pausa criado. Temporarios removidos (`%TEMP%\teste-mover-*` e `app/api/tmp/teste-mover`); nenhum repo real tocado.
- Nao testado: o checkbox/chamadas no navegador e o fluxo contra o Hub real (Evan valida depois do restart).

## Casos do teste da iteracao 1 (todos PASSOU)
1. Mover 2 repos para `Prod A/Mod Um/Sub Dois Tres` (3 niveis, com espacos): origem some, `.git` e arquivos no destino, `localizarRepo` ja acha o novo `rel`
   (cache de estrutura invalidado), contagem da arvore atualizada, callback `depois()` chamado.
2. Auditoria `movimentacoes.jsonl`: 2 linhas `repo_movido` com repo/de/para/quem/quando; linhas antigas preservadas depois de novos eventos (append-only).
3. Destinos recusados (400, nada movido): `..\x`, `../x`, `C:\x`, `/abs`, `Prod A/.git`, `Prod A/scripts`, `Prod A/Nao Existe`, destino dentro de repo, `Prod A/../Prod B`.
4. Nome ja existente no destino: erro por repo, origem intacta.
5. Repo inexistente: erro por repo; lote misto = 1 movido + 1 erro.
6. Repo ja no destino: `ignorado`.
7. Pasta sem `.git` (nao e repo), lote > 100, lista vazia, nomes invalidos: recusados; nome duplicado no lote (`snr-dup`/`SNR-DUP`) deduplicado.
8. Repo "em uso" (processo filho com cwd dentro do repo): o rename falhou, mensagem "Feche o editor/terminal/Explorer...", pasta continuou na origem (nada meio movido).
9. Guardas: repo na fila de indexacao, pedido clonar/atualizar pendente e `.git/index.lock` recusados.
10. Nenhuma pasta `.hub-sonda-*` sobrou apos os movimentos.
11. `criarPasta`: cria subpasta (aparece na arvore com 0 repos), auditoria `pasta_criada`; recusa `..`, `a\b`, `a/b`, `CON`, `x:`, 61 caracteres, nome existente, `.oculta`, `termina.`, `scripts`, pai inexistente e pai vazio.
12. HTTP: sem `x-admin-secret` -> 401 em `/indice/mover` e `/indice/pasta`; com segredo a rota move 1 repo da arvore falsa.
13. Nenhum interruptor de indexacao (`indexacao-auto-pausada.json`) nem `.db` criado.

Observacao: a primeira execucao do teste falhou por defeito do proprio script (cache de estrutura de 20 s nao era invalidado ao criar repos falsos); corrigido no script, nao no codigo.

## Limites (honesto)
- A sonda de permissao rodou como o usuario atual, nao como LocalSystem. A permissao real do servico so se prova no 1o uso depois do restart (a ACL indica controle total para SYSTEM). Se falhar: contingencia B (secao 41).
- A guarda `analisesEmExecucao() > 0` e a checagem `tasklist` do kiro-cli nao foram exercitadas de forma isolada (dependem de estado do servico/processo real); o `tasklist` rodou e devolveu "nao ha kiro-cli" no teste.
- O caso 10 com raiz inexistente e barrado antes da sonda pela validacao do destino; a mensagem de falha da sonda nao foi provocada.
- A tela (navegador) e o fluxo real com o Hub em producao nao foram testados: o Evan valida depois do restart.
- `hub-admin.ps1 -Acao mover` contra o Hub so depois do deploy (nao rodado, para nao mover repo real).

## Temporarios
Removidos: `app/api/tmp/teste-mover/` e as pastas `%TEMP%\teste-mover-*` (2, so arvores falsas). `dist/` foi regenerado pelo build (esperado).
