# Filtro de caminho local, perfil de resposta por usuário e exclusão de usuário no Hub

O link `vscode://file/C:/Users/...` nascia no steering `Projetos/.kiro/steering/formato-resposta-codigo.md`, que mandava gerar o link como obrigatório. O arquivo foi reescrito e a linha "CAMINHOS" do `guardrails.ts` foi alinhada. Como garantia, um filtro em código sem IA (`services/filtro-resposta.ts`) limpa toda resposta de IA antes de chegar à tela, com defesa extra no front. Cada usuário ganhou um perfil `completa | explicativa`, lido do usuário autenticado e aplicado só nos agentes de consulta e na etapa 2 do investigador. Foram adicionados também o endpoint de perfil e o de exclusão com confirmação de nome e auditoria append-only.

Watch for: (1) a obediência do modelo ao steering novo e ao bloco do perfil explicativo não foi provada, porque não houve teste com IA, e o filtro é o que garante a saída (confirmed, documentado pelo coder); (2) o perfil e a exclusão não foram exercitados contra o Hub ativo nem no navegador, só por compilação e servidor local de teste (confirmed); (3) a falha ao gravar a auditoria é engolida, então a exclusão pode ocorrer sem linha de auditoria (confirmed, baixo risco).

**Verdict**: APPROVED

## High-level view

A origem do link foi achada na fonte certa. Antes, o prompt do Hub dizia "sem caminho local" e o steering do kiro-cli dizia o contrário, e o steering ganhava. Agora os dois dizem a mesma coisa, e o filtro em código sustenta o resultado mesmo que o modelo volte a gerar o link.

O filtro cobre todas as saídas de texto de IA: `/agente/:id/analisar`, `/conversa/:id/mensagem`, `/curadoria/analisar`, `/curadoria/status/:caseId` e `/tarefa/gerar`, mais o adaptador. Roda depois da resposta pronta e dentro de try/catch. Blocos ``` só perdem caminho absoluto. A detecção de lacuna e de `REPO_NAO_ENCONTRADO` continua usando o texto original, porque roda antes do filtro no adaptador.

O perfil é decidido no servidor pelo token do usuário. Sessão admin e anônimo caem em `completa`, e usuários sem o campo mantêm o comportamento atual. O custo é um bloco de 4 linhas no prompt e um filtro pós-resposta. A economia é só de tokens de saída. Isso está dito na tela e na seção 39 do steering.

A exclusão exige o segredo de admin e o nome digitado, bloqueia a auto-exclusão e grava auditoria sem hash, salt nem token. O histórico de logs e consumo fica intacto. A regra do "último administrador" não existe, porque o admin é o `ADMIN_SECRET` e não um registro de usuário. O coder justificou isso e não inventou uma regra.

<details>
<summary>Issues (4)</summary>

1. **Auditoria silenciosa (likely, não bloqueante)**: `registrarAuditoriaUsuario` engole qualquer erro de gravação (`usuarios.ts`). A exclusão já foi feita e só sobra o evento `usuario_excluido` no log do caso. Considerar um `log` de erro quando a gravação falhar.
2. **Teste visual pendente (confirmed, não bloqueante)**: select de perfil, painel de excluir e etiqueta no chat/agente só foram compilados. Fazer um teste no navegador com um usuário criado só para isso, não com os 9 reais.
3. **Nome de classe ou método escapa do perfil explicativo (confirmed, documentado)**: o filtro só remove blocos, arquivos, linhas e links. O resto depende do prompt. Medir o ganho real pelo consumo por usuário depois de uso real.
4. **Exclusão não considera análise em andamento (confirmed, opcional no plano)**: um usuário excluído com análise na fila ou em execução termina a análise normalmente. Impacto baixo, porque o token cai e o histórico fica.

</details>

<details>
<summary>Details</summary>

## Cobertura do filtro de caminho nas rotas e no front

Nenhuma rota que devolve texto de IA ficou sem filtro. A curadoria passa `filtrarStringsProfundo(parecer)` na resposta síncrona (`routes.ts:211`) e no polling de status (`:313`). O modo assíncrono devolve só 202 sem texto. Agente e conversa usam `filtrarRespostaAgente` antes do `res.json` (`:499` e logo após `executarAgente` na conversa). `/tarefa/gerar` aplica `filtrarStringsProfundo(rascunho)`, e as imagens (data URL) ficam fora. O adaptador aplica `removerCaminhoLocal` depois de `removerLinhaLacuna` e dispensa só o `criador-tarefas`, cujo JSON é filtrado na rota (`kiro-cli-adapter.ts:317`). Os demais `res.json` de `routes.ts` não carregam texto de IA.

No front, `limparReferenciasLocais` é chamada em `markdownParaHtml` e `dividirEmSecoes`, e também em `chat.ts` e `agente.ts` antes de guardar o texto usado em "Copiar". O `inline()` continua aceitando só `https?://`, então `vscode:` e `file:` nunca viram `<a>`. A busca por `vscode` nos `.ts` e `.html` do front só acha o próprio código de limpeza.

