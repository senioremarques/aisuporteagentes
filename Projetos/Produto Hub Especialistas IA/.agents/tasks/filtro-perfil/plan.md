# Plano: filtro de caminho local, perfil de resposta por usuário e excluir usuário

Raiz do projeto: `c:/Users/Evan.Marques/Desktop/Workspace/Projetos/Produto Hub Especialistas IA` (abreviada como `HUB`).
Back: `HUB/app/api` (Node/TS, `npm run build` = `tsc -p tsconfig.json`, `npm run typecheck`, `npm run lint`).
Front: `HUB/app/web` (Angular, `ng build`; o nginx serve `dist/web/browser`).
Não há framework de teste no back (sem jest/vitest). Os testes locais usam `npx tsx` com script temporário (tsx já é devDependency).

Este documento é só investigação e plano. Nada foi alterado no código.

---

## 0. Resumo executivo

- O link `vscode://file/C:/Users/Evan.Marques/...` **nasce de uma instrução escrita no steering do próprio workspace do kiro-cli**: `c:/Users/Evan.Marques/Desktop/Workspace/Projetos/.kiro/steering/formato-resposta-codigo.md` (linhas 10-18 e 31). Não vem do Hub (prompts, guardrails, front) nem de agente `.md`/`.json`.
- A regra "CAMINHOS" do `guardrails.ts` (linhas 128-129) pede o contrário, mas é uma linha fraca contra um steering que diz "OBRIGATORIAMENTE" e "SEMPRE como link clicável". O steering ganha. Por isso o pedido repetido do Evan não pegou.
- Correção em 3 camadas: (1) reescrever o steering, (2) filtro em código sem IA em todo texto de IA devolvido, (3) defesa no front.
- Perfil por usuário: campo `perfilResposta: 'completa' | 'explicativa'` (ausente = completa).
- Excluir usuário: `POST /admin/usuarios/:id/excluir` com confirmação do nome, auditoria append-only.

---

## 1. ITEM 1 — Origem do link `vscode://` (investigação)

### 1.1 O que foi lido e o que foi achado

| Local procurado | Resultado |
|---|---|
| `HUB/app/api/src/**/*.ts` e `HUB/app/web/src/**` por `vscode` / `file://` | **0 ocorrências**. Nenhum prompt do Hub manda gerar link. |
| `HUB/Agentes/**` (`.md` dos agentes) por `vscode:` | 0 ocorrências |
| `Projetos/.kiro/agents/*.json` por `vscode`, `(linha` | 0 ocorrências |
| `Projetos/.kiro/steering/formato-resposta-codigo.md` | **ORIGEM.** Linhas 10-13: "O caminho deve ser um link `vscode://file/...`"; linha 13: formato `[caminho\do\arquivo.java (linha 123)](vscode://file/C:/caminho/para/arquivo.java:123)`; linhas 15-18: barras normais, `%20`, `:linha`; linha 20-21: "Todo trecho de código citado deve vir acompanhado do seu link clicável"; linha 31: exemplo ilustrativo. |
| `C:/Users/Evan.Marques/.kiro/steering/` | só `aprendizado-ia.md`. Nada sobre links. |
| `Workspace/.kiro/steering/*` | nenhum manda gerar link (só descrevem o Hub). |
| `HUB/benchmark/resultados/*/*.md` | saídas antigas do Hub **já tinham o mesmo padrão** (`[Arquivo.java (linha 126)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/...)`). Confirma que é comportamento antigo e estável, ligado ao steering. |

