# Cenário: lacunas sem repositório, cadeias de integração e orquestração paralela

Investigação somente leitura (nada alterado, nenhuma IA chamada, nenhum serviço reiniciado).
Legenda: **[VERIFICADO]** = li o código/log. **[SUPOSIÇÃO]** = inferência minha. **[NÃO TESTADO]** = não executei.
Limitação desta sessão: o terminal falhou em comandos longos, então as buscas em repositórios foram feitas só com a ferramenta de grep (por repo ou pasta). Onde o grep deu 0, digo isso; não prova ausência.

---

## 1. Resposta resumida

1. **Por que a tela não diz qual repositório faltou.** O Hub só descobre "candidatos" lendo nomes `snr-...` que o próprio agente escreveu no texto ou no campo `candidato:` da linha `LACUNA_CODIGO`. Nos 4 casos o agente escreveu `candidato: desconhecido` ou não citou nenhum `snr-...`. O Hub **não usa** o que já tem gravado no log do caso (repos consultados, `repos_alvo`). Resultado: `candidatos = []` e a tela mostra "sem candidato identificado". [VERIFICADO: `lacuna-codigo.ts:detectarLacunaCodigo`, `logs/lacunas.jsonl`, `indice.ts` linha ~208-212]
2. **Os dados para responder já existem, sem IA.** Em `logs/casos/<id>.jsonl` há `repos_alvo` e cada `ferramenta_inicio` com o `project=` ou a pasta lida. Dá para listar "repositórios efetivamente consultados" e, cruzando com `mapa-servicos.md`, `catalogo-compacto.md` e `sugestao-repos.ts`, sugerir "repositórios prováveis que faltaram". [VERIFICADO nos 4 logs]
3. **Caso SGU (d): o repositório que faltou foi achado por leitura de código.** É `snr-user-backend` (Plataforma Senior X). O agente consultou `snr-gestao-pessoas-acesso`, `snr-gestao-pessoas-integracao` e `snr-s-secure-integrador`, mas não o `snr-user-backend`. Evidência no item 5. [VERIFICADO]
4. **Achado extra que piora todos os casos:** `repos-alvo.ts` injeta repositórios errados (`snr-gestao-pessoas-acesso/-testes/-integracao`, `snr-gestao-ponto-g6`) porque o texto cita "Gestão de pessoas" e essas palavras não estão na lista `GENERICOS`. Aparece em 3 dos 4 casos. [VERIFICADO nos logs; causa = leitura de código, ver 2.3]
5. **Orquestração paralela real (um kiro-cli por fonte) custa ~3x os créditos e arrisca o teto de 180 s.** Existe uma alternativa mais barata e que respeita o teto: segunda análise "aprofundar nos repositórios sugeridos" (mesmo padrão da etapa 2 do investigador). Recomendo esta antes de paralelizar.

---

## 2. Como funciona hoje (evidência)

### 2.1 Fluxo da lacuna
1. `guardrails.ts:instrucoesFontes(f, lacuna=true)` (linhas ~87-91) manda o agente terminar com `LACUNA_CODIGO: <o que faltou> | analisado: <repo(s)> | candidato: <repo ou desconhecido>`.
2. `kiro-cli-adapter.ts:registrarLacunaCodigo` (linha ~361) roda depois da resposta pronta e chama `detectarLacunaCodigo(texto, {agenteId, agenteKiro}, catalogoParaLacunas())`.
3. `lacuna-codigo.ts`:
   - Sinal forte: regex `RE_LINHA_MARCA` (3 campos fixos). `analisado` = nomes `snr-*` do campo (máx. 5).
   - Fallback `origem='padrao'`: frases como "não foi possível confirmar" + termo de código na mesma linha. Aqui `analisado` só é preenchido se o texto tiver "Repositórios analisados: ...".
   - Candidatos = nomes `snr-*` do texto + o campo `candidato`, filtrados por `catalogo.existeNoGithub()` e excluindo os analisados.
   - `candidatosFaltando` = candidatos que não estão clonados e indexados (`indexacao.ts:catalogoParaLacunas`, linha ~720).
