# Plano: template de Serviço (Parte A) + alerta de lacuna de código no console admin (Parte B)

Raiz: `C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Produto Hub Especialistas IA` (abreviada `HUB`).
API: `HUB\app\api\src` (abrevia `API`). Web: `HUB\app\web\src\app` (abrevia `WEB`).
Builds: `npm run build` em `HUB\app\api` (tsc); `ng build` em `HUB\app\web`. Nenhum restart é parte deste plano
(o restart do HubAPI segue a rotina da seção 20 do steering: `parar` fila, esperar `rodando=false`, `Restart-Service HubAPI`,
validar `/api/health`; só quando o Evan pedir o deploy).
Sem custo extra de IA: a Parte A só troca o prompt do Serviço por um MENOR; a Parte B é 100% código.
Não tocar: .env, Investigador de Logs, teto de 180 s, indexação.

## O que li (fatos que sustentam o plano)

- `API\domain\tarefa.ts`: `TipoTarefa` já tem `servico`; `usaTemplateIncidente(t)` devolve true para tudo que não é documentação (é o "provisório" com TODO no topo);
  `validarTarefa` usa `inc()` que só zera campos em Documentação; `pendenciasDe`, `pontuar`, `cobrePendencia`, `perguntaPadrao`, `ROTULOS` são por campo.
- `API\services\prompt-tarefa.ts`: `ESPECIFICO_INCIDENTE` (tem o TODO), `CONTRATO` único para todos, 14 regras comuns + `EXEMPLOS` só de Incidente/Documentação.
- `API\routes.ts` (~720-890, rota `/tarefa/gerar`): `usaTemplateIncidente(tipo)` controla simulação/tenantInterno, `completarComInformados(..., har)` e a lista automática de `evidencias`.
- `WEB\pages\tarefa\template-tarefa.ts` (`blocos()`): ramo `doc` e ramo "Incidente/Erro/Servico" com TODO; `tarefa.ts` tem `TIPOS` com `servico` usando `OBRIGATORIOS_INCIDENTE` e `temSimulacao = tipo !== 'documentacao'`; `tarefa.html` tem o aviso "Template de Serviço em validação" (linha ~51).
- `API\adapters\kiro-cli-adapter.ts`: `executarAgente()` (linha ~305) faz `texto = limparPreambulo(finalText.trim())` e chama `registrarReposNaoEncontrados(caseId, texto)`;
  `executarCuradoria()` (linha ~242) chama o mesmo método com `finalText` (JSON de Parecer). O log só guarda `chars` da resposta (evento `resposta_recebida`/`concluido`), NUNCA o texto.
- `API\services\log.ts`: `log({caso,status,...})` grava linha em `eventos.log` e JSON em `logs\casos\<caso>.jsonl`; valores são `string|number`.
- `API\indexacao.ts`: `listarPedidos()` lê `eventos.log` por regex de `repo_nao_encontrado`; `nomesGithub()` (catálogo `github-repos-cache.json`), `descobrirRepos()`, `indiceExistente()`, `variacoesNome()`, `statusRemoto()`; `GET /indice/status` devolve `alertas`; `GET /indice/pedidos` devolve `{pedidos}`; rotas protegidas por `segredoConfere(req)`.
- `API\services\guardrails.ts` (`instrucoesFontes`, bloco `f.codigo`, "ANTI-DEVANEIO" ~linha 75-81) é onde a marca `REPO_NAO_ENCONTRADO` é instruída. O texto dele é compartilhado com a curadoria (que exige JSON): a nova linha NÃO pode quebrar o parse (ver B2).
- Front: `WEB\pages\indice\indice.ts` (template inline: card "Pedidos dos agentes PENDENTES", tabela, `carregarPedidos()` -> `api.indicePedidos`), `WEB\core\hub-api.service.ts` (`indicePedidos`), `WEB\app.ts` (`alertaRepos` = `st.alertas.atualizadosNoGitHub`, poll de 5 min via `indiceStatus`), `WEB\pages\monitor\monitor.ts` (mapas de rótulo/resumo por `status`, ~linhas 377 e 407). O Monitor NÃO tem deep-link por caso (só `selecionado` signal) e é aba do `admin-usuarios`.

## Decisões (com motivo)