### 1.2 Por que chega ao Hub
O Hub roda o kiro-cli headless com `KIRO_CWD=...\Projetos` (steering `hub-kiro-cli-e-logs.md`). O kiro-cli carrega o `.kiro/steering/*.md` desse diretório. O arquivo `formato-resposta-codigo.md` não tem front matter de inclusão, então vale para toda análise. A resposta do exemplo do Evan (rótulo `snr-onboarding-backend/.../CurrentContextProdProfilePrimary.java (linha 47)` + link `vscode://file/C:/Users/Evan.Marques/Desktop/Workspace/Projetos/Repositorios/Gestao%20de%20pessoas%20HCM%20X/...:47` + bloco ```java) bate exatamente com o formato do steering.

### 1.3 O front não gera o link
`HUB/app/web/src/app/core/markdown.ts`, função `inline()` (linhas ~33-36): o regex só transforma em `<a>` destinos `https?://`. Um destino `vscode://` **não vira link**, mas o texto cru `[rótulo](vscode://file/C:/Users/...)` aparece na tela (e vai para "Copiar"), expondo o caminho local. Ou seja, hoje o Evan vê o caminho como texto, não como link clicável.

### 1.4 Não confirmado só lendo código (verificar durante a implementação)
- Que o kiro-cli headless carrega esse steering: forte evidência (formato idêntico + benchmarks), mas **não rodei IA** para provar. Teste sem IA possível: verificar nos logs `...\systemprofile\.kiro\logs\<ts>\kiro.log` de um caso recente se o arquivo de steering foi listado/carregado (leitura apenas; exige aprovação por estar fora do workspace).
- Se existe cópia de steering no perfil do LocalSystem (`C:\Windows\System32\config\systemprofile\.kiro\steering`). Verificar durante a implementação (leitura, pedir "Allow" uma vez).
- Se o Kiro IDE do Evan também carrega `Projetos/.kiro/steering` (a raiz do IDE é `Workspace`, então provavelmente não). Verificar; não afeta o Hub.

### 1.5 Correção da origem (arquivo de projeto, não é ação de SO)
Reescrever `Projetos/.kiro/steering/formato-resposta-codigo.md` (UTF-8 sem BOM, mantendo acentuação):
- Manter: trecho real do fonte em bloco com linguagem; de-para em tabela; indicar LEGADO x PLATAFORMA X; separar confirmado x não confirmado.
- Trocar o item 2 e 3 por: "Referência ao arquivo SEMPRE como texto simples no formato `repo/.../Arquivo.java (linha N)`, relativo ao repositório. NUNCA link (`vscode:`, `file:`) e NUNCA caminho da máquina (`C:\`, `C:/`, `/Users/`, `Workspace\Projetos\`)." Remover o exemplo com `vscode://`.
- Nota: em perfil explicativo (ver item 2) a regra do prompt do Hub prevalece (sem trecho, sem referência).
- Alinhar a linha "CAMINHOS" do `guardrails.ts` (linhas 128-129) para citar a mesma regra de forma curta (2 linhas, sem crescer): `- CAMINHOS: so "repo/.../Arquivo.java (linha N)"; NUNCA link vscode:/file: nem caminho da maquina (C:\, /Users/, Workspace\...).`

---

## 2. ITEM 1 — Filtro em código (sem IA) em TODA resposta de IA

### 2.1 Todas as rotas que devolvem texto de IA (`HUB/app/api/src/routes.ts`)

| Rota (linha aprox.) | Onde sai o texto | Onde aplicar |
|---|---|---|
| `POST /curadoria/analisar` (96-227) | `res.json({... parecer: resultado.parecer})` (linha ~209). `parecer` é objeto JSON (campos de texto). | Filtro profundo de strings do `parecer` antes do `res.json`. Perfil NÃO se aplica (curadoria fora do escopo). |
| `GET /curadoria/status/:caseId` (303-318) | `res.json(resultado)` (linha ~311); só em adaptadores assíncronos. | Mesmo filtro profundo em `resultado.parecer` se existir. |
| `POST /agente/:id/analisar` (364-499) | `res.json({caseId, agente, texto: resultado.texto})` (linha ~491). | `filtrarRespostaAgente(texto, {agenteId, perfil})`. |
| `POST /conversa/:id/mensagem` (510-722) | `res.json({caseId, agente, texto: resultado.texto, sessionId})` (linhas ~706-713). | `filtrarRespostaAgente(texto, {agenteId, perfil, etapa})`. |
| `POST /tarefa/gerar` (725-870) | `res.json({caseId, tarefaId, rascunho, imagens})` (linha ~868). Texto da IA vive em `rascunho.conteudo` (strings). | Filtro profundo só de caminho local em `rascunho` (strings). Perfil NÃO se aplica. |
| Fila (`services/fila.ts`) | captura o JSON que a rota entrega. | Nada a fazer: filtrar **antes** do `res.json` na rota já cobre. |
| Erros 4xx/5xx | não carregam texto de IA. | — |
| `GET /curadoria/log/:caseId` | eventos de log (não é texto de IA; já saneado em `lacuna-codigo.ts`). | — |

Defesa extra no adaptador: `HUB/app/api/src/adapters/kiro-cli-adapter.ts`, em `executarAgente` (linhas ~308-314), logo depois de `removerLinhaLacuna`: aplicar **só** `removerCaminhoLocal` (idempotente) para agentes de texto (não `criador-tarefas`, que é JSON). Assim, qualquer rota futura que chame o adaptador já sai limpa. O perfil NÃO é aplicado no adaptador (ele não conhece o usuário).

Ordem obrigatória em `executarAgente`: `registrarReposNaoEncontrados` e `registrarLacunaCodigo` continuam rodando com o texto original (a detecção de lacuna não pode perder a linha `LACUNA_CODIGO`); depois remove a linha técnica, depois filtra caminho. Preservar acentuação (seção 38), `Cliente 'NOME /codigo/'` (seção 35), lacunas (36) e pedidos (37): o filtro não toca em `REPO_NAO_ENCONTRADO`, nem em nomes de repo `snr-*` (sem extensão), nem em URLs `http(s)`.

### 2.2 Módulo novo: `HUB/app/api/src/services/filtro-resposta.ts` (funções puras, testáveis)

```ts
export type PerfilResposta = 'completa' | 'explicativa';

/** Remove link/caminho local; mantém repo/.../Arquivo.java (linha N). Nunca lança. */
export function removerCaminhoLocal(texto: string): { texto: string; removidos: number };

/** Perfil explicativo: tira blocos ```, referências arquivo.ext (linha N), links de arquivo. Nunca lança. */
export function aplicarPerfilExplicativo(texto: string): { texto: string; blocos: number; referencias: number };

/** Atalho usado pelas rotas: try/catch interno, devolve o original se algo falhar. */
export function filtrarRespostaAgente(
  texto: string,
  opcoes: { agenteId: string; perfil: PerfilResposta; etapa?: 'logs' | 'completa'; registrarCaso?: string },
): string;

/** Aplica removerCaminhoLocal em todas as strings de um objeto JSON (parecer/rascunho). Não muta o original. */
export function filtrarStringsProfundo<T>(valor: T): T;

/** true se o perfil explicativo vale para este agente/etapa. */
export function perfilSeAplica(agenteId: string, etapa?: 'logs' | 'completa'): boolean;
```

`perfilSeAplica`: verdadeiro para `consulta-codigo`, `consulta-documentacao`, `consulta-kcs`, `codigo-x-documentacao` (e o card `consulta-rotina-produto`, que a rota já resolve para um desses ids antes de montar o prompt; usar o `agente.id` **resolvido**) e `investigador-logs` só quando `etapa !== 'logs'` (etapa 2). Falso para `criador-tarefas`, `curadoria-sara`, `investigador-logs` etapa 1.

### 2.3 Design de `removerCaminhoLocal` (percorrer linha a linha, controlando cerca ```)