4. Grava em `logs/lacunas.jsonl` e no log do caso (evento `lacuna_codigo`). Guarda só `trecho` de 220 caracteres, não o texto da resposta.
5. Tela `app/web/.../pages/indice/indice.ts` (linhas ~196-215): a frase "O agente achou o repositório-base (X) mas não a regra" é fixa. X = `l.analisado` ou "não identificado". Coluna Repositórios = `Candidatos: ...` ou "sem candidato identificado".

### 2.2 Os 4 casos reais (`logs/lacunas.jsonl` + `logs/casos/<id>.jsonl`)

| Caso | Origem | `analisado` gravado | `candidatos` | Repos consultados de fato (log do caso) | `repos_alvo` injetado pelo Hub |
|---|---|---|---|---|---|
| 5702216f proporcionalidade / Controle de Vagas | padrão | vazio | vazio | só docs web (2 páginas de documentação da remuneração); nenhuma leitura de repo no log | remuneracao-backend, remuneration-proposal-backend, remuneracao-frontend, **snr-gestao-ponto-documentacao, snr-gestao-ponto-g6** |
| ad7c9058 Moods, notificação de avaliações | padrão | vazio | vazio | `Painel de gestao/snr-hcm-backend` (várias listagens) + 2 web_search | snr-hcm-backend, snr-hcm-frontend, **snr-gestao-pessoas-acesso/-testes/-integracao** |
| 333d5898 insalubridade na proposta | marca | snr-remuneracao-backend, snr-hcm-remuneration-proposal-backend | vazio | `Gestao de remuneracao/snr-remuneracao-backend`, `.../snr-hcm-remuneration-proposal-backend/java/impl/...` | remuneracao-backend, proposal-backend, remuneracao-frontend, **snr-gestao-pessoas-acesso/-testes** |
| 7081914d SGU sobrescreve senha | marca | snr-s-secure-integrador | vazio | `XT/Ponto/snr-gestao-pessoas-acesso` (search_graph "CredentialsUserService"), `XT/Ponto/snr-gestao-pessoas-integracao` ("replicateUsersAndGroups"), `Integrador HCM/snr-s-secure-integrador` (search_graph + get_code_snippet) | **snr-gestao-pessoas-acesso/-testes/-integracao/-aplicativos, snr-gestao-ponto-g6** |

Observações:
- Em 2 dos 4 casos (`padrao`) a tela mostra "não identificado" mesmo havendo leitura de repo no log.
- No caso 5702216f o log do caso mostra apenas páginas de documentação (o grep do meu script só listava ferramentas com "projeto|Pesquisou|Abriu|Leu|Listou"; houve erro de script em algumas linhas, então a lista pode estar incompleta). [NÃO TOTALMENTE VERIFICADO]
- Créditos e tempo por execução (campo `consumo`/`concluido`): 7081914d 1,64 cr / 121 s; ad7c9058 1,73 cr / 178 s; 5702216f e 333d5898 1,82 cr (128 s e 189 s). Outros `codigo-x-documentacao` nos logs: 1,87 cr (2b2d7211), 1,20 cr (27850589, 02/10). Faixa observada: **1,2 a 1,9 créditos, 77 a 189 s**.

### 2.3 Por que o `repos_alvo` traz repositório errado
`repos-alvo.ts:pontuar()` dá pontuação quando **todas** as palavras "relevantes" do nome do repo aparecem no caso e há ≥ 2. `GENERICOS` não contém `gestao`, `pessoas`, `testes`, `integracao`, `aplicativos`, `acesso`. Um repo `snr-gestao-pessoas-testes` tem como relevantes `gestao`, `pessoas`, `testes` (a lista só tem `tests`, em inglês). Qualquer texto que cite "Gestão de pessoas" (nome do produto) pontua 2-3. Isso ocupa até 5 vagas de `MAX_REPOS` e empurra repos certos. [VERIFICADO no código e nos 4 `repos_alvo`; efeito exato no ranking é inferência]
Correção barata: incluir `gestao`, `pessoas`, `ponto`, `testes`, `integracao`, `aplicativos` em `GENERICOS` (ou penalizar repo cuja pasta é `Gestao de pessoas HCM XT` quando o texto não cita XT).

