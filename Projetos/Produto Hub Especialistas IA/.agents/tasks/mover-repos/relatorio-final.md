# Relatório final: "Mover para pasta" (14/11/2026)

## O que foi feito na implantação
1. `Get-Process kiro-cli`: nenhum processo vivo, então o restart era seguro.
2. Build do back (`tsc`, `app/api`) e do front (`npm run build`, `app/web`): ambos ok. O front só trouxe o aviso antigo de tamanho do `chat.scss` (8,94 kB contra 6 kB de orçamento).
3. `hub-admin.ps1 -Acao parar-fila`: a fila já estava parada.
4. `hub-admin.ps1 -Acao restart`: HubAPI em execução e `/api/health` ok.
5. `-Acao teste-fila`: entrou na fila (202), consulta em `/fila` terminou em 400 "Anexe o ticket..." (esperado). Sem IA e sem crédito.
6. `-Acao estrutura`: 763 repositórios em 37 pastas. HCM X 466 (408 soltos), Plataforma 242, XT 16, Integrador HCM 39.
7. `-Acao status`: indexação automática **PAUSADA** (desde 14/11 16:59 UTC, "Pausada pela tela do Índice"). Nada foi retomado ou alterado. Índice: 680 de 763 repositórios, 0 na fila, 83 clonados sem índice.

Não foi feito: reindexação, retomada, purga de índice, movimentação de repo real, alteração de ACL, tarefa ou serviço. O `.env` não foi lido.

Temporários: não há pasta `.hub-sonda-*` em `Repositorios`. As pastas em `app/api/tmp` (`backup-agentes-20261111`, `imagens`, `tesseract-cache`) são anteriores a esta tarefa e foram mantidas.

## O que testar na tela
Aba **Índice de código > Repositórios**, visão "Clonados".
1. Em "Nova pasta dentro de...", crie uma subpasta de teste e confira se ela aparece na árvore.
2. Selecione **1 repo de teste** e clique em "Mover para pasta (N)".
3. Escolha o destino na árvore e leia a confirmação. Como a indexação automática está pausada, o aviso deve dizer isso.
4. Confirme e veja o resultado por repo (ok, erro ou ignorado).
5. Confira o repo na pasta nova e o registro em `app/api/data/movimentacoes.jsonl`.
6. O repo movido perde a marca `[I]` até a reindexação final. É esperado.

## Decisão A/B
- **A (implantada):** o próprio Hub move com `fs.renameSync` no mesmo volume. É atômico: move inteiro ou não move. O serviço roda como LocalSystem, que já tem controle total em `Repositorios`.
- **B (não implementada):** o pedido iria para `pedidos-hub.jsonl` e o script da sua conta faria `Move-Item`. Só entra se a sonda de permissão falhar na prática. Se falhar, a tela mostra "O serviço do Hub não tem permissão de renomear...", e nada é movido.

## Limites
- Não detecta arquivo aberto por editor, terminal ou antivírus. Isso aparece como erro de rename no repo, e o repo fica intacto.
- Bloqueia se houver análise ou kiro-cli vivo, repo na fila de indexação, pedido de clone/pull pendente ou `.git/index.lock`.
- Máximo de 100 repos por pedido.
- O mover **não reindexa** e **não retoma** a indexação automática. O índice antigo do repo movido fica órfão até o passo final.
- `repos-status.json` e `pedidos-hub-resultados.jsonl` guardam o caminho antigo até a próxima validação (3 h). `catalogo-projetos.md` e `mapa-servicos.md` só mudam quando os scripts rodarem, no passo final.

## Pendências
- Testar na tela (item acima). Não foi possível testar a tela pelo terminal.
- Passo final da arquitetura (quando você mandar): parar a fila, purgar `.db` órfãos pelo Hub (rotina ainda não existe e precisa da sua autorização), retomar a indexação, "Indexar o que falta", regenerar catálogo e mapa, conferir `[I]`.
- Você relatou erro ao indexar e perguntou o que mudou desde 13/11. Isso não foi investigado aqui e fica como assunto separado, antes de qualquer remoção de permissão.