Fora de cerca ``` (texto normal):
1. **Link Markdown** `\[([^\]]*)\]\(\s*<?([^)\n]*)>?\s*\)` cujo destino, após `decodeURIComponent` em try/catch, começa com `vscode:`, `file:`, `\\` (UNC) ou casa `^[A-Za-z]:[\\/]`, ou contém `C:\`/`C:/`/`/Users/`. Substituir o link inteiro pelo **rótulo normalizado** (sem destino).
2. **Normalizar rótulo** (`reduzirParaRepo`): se o rótulo tem prefixo absoluto, cortar até `Repositorios/<grupo>/` ou até o primeiro segmento `snr-[\w.-]+` (nome do repo). Se o rótulo já é relativo (`snr-onboarding-backend/.../X.java (linha 47)`), mantém. Se, após cortar, sobrar só `...`, montar `repo/.../Arquivo.java (linha N)` usando o repo e o arquivo vindos do **destino** do link (decodificado) e a linha de `:N` no fim. O sufixo `:N` do destino vira ` (linha N)` se o rótulo não tiver linha.
3. **URL solta** `vscode://file/...` / `file:///...` sem colchetes: converter com a mesma regra (repo/.../Arquivo (linha N)) ou remover se não der.
4. **Caminho absoluto solto** (prefixos, com `%20` decodificado e espaços do grupo, ex. `Gestao de pessoas HCM X`):
   - `[A-Za-z]:[\\/].*?Repositorios[\\/][^\\/\r\n`]+[\\/]` -> removido (sobra `snr-x/...`).
   - `[A-Za-z]:[\\/]Users[\\/][^\\/\r\n]+[\\/](?:Desktop[\\/])?(?:Workspace[\\/])?(?:Projetos[\\/])?` -> removido.
   - `(?<![\w.])/(?:Users|home)/[^/\s]+/` e `Workspace[\\/]Projetos[\\/]` -> removidos.
   - Resíduo `[A-Za-z]:[\\/]` ainda presente: apagar o trecho até o fim do token.
5. Mesa/tabela: células também passam pelas regras 1-4 (a linha `|` é tratada como texto normal; o regex de link não atravessa `|` por causa do `[^)\n]*`).

Dentro de cerca ``` (bloco de código): **não** aplicar 1-3; aplicar só o item 4 (caminho absoluto em comentário/string), para não destruir o código. A linha de cerca em si não é tocada. Cerca não fechada: tratar o resto como bloco (não quebra Markdown).

