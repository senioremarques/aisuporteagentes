# Verificação: filtro de caminho local, perfil de resposta e excluir usuário (13/11/2026)

Não havia `review.json` nesta pasta: implementação feita do zero, seguindo `plan.md`.

## Decisões

- Campo do perfil: `perfilResposta: 'completa' | 'explicativa'` (string, não boolean). Ausente = `completa`, sem migração.
- "Último administrador" não se aplica: admin é o `ADMIN_SECRET`, não existe registro de admin em `usuarios.json`. Implementado só o bloqueio de auto-exclusão (409 quando o Bearer da requisição é do próprio alvo). Nenhuma regra inventada.
- Não implementado (opcional no plano): recusar exclusão de quem tem análise na fila agora.
- Exclusão não apaga logs/casos/consumo: o consumo do console vem dos logs, não da lista de usuários.

## Origem do link vscode (ITEM 1)

`Projetos/.kiro/steering/formato-resposta-codigo.md` mandava, como obrigatório, o caminho em link `vscode://file/...`. O Hub não gera link (0 ocorrências em `app/api/src`, `app/web/src`, `Agentes/`). Steering reescrito (texto simples `repo/.../Arquivo.java (linha N)`, sem link nem caminho da máquina) e linha "CAMINHOS" do `guardrails.ts` reescrita com o mesmo tamanho (2 linhas). Filtro em código como garantia.

## Comandos rodados e resultados

1. `cd app/api; npx tsc -p tsconfig.json` -> exit 0 (repetido após cada ajuste).
2. `npm run lint` (app/api) -> 0 erros; 1 aviso antigo (`lerJson` não usado em `routes.ts`, não é meu). Houve 3 erros no meu arquivo novo (prefer-const, no-control-regex) e foram corrigidos.
3. `cd app/web; npm run build` -> ok; só o aviso esperado de budget do `chat.scss` (8,94 kB, não alterei esse arquivo).
4. Testes locais com `npx tsx` (scripts temporários, removidos):
   - Filtro de caminho e perfil (23 testes) -> 23 ok. Cobriu: exemplo do Evan completo (saída sem `C:`, `Users`, `vscode:`; mantém `snr-onboarding-backend/.../CurrentContextProdProfilePrimary.java (linha 47)` e o bloco java idêntico); rótulo `...` (monta repo/.../Arquivo (linha N) pelo destino); rótulo com caminho absoluto; `%20`; barras invertidas; `c:/Users` minúsculo; link em tabela; URL `vscode://` solta; `/Users/...` e `Workspace\Projetos\...`; caminho absoluto dentro de bloco ```; link `https` preservado (inclusive `http://a.com/Users/x`); `REPO_NAO_ENCONTRADO`/`LACUNA_CODIGO`/acentos/`Cliente: NOME /123/` intactos; cerca não fechada; null/undefined/vazio sem lançar; texto de ~200 KB em < 100 ms; idempotência; `filtrarStringsProfundo` (não muta o original, números/booleanos intactos); perfil explicativo (blocos ```, `X.java (linha 47)`, link de arquivo, inline code com caminho removidos; texto explicativo, título, acentos, link de documentação `.html` e "Node.js" preservados; a frase que apresentava o bloco perde o ":" solto; só-bloco não devolve vazio); `perfilSeAplica` (consulta-codigo e investigador etapa 2 = sim; investigador etapa 1, criador-tarefas e curadoria = não).
   - Usuários (13 testes, servidor express local na porta 3999 com cadastro/auditoria/logs em `app/api/tmp`, nunca o cadastro real) -> 13 ok: padrão `completa`; perfil-resposta 401 sem segredo, 400 valor inválido, 404 id inexistente, 200 salva e a lista mostra; `perfilDaRequisicao` vem do token (forjar por body/header não muda; admin e anônimo = completa); excluir 401/400 (nome errado ou ausente)/404; auto-exclusão 409; nome certo (sem acento/maiúscula) exclui, token do excluído deixa de valer, 2ª vez 404, outros usuários ficam; auditoria com 1 linha por ação e sem hash/salt/token; `logs/casos/user-<id>.jsonl` continua com o evento `usuario_excluido`.
   - Front `limparReferenciasLocais` / `markdownParaHtml` / `dividirEmSecoes` (sem DOM) -> ok: sem `vscode`/`C:`/`Users`, nenhum `href` não-http, link de documentação preservado, idempotente.
5. Deploy (rotina da seção 20): `Get-Process kiro-cli` -> nenhum vivo; `hub-admin.ps1 -Acao status` -> 731/731 indexados, fila vazia; `-Acao parar-fila` -> "já estava parada"; `-Acao restart` -> HubAPI Running, saúde ok; `-Acao teste-fila` -> 202 -> /fila -> 400 "Anexe o ticket, cole o relato, envie prints ou o arquivo .har." (esperado). As rotas novas `/api/admin/usuarios/zz/perfil-resposta` e `/excluir` sem segredo respondem 401 (existem no Hub ativo).

## NÃO verificado (sem IA, de propósito, para não gastar crédito)

- Que o modelo deixa de gerar o link com o steering reescrito (o filtro garante a saída mesmo se gerar).
- Que o modelo obedece ao bloco do perfil explicativo (o filtro remove blocos/referências se escapar; nome de classe/método em texto corrido pode escapar).
- Quanto de crédito o perfil explicativo economiza. A economia é só de tokens de SAÍDA; leitura de código, índice, greps e contexto não mudam.
- Que o kiro-cli carrega esse steering exatamente como descrito: evidência forte (formato idêntico ao da resposta do Evan e benchmarks antigos), sem prova direta (não li kiro.log fora do workspace).
- As telas no navegador (select de perfil, painel de excluir, etiqueta no chat/agente): só compilação; fazer teste visual com um usuário criado só para isso (não os 9 reais). Perfil/exclusão não foram exercitados contra o Hub ativo (exigiria o segredo e mexeria em usuário real).
- Eventos `perfil_resposta` e `filtro_resposta` no Monitor: só testados por leitura de código e compilação (sem análise real).

## Arquivos alterados

Back (`app/api/src`): `services/filtro-resposta.ts` (novo), `services/usuarios.ts`, `services/guardrails.ts`, `services/admin-visao.ts`, `auth.ts`, `routes.ts`, `adapters/kiro-cli-adapter.ts`, `monitor.ts`.

Front (`app/web/src/app`): `core/markdown.ts`, `core/models.ts`, `core/hub-api.service.ts`, `pages/admin-usuarios/admin-usuarios.{ts,html,scss}`, `pages/chat/chat.{ts,html}`, `pages/agente/agente.{ts,html}`, `pages/monitor/monitor.ts`.

Fora do HUB: `Projetos/.kiro/steering/formato-resposta-codigo.md` (reescrito), `Workspace/.kiro/steering/hub-kiro-cli-e-logs.md` (seção 39).

Criado em runtime: `app/api/data/usuarios-auditoria.jsonl` (só ao usar perfil/excluir no Hub ativo; ainda não existe).

Temporários removidos: `app/api/tmp/teste-filtro.ts`, `teste-usuarios.ts`, `teste-markdown.ts`, `usuarios-teste.json`, `auditoria-teste.jsonl`, `logs-teste/`. Nada fora de `app/api/tmp` foi criado; `tmp/backup-agentes-20261111` não foi tocado. Não houve commit (a pasta não é repositório git).
