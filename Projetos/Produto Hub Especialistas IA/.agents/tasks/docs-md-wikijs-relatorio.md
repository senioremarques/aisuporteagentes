# Relatório: documentação em .md / Wiki.js para o Hub (investigação somente leitura)

Data: 12/11/2026. Nada foi alterado, clonado, indexado ou chamado por API. O `.env` não foi lido.

## 1. Resposta resumida

1. **Existe documentação em arquivos já clonada, mas só cobre o HCM XT.** O repo `snr-hcm-xt` (grupo Gestão de pessoas HCM XT) tem **8.520 arquivos `.mdx`** em `Content/docs` (45,6 MB) e 112 TOCs `.yaml` em `Content/tocs`. É o código-fonte do manual "Gestão de Pessoas - Manual do Usuário" (Vetorh/Rubi, telas FR034FUN etc.), publicado via Astro.
2. **O conteúdo do HCM X / senior X Platform (ex.: Admissão Digital, Configurações por Tenant) NÃO está nesse repo.** O `.mdx` da Admissão Digital apenas aponta para `documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/admissao-digital/...` (`Content/docs/rubi/frgeronb.mdx`, linha 11). Repos prováveis dessa parte (`snr-novo-portal-documentacao`, `snr-portal-documentacao`) existem no GitHub e **não estão clonados**. Se contêm o conteúdo é suposição, não verificada.
3. **Wiki.js:** o módulo existe em `snr-mcp-senior-tasks-toolkit` (clonado), mas é um **cliente GraphQL com login pessoal**. Ele não dá export offline. Não achei nada que indique storage Git do Wiki.js (ver seção 3).
4. **Caminho recomendado:** busca lexical local (sem IA) nos `.mdx` do `snr-hcm-xt`, injetando 2-3 trechos no prompt. Isso resolve a parte HCM XT já. Para HCM X, é preciso decidir sobre clonar o repo do novo portal e/ou obter acesso ao Wiki.js.

## 2. Evidência: repositórios candidatos

| Repo | Clonado? | Conteúdo | Serve como fonte de docs? |
|---|---|---|---|
| `snr-hcm-xt` (HCM XT) | **Sim** | 8.520 `.mdx` + 112 TOCs `.yaml`; README só lista responsáveis | **Sim, para HCM XT** (Vetorh/Rubi, customizações, regras, funções). Não cobre HCM X |
| `snr-novo-portal-documentacao` | Não | push em 12/11/2026 (cache GitHub) | Provável fonte do portal novo. **Suposição** |
| `snr-portal-documentacao` | Não | push em 22/10/2026 | Possível fonte do portal atual. **Suposição** |
| `snr-gestao-ponto-documentacao` | Sim | Slate (`index.html.md` de 900 KB) | Só API de gestão de ponto; arquivo único gigante |
| `snr-hcm-employee-journey-docs` | Sim | 3 `.md` (AGENTS, CHANGELOG, README), ~5 KB | Não |
| `snr-senior-context-explorer-docs` | Sim | 6 `.md` pequenos, ~8 KB | Não (documenta o próprio explorer) |
| `snr-documentation` | Não | "Documentação da Plataforma de Dados" | Fora do escopo HCM |
| `snr-seniorknowledgebase`, `snr-sara-assistant-knowledge-base`, `snr-kcs-generator`, `snr-doc-guidelines`, `snr-astro-docs` | Não | sem descrição no cache | Não verificados (KCS/guia de escrita, não manual) |

Medidas no `snr-hcm-xt\Content\docs` (feitas por mim): 8.520 arquivos, 45,6 MB, **mediana 1,1 KB, p90 9 KB**, média ≈ 5,4 KB. Em tokens (estimativa ~4 caracteres por token): mediana ≈ 300, p90 ≈ 2.300, média ≈ 1.400 por página.

Estrutura do TOC: `Content/tocs/gestao-de-pessoas.yaml` (itens com `titulo` e `url` apontando para `.mdx`, ex.: linha 1062-1064 "Processos de pré-admissão do Onboarding (Admissão Digital)" → `/rubi/frgeronb.mdx`). Subpastas de `Content/docs`: apostilas, bs, captura, cs, customizacoes, extended, gestao-ponto, informacoes-adicionais, integra, integracoes, jr, legislacao, manual-processos, mobilidade, plr, rubi, vetorh, rs, entre outras.