Garantias dos testes: saída sem `C:`, sem `Users`, sem `vscode:`; preserva `snr-onboarding-backend/.../CurrentContextProdProfilePrimary.java (linha 47)` e o bloco ```java intacto.

### 2.4 Front (defesa em profundidade)
Arquivo `HUB/app/web/src/app/core/markdown.ts`:
- Nova função exportada `limparReferenciasLocais(md)` (versão enxuta dos passos 1-4, fora de cercas): link com destino não `http(s)` vira só o rótulo; `vscode://`/`file:` soltos e prefixos `C:\Users...` removidos.
- Chamar no início de `markdownParaHtml()` e em `dividirEmSecoes()` (linha 214) para que o HTML **e** a cópia de seções fiquem limpos.
- `inline()` continua só aceitando `https?://` (nada de `vscode:`/`file:` clicável). Não precisa mudar a regex, apenas garantir por teste que continua assim.
Arquivos que consomem: `HUB/app/web/src/app/pages/chat/chat.ts` (linha ~277: usar o texto já limpo também em `texto` usado por "Copiar" e em `evidencias` da etapa 2), `HUB/app/web/src/app/pages/agente/agente.ts` (`texto` signal antes de `dividirEmSecoes`). `tarefa` usa HTML próprio (`previewHtml`): verificar durante a implementação se o preview/cópia da tarefa também passa por `limparReferenciasLocais`.

---

## 3. ITEM 2 — Perfil de resposta por usuário

### 3.1 Modelo e decisão do campo
Arquivo do cadastro: `HUB/app/api/src/services/usuarios.ts` (JSON em `app/api/data/usuarios.json`, interface `Usuario`).
**Decisão:** `perfilResposta?: 'completa' | 'explicativa'` (string, não boolean `verCodigo`).
Motivos: (a) o rótulo da tela é o próprio valor (menos tradução), (b) permite um terceiro perfil no futuro sem migrar boolean, (c) ausente = `completa` mantém o comportamento atual sem migração de dados (todos os 9 usuários existentes continuam com código).
Funções novas em `usuarios.ts`:
- `perfilDoUsuario(id: string): PerfilResposta` (usuário inexistente, `admin` ou sem campo -> `completa`).
- `definirPerfilResposta(id, perfil): { ok: true; anterior: PerfilResposta } | { ok: false }`.
- `listar()` passa a devolver `perfilResposta` (sempre preenchido com `completa` quando ausente).
Outros arquivos de tipo: `admin-visao.ts` (tipo `lista` linha ~98 recebe `perfilResposta`), `HUB/app/web/src/app/core/models.ts` (`UsuarioAdmin`, `RespostaChat`, `RespostaAgente` ganham `perfilResposta?`).

### 3.2 Endpoint admin
`HUB/app/api/src/auth.ts`, mesmo padrão de `bloquear` (`ehAdmin(req)` com `x-admin-secret`, 401 se falhar, 404 se não existe):
`POST /admin/usuarios/:id/perfil-resposta` body `{ perfil: 'completa' | 'explicativa' }` -> 400 se valor inválido -> `definirPerfilResposta` -> grava auditoria (3.5) e `log({caso:'user-<id>', status:'perfil_resposta_alterado', de, para})`. Resposta `{ok:true, perfilResposta}`.
Front: `hub-api.service.ts` ganha `definirPerfilResposta(segredo, id, perfil)` junto de `bloquearUsuario` (linha ~220).

### 3.3 Tela (aba Usuários)
`HUB/app/web/src/app/pages/admin-usuarios/admin-usuarios.html` (tabela ~linhas 110-135) e `.ts`:
- Nova coluna "Resposta" com `<select>` (rótulo acessível via `aria-label="Perfil de resposta de {{u.nome}}"`): "Completa (com código)" | "Explicativa (sem código)".
- `(change)` chama `alterarPerfil(u, valor)`: salva na hora, mostra `msg` "Perfil de {{nome}}: Explicativa (sem código)." (a área `msg` já existe), em erro restaura o valor anterior e mostra `erro`; recarrega a visão. Texto de ajuda curto sob a tabela: "Explicativa economiza só tokens de saída; a leitura do código continua."