### 2.4 Defasagem do `escopo-produtos.md`
O arquivo diz que `Integrador HCM` contém `snr-hcm-legacy-*-extractor`, `snr-hcm-integracao` e `snr-hcm-replication-*`. No disco hoje:
- `snr-hcm-legacy-*-extractor-backend`, `snr-hcm-legacy-integration-{manager,orchestrator,sink,database,x-commons,hcmdb-commons}` estão em `Gestao de pessoas HCM X/Ponto`.
- `snr-hcm-replication-*` estão em `Gestao de pessoas HCM X/Folha X` e em `.../Ponto`.
- `snr-hcm-integracao` está em `Gestao de pessoas HCM X/Admissao digital`.
- `Integrador HCM` tem (entre os que listei por nome) `snr-s-secure-integrador`, `snr-integracao-erp-hcm`, `snr-integration-backend`, `snr-hcm-replication-esocial-manager-general`, `snr-hcm-replication-payroll-financial-statement-general`.
Ou seja, o escopo vem da fase anterior à reorganização de pastas. [VERIFICADO por listagem de pastas com `.git`; a lista de `Integrador HCM` pode ter mais itens, filtrei por nome]

---

## 3. PROPOSTA 1: lacuna com "consultados" e "prováveis" (sem IA, custo zero)

### 3.1 O que muda na tela
Cada lacuna ganha 3 linhas:
- **Consultados** (chips): repos realmente lidos, vindos do log do caso. Ex. caso SGU: `snr-gestao-pessoas-acesso`, `snr-gestao-pessoas-integracao`, `snr-s-secure-integrador`.
- **Prováveis que faltaram** (chips, até 5): cada um com motivo curto ("citado no mapa de serviços: user", "mesma cadeia de integração") e estado (clonado/indexado/não clonado). Botão "Clonar e indexar" quando não clonado (reaproveita `POST /indice/solicitar`).
- **Pedido ao agente / ação**: "Reanalisar com estes repos" (ver Proposta 3a).
A frase fixa "achou o repositório-base ({{ analisado }})" passa a usar a lista de consultados.

### 3.2 Arquivos que mudariam
- `app/api/src/services/lacuna-codigo.ts`: novo campo `consultados`, `provaveis[]` ({repo, motivo}) em `Lacuna`, `EventoLacuna`, `ItemLacuna`; função `consultadosDoCaso(caseId)`.
- `app/api/src/adapters/kiro-cli-adapter.ts`: passar `caseId` para a leitura do log do caso em `registrarLacunaCodigo` (já tem `caseId`).
- `app/api/src/services/log.ts` (ou novo `services/consultados.ts`): ler `logs/casos/<id>.jsonl` e extrair repos. Dois padrões já gravados em `ferramenta_inicio.resumo`: `no projeto C-Users-...-Repositorios-<pasta...>-<repo>` e `Listou a pasta c:\...\Repositorios\<pasta>\<repo>\...`. Resolver para repo real com `estrutura-repos.ts:descobrirRepos()` comparando `nomeProjeto(caminho)` (prefixo mais longo) e `repoDoCaminho()`.
- `app/api/src/indexacao.ts`: `catalogoParaLacunas()` ganha `catalogoGithub()` e `mapaServicos()` para o ranking; `listarLacunasPendentes` devolve os campos novos.
- `app/api/src/services/sugestao-repos.ts`: adicionar a `CANONICO` `usuarios→user`, `usuario→user`, `vagas→vacancy`, `recrutamento→recruitment`, `notificacao→notification`, `avaliacao→appraisal/evaluation`, `senha→password`. Hoje `usuarios` não vira `user`, então a busca por "usuários da Plataforma" favoreceria `snr-usuarios-backend` (Admissão digital) e perderia `snr-user-backend`. [SUPOSIÇÃO, pelo código de `tokens()`; não executei]
- `app/web/src/app/pages/indice/indice.ts` (template e `lacunas` signal) e, se quiser, `core/models.ts`.
- Não precisa mexer em `guardrails.ts` para o MVP.