Comparação com o portal: a página `Content/docs/rubi/frgeronb.mdx` é a tela "Processos de pré-admissão da Admissão Digital" do lado **Rubi (HCM XT)**. Não é a página "Configurações por Tenant" do senior X. Portanto, **não comparei texto idêntico** com o portal (não tenho como abrir o portal pelo web_fetch aqui). O formato é MDX com componentes (`<CampoBotao>`, `<Dropdown>`, `<Cond c="...">`, variáveis `%xplatform%`), então há "ruído" a limpar antes de injetar no prompt.

Observação sobre o `.ignore`/mapa: `mapa-arquivos.ts` linha 24 usa a lista de extensões `java|kt|ts|js|sql|xml|ya?ml|properties|sdl|pdl|edl|py|cs|go|html|json`. **`.md` e `.mdx` não entram** no mapa de arquivos, então hoje o Hub nunca acha documentação local por nome.

## 3. Evidência: Wiki.js (`snr-mcp-senior-tasks-toolkit`)

Local: `Repositorios\Gestao de pessoas HCM X\snr-mcp-senior-tasks-toolkit`, pasta `src/modules/wikijs/` (`tools.py`, `connection.py`, `search.py`, `page_manager.py`, `search_service.py`, `auth_service.py`).

- **Host:** `https://wiki.senior.com.br` (`src/.../config.py:31`, `WIKIJS_BASE_URL`; usado em `connection.py` via `senior_config.wikijs_base_url`). Endpoint `/graphql`.
- **Ferramentas** (`tools.py`): `wikijs_search` (readOnly), `wikijs_get_page` (por `page_id` ou `path`, readOnly), `wikijs_list_pages` (readOnly), `wikijs_get_page_tree` (readOnly), `wikijs_create_page` e `wikijs_update_page` (destrutivas).
- **Autenticação:** login **pessoal**, por headers HTTP `X-Senior-Username` e `X-Senior-Password` (`tools.py:16`, `README.md` linhas 26-28). Há ainda `X-WikiJS-Auth-Mode` (`senior` ou `novasoft`, `connection.py:42`). A conexão obtém um JWT e o reutiliza com cache (`connection.py:275, 469`). **Não achei conta de serviço.** O toolkit roda como servidor MCP HTTP (porta 17372, `/wikijs`), exemplo em `README.md` com `speed.senior.com.br`.
- **Armadilha documentada** (`.github/instructions/wikijs.md`): o `id` devolvido por `pages.search` é do índice e não serve em `pages.single`. Use `path` com `singleByPath`.
- **O que a busca devolve:** `content` completo da página mais trechos (`matched_snippets`) por resultado (`docs/tools/wikijs/wikijs-search-guide.md`). Isso pode ser **mais pesado**, não menos, se o agente receber o conteúdo inteiro de vários resultados.
- **Export/Git offline:** **não encontrei** nenhuma menção a storage Git do Wiki.js, export `.md` ou backup nos arquivos lidos (README, guias, `wikijs.md`). Wiki.js 2.x tem o módulo de storage Git (conhecimento geral meu, **não verificado nesta instância**). Se estiver ativo, o repositório estaria no GitHub/GitLab, e não achei nome óbvio no catálogo. Só quem administra o `wiki.senior.com.br` pode confirmar.
- Este módulo pesquisa o **wiki interno** (desenvolvimento, arquitetura, procedimentos), que **não é a mesma coisa** que `documentacao.senior.com.br` (manual do usuário publicado). **Suposição:** a conversa interna que o Evan ouviu pode se referir a um destes dois; vale confirmar qual.

## 4. Como o Hub pode consumir .md com pouco token

Estado atual (`guardrails.ts` linhas 94-111 e 152-154): documentação = 1 `web_search` + até 2 `web_fetch` em `documentacao.senior.com.br`; `dev.senior.com.br` é dinâmico e falha sempre. Cada rodada extra reenvia o contexto inteiro ao modelo (caso medido na regra 25: 44k → 141k caracteres por rodada). **Não medi** o tamanho real de uma página buscada pela web; é suposição que seja maior que o `.mdx` limpo, por trazer menu, rodapé e HTML.