### 3.4 Aplicação no fluxo (usuário autenticado define o perfil)
- `HUB/app/api/src/auth.ts`: novo `perfilDaRequisicao(req): PerfilResposta` = `usuarioDaRequisicao(req)` -> `perfilDoUsuario(id)`. Nunca lê body/query/header do cliente. Sessão admin (`id:'admin'`) e auth desligada (anônimo) = `completa`.
- Em `routes.ts`, nas rotas `/agente/:id/analisar` e `/conversa/:id/mensagem`:
  1. `const perfil = perfilSeAplica(agente.id, etapa) ? perfilDaRequisicao(req) : 'completa'` (usar o `agente` resolvido do card unificado).
  2. Se `perfil === 'explicativa'`: acrescentar **ao prompt** o bloco curto abaixo (1ª mensagem: depois de `montarPromptDoAgente`; continuação do chat e etapa 2: no `prompt` da continuação, depois do `secao` da etapa 2). Custo: ~4 linhas por turno.
  3. Registrar no log do caso: adicionar o campo `perfil_resposta: perfil` ao `log({status:'requisicao', ...})` já existente de cada rota (linhas ~ 453 e ~ 614). Se o perfil se aplica e é explicativo, também `log({status:'perfil_resposta', perfil_resposta:'explicativa', agente})`.
  4. Antes do `res.json`: `texto = filtrarRespostaAgente(resultado.texto, {agenteId: agente.id, perfil, etapa})` e devolver `perfilResposta: perfil` no JSON só quando `explicativa` (campo extra, retrocompatível).
- Bloco do prompt (novo `export const BLOCO_PERFIL_EXPLICATIVO` em `guardrails.ts`, 3-4 linhas):
  ```
  Perfil do solicitante: resposta explicativa. NAO inclua trechos de codigo, blocos ```, nomes de arquivo, caminhos, numeros de linha nem nomes de classe/metodo; explique em linguagem de alto nivel o que a rotina/processo faz e as regras encontradas, apontando de qual fonte vem (codigo-fonte, documentacao ou KCS) e o que nao foi confirmado.
  Esta regra prevalece sobre as regras de citacao acima. Nao mude o numero de rodadas nem de ferramentas.
  ```
  Em `prompt-investigador-logs.ts` e `services/etapa2-investigador.ts` **não** copiar o texto: importar a constante (evita crescer 3 prompts). A etapa 1 do investigador não recebe o bloco.
- **Não mudar** rodadas/ferramentas/orçamento/teto de 180 s.

### 3.5 Filtro de perfil em código (`aplicarPerfilExplicativo`, após a resposta, try/catch)
1. Remover blocos cercados ```...``` (inclusive cerca não fechada até o fim); se a linha anterior terminar em `:` e o bloco era o conteúdo, manter a frase e tirar o `:` solto.
2. Remover linhas que são só referência de arquivo/link de arquivo; remover inline `[^ ]+\.(java|ts|js|sql|xml|properties|sdl|pdl|edl|json|ya?ml|html|scss|cs|py)(:\d+| \((linhas?|line) ~?\d+(-\d+)?\))?`, `(linha N)`, `(linhas N-M)`, `:\d+` colado a arquivo.
3. Links Markdown cujo rótulo parece arquivo/linha (extensão ou "(linha") -> removidos; outros links locais -> só o rótulo. Links `http(s)` (documentação/KCS) **ficam**.
4. Inline code `` `...` `` que contém `/`, `\` ou extensão de arquivo -> removido. Nomes de classe/método em crases **ficam** (limite honesto: só o prompt os evita; o filtro não é confiável para isso).
5. Colapsar linhas em branco repetidas (máx. 1) e títulos `##` ficam. Se o resultado ficar vazio, devolver o texto original **sem os blocos** (nunca devolver vazio).
6. Contabilizar `{blocos, referencias}`; se > 0, `log({caso, status:'filtro_resposta', perfil_resposta:'explicativa', blocos, referencias})` (só contagem, nunca conteúdo).
Ordem na rota: `removerCaminhoLocal` -> (se explicativa) `aplicarPerfilExplicativo`.

### 3.6 Monitor e chat
- Monitor: `HUB/app/api/src/monitor.ts` já resume por evento; incluir o campo `perfil_resposta` no resumo do caso (junto de `usuario`, linha ~99) e frase legível em `resumoEvento`/`rotuloPasso` ("Perfil de resposta: explicativa (sem código)"). Verificar durante a implementação a função exata que monta `resumoEvento` (a busca só achou `monitor.ts` linhas 98-102).
- Chat/agente: etiqueta discreta "Resposta explicativa (sem código)" quando a resposta traz `perfilResposta === 'explicativa'`: `HUB/app/web/src/app/pages/chat/chat.ts|html|scss` (bolha, junto das tags "Código da requisição") e `pages/agente/agente.html`. Usar variáveis de tema (seção 30), nada de cor cravada.

### 3.7 Honestidade sobre economia
A economia é só em tokens de **saída** (a resposta fica menor). A **leitura** do código, o índice, os greps e o contexto da conversa continuam iguais, então o consumo de entrada não cai. Também não há medição prévia do ganho: medir depois pelo `consumo` por usuário/agente no console. Registrar isso na seção 39 do steering e no texto de ajuda da tela.

---