### 3.3 Como ranquear "prováveis" (regras fixas, sem IA)
Ordem de evidência, da mais forte para a mais fraca; cada item vira um `motivo` visível:
1. **Mapa de serviços**: palavra do trecho que coincide com `servico=<x>` em `Agentes/mapa-servicos.md` (ex.: "usuários" → `user` → `snr-user-backend`; "recrutamento/vagas" → `recruitment`, `vacancymanagement`; `moods` → `snr-hcm-moods-sender-backend`).
2. **Nome composto/termos do trecho** contra `catalogo-compacto.md` (mesma função `pontuar` de `repos-alvo.ts`, com `GENERICOS` corrigido).
3. **Pasta/módulo citado** (ex.: "Moods", "Integrador"): repos da pasta que o agente não leu.
4. **`sugerirRepos`** (sugestao-repos.ts) sobre o trecho, como desempate.
5. **Cadeia de integração** (Proposta 2): se um consultado pertence a uma cadeia, os outros elos não consultados entram.
Sempre excluir os consultados e marcar "não clonado" quando não está em `descobrirRepos()`.

### 3.4 Dado opcional com evidência real (sem IA, mas com custo de disco/CPU) [NÃO TESTADO]
"O termo X existe em repo Y": rodar `rg -l -i <termo-chave>` em um subconjunto (prováveis + pasta do produto), em segundo plano, com teto de tempo. Já existe a infraestrutura (`pistas-codigo.ts` limita a 5 repos/8 s; `mapa-arquivos.ts` guarda só nomes). Ler conteúdo dos ~213 mil arquivos leva mais de 120 s nesta VM (steering seção 27), então não pode ser feito na hora; só como tarefa de fundo limitada ou por clique ("Procurar termo nos prováveis"). Não medi.

### 3.5 Teste com os 4 casos (leitura de código, sem executar o Hub)

| Caso | O que a proposta listaria | Acerto | Evidência/limite |
|---|---|---|---|
| (d) SGU | Consultados: acesso, integracao, s-secure-integrador. Prováveis: **`snr-user-backend`** (mapa: `servico=user`; trecho diz "microsserviço de usuários da Plataforma") | **Sim, verificado no código do repo** | `AuthenticationType.G5` (javadoc cita SGU e replicação), `UserEntity.passwordG5` (`@Column("senhaG5")`), `UserEntity.personIdg5`, `UserRepository.findPasswordCredentialOutOfSyncCandidates*` (compara senhas G5 de usuários duplicados). Se a rotina que sobrescreve a senha está nele: **não li o corpo desses métodos** [NÃO VERIFICADO]. |
| (c) insalubridade | Consultados: remuneracao-backend, proposal-backend. Prováveis por regra fixa: sem termo no nome de repo nenhum. Só sairia algo por "pasta Folha X" (heurística fraca) [SUPOSIÇÃO] | **Fraco** | Grep `insalubr\|unhealth\|hazard` em `Gestao de remuneracao/**` (java, properties, json, ts, sdl): **0 resultados**. Ou seja, o cálculo não está nesses 2 repos; onde está não descobri. Aqui só a busca por termo (3.4) daria resposta real. |
| (b) Moods | Consultados: snr-hcm-backend. Prováveis: a pasta `Moods Pesquisa e clima` (9 repos: moods-backend, hcm-moods-batch/sender/action-plan, moods-data-back, frontends) SE o trecho/pergunta citar "Moods". O trecho gravado (220 caracteres) cita "geração das avaliações"; a palavra Moods vem da pergunta, que o Hub não guarda. [SUPOSIÇÃO] | **Parcial** | Grep da frase da mensagem (`processo de geração das avaliações foi iniciado`) em `Gestao de pessoas HCM X/**` e `.../Moods Pesquisa e clima/**`: **0 resultados** (pode estar em arquivo de tradução com outro formato). Não sei em qual repo está. |
| (a) proporcionalidade / Controle de Vagas | Consultados: nenhum repo no log (só doc). Prováveis: `snr-vacancymanagement-backend`, `snr-recruitment-backend`, `snr-recruitment-bff-backend` (mapa: `recruitment`, `vacancymanagement`; catálogo `Admissao digital`, todos `[I]`). | **Plausível, não verificado** | Grep `proporcional` em `Admissao digital/snr-recruitment-backend/**`: **0**. Portanto a regra pode não estar neste repo. Não greppei vacancymanagement. |

Conclusão: a Proposta 1 resolve o caso (d) e a visibilidade em todos; para (b) e (c) só entrega o escopo correto de pasta/serviço se o texto da lacuna tiver as palavras certas. Por isso vale gravar também o **termo de busca** (ver item 6).

