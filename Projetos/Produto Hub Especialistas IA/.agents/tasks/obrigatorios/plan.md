# Plano: campos obrigatórios (Investigador de Logs) + ajuste do Criador de Tarefas (Hub de Especialistas IA)

Raiz: `c:\Users\Evan.Marques\Desktop\Workspace\Projetos\Produto Hub Especialistas IA` (aqui `HUB`).
Sem worktree. Não ler `.env`. Sem Restart-Service, sem tarefa agendada, sem chamada a modelo/crédito.
Build: `npx tsc` em `HUB\app\api`; `npx ng build` em `HUB\app\web`. Não há suíte automatizada no que será tocado: a verificação é build + testes sem IA descritos na seção 6.

## 0. Escopo final e decisões (revisão após a 2ª rodada de pedidos do Evan)

| Agente | O que muda |
|---|---|
| Consulta de Rotina de Produto | **NADA.** Obrigatoriedade cancelada pelo Evan. Código-fonte continua fonte opcional. |
| Investigador de Logs (etapa 1) | Kibana, Período e Primitiva **obrigatórios** (bloqueia, front + back). Mensagem do log e Usuário opcionais, com dica clara. |
| Criador de Tarefas (Incidente/Erro) | (a) **remove o campo "Prints"**; (b) **sem bloqueio e sem nova pergunta/rodada**: o retorno mostra a nota, o que era obrigatório, o que foi informado e o que faltou. |

Decisões registradas:
1. **Investigador, Primitiva também no Kibana Legado (Elastic):** o Legado pode não ter primitiva; exigida nos dois, como pedido.
2. **Investigador, Tenant e ID de correlação** não foram citados: seguem opcionais, sem mudança.
3. **Período completo:** atalho (15m/1h/24h/7d) OU "Data e hora" com Início **e** Fim preenchidos (antes "Fim vazio = agora"). O back só exige `periodo` não vazio (aceita `/now` de scripts antigos).
4. **Criador, interpretação do pedido (b) (confirmar):** "não quero deixar aberto para que faça nova pergunta" foi entendido como: o Hub não pede ao analista para responder perguntas nem abre nova rodada; mostra o diagnóstico e pronto. Por isso a lista hoje chamada "O que falta (você pode copiar mesmo assim)" deixa de ser redigida como pergunta e passa a ser um quadro de avaliação. O botão "Ajustar campos e gerar de novo" **fica** (não é pergunta, só volta ao formulário com os dados preservados e conta no limite diário). Se o Evan quiser removê-lo também, é apagar o botão e `ajustarCampos()`.
5. **Criador, sem validação bloqueante no back** (decisão por causa do pedido b): campos de entrada não ficam "obrigatórios para enviar". "Obrigatório" aqui = o que a rubrica/`pendencias` já marca como `obrigatoria` (contam na nota e no status). Isso mantém `teste-fila` (400 "Anexe o ticket…") exatamente como está.
6. Tipos `servico` e `documentacao` do Criador: **mesma melhoria do quadro de avaliação** (é o mesmo componente) e **sem** outras mudanças; o campo Prints também some deles? **Decisão:** o campo Prints é removido da tela inteira (uma só seção no `tarefa.html`, vale para os 3 tipos), pois a remoção pedida é do campo e não de um tipo. Confirmar com o Evan.

## 1. Padrão de alerta do Investigador (único agente com bloqueio)

- Asterisco vermelho `<span class="req">*</span>` nos rótulos obrigatórios. A classe `.req` não existe em `chat.scss`: criar com `color: var(--red)`. Só variáveis de tema.
- O botão "Enviar" **continua clicável**. Ao clicar com campo faltando: não envia, ativa signal `tentouEnviar` e mostra:
  - caixa de topo `.alerta-obrig` (`role="alert"`; fundo `color-mix(in srgb, var(--red) 12%, transparent)`, borda e texto `var(--red)`, mesmo padrão do `.erro-box` de `chat.scss`) com a frase exata **`Não é possível continuar: preencha os campos obrigatórios: Kibana, Período, Primitiva.`** (só os que faltam);
  - em cada campo faltante: `<small class="msg-campo">Campo obrigatório.</small>` (`var(--red)`), `aria-invalid="true"` e classe `.invalido` (borda `var(--red)`);
  - `scrollIntoView` da caixa de topo.