## 4. ITEM 3 — Excluir usuário

### 4.1 Backend
- `usuarios.ts`: `excluirUsuario(id): { ok: true; usuario: Usuario } | { ok: false }` remove o registro do array e salva. Como as sessões vivem dentro do registro (`sessoes[]`), a exclusão **revoga todos os tokens** automaticamente (`usuarioPorToken` procura nos registros). Sessões de admin (`sessoesAdmin`, em memória) não pertencem a usuário e não são afetadas.
- `auth.ts`: `POST /admin/usuarios/:id/excluir` (padrão de `bloquear`/`redefinir-senha`):
  1. `ehAdmin(req)` -> 401.
  2. Body `{ confirmarNome: string }`; comparar com `nome` do usuário (trim, sem diferenciar maiúsculas/acentos) -> 400 "Confirmação não confere".
  3. **Não excluir a si mesmo:** se a requisição trouxer `Authorization: Bearer` de sessão **de usuário** (`usuarioPorToken`) cujo `id` == `:id` -> 409. (O console usa o segredo de admin, mas a mesma aba pode ter token de usuário.)
  4. **Último administrador:** o cadastro **não tem papel de administrador** (admin é o `ADMIN_SECRET`, não um registro em `usuarios.json`), então a regra "último admin" não se aplica hoje e não existe como bloquear. Documentar isso. Verificar durante a implementação que `usuarios.json` não tem campo de papel (grep só por nomes de chave, sem exibir hashes). Se a regra for exigida mesmo assim, opção: proibir excluir o último usuário com status `aprovado` (decidir com o Evan; por padrão **não** implementar para não criar regra inventada).
  5. Opcional: se o usuário tem análise na fila/execução agora, recusar com 409 (verificar durante a implementação se `fila.ts` expõe consulta por usuário; `usuarioDe(req)` existe lá).
  6. Excluir; auditoria; `log({caso:'user-<id>', status:'usuario_excluido'})`; responder `{ok:true}`. Sem exclusão em massa (rota só aceita 1 id).
- **Auditoria append-only:** arquivo novo `app/api/data/usuarios-auditoria.jsonl` (caminho lido na hora do uso, nunca no topo do módulo): uma linha JSON `{quando, acao:'excluir'|'perfil_resposta', admin:'console-admin (segredo)', ip, usuarioId, nome, email, statusAnterior, perfilAnterior, perfilNovo?}`. **Sem hash de senha, salt nem token.** "Quem excluiu" = o console admin autenticado por segredo (não há identidade nominal de admin); registrar IP e `x-forwarded-for`. Nunca editar nem apagar linhas.
- **Não apagar** `logs/casos/*.jsonl`, `eventos.log`, métricas/consumo. Verificar durante a implementação que `admin-visao.ts`/`metricas.ts` calculam consumo por `usuarioEmail`/`usuarioId` dos logs (não da lista de usuários), de modo que o histórico de um excluído continue aparecendo.

### 4.2 Front
- `hub-api.service.ts`: `excluirUsuario(segredo, id, confirmarNome)` (POST).
- `admin-usuarios.ts/html`: botão "Excluir" na coluna de ações (estilo `btn btn-tertiary mini`, texto de perigo por classe de tema). Abre um painel (mesmo padrão do bloco de "Redefinir senha": `@if (excluindo(); as x)`): texto "Esta ação remove o acesso de {{nome}} ({{email}}) e encerra as sessões. O histórico de análises e consumo é mantido. Digite o nome para confirmar." + campo; botão "Excluir definitivamente" **desabilitado** até o nome digitado conferir (compara com o nome, mesma regra do servidor); "Cancelar". Sucesso: `msg` "{{nome}} excluído." e `recarregar()`. Erro: mensagem do servidor (409 "não pode excluir a si mesmo").
- Foco no campo ao abrir; `aria-live` na `msg`/`erro` já existentes.

---

## 5. Arquivos a alterar

Back (`HUB/app/api/src`):
- `services/filtro-resposta.ts` (NOVO)
- `services/guardrails.ts` (linha CAMINHOS enxuta; `BLOCO_PERFIL_EXPLICATIVO` exportado)
- `services/prompt-investigador-logs.ts` e `services/etapa2-investigador.ts` (só se precisarem importar o bloco; preferir injetar na rota)
- `services/usuarios.ts` (campo, `perfilDoUsuario`, `definirPerfilResposta`, `excluirUsuario`, `listar`)
- `services/admin-visao.ts` (tipo da lista)
- `auth.ts` (`perfilDaRequisicao`, rotas `perfil-resposta` e `excluir`, auditoria)
- `routes.ts` (5 pontos de saída + perfil + campos de log)
- `adapters/kiro-cli-adapter.ts` (`removerCaminhoLocal` após `removerLinhaLacuna`, exceto `criador-tarefas`)
- `monitor.ts` (campo `perfil_resposta` no resumo e frase legível)