---

## 4. PROPOSTA 2: mapa de cadeias de integração (`Agentes/integracoes.md`)

### 4.1 Desenho
Arquivo manual, versionado, lido como `escopo-produtos.md`. Cada cadeia tem sinônimos (ativam a cadeia pelo texto do caso) e elos ordenados. Formato proposto (cada elo com evidência e status):

```
## Cadeia: <nome>
Sinonimos que ativam: a, b, c
Elos:
- papel=legado|integrador|x|biblioteca  repo=<snr-...>  pasta=<Produto/Modulo>  status=confirmado|suposicao
  evidencia: <arquivo ou trecho que prova o elo>
Regra de uso: <1 linha de quando consultar qual elo>
```

Uso em código:
- `repos-alvo.ts:escopoDoCaso()` já faz o mesmo para `escopo-produtos.md` (seções `## ` com "Sinonimos"). Criar `cadeiasDoCaso(texto)` análoga; os elos `confirmado` entram em `escolhidos` logo após `forcar`; `suposicao` nunca é injetado (só aparece na tela de lacunas como "provável").
- `etapa2-investigador.ts:64`: passar os repos da cadeia do serviço do log em `forcar`.
- Limites a ajustar: `MAX_REPOS = 5` em `repos-alvo.ts` e a linha do orçamento "Codigo: no maximo 3 repos-alvo" em `guardrails.ts:orcamento()`. Hoje 3 fontes cabem em 3 repos, mas o ruído de 2.3 já ocupa as vagas.
- A Proposta 1 reutiliza as cadeias como fonte de "prováveis".

### 4.2 Versão inicial gerada (só com o que li no disco)

**Cadeia 1: Usuários G5 (SGU) ↔ Plataforma Senior X**
- legado: base G5/SGU. Repo do SGU: **não identificado**. `snr-gestao-pessoas-acesso` e `snr-gestao-pessoas-integracao` foram lidos pelo agente, mas não achei referência ao SGU em `snr-gestao-pessoas-integracao` (grep `sgu` = 0). `snr-gestao-pessoas-acesso` não greppei. [SUPOSIÇÃO se são parte desta cadeia]
- integrador: `Integrador HCM/snr-s-secure-integrador`. **confirmado**. Evidência: `ClientDatabaseManager.getSamIdUser(idtPes, userSGUId)` ("o id do usuário no SGU", base G5); `UserSAMPendencyProcessor` ("usuário do SGU com login ... não possui e-mail"); `ClientAPI` usa `G7ApiClient.login(...)` (chama a API do Senior X).
- x: `Plataforma Senior X/snr-user-backend`. **confirmado como o serviço de usuários e o dono do tipo G5**. Evidência: `AuthenticationType.G5` (javadoc: usuários da G5 replicados para a G7, senha do SGU), `UserEntity.passwordG5`/`personIdg5`, `UserRepository.findPasswordCredentialOutOfSyncCandidates`, `ImpersonateServiceImpl.passwordToGetToken` (usa `G5BinaryHelper`).
- x (auth): `Plataforma Senior X/snr-senior-x-keycloak-user-storage`. Existe no disco; **ligação não verificada** [SUPOSIÇÃO].
- elo integrador→user-backend: **não verifiquei qual endpoint** o integrador chama (grep por `/platform/` e `/users` em `G7ApiClient.java` = 0). [NÃO VERIFICADO]

**Cadeia 2: HCM legado (G5) → HCM X, extração/replicação**
- legado→X: `snr-hcm-legacy-*-extractor-backend` e `snr-hcm-legacy-integration-{manager,orchestrator,sink,database,x-commons,hcmdb-commons}` em `HCM X/Ponto`. **Existência confirmada por nome/pasta; fluxo entre eles não lido.** O README do orquestrador é o texto padrão do Bastion (sem informação).
- replicação no X: `snr-hcm-replication-*` em `HCM X/Folha X` e `HCM X/Ponto`; `Integrador HCM/snr-hcm-replication-esocial-manager-general`, `...payroll-financial-statement-general`. Papel confirmado só pelo nome [SUPOSIÇÃO sobre o fluxo]. `escopo-produtos.md` já descreve "sincronização G5↔G7" para esses repos, mas com a localização antiga (2.4).
- Para confirmar: ler `application.yml`/`README` e as filas/tópicos do `orchestrator` e do `sink` [NÃO FEITO].