1. Serviço ganha estrutura própria no domínio (não "ifs" soltos): novos campos em `ConteudoTarefa` e contrato JSON MENOR no prompt (mais barato que o do Incidente, que tem simulação/passos). Motivo: spec pede estrutura própria e custo de IA não pode subir.
2. Observação "serviço é exceção / parece erro de produto" NÃO vira seção nova (o template oficial é literal): entra como item em `perguntas` ("O que falta"). Motivo: preserva a ordem/títulos oficiais e a regra "não afirmar".
3. Lacuna: detecção por regex em português sobre o texto final, DENTRO do adaptador, em try/catch, depois de `registrarReposNaoEncontrados`. Duas fontes de sinal: (a) linha padronizada `LACUNA_CODIGO:` (forte) e (b) padrões de frase + código (fallback, para quando o modelo esquecer a linha, como no caso Moods).
4. Persistência: evento `lacuna_codigo` no log do caso (monitor/auditoria) E uma linha em arquivo append-only único `logs\lacunas.jsonl` (listagem O(1); evita varrer centenas de `casos\*.jsonl` a cada tela). `lacuna_tratada` também append-only nos dois. Nunca apaga log.
5. Linha técnica `LACUNA_CODIGO:` é REMOVIDA do texto devolvido ao analista (em `executarAgente`, só para agentes de código em markdown). Motivo: é ruído técnico; a lacuna já aparece no corpo da resposta. NÃO remover nada se a linha não existir. Na curadoria (JSON) não se pede a linha nem se remove.
6. Auto-resolução: só quando havia candidato FALTANDO na VM no momento da detecção e agora TODOS os candidatos faltantes estão clonados+indexados (o Evan então pode reanalisar). Sem candidato faltante (candidato "desconhecido" ou já na VM) = só resolve com "Marcar como tratada".
7. Selo "Console admin": `alertas.lacunasCodigo` no `GET /indice/status` (já consultado a cada 5 min), somado em `app.ts`. Nenhuma chamada extra. Custo: leitura de um arquivo pequeno (cache por mtime) + `descobrirRepos()` que o endpoint já executa.
8. Retroativo (item 5 do pedido): NÃO implementar varredura. Verificado: o Hub só grava `chars` da resposta, não o texto (nem em `resposta_recebida` nem em `concluido`). Vale só daqui para frente; o caso Moods só será detectado em novas execuções. Documentar no steering. (Sem botão "Reanalisar logs".)

---

# Implementation Plan

## PARTE A — Template de Serviço

- [ ] A1. Domínio (backend) `API\domain\tarefa.ts`
  - Remover o bloco `TODO(template-servico)` e atualizar o comentário do cabeçalho ("servico (mesma estrutura de Incidente/Erro)" -> "servico: estrutura própria").
  - `usaTemplateIncidente(t)` passa a `t === 'incidente' || t === 'erro'`. Novo `export const usaTemplateServico = (t) => t === 'servico'`.
  - `ConteudoTarefa`: adicionar `origemProblema: string; servicoSolicitado: string; impactoOperacional: string; impactoLegal: string; impactoFinanceiro: string; impactoNegocio: string;` (reaproveita `tenant`, `cliente`, `evidencias`, `chamadas`, `imagens`, `impacto` como fallback livre).
  - `SECOES_IMAGEM` já tem `evidencias`; em Serviço forçar toda imagem para `evidencias` (como já se faz para Documentação: `if (doc) ...`, estender para `servico`).
  - `validarTarefa`: criar `const srv = tipo === 'servico'`; `inc()` hoje só zera em Documentação -> trocar por duas helpers: `soIncidente(valor, vazio)` (zera em doc e servico: ambiente, passos, resultado*, navegador, frequência, simulação, contorno, severidade, integração etc.) e `naoDoc(valor, vazio)` (mantém em servico: `chamadas`, `evidencias`). Preencher os 6 campos novos com `t(b.origemProblema, LIMITES.descricao)` etc. só quando `srv` (senão `''`). Migração: se a IA devolver `impacto` como objeto `{operacional,legal,financeiro,negocio}`, mapear para os 4 campos antes do `texto()` (que hoje achataria tudo).
  - `ROTULOS_SERVICO` (novo, como `ROTULOS_DOC`): `cliente` "Tenant ou cliente", `origemProblema` "Origem do problema (o que causou a necessidade do serviço)", `servicoSolicitado` "Descrição do serviço solicitado (o que precisa ser realizado)", `impactoOperacional|Legal|Financeiro|Negocio` "Impacto ao cliente: Operacional|Legal|Financeiro|Negócio", `impacto` "Impacto ao cliente", `evidencias` "Evidências anexadas". `pendenciasDe` usa `ROTULOS_SERVICO[campo]` quando `tipo==='servico'`.
  - `pendenciasDe` ramo Serviço (ordem do template, retorna cedo como o de documentação): `cliente` (tenant e cliente.nome e cliente.codigo vazios) = OBRIGATÓRIA; `origemProblema` = OBRIGATÓRIA; `servicoSolicitado` = OBRIGATÓRIA; se os 4 impactos e `impacto` estiverem vazios: `impacto` OBRIGATÓRIA; senão cada categoria vazia = pendência NÃO obrigatória (`impactoOperacional`...); `evidencias` vazia = não obrigatória.
  - `pontuar` ramo Serviço (100 pts): Tipo definido 10; Tenant/Cliente 15; Origem do problema 20; Serviço solicitado 25; Impacto 20 (5 por categoria; `impacto` livre sem categorias vale 5); Evidências 10 (print/anexo/log). `status` segue a regra atual (score >= 85 e nenhuma obrigatória pendente).
  - `cobrePendencia` e `perguntaPadrao`: casos novos: `origemProblema` (/causou|origem|motivo/), `servicoSolicitado` (/servi[cç]o|realizad|executar|solicit/), `impactoOperacional` (/operacional/), `impactoLegal` (/legal/), `impactoFinanceiro` (/financeir/), `impactoNegocio` (/neg[oó]cio/) — cada categoria com regex PRÓPRIA (o `case 'impacto'` atual casaria qualquer pergunta de impacto). Textos padrão em `perguntaPadrao`: "Informar o que causou a necessidade deste serviço.", "Informar o que precisa ser realizado.", "Informar o impacto Operacional/Legal/Financeiro/de Negócio caso a solicitação não seja atendida.".
  - Arquivos: `API\domain\tarefa.ts`.
  - Verify: `npm run build` em `HUB\app\api` sem erros de tipo (o compilador aponta usos quebrados de `usaTemplateIncidente`).