Front (`HUB/app/web/src/app`):
- `core/markdown.ts`, `core/models.ts`, `core/hub-api.service.ts`
- `pages/admin-usuarios/admin-usuarios.{ts,html,scss}`
- `pages/chat/chat.{ts,html,scss}`, `pages/agente/agente.{ts,html}`
- `pages/tarefa/*` somente se o preview/cópia exigir `limparReferenciasLocais` (verificar)

Projeto Kiro (fora do `HUB`, mas é arquivo de projeto):
- `c:/Users/Evan.Marques/Desktop/Workspace/Projetos/.kiro/steering/formato-resposta-codigo.md` (reescrever)
- `c:/Users/Evan.Marques/Desktop/Workspace/.kiro/steering/hub-kiro-cli-e-logs.md` (seção 39, abaixo)

NÃO tocar: `.env`, rotação de chave, Wiki.js/documentação `.md`, "Continuar consulta de log", teto de 180 s, índice, agentes `.json` (nenhuma mudança necessária nos agentes).

---

## 6. Ordem de implementação (cada passo deixa o código compilando)

1. `filtro-resposta.ts` + teste local (6.1) — sem tocar rotas.
2. Reescrever o steering `formato-resposta-codigo.md` e enxugar a linha CAMINHOS do `guardrails.ts`.
3. Aplicar `removerCaminhoLocal`/`filtrarStringsProfundo` nas rotas (curadoria, status, agente, conversa, tarefa) e no adaptador.
4. `usuarios.ts` (perfil + excluir) + `auth.ts` (2 rotas + `perfilDaRequisicao` + auditoria) + teste local (6.2).
5. Rotas: bloco de prompt do perfil, `aplicarPerfilExplicativo`, campos de log, `perfilResposta` no JSON.
6. Front: `markdown.ts`, models, api service, tela de usuários (perfil + excluir), etiqueta no chat/agente, monitor.
7. Build (`npm run typecheck`, `npm run build`, `npm run lint` no back; `ng build` no front) e seção 39.

---

## 7. Plano de testes locais SEM IA (nenhum custo de crédito)

Tudo com script temporário em `HUB/app/api/tmp/` (apagar ao final e informar). Nada dispara análise real, nada lê `.env`, nada usa o `data/usuarios.json` real.

