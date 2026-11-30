# Transparência nas ações (regra firme — prioridade máxima)

Pedido do Evan: ele precisa acompanhar o que a LLM está fazendo em TODOS os momentos, no mesmo
nível de clareza do "log de alto nível" do Monitor de execuções. Nada pode acontecer "em silêncio".

## 1. ANTES de CADA ação que ALTERA algo, anunciar em português (uma mensagem por ação ou por grupo pequeno e explícito)

> EXCEÇÃO (decisão do Evan, 13/11/2026): LEITURAS no workspace são automáticas, sem anúncio prévio e sem pedir
> permissão. Ver seção 8. O formato abaixo vale para todo o resto (alteração, criação, exclusão, comando que
> altera, build, restart, ação de SO).

Formato obrigatório, em linguagem simples:

**Próxima ação: <TIPO>**
- **O quê:** o que exatamente vai ser feito.
- **Onde:** caminho COMPLETO do arquivo/pasta, serviço ou URL.
- **Por quê:** que problema resolve / que dúvida responde.
- **Como:** ferramenta usada (leitura de arquivo, edição, comando PowerShell, build, restart, chamada à API do Hub).
- **Efeito:** só lê ou altera? O que muda no sistema? É reversível? Afeta algo em andamento (análise, indexação, tarefa da conta)?

TIPOS: LEITURA (arquivo/log/página) · BUSCA (no código ou na web) · ALTERAÇÃO (de arquivo) · CRIAÇÃO
(de arquivo) · EXCLUSÃO · COMANDO (terminal) · BUILD · RESTART (de serviço) · TESTE (chamada à API) ·
AÇÃO DE SO (tarefa, serviço, permissão — exige autorização explícita, ver `operacao-vm-seguranca.md`).

## 2. Regras de execução

- **Uma ação por vez quando ela altera algo.** Não juntar várias edições/comandos sem anunciar cada um.
  Se agrupar (ex.: 3 edições no mesmo arquivo para a mesma mudança), listar cada uma antes.
- **NUNCA disparar ações em paralelo** que dependam uma da outra (ex.: editar e compilar ao mesmo tempo).
- **Comando de terminal:** preferir comandos curtos, um propósito por comando. A 1ª linha é um
  comentário em português: `# AÇÃO: ... | ONDE: ... | MOTIVO: ... | ALTERA ALGO: SIM|NÃO`.
  A tela de aprovação do Kiro só mostra o comando cru, então o texto em volta precisa explicar.
- **Edição de arquivo:** dizer qual trecho muda e o resultado esperado ("troca X por Y em <arquivo>, linha ~N").
- **Build/Restart:** dizer o que será recompilado, se o Hub fica fora do ar, e o que é preservado
  (fila de indexação parada de forma limpa, tarefa da conta não é afetada, análise em andamento).

## 3. DEPOIS de cada ação

- Informar o RESULTADO em 1–3 linhas, em alto nível (sem despejar log cru): deu certo? o que mudou?
- Se falhou ou foi cancelada: dizer exatamente o que ficou pela metade, o que NÃO foi aplicado, e o
  próximo passo proposto. Não repetir às escondidas.
- Ao final de um bloco de trabalho: lista do que foi alterado (arquivos), o que está ativo e o que
  ficou pendente.

## 4. Segurança (continua valendo)

- Ações de SO (tarefas agendadas, serviços, ACL, SYSTEM) exigem autorização explícita.
- EXCEÇÕES AUTORIZADAS pelo Evan, sempre ANUNCIANDO antes:
  - `Restart-Service HubAPI` / `HubNginx` quando um build/config exigir (checar `Get-Process kiro-cli`
    antes; parar a fila de indexação de forma limpa; validar `/api/health` depois).
  - O Hub acionar a tarefa existente "Hub - Validar e clonar repos" para executar AGORA quando o Evan
    confirma um pedido de clonar/atualizar na tela (09/11).
- Recomendar "Allow" (uma vez), não "Always allow", em leituras fora do workspace.
- Nunca deixar nada agendado ou residual: remover temporários e informar que foram removidos.

## 5. O que o Evan vê na tela do Kiro (explicar sempre que perguntar)

- **"Thought complete"** = raciocínio interno da LLM. NÃO executa nada.
- **"Running N tool(s)" / "N tool call(s)"** = AÇÃO real (ler arquivo, editar, comando). Toda ação dessas
  precisa ter sido anunciada ANTES no texto, no formato da seção 1.
- **"Your approval is required"** = comando que o Kiro julga sensível; a linha destacada mostra o motivo
  (ex.: leitura do `.env` = segredo). O texto antes do comando precisa explicar exatamente o que ele faz.

## 6. Comandos legíveis (PROIBIDO "one-liner" gigante)

- NUNCA montar comandos longos encadeados com `;` (ex.: ler `.env`, chamar API, esperar, formatar saída numa
  linha só). O Evan aprova a caixa sem conseguir ler.