- [ ] A2. Prompt `API\services\prompt-tarefa.ts` (depende de A1)
  - Remover o `TODO(template-servico)` e a menção "Servico usa a mesma estrutura" do `ESPECIFICO_INCIDENTE`.
  - Novo `ESPECIFICO_SERVICO` e `CONTRATO_SERVICO` (menor que `CONTRATO`):
    `{ "tenant":"", "cliente":{"nome":"NOME DO CLIENTE /codigo/ (exatamente como no Nome do Cliente do Zendesk)","codigo":""}, "origemProblema":"", "servicoSolicitado":"", "impactoOperacional":"", "impactoLegal":"", "impactoFinanceiro":"", "impactoNegocio":"", "chamadas":[], "evidencias":["anexos e logs citados"], "imagens":[{"numero":1,"legenda":"o que o print mostra","secao":"evidencias"}], "perguntas":[] }`.
  - Regras do Serviço (texto de `ESPECIFICO_SERVICO`): servico é EXCEÇÃO; extrair tudo do ticket/relato/anexos; `origemProblema` = o que causou a necessidade; `servicoSolicitado` = o que precisa ser realizado (técnico, objetivo); 4 impactos só se o texto afirmar (senão ""), sem inventar; se o texto sugerir erro de produto, comportamento não previsto ou regra não contemplada, adicionar UM item curto em `perguntas` ("Avaliar se a necessidade decorre de erro de produto: o ticket relata ...", atribuindo a quem disse; sem afirmar além do texto); sem simulação, passos, ambiente, severidade, contorno; `chamadas` só se houver .har/prints do F12.
  - `montarPromptTarefa`: separar `REGRAS` em `REGRAS_COMUNS` (1 fontes, 2 segurança, 7 refinamento, 8 sem promessa, 9 perguntas, 10 imagens, 11 tamanho, 12 texto limpo, 13 não afirmar) e `REGRAS_INCIDENTE` (3 segregação, 4 simulação, 5 chamadas, 6 passos, 14 campos que só com afirmação). Numerar com `map((r,i)=>...)` na montagem. Serviço usa só `REGRAS_COMUNS` + `ESPECIFICO_SERVICO` + `CONTRATO_SERVICO` e NÃO inclui `EXEMPLOS` (menos tokens que hoje). Incidente/Erro/Documentação mantêm exatamente o prompt de hoje (preserva bloco 1 e seção 35).
  - Em `informados`: para Serviço não enviar `Ambiente`, `Contorno`, `Tenant interno` (a tela nem os envia); manter Tenant, Cliente, Módulo, Impacto.
  - Arquivos: `API\services\prompt-tarefa.ts`.
  - Verify: `npm run build`; script temporário `node` que importa `dist/services/prompt-tarefa.js` e imprime `montarPromptTarefa({tipo:'servico',...}).length` vs `{tipo:'incidente',...}.length` (Serviço deve ser MENOR) e confere ausência de "simulacao" no prompt do Serviço; apagar o script depois.

- [ ] A3. Rota `API\routes.ts` (`/tarefa/gerar`, ~720-890)
  - `simulacao`/`tenantInterno` continuam só para `usaTemplateIncidente(tipo)` (agora exclui Serviço).
  - `completarComInformados(bruto, campos, har?.linhas)`: passar `har` quando `tipo !== 'documentacao'` (Serviço aceita .har opcional -> `chamadas`). Em `completarComInformados`: quando `campos.impacto` existe e os 4 campos de impacto do bruto estão vazios em Serviço, preencher `bruto.impacto` (fallback livre) — sem classificar sozinho.
  - Bloco "Evidencias anexadas (sem IA)": trocar o `if (usaTemplateIncidente(tipo))` por `tipo !== 'documentacao'` (Serviço também lista ticket/.har/prints anexados).
  - Log `tarefa_validada` inalterado. Não mexer em `agentes.ts` (a descrição já cita "Serviço").
  - Arquivos: `API\routes.ts`.
  - Verify: `npm run build`.