### 7.1 Filtro (`HUB/app/api/tmp/teste-filtro.ts`, rodar `npx tsx tmp/teste-filtro.ts` em `HUB/app/api`)
Casos de `removerCaminhoLocal`:
1. O exemplo do Evan completo (link `vscode://file/C:/Users/Evan.Marques/Desktop/Workspace/Projetos/Repositorios/Gestao%20de%20pessoas%20HCM%20X/snr-onboarding-backend/java/impl/.../CurrentContextProdProfilePrimary.java:47` + bloco ```java). Esperado: `snr-onboarding-backend/.../CurrentContextProdProfilePrimary.java (linha 47)` e bloco java idêntico.
2. Variações: `%20` e `%C3%A3`; barras invertidas `C:\Users\...`; `file:///C:/...`; rótulo com caminho absoluto; rótulo `...`; caminho em tabela Markdown (`| [x](vscode://...) | texto |`); URL `vscode://` solta; `/Users/x/...`; `Workspace\Projetos\Repositorios\...`; caminho absoluto num comentário dentro de ```java; link `https://documentacao.senior.com.br/...` (deve permanecer); `REPO_NAO_ENCONTRADO: snr-x` e `LACUNA_CODIGO:` intactos; texto com acentos preservados; cerca ``` não fechada.
3. Asserções gerais em toda saída: `!/C:|Users|vscode:|file:/i`, idempotência (`f(f(x)) === f(x)`), nunca lança com `null`/vazio/texto de 200 KB (tempo < 100 ms).
Casos de `aplicarPerfilExplicativo`: texto com 2 blocos ```, referência `X.java (linha 12)`, link de arquivo, inline code com caminho, link http de doc (mantido), texto só com bloco (não devolve vazio), `## Causa provável` e acentos preservados.
`filtrarStringsProfundo`: objeto aninhado (parecer/rascunho) com string contendo link vscode; não muta o original; números/booleanos intactos.

### 7.2 Cadastro temporário e endpoints (sem o Hub real)
Script `HUB/app/api/tmp/teste-usuarios.ts` com `USUARIOS_FILE=./tmp/usuarios-teste.json` e `USUARIOS_AUDITORIA_FILE=./tmp/auditoria-teste.jsonl`, `ADMIN_SECRET=segredo-de-teste` definidos **no processo do teste** (não do `.env`). Monta um `express()` próprio em porta alta (ex. 3999) com `criarRotasAuth()` e chama via `fetch`:
- cadastra 3 usuários de teste, aprova;
- `perfil-resposta` válido/ inválido (400)/ id inexistente (404)/ sem segredo (401); `listar()` mostra o perfil; usuário sem campo = `completa`;
- `excluir`: sem segredo 401; nome errado 400; nome certo 200; usuário some da lista; token do excluído deixa de valer (`usuarioPorToken` = null); excluir de novo 404; tentar excluir a si mesmo com Bearer do próprio usuário 409; auditoria com 1 linha por ação, sem hash/token; `eventos.log` não é apagado.
- `perfilDaRequisicao`: usuário explicativo -> `explicativa`; token admin -> `completa`; sem token -> `completa`.
Limpeza: remover `tmp/usuarios-teste.json`, `tmp/auditoria-teste.jsonl`, scripts de teste; encerrar o servidor de teste. Informar o que foi removido.

### 7.3 Compilação e front
- Back: `npm run typecheck`, `npm run build`, `npm run lint` em `HUB/app/api`.
- Front: `ng build` em `HUB/app/web`. Teste manual do `markdown.ts`: script temporário `tsx` importando `limparReferenciasLocais` (sem DOM) com os mesmos casos do 7.1.
- Smoke da tela depois do deploy (feito pelo Evan ou por API): aba Usuários mostra select e botão Excluir. Usar um **usuário de teste criado só para isso** (não os 9 reais).

### 7.4 O que NÃO dá para provar sem IA (declarar no relatório)
- Que o modelo, com o steering novo, deixa de gerar link `vscode://` (o filtro garante a saída mesmo se gerar).
- Que o modelo obedece ao bloco do perfil explicativo (o filtro remove blocos/referências se escapar; nomes de classe/método em texto corrido podem escapar).
- Quanto de crédito o perfil explicativo realmente economiza.

---

## 8. Passagem final

### 8.1 Seção 39 do steering (`Workspace/.kiro/steering/hub-kiro-cli-e-logs.md`), a registrar ao final
"## 39. Caminho local, perfil de resposta e excluir usuário (data)":
- Origem do `vscode://`: `Projetos/.kiro/steering/formato-resposta-codigo.md` (reescrito). Prompt de guardrails sozinho não vence steering: ao pedir mudança de formato, procurar também em `Projetos/.kiro/steering`.
- Filtro sem IA `services/filtro-resposta.ts` aplicado nas rotas e no adaptador; front `limparReferenciasLocais`.
- Perfil `perfilResposta` (`completa`|`explicativa`), endpoints, bloco de prompt, evento `perfil_resposta`/`filtro_resposta`, limites (economia só de saída).
- Excluir: endpoint, confirmação do nome, auditoria `data/usuarios-auditoria.jsonl`, regras (não há papel de admin; auto-exclusão bloqueada por token de usuário).
- Pendências conhecidas (o que não foi provado sem IA).

### 8.2 Build e deploy seguro (rotina da seção 20 + `transparencia-acoes.md`)
1. `ng build` em `HUB/app/web` (não para nada).
2. `npm run build` em `HUB/app/api`.
3. `scripts\hub-admin.ps1 -Acao status` (ver fila e análises em andamento); conferir `Get-Process kiro-cli` (sem análise viva).
4. `scripts\hub-admin.ps1 -Acao parar-fila` e esperar `rodando=false`.
5. `scripts\hub-admin.ps1 -Acao restart` (único comando de SO permitido: `Restart-Service HubAPI`); validar `/api/health`; `-Acao aguardar-retomada` (a fila de indexação retoma em ~2 min).
6. Conferir sem IA: `scripts\hub-admin.ps1 -Acao teste-fila`; conferir a aba Usuários.
7. Cada comando de terminal começa com a string em português (`'[TIPO] O que: ... | Onde: ... | Por que: ... | Altera algo: SIM/NAO'; <comando>`). Nunca ler o `.env`. Remover temporários e informar.

### 8.3 Riscos e pendências
- Filtro por regex pode ter falso positivo/negativo (ex.: caminho com espaço fora dos prefixos conhecidos): cobrir com os testes e deixar a contagem em `filtro_resposta` para o Evan acompanhar.
- Steering novo vale na próxima análise (não precisa restart; o kiro-cli lê a cada execução; **verificar durante a implementação**).
- Perfil explicativo não reduz tokens de entrada.
- Sessões de admin em memória não são revogadas por exclusão de usuário (não pertencem a ele).