**Cadeia 3: HCM XT (Delphi/CEF) ↔ HCM X**
- `Gestao de pessoas HCM XT/snr-hcmxt-bridge-lib` README: "biblioteca Angular para comunicação com backend Senior XT via CEF". **confirmado** só para o papel de ponte do front. Ligação com o backend X não verificada.
- Outros no XT: `snr-hcm-xt`, `snr-g5-soap-client`, `snr-senior-xt-frontend`, `Ponto/snr-gestao-pessoas-integracao`, `.../acesso`. Papel de cada um [NÃO VERIFICADO].

**Cadeia 4: Recrutamento/Vagas (ATS) ↔ HCM X**
- Candidatos na pasta `Admissao digital`: `snr-recruitment-backend`, `snr-recruitment-bff-backend`, `snr-vacancymanagement-backend`, `snr-hcm-integracao`, `snr-ats-integration-backend`. Todos existem e estão indexados (`catalogo-compacto.md`). Ligação entre eles **não verificada** [SUPOSIÇÃO].

**Não há evidência de cadeia legado para Remuneração e Moods** nos repos que li. Não inventei.

Recomendação: criar `integracoes.md` só com os elos `confirmado` acima e deixar o restante como `suposicao` até o Evan (ou o time) validar. A cadeia 1 já é útil hoje.

---

## 5. PROPOSTA 3: orquestração (fase 2)

### 5.1 Como o código atual permitiria
- `kiro-cli-adapter.ts:rodarKiroCli` spawna **1 kiro-cli por chamada** (`chat --no-interactive --trust-all-tools --output-format stream-json`, `--resume-id` opcional). Nada impede chamar `executar` N vezes com `Promise.all`; o contexto de cada uma seria independente.
- Vaga: `concorrencia.ts:reservarExecucao()` vira no-op dentro de `rodarComVaga` (a fila já reservou 1 vaga). Fan-out de 3 processos dentro de 1 vaga = 3x a CPU sem a fila saber. Para ser honesto com `MAX_EXECUCOES_SIMULTANEAS` (5 pelo steering seção 33), cada sub-análise teria de reservar vaga, o que bloquearia outros analistas.
- Regra "1 análise por analista" (`fila.ts`, `FILA_UMA_POR_USUARIO`) continuaria valendo (a orquestração seria 1 análise), mas o log/consumo (`metricas.ts`) conta por execução: precisaria somar sub-execuções no mesmo `caseId`.
- Timeout: `timeoutDoAgente` = 180 s (não aumentar, decisão do Evan). Em paralelo o tempo de parede é o do mais lento, mas a síntese entra depois. Estimativa: sub-análises 100-130 s (partida ~35 s + pesquisa + escrita) + síntese ≥ 40 s (partida do kiro-cli ~15 s + escrita) = 140-170 s. **Margem pequena**. [SUPOSIÇÃO, derivada dos tempos de 2.2]

### 5.2 Custo estimado
- Hoje: 1 análise ≈ 1,2-1,9 créditos (2.2).
- 3 sub-análises + síntese ≈ 3 x 1,2-1,7 + ~0,8-1,3 (síntese; ordem de grandeza do investigador/criador de tarefas, 0,8-1,3 cr) = **~4,4-6,4 créditos, 2,5 a 3,5x**. [SUPOSIÇÃO; não medi uma execução assim]
- CPU: a partida do kiro-cli é o gargalo (4 núcleos, steering 33). 3 partidas simultâneas por análise. Com 2-3 analistas ao mesmo tempo o risco de timeout sobe. [NÃO TESTADO]

### 5.3 Alternativas por custo (recomendação)
- **3a. "Aprofundar nos repositórios sugeridos" (recomendada, fase 2)**: botão na lacuna cria uma **nova análise** do mesmo agente com `montarReposAlvo(texto, forcar=[repos prováveis])`, como a etapa 2 do investigador já faz. Custo ≈ 1 análise (1,2-1,9 cr), só quando o Evan clicar, respeita 180 s e a fila. Precisa guardar o texto da pergunta (hoje o Hub não guarda; ver item 6) ou o Evan cola a pergunta.
- **3b. Cadeia injetada desde o início** (Proposta 2): mesma análise, 2-3 repos da cadeia já no prompt. Custo ~igual ao de hoje, ganho em evitar a lacuna.
- **3c. Paralelo real**: só se 3a/3b não bastarem. Piloto com 2 fontes, contando créditos e tempo por caso.