- Mensagens somem sozinhas quando o campo é corrigido (são `computed`). `novaConversa()` zera `tentouEnviar`.
- Back: 400 `{ erro: "Não é possível continuar: preencha os campos obrigatórios: …", faltando: ["kibana","periodo","primitiva"] }`.
- Celular: `.campos-log` já vira 1 coluna em `max-width: 640px`; mensagens são `display:block`.
- Helpers: back `HUB\app\api\src\domain\obrigatorios.ts` com `montarErroObrigatorios(faltando: {chave:string; rotulo:string}[])`; front `HUB\app\web\src\app\core\obrigatorios.ts` com `textoAlertaObrigatorios(rotulos: string[])` (mesma frase).

## 2. Consulta de Rotina de Produto

**Nenhuma alteração** (pedido cancelado). Não tocar em `chat.ts` na parte de fontes, nem em `routes.ts` no bloco `ID_CONSULTA_PRODUTO`, nem em `agente.ts`. Como `chat.ts/.html/.scss` serão editados para o Investigador, garantir que as regras atuais do card de consulta sigam iguais (`podeEnviar` exige ≥1 fonte, `.aviso-fonte`, `alternarFonte`).

## 3. Investigador de Logs (etapa 1 obrigatória; etapa 2 intacta)

Front, `HUB\app\web\src\app\pages\chat\chat.ts` / `chat.html` / `chat.scss`:
- `faltandoLogs = computed<{chave,rotulo}[]>()` (só `ehLogs() && !iniciada()`):
  - `kibana`: `logKibana()` vazio ⇒ "Kibana".
  - `periodo`: `logPeriodo()` vazio ⇒ "Período"; se `'intervalo'` e (`!logInicio() || !logFim()`) ⇒ "Período (início e fim)"; se `logFim < logInicio` ⇒ "Período (o fim deve ser depois do início)".
  - `primitiva`: `logPrimitiva().trim()` vazio ⇒ "Primitiva".
- Select Kibana: trocar `<option value="">Não sei (começa pela Plataforma)</option>` por `<option value="" disabled>Selecione o Kibana</option>`. Select Período: `<option value="" disabled>Selecione o período</option>` (remover "Não sei (o agente decide)"). Rótulo "Fim (vazio = agora)" → "Fim (horário de Brasília)". `periodoLog()` passa a exigir o fim.
- Asterisco em Kibana, Período e Primitiva. **Sem** asterisco em "Mensagem de erro (trecho)" e "Usuário", com legenda visível (classe `.legenda` já existe) e não bloqueante:
  - Mensagem: `Recomendado (opcional): informar o trecho da mensagem melhora muito a precisão da busca. Procura na coluna "log" (Plataforma) ou "message" (Legado) do Kibana.`
  - Usuário: `Recomendado (opcional): informar o usuário ajuda a isolar os logs do caso. Só vale para a Plataforma.`
  - Parágrafo na `.dica`: `Obrigatórios: Kibana, Período e Primitiva. Mensagem do log e Usuário são opcionais, mas recomendados.`
- `podeEnviar` (logs, 1ª mensagem): **não** desabilitar por campo faltante (manter a regra atual: texto OU campos); a validação dos obrigatórios fica em `enviar()`.
- `enviar()`: no início, `if (this.ehLogs() && !this.iniciada() && this.faltandoLogs().length) { this.tentouEnviar.set(true); /* scrollIntoView */ return; }`. Usar a caixa `.alerta-obrig` (derivada de `faltandoLogs()`), **sem** gravar em `erro()` para não acionar o botão "Tentar de novo".
- **Etapa 2 / "Sim, analisar o código" / "Tentar de novo":** `confirmarEtapa2()` chama `enviar()` com `iniciada()===true`, então a validação não roda. `tentarDeNovo()` reenvia a 1ª mensagem com os sinais `logKibana` etc. ainda preenchidos (não são limpos), então passa na validação. Conferir manualmente.

Back, `HUB\app\api\src\routes.ts`, rota `/conversa/:id/mensagem`, logo após o bloco do card unificado e **antes** de extrair anexos e reservar vaga, só se `agente.id === 'investigador-logs' && !continuacao`:
- faltando: `fonte` ∉ {`opensearch`,`elastic`} ⇒ "Kibana"; `periodo` vazio ⇒ "Período"; `primitiva` vazia ⇒ "Primitiva". Se faltar: `return res.status(400).json(montarErroObrigatorios(faltando))`.
- A validação roda depois do middleware `filaDeAnalise` (como já ocorre com o 400 "Escreva uma mensagem…"); no modo assíncrono o 400 chega por `/fila/:id` e a tela já mostra `err.error.erro`.
- `montarPromptDoAgente` (case `investigador-logs`) e `prompt-investigador-logs.ts`: **sem mudança** (mensagem e usuário seguem opcionais).