| Opção | Esforço | Custo de IA | Observação |
|---|---|---|---|
| (a) `rg` restrito a UMA pasta de docs (`snr-hcm-xt\Content\docs`) antes do `web_search` | Baixo | 0 na busca | `rg` já é resolvido em `pistas-codigo.ts` (`caminhoRg`). Falta limitar a pasta e aceitar `*.mdx`. O `.ignore` não bloqueia `.mdx` |
| (c) Serviço de busca lexical em código (ex.: `services/pistas-docs.ts`) que ranqueia por TOC (`titulo`+`url`) e injeta 2-3 trechos limpos (~300-1.500 tokens cada) | Médio | 0 na busca | **Recomendado.** Mesmo padrão de `pistas-codigo.ts`/`repos-alvo.ts`. Usa o `titulo` do TOC (barato, 112 arquivos) para achar a página, lê só o `.mdx` escolhido e remove tags MDX |
| (b) Indexar no codebase-memory | Alto | 0 | **Pouco útil.** O índice é de símbolos de código (search_graph); `.mdx` é texto. Também gastaria ~minutos de indexação e disputa CPU com os 450 repos |

Ganho esperado (estimativa, **não testada**): trocar 1 `web_search` + 2 `web_fetch` (3 rodadas de ferramenta, cada uma re-enviando o contexto) por 0 rodadas, com 2-3 trechos (~1-4 mil tokens) já no prompt. Isso corta no mínimo 2-3 rodadas por análise e evita a falha do `dev.senior`. O ganho real só dá para confirmar com A/B em casos reais (créditos do monitor).

Riscos:
- **Cobertura:** só HCM XT (Vetorh/Rubi/customizações). Perguntas de HCM X/senior X Platform continuam na web até haver uma fonte para elas.
- **Desatualização:** o clone fica atrás do GitHub. Já existe o fluxo de `pull --ff-only` (regra 21); o repo `snr-hcm-xt` teve push em 12/11/2026 (cache). Precisa entrar no quadro "atualizado no GitHub".
- **Conteúdo condicional:** `<Cond c="2024-R2...">` mostra texto por versão/produto. Remover a tag sem entender a condição pode misturar versões. Mantenha a condição como texto curto no trecho.
- **Licença/acesso:** é repo interno da Senior, já clonado com a chave SSH do Evan. Não vi restrição, mas o uso por IA externa (Kiro) segue a mesma regra do código-fonte já enviado. Confirmar com a área responsável (Hudson Moreira, Isabela Fonseca, Jennifer Mafra, listados no README) é prudente.
- **Rotas dos links:** os `.mdx` usam links relativos (`/rs/fr126def.mdx`); para citar ao usuário é preciso montar a URL pública (regra de mapeamento a descobrir; **não verificada**).

## 5. Recomendação (resumo)

1. **Começar por (c) com o `snr-hcm-xt`:** já está clonado, sem custo de IA, sem login e sem instalar nada. Criar `pistas-docs` (busca por `titulo` no TOC + ranking lexical nos `.mdx`) e chamar antes do agente, só quando a pergunta for de HCM XT. Prompt passa a dizer: "se as PISTAS DA DOCUMENTACAO responderem, não faça web_fetch".
2. **Decisão do Evan:** autorizar clonar `snr-novo-portal-documentacao` (e talvez `snr-portal-documentacao`) para cobrir HCM X/senior X Platform. Antes, conferir se o conteúdo está lá (clone raso, só leitura, pela tarefa já existente de clonar).
3. **Wiki.js:** perguntar à equipe do `wiki.senior.com.br` (a) se há storage Git ou export `.md` e (b) se existe conta de serviço. Sem isso, usar `wikijs_search` do toolkit exigiria o login pessoal do Evan dentro do Hub, o que **não é recomendado** (senha pessoal em serviço). Não pedir token nem mexer em credenciais sem a autorização dele.
4. **Não instalar nada:** o toolkit exige MCP Python (`fastmcp`) e já foi tratado como instalação privilegiada (regra 32). Não é necessário para a opção (c).
5. **Próximos passos:** (i) Evan confirma o escopo (HCM XT primeiro?); (ii) implementar `pistas-docs.ts` + ajuste em `guardrails.ts`; (iii) medir créditos antes/depois em 5-10 casos no Monitor; (iv) só então estudar a fonte HCM X.

## 6. O que NÃO foi verificado

- Se `snr-novo-portal-documentacao`/`snr-portal-documentacao` contêm o manual do senior X (não clonados).
- Se o Wiki.js tem storage Git ativo e qual repo seria.
- O texto idêntico entre um `.mdx` e a página publicada (sem acesso ao portal pelo web_fetch).
- O custo real, em tokens, de uma página do portal buscada pela web.
- Um comando que listava mdx por subpasta e checava páginas "tenant/checklist" foi recusado por você, então o detalhamento por subpasta não foi feito.