- [ ] A4. Front: modelos e template `WEB\core\models.ts`, `WEB\pages\tarefa\template-tarefa.ts`
  - `models.ts`: atualizar comentário de `TipoTarefa` (tirar TODO) e adicionar os 6 campos novos em `ConteudoTarefa` (espelham o backend).
  - `template-tarefa.ts`: tirar o TODO do cabeçalho; novo `CABECALHO_SERVICO = '[######### USE QUANDO FOR SERVIÇO ##########]'` (literal do pedido). No `blocos()` adicionar ramo `if (r.tipo === 'servico')` ANTES do ramo Incidente (que passa a valer só para incidente/erro), na ordem do template: `titulo(CABECALHO_SERVICO)` + `linha('Aberto por: <nome>')` (sem o texto de orientação e sem "Tipo:"); depois `[######### IDENTIFICAÇÃO #########]` com `campo('Tenant do Cliente', c.tenant)` e `campo('Nome do Cliente', cliente)` (mesmo cálculo "NOME /codigo/" já existente, sem CNPJ); `[######### ORIGEM DO PROBLEMA #########]` com `campo('O que causou a necessidade deste serviço', c.origemProblema)`; `[######### DESCRIÇÃO DO SERVIÇO SOLICITADO #########]` com `campo('O que precisa ser realizado', c.servicoSolicitado)`; `[######### IMPACTO AO CLIENTE #########]` com `campo('Informar os impactos caso a solicitação não seja atendida', lista de 4 linhas "- Operacional: x", "- Legal: x", "- Financeiro: x", "- Negócio: x")`, cada vazia = `(pendente)`; se as 4 estiverem vazias e `c.impacto` existir, 5ª linha "- Informado pelo analista (sem classificação): <impacto>"; `[######### EVIDÊNCIAS #########]` com `campo('Anexar', itens(c.evidencias) + chamadas se houver)` e `prints('evidencias')` (vazio = `(pendente)`). Reaproveitar helpers existentes (`titulo`, `campo`, `itens`, `prints`, `esc`); sem Markdown `##`, sem emojis; HTML/texto saem pelos mesmos `tarefaHtml`/`tarefaTexto`.
  - Arquivos: `WEB\core\models.ts`, `WEB\pages\tarefa\template-tarefa.ts`.
  - Verify: `ng build` em `HUB\app\web`.

- [ ] A5. Front: tela `WEB\pages\tarefa\tarefa.ts`, `tarefa.html` (depende de A4)
  - `tarefa.ts`: remover o `TODO(template-servico)`; criar `OBRIGATORIOS_SERVICO = ['Tenant ou cliente','Origem do problema (o que causou a necessidade)','Descrição do serviço solicitado','Impacto ao cliente (operacional, legal, financeiro, negócio)']`; `descricao` do Serviço: "Solicitação de serviço (exceção). Justifique a necessidade."; computed novos `ehServico = tipo()==='servico'` e `temSimulacao = tipo()==='incidente'||tipo()==='erro'` (hoje inclui servico). No `gerar()`, `contorno/simulacao/tenantInterno` já dependem de `temSimulacao()` (passa a não enviar em Serviço); `ambiente` só enviar quando não for Serviço.
  - `tarefa.html`: trocar o `<p class="aviso">Template de Serviço em validação...</p>` por legenda curta "Serviço é tratado como exceção: justifique a necessidade" (mesma classe `aviso`, `role="note"`); manter `dica-evidencias` só para `temSimulacao()`; bloco `.har` visível para `tipo() !== 'documentacao'` (opcional, vai em Evidências); no passo 3 esconder `Ambiente` quando `ehServico()`, trocar o rótulo "Impacto no negócio" por "Impacto ao cliente (operacional, legal, financeiro, negócio)" no Serviço, esconder contorno e simulação (já por `temSimulacao()`); manter Tenant, Cliente, Módulo, Relato, Prints.
  - `tarefa.scss`: nada previsto (reusa classes); só ajustar se a legenda precisar.
  - Arquivos: `WEB\pages\tarefa\tarefa.ts`, `tarefa.html`.
  - Verify: `ng build`; inspeção manual na tela fica para o Evan (não há teste de UI neste projeto: dizer isso no relatório).