### 5.4 Riscos / não testado
Não executei nenhuma análise. Não testei fan-out, concorrência de 3 processos, nem a síntese. Risco de contradição entre sub-respostas (cada uma sem ver a outra) e de a síntese "completar" com palpite. Risco de estourar 180 s. Perda de contexto de sessão (`--resume-id` não se aplica entre processos diferentes).

---

## 6. Qualidade das respostas: mudanças de prompt/regra

Linhas atuais (arquivo `app/api/src/services/guardrails.ts`, função `instrucoesFontes`):

1. **Linha LACUNA (87-91)**: hoje 3 campos e `candidato: <repo ou desconhecido>`. Proposta (retrocompatível, campos extras opcionais no fim):
   `LACUNA_CODIGO: <o que faltou, 1 frase com o termo literal> | analisado: <repos que você LEU> | candidato: <repo ou desconhecido> | motivo: <repo_nao_clonado|nao_achei_no_repo|servico_fora_do_workspace|indice_vazio> | buscado: <até 3 termos/classes pesquisados>`
   - `lacuna-codigo.ts:RE_LINHA_MARCA` precisa aceitar os campos opcionais (hoje o regex exige que `candidato:` seja o último e engole o resto da linha).
   - `buscado:` alimenta a busca textual da Proposta 1 (3.4), resolvendo o problema de o trecho não ter a palavra certa.
2. **Linha "Sem achar" (dentro do bloco CITACAO)**: hoje "Sem achar: 'nao localizado nos fontes consultados' + onde procurou, sem supor o motivo". Proposta: "Sem achar: escreva 'Não localizado' + lista dos repos que você leu (nome real) + os termos buscados. Proibido afirmar que a regra 'não existe', 'está em outro serviço' ou 'é do legado' sem ter lido o repo desse serviço."
3. **Linha ANTI-DEVANEIO (`Dizer "falta o repo X" e melhor que uma regra confiante e errada`)**: manter, e acrescentar: "Se a pergunta cita dois ou mais sistemas (legado, X, integrador), cubra cada lado ou declare qual lado ficou sem leitura."
4. **Regra "sem produto citado"** em `orcamento()` ("Codigo: no maximo 3 repos-alvo"): com cadeia injetada passa a "até 3 repos, 1 por elo da cadeia".
5. **`guardrailsTexto` regra 2a ("SEM DADO = DIGA ISSO")**: acrescentar "a resposta direta deve dizer o que NÃO foi lido (repos/fontes) em uma linha".
6. O prompt só orienta; quem **garante** é o código (padrão do projeto): se a linha vier sem `analisado:`, o Hub preenche com os consultados do log (Proposta 1). Assim a tela não depende de o modelo obedecer. Nunca marcar como fato o que vem do texto anexado (já existe a regra NAO AFIRMAR).
7. Efeito esperado em créditos: as linhas extras somam poucas dezenas de caracteres de saída. Não medido.

Observação: o texto da resposta e a pergunta **não ficam gravados** (steering seção 36, só `chars`). Para "reanalisar com os repos certos" e para mostrar o termo, o Hub precisaria guardar a pergunta (já saneada) por caso. Decisão do Evan (privacidade).

---

## 7. Plano em fases