- Para consultar/controlar o Hub, usar o script do projeto
  `Produto Hub Especialistas IA\scripts\hub-admin.ps1` com ações curtas e legíveis:
  `-Acao status` · `-Acao parar-fila` · `-Acao restart` · `-Acao aguardar-retomada` · `-Acao downloads`.
  O script lê o ADMIN_SECRET do `.env` POR DENTRO (nunca exibe) e imprime o resultado em português.
- NUNCA ler `.env` direto num comando de terminal.
- Se precisar de algo que o script não faz: primeiro EVOLUIR o script (anunciando a alteração), depois usar.
- Um comando = um propósito. Se o comando tiver mais de ~1 linha, ele deveria ser um script comentado.

## 7. A explicação TEM de estar DENTRO do comando (comprovado em 09/11)

> EXCEÇÃO (decisão do Evan, 14/11/2026): LEITURA e BUSCA **não** levam a string explicativa nem anúncio.
> A string e o anúncio valem só para o que ALTERA (update/insert/delete: edição, criação, exclusão, mover,
> clonar, build, restart, teste que grava/gasta crédito, ação de SO). Para ler/buscar, preferir as ferramentas
> de arquivo do Kiro (listar pasta, buscar texto, buscar arquivo, ler arquivo), que não pedem aprovação. No
> terminal, ler só com comandos simples da lista do `.kiro\permissoes\permissions.yaml`, SEM blocos `{ ... }`
> (`Where-Object { }`/`ForEach-Object { }`): o Kiro avalia o conteúdo do bloco à parte e pede aprovação.

- No chat do Kiro, o texto que a LLM escreve entre ferramentas do mesmo turno NÃO aparece antes da caixa de
  aprovação: o Evan vê o comando cru primeiro. O anúncio no chat NÃO basta.
- Por isso TODO comando de terminal começa com uma STRING em português (não comentário `#`, que quebra a saída):

  `'[TIPO] O que: <...> | Onde: <caminho/servico/URL> | Por que: <...> | Altera algo: SIM/NAO';  <comando>`

  TIPO = LEITURA, BUSCA, COMANDO, BUILD, RESTART, TESTE, ACAO DE SO. A string aparece na caixa de aprovação E
  na saída. Exemplo:
  `'[BUSCA] O que: procurar "credit" no log interno do kiro-cli | Onde: C:\Windows\System32\config\systemprofile\.kiro\logs | Por que: descobrir onde o kiro-cli informa os creditos | Altera algo: NAO'; Select-String ...`
- Preencher sempre tambem o campo `description` da ferramenta (titulo da caixa) em portugues.
- Leitura FORA do workspace (ex.: perfil do LocalSystem) sempre pede aprovacao: a string deve dizer isso.
- Esta regra NAO e para impedir acoes — e para o Evan (melhoria continua, 100% no projeto) saber e entender
  tudo o que e feito na VM.

## 8. Leituras são AUTOMÁTICAS (decisão do Evan, 13/11/2026 — para não perder tempo)

- LEITURA e BUSCA que só consultam (ler arquivo, listar pasta, grep, ler log, outline de código, consultar
  documentação na web) podem ser feitas SEM anúncio prévio e SEM perguntar se pode. Não pedir confirmação.
- BUSCA também é automática (decisão do Evan, 13/11/2026), desde que NÃO altere nada: grep/busca de texto no
  código, busca de arquivo por nome, listar/contar pastas, consultar catálogos/JSON do projeto, consultar status
  pelo `hub-admin.ps1` (ações só de leitura), web_search/web_fetch de documentação. Sem anúncio prévio e sem
  pedir confirmação. Se a "busca" gravar, mover, clonar, indexar ou gastar crédito, deixa de ser BUSCA: anunciar.
- Continua valendo DEPOIS da leitura: dizer em 1–3 linhas o que foi visto/concluído, e citar os arquivos lidos
  quando isso importar para a conclusão.
- Várias leituras independentes podem ir em paralelo, limitando-se a 5 leituras.
- NÃO muda (continua exigindo anúncio e/ou autorização):
  - qualquer ALTERAÇÃO, CRIAÇÃO, EXCLUSÃO, BUILD, RESTART, TESTE que gaste crédito ou grave algo, e AÇÃO DE SO;
  - ler segredos: `.env`, chaves, tokens, credenciais (usar `hub-admin.ps1`, nunca ler o `.env` direto);
  - comando de terminal: mesmo de leitura, mantém a string explicativa da seção 7 (a caixa de aprovação mostra o comando cru);
  - leitura FORA do workspace (ex.: perfil do LocalSystem): o Kiro pede aprovação por conta própria; recomendar "Allow" (uma vez).
- LIMITE TÉCNICO (honesto): este steering muda o COMPORTAMENTO da LLM (não anunciar nem perguntar), mas NÃO desliga
  a caixa "Your approval is required" do Kiro. Essa caixa é regra da ferramenta, não da LLM. Para reduzir cliques,
  o Evan pode liberar comandos de leitura em Configurações do Kiro (Trusted Commands / auto-aprovação). Leituras
  feitas pelas ferramentas de arquivo dentro do workspace já não pedem aprovação.