- [ ] A6. Teste de Serviço SEM IA (script temporário, apagar depois)
  - Script `node` em `HUB\app\api\tmp\teste-servico.mjs` que importa `dist/domain/tarefa.js` e roda `validarTarefa({...JSON de Serviço completo...}, 'servico', 'Fulano', new Set())` e um JSON com campos faltando. Conferir: tipo/rotulo, pendências obrigatórias (cliente, origem, serviço), categorias de impacto vazias viram pendência não obrigatória e aparecem em `perguntas`, score 100 no completo e status `adequado`, sem campos de incidente preenchidos, imagens forçadas para `evidencias`. Para o texto copiado: compilar `template-tarefa.ts` não é trivial fora do Angular; conferir via `ng build` + checagem manual de uma saída gerada à mão (ou extrair `blocos` num teste Node com `tsc --outDir` temporário). Se complicado, validar só o domínio e deixar o texto copiado para validação visual do Evan (declarar).
  - Remover `tmp\teste-servico.mjs` ao final e informar.
  - Verify: o script imprime as asserções OK; `npm run build` verde.

## PARTE B — Alerta de lacuna de código

- [ ] B1. Módulo de detecção (puro, sem IA) `API\services\lacuna-codigo.ts` (novo)
  - Funções exportadas:
    - `normalizar(s)`: minúsculas + remove acentos (NFD), colapsa espaços.
    - `extrairMarcaLacuna(texto): { faltou, analisado: string[], candidato: string } | null`: regex da linha `^\s*LACUNA_CODIGO:\s*(.+?)\s*\|\s*analisado:\s*(.+?)\s*\|\s*candidato:\s*(.+?)\s*$` (multilinha, última ocorrência vence).
    - `removerLinhaLacuna(texto): string`: remove só a(s) linha(s) `LACUNA_CODIGO:` e linhas em branco duplas deixadas; idempotente.
    - `detectarLacunaCodigo(texto, ctx: { agenteId: string; agenteKiro?: string }, catalogo: { existeNoGithub(n): string|null; prontoNaVm(n): boolean }): Lacuna | null`.
  - Escopo (evita falso positivo/custo): só roda para agentes de código: `consulta-codigo`, `codigo-x-documentacao`, `investigador-logs` com `agenteKiro !== 'investigador-logs-extracao'` (etapa 1 de logs não tem código) e `consulta-documentacao`/`consulta-kcs` só se o texto citar repositório. Fora disso retorna null. NÃO roda para `criador-tarefas`.
  - Regras de decisão (texto normalizado):
    1. Se há `REPO_NAO_ENCONTRADO:` no texto -> retorna null (já é tratado como hoje; não duplica).
    2. Sinal forte = linha `LACUNA_CODIGO:` válida -> lacuna (origem `marca`), exceto `faltou` vazio ou "nenhuma".
    3. Senão, sinal por padrão: precisa de (a) UMA frase de lacuna e (b) termo de código na MESMA frase/parágrafo (`codigo|fonte|fontes|repositorio|regra|servico|classe|metodo|implementacao|calculo`). Frases de lacuna: `nao foi possivel (localizar|encontrar|confirmar|identificar)`, `nao (localizad|encontrad|confirmad)[oa]s? (nos|nas|no|na) (fontes|codigo|repositorio)`, `nao (esta|estao|existe|existem|vive|vivem) (nesse|neste|no|nos|em) (esse |este )?(repositorio|workspace)`, `fora d[oa] (workspace|escopo mapeado|escopo dos repos|catalogo)`, `servico (ausente|nao clonado)`, `(regra|logica|calculo|implementacao).{0,80}nao (foi |esta )?(localizad|encontrad|confirmad)`.
    4. Seção "Lacunas e pontos não confirmados" (cabeçalho `lacunas`): conta se tiver ≥1 item cujo texto tenha termo de código; ignora seção cujos itens são só "Nenhuma/N/A/-" ou só sobre documentação/KCS (itens com `documentacao|kcs|suporte|web_fetch|portal` e SEM termo de código não contam; no exemplo Moods o item "Documentação oficial e KCS não foram consultados" é ignorado, mas "Regra de elegibilidade ... não confirmada" conta).
    5. Resposta totalmente confirmada (sem frase/seção de lacuna) -> null. Frase "não foi possível confirmar ... na documentação" sem termo de código -> null.
  - Extração: `analisado` = repos de "Repositório(s) analisado(s): **x**" / `analisado:` da marca (tokens `snr-[a-z0-9-]+`, até 5); `candidatos citados` = todos os `snr-[a-z0-9-]+` do texto menos os analisados, até 8; para cada um `catalogo.existeNoGithub(n)` (usa `variacoesNome` + `nomesGithub`) -> nome real; descarta o que não existe no catálogo; `candidatosFaltando` = os que existem no GitHub e `!prontoNaVm` (não clonado ou sem índice). Candidato da marca (`candidato: x`) entra também. `trecho` = primeira frase de lacuna (ou `faltou` da marca), 1 linha, máx 220 chars, sem quebras, credenciais mascaradas (reusar `mascararCredenciais` de `domain/tarefa.ts`) e sem caminho local (`C:\Users...` removido).
  - Tipo `Lacuna`: `{ origem:'marca'|'padrao'; trecho:string; analisado:string[]; candidatos:string[]; candidatosFaltando:string[] }`.
  - Arquivos: `API\services\lacuna-codigo.ts`.
  - Verify: `npm run build`.