## 4. Criador de Tarefas

### 4.1 Remover o campo "Prints" (final do formulário)

- `HUB\app\web\src\app\pages\tarefa\tarefa.html`: apagar o bloco `<h3 class="section-title">4. Prints</h3>` + `<app-imagens-caso [(imagens)]="imagens" [(enviar)]="enviarImagens" />`.
- `HUB\app\web\src\app\pages\tarefa\tarefa.ts`: remover do `imports` o `ImagensCaso` e seu `import`; remover os sinais `imagens` e `enviarImagens`; em `podeGerar` tirar `this.imagens().length > 0`; em `gerar()` remover `enviarImagens` do payload e passar `[]` no 3º argumento de `gerarTarefa(...)`; em `novaTarefa()` remover `this.imagens.set([])`.
- Textos que mencionam prints na tela: ajustar a frase do botão ("Anexe o ticket, escreva o relato, envie prints ou o arquivo .har." → "Anexe o ticket, escreva o relato ou anexe o arquivo .har."). A dica de evidências (F12/.har/Kibana) **permanece**, pois fala do que colar no relato e do .har; o item "Prints do F12" muda para "Cole no relato o que viu no F12 (aba Rede)" para não sugerir um campo que não existe.
- Back **não muda por causa dos prints**: `/tarefa/gerar` continua aceitando `imagens` (os prints embutidos no PDF do ticket continuam sendo lidos e citados no rascunho via `coletor`). O check "Anexe o ticket, cole o relato, envie prints ou o arquivo .har." fica como está (mantém `teste-fila`). `HUB\app\web\src\app\core\hub-api.service.ts` (`gerarTarefa`) mantém a assinatura (o `forEach` de `imagens` fica inofensivo com lista vazia). Nenhuma remoção de código compartilhado (`app-imagens-caso` é usado por `agente`/`curadoria`).
- Consequência a registrar: sem o campo, o analista não envia print avulso; prints só entram pelo PDF do ticket. Não há risco para o `.har`.

### 4.2 Retorno com a nota, o obrigatório, o informado e o que faltou (sem nova pergunta)

Estado atual (lido no código): o back já devolve `score`, `detalheScore` (rubrica por item), `pendencias` (`{campo, rotulo, obrigatoria}`), `perguntas` (lista "O que falta", texto da IA + padrão do Hub), `status` e `avisos`. A tela mostra a nota num chip, "N pendência(s) · obrigatórias: X", a lista "O que falta (você pode copiar mesmo assim)" e a tabela de nota recolhida ("Como a nota foi calculada").

Mudança: transformar isso num **quadro de avaliação sempre visível**, no topo do rascunho, sem texto em forma de pergunta.

Back (pequeno e sem IA), `HUB\app\api\src\domain\tarefa.ts`:
- Adicionar ao `RascunhoTarefa` o campo `avaliacao: { campo: string; rotulo: string; obrigatorio: boolean; situacao: 'informado' | 'faltou' }[]`, calculado em `validarTarefa` a partir da mesma lista usada por `pendenciasDe` (não duplicar regras): hoje `pendenciasDe` só devolve o que falta; criar uma função irmã `camposAvaliados(tipo, conteudo)` que percorre os mesmos campos na mesma ordem (chamando a lógica de `pendenciasDe` por campo, ou refatorando `pendenciasDe` para devolver todos com `situacao`; **escolha:** refatorar mantendo `pendenciasDe` como `filter(situacao==='faltou')` para não mudar score/status/`perguntas`). Verificar que a pontuação e `status` ficam idênticos (comparação antes/depois num rascunho de exemplo em script sem IA).
- `HUB\app\web\src\app\core\models.ts` (`RascunhoTarefa`): espelhar `avaliacao`.
- Sem mudança em `prompt-tarefa.ts`. O campo `perguntas` (textos que a IA devolve) continua existindo para a cópia; só a **apresentação** muda (ver abaixo). Para reforçar "não fazer pergunta ao analista", ajustar no `prompt-tarefa.ts` a instrução do campo `perguntas` para pedir frases **afirmativas** ("Informar …"/"Falta …"), nunca interrogativas: 1 linha no contrato (já existe `perguntaPadrao` com "Informar …"; só verificar o trecho do prompt que descreve `perguntas`). Mudança pequena, a confirmar na leitura do arquivo na implementação.