A evidência do coder cobre o exemplo completo do Evan (23 de 23 testes), incluindo bloco ``` intacto, link `https` preservado, `REPO_NAO_ENCONTRADO`, `LACUNA_CODIGO`, acentos e `Cliente: NOME /123/`.

## Perfil de resposta e escopo

`perfilDaRequisicao` usa `usuarioDaRequisicao(req)`, ou seja, o token. Não lê body, query nem header. O campo `perfilResposta` é ausente igual a `completa`, sem migração. `perfilSeAplica` restringe a consulta-codigo, consulta-documentacao, consulta-kcs, codigo-x-documentacao, consulta-rotina-produto e investigador-logs fora da etapa 1. Na conversa, `etapaPerfil` é `logs` só na primeira mensagem do investigador. Criador de Tarefas e curadoria ficam fora, porque o filtro profundo deles não aplica perfil. No card unificado, o `agente.id` já resolvido é o usado.

O perfil é registrado como `perfil_resposta` no evento `requisicao` e como `filtro_resposta` (contagens, nunca conteúdo). A resposta JSON só traz `perfilResposta` quando é explicativa, e as telas mostram "Resposta explicativa (sem código)". O endpoint `perfil-resposta` segue o mesmo `ehAdmin` (comparação em tempo constante) dos demais.

## Exclusão de usuário

`/admin/usuarios/:id/excluir` exige segredo de admin (401), usuário existente (404), nome confirmado sem acento e sem diferença de maiúsculas (400) e que o Bearer da requisição não seja o do próprio alvo (409). As sessões vivem no registro, então os tokens caem junto. A auditoria em `data/usuarios-auditoria.jsonl` é append-only, tem o caminho lido na hora do uso e não grava hash, salt nem token. A evidência confirma 13 de 13 testes locais, incluindo token do excluído inválido, segunda exclusão 404 e auditoria sem segredos. Não há exclusão em massa.

## Segredos, escopo e preservação

O `.env` não foi lido, e a pasta `app/api/tmp` só tem os itens antigos (`backup-agentes-20261111`, `imagens`, `tesseract-cache`), sem sobra dos testes. Acentuação, `Cliente 'NOME /codigo/'`, lacunas e pedidos seguem intactos, porque a detecção roda com o texto original e o filtro não toca em nomes de repositório sem extensão. Nada sobre Wiki.js ou "Continuar consulta de log" entrou. O teto de 180 s e o orçamento de ferramentas não foram alterados. O bloco do perfil diz explicitamente para não mudar rodadas nem ferramentas. A seção 39 do steering cita o prefixo `vscode://file/C:/Users/Evan.Marques/...` só para descrever o defeito (o mesmo caminho já aparece em outras seções).

## Evidência e honestidade da seção 39

A evidência registra `tsc` exit 0, lint com 0 erros (1 aviso antigo), `ng build` ok (só o aviso de budget do `chat.scss`) e os três conjuntos de testes locais. O deploy seguiu a rotina da seção 20: fila parada, sem `kiro-cli` vivo, restart, `/api/health` e `teste-fila` ok, e as rotas novas respondem 401 sem segredo. A seção 39 existe e declara o que não foi provado sem IA: a obediência do modelo ao steering e ao perfil, a economia só de tokens de saída (ganho não medido) e as telas no navegador.

</details>

<details>
<summary>Arquivos revisados</summary>

Back (`app/api/src`):
- `services/filtro-resposta.ts`: novo, com filtro de caminho e perfil explicativo.
- `services/usuarios.ts`: campo de perfil, exclusão e auditoria.
- `services/guardrails.ts`: linha CAMINHOS e bloco do perfil explicativo.
- `auth.ts`: `perfilDaRequisicao` e rotas `perfil-resposta` e `excluir`.
- `routes.ts`: filtros nas rotas, perfil e log.
- `adapters/kiro-cli-adapter.ts`: filtro de caminho depois da lacuna.
- `services/admin-visao.ts` e `monitor.ts`: perfil na lista e no monitor (conforme a evidência, não relidos linha a linha).

Front (`app/web/src/app`):
- `core/markdown.ts`: `limparReferenciasLocais`.
- `core/models.ts` e `core/hub-api.service.ts`: modelos e chamadas novas.
- `pages/admin-usuarios`: select de perfil e painel de excluir.
- `pages/chat` e `pages/agente`: etiqueta e texto limpo.

Fora do Hub:
- `Projetos/.kiro/steering/formato-resposta-codigo.md`: reescrito.
- `.kiro/steering/hub-kiro-cli-e-logs.md`: seção 39.

O projeto não é repositório git, então a revisão foi feita lendo os arquivos. Evidência: `.agents/tasks/filtro-perfil/verification.md`. Plano: `.agents/tasks/filtro-perfil/plan.md`.

</details>