- [ ] B2. Ligação no adaptador `API\adapters\kiro-cli-adapter.ts` + persistência (depende de B1)
  - Em `indexacao.ts` exportar um helper fino `catalogoParaLacunas()` que devolve `{ existeNoGithub, prontoNaVm }` usando `nomesGithub()`, `variacoesNome()`, `descobrirRepos()` e `indiceExistente()` (já existem; só exportar/embrulhar). Sem import circular novo: o adaptador já importa `priorizarRepoPorCaminho` de `../indexacao.js`.
  - Novo método `private registrarLacunaCodigo(caseId, texto, agenteId, agenteKiro)` no adaptador, TUDO dentro de `try { ... } catch { /* nunca afeta a resposta */ }`: chama `detectarLacunaCodigo`; se houver lacuna: `log({ caso, status:'lacuna_codigo', agente, origem, analisado: join(','), candidatos: join(','), faltando: join(','), trecho })` e `appendFileSync` em `logs\lacunas.jsonl` (via função `gravarLacuna` em `lacuna-codigo.ts` ou em `indexacao.ts`, usando `CAMINHOS_LOG.dirLogs`) com `{ tipo:'lacuna_codigo', id: caseId, ts, ... }`.
  - `executarAgente()`: depois de `registrarReposNaoEncontrados(req.caseId, texto)` chamar `registrarLacunaCodigo(...)` (texto ainda com a linha) e só então `const textoExibido = removerLinhaLacuna(texto)`; devolver `textoExibido` em `{ texto, sessionId }` e usá-lo em `chars` do log `concluido` e na checagem `if (!textoExibido) throw`. Aplicar a remoção só se `agenteKiro !== 'criador-tarefas'` (o Criador depende de JSON; a linha não é pedida a ele).
  - `executarCuradoria()`: chamar apenas `registrarLacunaCodigo` (sem remover linha; o prompt da curadoria não pede a linha — B3). Detecção por padrão funciona no campo de texto do parecer.
  - Os eventos `lacuna_codigo`/`lacuna_tratada` NÃO são status finais do caso: conferir em `API\monitor.ts` que o cálculo de `statusAtual` ignora status desconhecidos (se não ignorar, listar os dois como "informativos").
  - Arquivos: `API\adapters\kiro-cli-adapter.ts`, `API\indexacao.ts` (export do helper), `API\services\lacuna-codigo.ts` (gravar), possivelmente `API\monitor.ts`.
  - Verify: `npm run build`; B7 cobre o comportamento.

- [ ] B3. Prompt `API\services\guardrails.ts` (+3 linhas, só no bloco `f.codigo`, após a linha "Dizer 'falta o repo X' e melhor que uma regra confiante e errada.")
  - Texto (enxuto, adaptar à pontuação do arquivo):
    `'  LACUNA: se a regra/servico buscado NAO foi achado no repo-base, escreva "REPO_NAO_ENCONTRADO: <nome>" (se souber o repo candidato) e'`
    `'  TERMINE a resposta com UMA linha: "LACUNA_CODIGO: <o que faltou> | analisado: <repo(s)> | candidato: <repo ou desconhecido>".'`
    `'  Tudo confirmado no codigo: NAO escreva essa linha.'`
  - Garantir que NÃO entra no prompt da curadoria (JSON): conferir quem chama `instrucoesFontes` (`prompt-curadoria.ts`); se a curadoria usar o mesmo bloco, adicionar parâmetro `lacuna = true` só para agentes markdown. Se a verificação mostrar que a curadoria usa o bloco, a linha vai atrás do parâmetro.
  - Documentar no comentário: "Hub remove a linha técnica antes de exibir (adaptador)".
  - Arquivos: `API\services\guardrails.ts` (e `prompt-curadoria.ts` só se precisar do parâmetro).
  - Verify: `npm run build`; conferir com script temporário que o prompt montado para `consulta-codigo` contém `LACUNA_CODIGO` e o da curadoria não.

