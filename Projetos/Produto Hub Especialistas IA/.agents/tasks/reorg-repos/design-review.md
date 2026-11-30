# Revisão do design — reorganização física de Repositorios (revisão 3 do design)

Veredito: **CHANGES_REQUESTED** (1 HIGH, 1 MEDIUM, 3 NIT).

Documentos comparados: `design.md` (447 linhas), `brief.md`, `plan.md` (inclui a seção "DECISOES DO EVAN", 13/11/2026).

## Achados

### 1. HIGH — O design ignora as decisões do Evan registradas no `plan.md` (produto `Wiipo`, `Waapi`, `Visoes-Dinamicas`)
Onde: §0 ("5 pilares"/"5 produtos"), §1.1 (bloco `produtos`), §1.1 "Mapa de módulos vazios", §2 (`produtosCitados`), §3.1 (`filtro-resposta.ts`: "fallback fixo aos 5 nomes"; `guardrails.ts`: lista de 5 produtos), §3.4 (cabeçalho do `escopo-produtos.md` "os 5 produtos"), critério 14 (456/220/39/26/16).

O `plan.md` registra três decisões do Evan que substituem o ponto 3 de "Pontos de decisão":
1. `Waapi` sai de HCM-X. Vira o 6º produto de 1º nível, `Wiipo`, com o módulo `Waapi` (`Repositorios/Wiipo/Waapi/<repo>`).
2. `ATS-Job-Convo` fica em `HCM-X` (módulo irmão de `ATS-Senior`).
3. `Visoes-Dinamicas` sai de HCM-X e vai para `Tecnologia-Senior-X/Visoes-Dinamicas`. O candidato já clonado é `snr-crm-senior-views-visao-dinamica`, a confirmar pelo Evan.

O `design.md` mantém o contrário:
- O JSON de exemplo do §1.1 tem `HCM-X.modulos` com `"Waapi"` e `"Visoes-Dinamicas"`, e não tem `Wiipo`.
- A frase "Mapa de módulos vazios (`Waapi`, ... `Visoes-Dinamicas`...)" não menciona o novo produto.

Verifiquei o `Repositorios/taxonomia.json` atual (dry-run). Ele tem 5 produtos (Engenharia-Compartilhada 2048, Tecnologia-Senior-X 253, HCM-X 477, HCM-XT 16, Integrador-HCM 39). `snr-waapi-jornadas` está em `HCM-X/Waapi` (não clonado) e `snr-crm-senior-views-visao-dinamica` está em `Tecnologia-Senior-X/Customizacao` (clonado). Como o §1.1 gera a v2 a partir desse arquivo, a taxonomia sairia errada. O loader (validação "produto existe em `produtos`") rejeitaria `Wiipo` se ele fosse adicionado à mão depois.

Correção concreta:
- Em §1.1, `produtos` passa a ter 6 chaves. Adicionar `"Wiipo": { "modulos": ["Waapi","A-Classificar"] }`. Em `HCM-X.modulos` remover `"Waapi"` e `"Visoes-Dinamicas"` e manter `"ATS-Job-Convo"`. Em `Tecnologia-Senior-X.modulos` acrescentar `"Visoes-Dinamicas"`.
- Acrescentar ao §1.1 o passo de migração do script temporário da v2. Todo repo com `modulo=="Waapi"` ou nome `snr-waapi-*` recebe `produto="Wiipo"`, `modulo="Waapi"`. `snr-crm-senior-views-visao-dinamica` recebe `Tecnologia-Senior-X/Visoes-Dinamicas` (confiança média, listado no relatório para o Evan confirmar). Registrar a contagem dos repos reatribuídos.
- Acrescentar `"Wiipo/*"` à lista `prioridade` (antes de `"Engenharia-Compartilhada/*"`).
- Trocar "os 5 produtos" por "os 6 produtos" em §0, §3.1 (`guardrails.ts` l.38–39 e o fallback de `filtro-resposta.ts`), §3.4 e na lista curta de `produtosCitados` (`wiipo`, `waapi` → Wiipo).
- Em §8.6 e no critério 14, trocar a conferência "456/220/39/26/16" por "contagens do `taxonomia-aplicada.json`". Os totais de HCM-X e Tecnologia-Senior-X mudam com a migração do `snr-crm-senior-views-visao-dinamica` (HCM-X mantém 456 e Tecnologia ganha 1 de si mesma, então 220 não muda, mas os por módulo mudam). O número fixo deixa de ser critério confiável.
- `GENERICOS` de `modulosCitados`: `waapi` tem 5 caracteres e não é genérico, então casa. Confirmar no teste (§9) que "waapi" resolve para `Wiipo/Waapi`.

### 2. MEDIUM — O §0 e o §7.2 descrevem passos diferentes para o restart e o `pos-movimentacao`
Onde: §0 ("endpoint de pós-movimentação, §7.2 passo 10"), §7.2 passos 4, 9 e 10, critério 12.

O §0 remete o `pos-movimentacao` ao "passo 10", mas ele está no passo 9. O passo 10 diz "Sem restart extra (já houve no passo 5)", mas o restart do HubAPI é o passo 4 (o passo 5 é o snapshot). Duas referências cruzadas erradas num roteiro que o implementador seguirá em ordem, numa fase irreversível. Pior: o passo 10 manda "seguir a rotina parar fila → restart" caso precise de ajuste de build depois que o lock foi liberado. Isso reabre a janela em que a fila em memória é perdida logo após o `pos-movimentacao` ter enfileirado os 757 repos, sem dizer o que fazer com a fila.