Front, `HUB\app\web\src\app\pages\tarefa\tarefa.html` / `tarefa.ts` / `tarefa.scss`, no card `.topo` do rascunho:
- Novo bloco `Avaliação dos dados informados` (`role="region"`, `aria-labelledby`), sempre visível, com:
  1. Nota em destaque: `Nota {{score}}/100` + `Status: Adequado` ou `Incompleto` e a frase `Nota mínima para adequado: 85 e nenhum item obrigatório faltando.`
  2. Três colunas/listas (grid; 1 coluna no celular):
     - **Obrigatórios informados** (✔ …)
     - **Obrigatórios que faltaram** (✖ …, destaque em `var(--red)`)
     - **Outros itens que faltaram (não obrigatórios)** (– …)
  3. A tabela "Como a nota foi calculada" passa a ficar **aberta por padrão** (`verScore` inicial `true`) e continua com o botão para ocultar.
- Remover do título da lista antiga a expressão "(você pode copiar mesmo assim)" e o texto `Para completar: clique em "Ajustar campos e gerar de novo", preencha e gere outra vez.`; a lista `r.perguntas` deixa de aparecer como "perguntas" (agora os faltantes vêm do quadro acima). Mantidos: botões "Revisar e copiar", "Ajustar campos e gerar de novo", "Nova tarefa".
- Ícones ✔/✖ com `aria-label`/texto ("informado"/"faltou"), não depender só de cor. Estilos só com `var(--red)`, `var(--gray-*)`, `var(--senior-*)`, `var(--primary)`; sem cor fixa nova (hoje o `tarefa.scss` ainda tem `rgba(91,155,213,…)` antigo: não mexer nesses).
- `copiarTarefa()`/`template-tarefa.ts`: sem mudança (o texto copiado para o Azure continua com "(pendente)" nos campos vazios; o quadro de avaliação **não** entra no texto copiado).
- Em `Serviço` e `Documentação` o quadro funciona igual, pois `avaliacao` vem do mesmo `validarTarefa`.

## 5. Ordem de implementação (cada item deixa o build verde)

1. Back: criar `domain/obrigatorios.ts`; em `routes.ts` adicionar só a validação do Investigador (etapa 1) na rota `/conversa/:id/mensagem`. `npx tsc` em `HUB\app\api`.
2. Back: em `domain/tarefa.ts` adicionar `avaliacao` (refatorando `pendenciasDe` sem alterar score/status); ajustar a frase de `perguntas` no `prompt-tarefa.ts` se necessário. `npx tsc`.
3. Front: `core/obrigatorios.ts`; `chat.ts/.html/.scss` (só Investigador). `npx ng build` em `HUB\app\web`.
4. Front: `core/models.ts` (`avaliacao`); `tarefa.ts/.html/.scss` (remover Prints + quadro de avaliação). `npx ng build`.
5. Documentar: nova seção 42 em `c:\Users\Evan.Marques\Desktop\Workspace\.kiro\steering\hub-kiro-cli-e-logs.md` (campos obrigatórios do Investigador, mensagem padrão, quadro de avaliação do Criador, Prints removido; e que scripts que chamam `/conversa/investigador-logs/mensagem` agora precisam de `fonte`, `periodo` e `primitiva`).

## 6. Verificação (sem IA, sem crédito, sem restart)

- `npx tsc --noEmit` em `app\api` e `npx ng build` em `app\web`: sem erro.
- Script Node/tsx sem rede: chamar `validarTarefa` com um JSON de exemplo (copiado de teste anterior ou montado à mão) antes e depois da refatoração e comparar `score`, `status`, `pendencias` e `perguntas` idênticos; conferir que `avaliacao` lista informados + faltantes para `incidente`, `servico` e `documentacao`.
- Após o Evan autorizar build + restart do HubAPI (rotina da seção 20 do steering; até lá não restartar), pela API/`hub-admin.ps1`:
  - `-Acao teste-fila`: 202 → `/fila` → 400 "Anexe o ticket…" (igual a hoje).
  - `POST /conversa/investigador-logs/mensagem` sem `fonte`/`periodo`/`primitiva` ⇒ 400 "Não é possível continuar: … Kibana, Período, Primitiva" (não chega à IA).
  - Consulta de Rotina de Produto: nenhum comportamento mudou (`-Acao teste-analise` só se o Evan quiser gastar crédito).
- Conferência visual (Evan, após `ng build`, que não exige restart): tema claro/escuro, celular (≤640px), Investigador (asterisco, mensagens por campo, caixa de topo, dicas de Mensagem/Usuário, "Sim, analisar o código-fonte" e "↻ Tentar de novo" ainda funcionando), Criador sem o campo Prints e com o quadro de avaliação.