- [ ] B4. Backend de pedidos/lacunas `API\indexacao.ts` (depende de B2)
  - `listarLacunas(noDisco)`: lê `logs\lacunas.jsonl` (cache por mtime), agrupa por `id` (caso), aplica o `lacuna_tratada` mais recente e a regra de auto-resolução (decisão 6) com `descobrirRepos()` + `indiceExistente()` já em memória; devolve só as PENDENTES.
  - Formato de item: `{ id, caso, quando, agente, origem, analisado[], candidatos[], candidatosFaltando[], trecho, situacao: 'regra_nao_localizada'|'aguardando_repo_candidato', situacaoTexto }` (`situacaoTexto` em português: "O agente achou o repositório-base mas não a regra" / "Aguardando clonar e indexar: <repos>"). Ordenar por `quando` desc, no máx. 100.
  - `GET /api/indice/pedidos` passa a devolver `{ pedidos, lacunas }` (campo `pedidos` inalterado = compatibilidade).
  - `GET /api/indice/status`: `alertas.lacunasCodigo = listarLacunas(...).length`.
  - Novo `POST /api/indice/lacunas/:id/tratar` (header `x-admin-secret`, `segredoConfere`): valida `id` com `/^[A-Za-z0-9_-]{1,64}$/` e existência em `lacunas.jsonl`; grava `{ tipo:'lacuna_tratada', id, ts, motivo(≤200, opcional) }` em `lacunas.jsonl` E `log({ caso:id, status:'lacuna_tratada', motivo })` (auditável no Monitor); idempotente; resposta `{ ok:true }`. Nunca apaga nada.
  - Arquivos: `API\indexacao.ts`.
  - Verify: `npm run build`; B7 (teste de listagem com arquivo `lacunas.jsonl` fake em `LOG_DIR` temporário).

- [ ] B5. Front: serviço e tela `WEB\core\hub-api.service.ts`, `WEB\pages\indice\indice.ts`, `WEB\app.ts`, `WEB\pages\monitor\monitor.ts`
  - `hub-api.service.ts`: `indicePedidos` retorna `{ pedidos:any[]; lacunas?:any[] }`; novo `indiceLacunaTratar(segredo, id, motivo?)` (POST `/indice/lacunas/:id/tratar`).
  - `indice.ts`: signal `lacunas`; `carregarPedidos()` preenche os dois; card "Pedidos dos agentes PENDENTES" passa a contar `pedidos().length + lacunas().length` e o texto "(repositórios faltando) + (lacunas de código)". Nova seção "Lacunas de código pendentes" (abaixo da tabela de pedidos): para cada item, linha "O agente achou o repositório-base (<analisado>) mas não a regra: <trecho>", candidatos (os que faltam na VM em destaque), situação, data/agente, ID do caso (mono) com botões "Copiar ID" (`copiarTexto` de `core/markdown.ts`, nunca `navigator.clipboard`), "Ver no Monitor" e "Marcar como tratada" (confirma e chama `indiceLacunaTratar`, depois recarrega).
  - "Ver no Monitor": novo `@Output() abrirCaso = new EventEmitter<string>()` em `indice.ts`; no `admin-usuarios` (onde o Indice e o Monitor são abas, ler `admin-usuarios.ts/.html`) ligar `(abrirCaso)` para `aba.set('monitor')` e passar o id a um novo `@Input() casoInicial` do `Monitor`, que seleciona o caso depois do `recarregar()`. Se a ligação se mostrar invasiva, fallback: só "Copiar ID" com dica "cole na busca do Monitor" (declarar no relatório).
  - `app.ts`: `alertaRepos.set(Number(alertas.atualizadosNoGitHub||0) + Number(alertas.lacunasCodigo||0))`; ajustar o título/aria do selo em `app.html` para "repositórios com atualização no GitHub + lacunas de código".
  - `monitor.ts`: adicionar `lacuna_codigo: 'Lacuna de código'` e `lacuna_tratada: 'Lacuna tratada'` no mapa de rótulos (~linha 377) e frases em português no mapa de resumo (~linha 407): "O agente achou o repositório-base mas não a regra: <trecho>" / "Lacuna marcada como tratada no console".
  - Estilos: reusar classes existentes de `indice.ts` (`tab`, `sit`, `det`, `mono`, `card alerta`); sem cor fixa fora das variáveis de tema (seção 19/30 do steering); botões acessíveis (texto, foco).
  - Arquivos: `WEB\core\hub-api.service.ts`, `WEB\pages\indice\indice.ts`, `WEB\app.ts` (+ `app.html`), `WEB\pages\monitor\monitor.ts`, `WEB\pages\admin-usuarios\admin-usuarios.{ts,html}` (só se o deep-link for feito).
  - Verify: `ng build` em `HUB\app\web` sem erros.

- [ ] B6. (Item 5 do pedido) Retroativo: NÃO implementar; documentar
  - Motivo verificado: nenhum log guarda o texto da resposta (só `chars`). Registrar no steering que lacunas só são detectadas a partir do deploy; caso Moods exemplo só será pego em novas execuções.