| Fase | O que | Arquivos | Esforço | Risco | Como verificar SEM IA |
|---|---|---|---|---|---|
| 0 | Corrigir ruído do `repos-alvo` (`GENERICOS`) e `CANONICO` de `sugestao-repos` | `repos-alvo.ts`, `sugestao-repos.ts` | Baixo (1-2 h) | Baixo | Chamar `montarReposAlvo` com os textos dos 4 casos (o teste já existe? [não verifiquei]); conferir que `snr-gestao-pessoas-*` somem e `snr-user-backend` aparece em `sugerirRepos`. Rodar `tsc`. |
| 1 | Lacuna com "consultados" e "prováveis" | `lacuna-codigo.ts`, `kiro-cli-adapter.ts`, `indexacao.ts`, `indice.ts` (tela), `hub-api.service.ts` | Médio (0,5-1 dia) | Baixo (leitura e append-only; já em try/catch) | Rodar a função nova sobre os 4 logs reais em `logs/casos` e comparar com a tabela 3.5; `GET /api/indice/pedidos` via `hub-admin.ps1 -Acao pedidos`. Retroativo possível (os logs de caso ficam). |
| 2 | `integracoes.md` + leitura em `repos-alvo.ts`/`etapa2-investigador.ts`; atualizar `escopo-produtos.md` à nova estrutura | `Agentes/integracoes.md`, `repos-alvo.ts`, `etapa2-investigador.ts`, `guardrails.ts:orcamento` | Médio (1 dia + validação do Evan) | Médio (prompt maior, limite de repos) | Testar `montarReposAlvo` com texto de cada cadeia e medir `secao.length`; conferir que só elos `confirmado` entram. |
| 3 | Prompt LACUNA estendido + regex tolerante + guardar pergunta (se autorizado) | `guardrails.ts`, `lacuna-codigo.ts`, rota `/conversa` | Baixo/Médio | Baixo (campos opcionais) | Teste de unidade do regex com linhas antigas e novas (sem IA). O comportamento do modelo só se vê em análise real [precisa de crédito]. |
| 4 | "Aprofundar nos repositórios sugeridos" (3a) | rotas, tela, `repos-alvo.ts:forcar` | Médio | Médio (créditos por clique) | `teste-fila` e geração do prompt sem chamar IA; 1 análise real autorizada pelo Evan. |
| 5 | Paralelo real (3c), só se necessário | adapter, fila, concorrencia, metricas | Alto | Alto (créditos, 180 s, CPU) | Piloto em 1 caso, medir créditos/tempo antes de liberar. |

Cada deploy de back segue a rotina do steering (seção 20): `tsc`, `parar` fila, esperar `rodando=false`, `Restart-Service HubAPI`. Não executei nada disso.

---

## 8. Perguntas ao Evan
1. Posso gravar a **pergunta saneada** de cada caso (sem anexos) para exibir o termo e permitir "reanalisar"? Hoje só o trecho de 220 caracteres fica.
2. Quer a Fase 0 (corrigir o ruído do `repos-alvo`) já, separada, pois afeta todas as análises de código e não custa crédito?
3. Em quais casos você sabe o repositório certo (ex.: onde está o texto "O processo de geração das avaliações foi iniciado" e o cálculo de insalubridade)? Isso valida a Proposta 1 e alimenta o `integracoes.md`.
4. O SGU e `snr-gestao-pessoas-acesso` fazem parte da cadeia de usuários G5? Você ou alguém do time confirma os elos da cadeia 1 e as cadeias 2 a 4?
5. Prefere a Proposta 3a (botão "aprofundar", 1 análise extra por clique) ou quer testar um piloto de paralelo com 2 fontes (custo ~2,5-3x por caso)?
6. A busca de termo em segundo plano (3.4) pode usar CPU/disco enquanto não há análise rodando? O ripgrep em muitos repos é pesado nesta VM e não medi.
7. Posso atualizar `escopo-produtos.md` (Integrador HCM) para a estrutura atual de pastas?

---

## 9. Fontes lidas
`app/api/src/services/{lacuna-codigo,repos-alvo,sugestao-repos,estrutura-repos,guardrails,etapa2-investigador,concorrencia,fila}.ts`, `adapters/kiro-cli-adapter.ts`, `indexacao.ts`, `routes.ts`, `app/web/src/app/pages/indice/indice.ts`, `Agentes/{mapa-servicos,catalogo-compacto,escopo-produtos}.md`, `app/api/logs/lacunas.jsonl`, `logs/casos/{7081914d,333d5898,ad7c9058,5702216f}.jsonl` e amostras de consumo, repos `snr-user-backend`, `snr-s-secure-integrador`, `snr-hcmxt-bridge-lib`, orquestrador legado. Não li: `mapa-arquivos.ts`, `pistas-codigo.ts`, `fila.ts` por inteiro, tela por inteiro.