Correção concreta: corrigir as referências para "passo 9" e "passo 4". No passo 10, escrever a regra: "se for necessário restart depois do passo 9, executar `parar-fila` (esperar `rodando=false`), `restart`, depois `hub-admin -Acao pos-movimentacao` de novo (idempotente) para reenfileirar os 757; não esperar os 15 min da verificação automática".

### 3. NIT — Purga: o dry-run lista só 50 exemplos de órfãos, e o Fase 3 passo 1 exige "coincidir somente com caminhos antigos"
Onde: §6 (`GET /indice/orfaos`, `exemplos(≤50)`), §11 Fase 3 passo 1.

Com 757 órfãos, 50 exemplos não permitem ao Evan confirmar a coincidência. Correção: acrescentar ao retorno `porPrefixoAntigo: Record<string, number>` (o nome do projeto sem o prefixo de `raizRepositorios()` e sem o nome do repo, agrupado pelos 5 grupos antigos) e fazer `hub-admin -Acao purgar-orfaos` imprimir essa contagem. O critério passa a ser: soma por grupo antigo == total de órfãos.

### 4. NIT — A criação do `mover.lock` com `FileShare.None` precisa fechar o handle
Onde: §4.

`[IO.File]::Open($path,'CreateNew','Write','None')` devolve um `FileStream` com acesso exclusivo. Se o script não fechar o stream depois de gravar o JSON, `Get-Content`/leitura do conteúdo pelo próprio script ou pelo `hub-admin` falha com "arquivo em uso" (`existsSync`/`Test-Path` continuam funcionando). Correção: especificar "gravar o JSON, `Flush()` e `Dispose()` imediatamente; o arquivo fica fechado até a liberação".

### 5. NIT — O teste de integração sobe um servidor em `0.0.0.0:3399`
Onde: §9 passo 2 e 3 (risco já aceito no achado 9 da revisão anterior).

Aceito e documentado; acrescentar somente o fix barato: se `server.ts` aceitar `HOST`, usar `127.0.0.1`. Se não aceitar, manter como está (sem alterar `server.ts`) e registrar o resultado de `Get-NetTCPConnection` do teste. Não bloqueia por si só.

## Verified Assumptions (conferidas no código/artefatos)
- `indexacao.ts` tem `GRUPOS_PRIORIDADE` (l.37, usado também em l.140 e l.1003), `nomeProjeto` (l.101), `pastaIndiceHub` (l.96), `CBM_BIN` com padrão no executável real (l.33–34), `enfileirar` (l.341), `iniciarVigiaResultados` (l.864), `acionarTarefaAgora` (l.890, chamada l.1142) e `iniciarVerificacaoAutomatica` (l.1008, primeira verificação em 2 min, depois a cada 15 min). A premissa de que o HubAPI antigo religa a fila sozinho procede.
- `CBM_BIN` inexistente impede qualquer chamada real ao codebase-memory em `spawn` (l.212 e l.430): a fila terminaria em erro, como o §9 prevê.
- `filtro-resposta.ts` tem as regexes de 1 nível nas linhas 71, 81, 95, 111, 115 e 117. `pistas-codigo.ts` tem `gruposDisponiveis` (l.111), `repoDe` com `slice(0, 2)` (l.353) e o literal "588 repos" (l.391). `repos-alvo.ts` tem `qtd <= 60` (l.146), `MAX_REPOS = 5` (l.19) e `project()` por grupo (l.153/168).
- `hub-admin.ps1` tem `ValidateSet` fixo (l.33) e `restart` que confere `kiro-cli` antes de `Restart-Service HubAPI` (l.95–99). `fila.ts` exporta `filaDeAnalise` (l.135).
- `taxonomia.json` atual: chaves `geradoEm, modo, raiz, total, clonados, repos`. Sem `produtos`/`versao`, como o design afirma. Total 2833.
- Somatório do `plan.md`: 456 + 220 + 39 + 26 + 16 = 757.
- A ordem lock → restart → snapshot → mover elimina o falso positivo de HEAD por pull concorrente (coerente com o código de `enfileirar`/vigia).
- A purga é segura contra reindexação nova: a condição 3 (mtime < `iniciadoEm`) e a condição 1 (prefixo de `raizRepositorios()`) protegem `.db` novos e de outros prefixos.

## Unverified / Wrong Assumptions
- **Errada:** a taxonomia do §1.1 (5 produtos; `Waapi` e `Visoes-Dinamicas` em HCM-X) contradiz as decisões do Evan no `plan.md` (achado 1).
- **Errada:** referências "passo 10" (§0) e "passo 5" (§7.2 passo 10) estão incorretas (achado 2).
- **Não verificável sem executar** (o design já declara): handles abertos por IDE/Defender/daemon do codebase-memory durante o rename; se o daemon mantém file watcher nos repos; permissão do Hub (LocalSystem) para criar `codebase-memory-mcp-orfaos` em `systemprofile\.cache`; conteúdo real da pasta do índice (extensões além de `.db`); tempo da movimentação e da reindexação (8–10 h é suposição).
- **Não lido pelo revisor:** o corpo de `fila.ts`, `gerar-catalogo-*.ps1`, `atualizar-repositorios*.ps1`, `clonar-repos-github.ps1` e o formato interno do `escopo-produtos.md`. O design já manda ler cada um antes de editar.