- [ ] B7. Teste SEM IA da detecção e do ciclo (script temporário, apagar depois)
  - Script `node` em `HUB\app\api\tmp\teste-lacuna.mjs` (usa `dist\services\lacuna-codigo.js`; catálogo fake injetado: GitHub = {snr-hcm-moods-batch-backend, snr-hcm-moods-action-plan-backend, snr-hcm-moods-sender-backend, snr-hcm-moods-dpsi-config}, VM pronta = {snr-hcm-moods-batch-backend}).
    1. Trecho do caso Moods (frases "Não foi possível localizar nos fontes consultados uma regra explícita...", "a regra de elegibilidade e o cálculo ... não estão nesse repositório", "Repositório analisado: **snr-hcm-moods-batch-backend**", seção "Lacunas e pontos não confirmados" com "Regra de elegibilidade ... não confirmada" e "fora do escopo mapeado", e o item de documentação/KCS) -> deve detectar (origem `padrao`), `analisado=['snr-hcm-moods-batch-backend']`, `candidatos` contendo action-plan/sender/dpsi-config, `candidatosFaltando` os 3.
    2. Resposta totalmente confirmada (código citado com arquivo:linha, sem frases/seção de lacuna; e uma com "Lacunas: Nenhuma") -> `null`. Mais um caso: "não foi possível confirmar na documentação oficial" sem termo de código -> `null`.
    3. Resposta com `REPO_NAO_ENCONTRADO: snr-recruitment-backend` -> `null` (tratada como hoje, sem duplicar).
    4. Resposta com linha `LACUNA_CODIGO: regra de elegibilidade | analisado: snr-hcm-moods-batch-backend | candidato: desconhecido` -> `origem='marca'`; `removerLinhaLacuna` remove só a linha e é idempotente; sem a linha, o texto fica idêntico.
    5. Ciclo de listagem: com `LOG_DIR` temporário, gravar `lacuna_codigo`, listar (aparece), gravar `lacuna_tratada` (some), e caso de auto-resolução (candidato faltante passa a "pronto").
    6. Resiliência: chamar `registrarLacunaCodigo` com `texto` indefinido/objeto estranho não lança exceção.
  - Também rodar um teste de rota leve se viável (`GET /indice/pedidos` com segredo) apenas com o Hub local de teste; NÃO chamar IA. Se não houver como subir a API isolada, declarar como não verificado.
  - Apagar `HUB\app\api\tmp\teste-lacuna.mjs`, `teste-servico.mjs` e qualquer `LOG_DIR` temporário ao final e informar a remoção.
  - Verify: o script imprime todas as asserções OK; `npm run build` (api) e `ng build` (web) verdes.

## Documentação (final)

- [ ] D1. Atualizar `C:\Users\Evan.Marques\Desktop\Workspace\.kiro\steering\hub-kiro-cli-e-logs.md`: seção 35 (remover a PENDÊNCIA do template de Serviço e descrever a estrutura própria, campos novos e pontuação) e nova seção 36 (lacuna de código: padrões, evento `lacuna_codigo`/`lacuna_tratada`, `logs\lacunas.jsonl`, linha `LACUNA_CODIGO:` removida da exibição, auto-resolução, selo do cabeçalho, retroativo não suportado). Atualizar `HUB\Agentes\Criador Tarefas\` se citar "Serviço usa Incidente/Erro".
  - Verify: releitura do arquivo; sem acentos quebrados.

## Ordem de execução e dependências

1. A1 -> A2 -> A3 (backend do Serviço; build a cada passo). 2. A4 -> A5 (front do Serviço). 3. A6 (teste sem IA do Serviço).
4. B1 -> B2 -> B3 -> B4 (backend da lacuna). 5. B5 (front). 6. B7 (teste sem IA, e limpeza dos temporários). 7. D1.
A e B são independentes entre si (podem alternar), mas ambos tocam `routes.ts`/`models.ts`/`indice.ts` em pontos diferentes: fazer um por vez, sempre com build verde ao fim de cada item. Deploy (build final + `parar` fila + `Restart-Service HubAPI` + `/api/health`) só quando o Evan pedir.

## Riscos e pontos a confirmar durante a execução

- Falso positivo: o fallback por padrão exige frase + termo de código e ignora seções só de documentação/KCS; o teste B7 cobre os 3 casos. Ajustar regex só com evidência do teste.
- A linha `LACUNA_CODIGO:` depende do modelo obedecer; por isso o fallback por padrão é necessário (o caso Moods não teria linha).
- Curadoria devolve JSON: não pedir nem remover a linha lá (B2/B3).
- "Ver no Monitor" depende de ler `admin-usuarios`; há fallback (copiar ID).
- Sem teste automatizado de UI no projeto: telas só compilam (`ng build`); validação visual fica com o Evan.
