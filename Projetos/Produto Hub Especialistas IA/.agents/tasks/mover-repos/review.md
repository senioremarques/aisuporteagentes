# Revisão: botão "Mover para pasta" (Hub, aba Índice de código)

Move repositórios entre pastas da estrutura renomeando a pasta com `renameSync` no mesmo volume, depois de uma sonda de permissão e de guardas por repo. Inclui criação de subpasta, auditoria em `movimentacoes.jsonl`, rotas protegidas por `x-admin-secret`, tela com seleção, destino em árvore, confirmação e resultado por repo, ações `mover` e `nova-pasta` no `hub-admin.ps1` e a seção 41 do steering. A evidência de build e de teste está registrada em `verification.md` (tsc exit 0, build do front completo, teste com árvore falsa passando) e não foi reexecutada.

Watch for: (1) o arquivo de pausa da indexação automática não existe hoje, então ela está ativa e o mover só avisa, sem pausar no servidor (possível, não bloqueante); (2) a permissão real do LocalSystem só é provada no primeiro uso, depois do restart.

**Verdict**: APPROVED

## High-level view

O destino passa por `validarPastaDestino`, que recusa `..`, `\`, caminho absoluto, `:`, segmentos ocultos, `scripts`/`node_modules`/`logs`, pasta inexistente na árvore e pasta dentro de repo. Nomes com espaço são aceitos pela regex Unicode. A defesa extra contra destino dentro do próprio repo também está no mover.

O movimento é sempre `renameSync` por repo. Não há cópia, `rmSync` nem remoção de repo. O único `rmdirSync` remove a pasta vazia oculta que a própria sonda criou. Se o rename falha, a pasta fica na origem e o erro é reportado por repo.

A auditoria é append-only (`repo_movido`, `pasta_criada`) e há eventos paralelos no `eventos.log`. Falha ao gravar a auditoria vira aviso na resposta e não desfaz o move.

Nenhum código de mover chama `enfileirar`, `definirIndexacaoAuto` ou purga. O servidor apenas lê a pausa. A tela oferece o checkbox "Pausar a indexação automática antes de mover", marcado por padrão. Cache de estrutura é invalidado, o catálogo compacto e a lista de arquivos são regerados em `depois()`.

<details>
<summary>Issues (4)</summary>

1. **Indexação automática ativa hoje (possível)**: `app/api/data/indexacao-auto-pausada.json` não existe, portanto a verificação de 15 min pode enfileirar os repos movidos (sem `.db` no caminho novo). Mitigado pelo aviso no resultado e pelo checkbox marcado por padrão. Ação: manter o checkbox marcado ou pausar pelo botão da aba antes de mover. Não bloqueia, pois o Evan retomou a indexação de propósito para testar e a seção 41 documenta isso.
2. **Permissão do LocalSystem não provada (confirmado, limite declarado)**: a sonda rodou como o usuário atual no teste. Ação: no primeiro uso real, se der 500 da sonda, aplicar a contingência B já descrita no steering.
3. **Trava `movendo` sem efeito prático (possível)**: `moverRepos` é todo síncrono, então duas requisições nunca se sobrepõem no mesmo processo. A flag é inofensiva. Ação: opcional, remover ou ignorar.
4. **Auditoria depois do rename (confirmado, baixo risco)**: se o processo morrer entre o rename e o `appendFileSync`, o move fica sem registro. Ação: aceitável; o `eventos.log` e o catálogo mostram o novo caminho.

</details>

<details>
<summary>Details</summary>

### Segurança do destino e escopo do rename

`validarPastaDestino` exige que o destino exista na árvore descoberta (`obter().pastas.find(p => p.rel === t)`), o que já impede qualquer caminho fora de `Repositorios`. Além disso há a checagem `relative()` e `repoDoCaminho(abs)`. O repo é localizado por nome (`^[A-Za-z0-9._-]{2,100}$`), então não há como injetar separadores no nome. O alvo é `join(dest.abs, r.repo)` e é recusado se já existir (`existsSync` não diferencia caixa no Windows). Um rename entre volumes falharia com `EXDEV` e cairia em "falha ao mover", sem fallback de cópia.

### Falha e janela de auditoria

`tasklist` falhando ou kiro-cli vivo devolve 409 antes de qualquer move, e a falha da pausa pré-mover na tela impede a chamada do mover. A auditoria é gravada depois do rename, então uma queda do processo entre os dois deixa o move sem registro (item 4).

</details>

<details>
<summary>Mapa de arquivos</summary>

- `app/api/src/services/mover-repos.ts`: novo; `moverRepos`, `criarPasta`, sonda, auditoria.
- `app/api/src/indexacao.ts`: rotas `POST /indice/mover` e `POST /indice/pasta`.
- `app/web/src/app/core/hub-api.service.ts` e `pages/indice/indice.ts`: chamadas, seleção, destino, confirmação, resultado.
- `scripts/hub-admin.ps1`: ações `mover` e `nova-pasta`.
- `.kiro/steering/hub-kiro-cli-e-logs.md`: seção 41.

</details>
