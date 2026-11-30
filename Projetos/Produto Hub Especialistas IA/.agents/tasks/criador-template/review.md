# Criador de Tarefas no template novo da manutenção Senior X

O Criador de Tarefas passa a gerar a saída na estrutura do template oficial de 12/11/2026. O contrato JSON da IA foi ampliado, o domínio (`tarefa.ts`) ganhou pendências obrigatórias e não obrigatórias, e `template-tarefa.ts` foi reescrito para emitir as seções na ordem do template. A tela ganhou 3 opções, toggle Incidente x Erro, campo de contorno temporário e Tenant interno. O prompt segue em 1 chamada de IA, com +7,5% a +8,1% de tamanho (registro do coder).

Watch for: (1) a colagem real no Azure e o fluxo ponta a ponta com IA não foram exercitados (possível, não bloqueante; depende do Evan); (2) o projeto não é um repositório git, então a revisão foi feita sobre os arquivos atuais e não sobre um diff; (3) o HubAPI não foi reiniciado, então o `dist` novo ainda não está em produção.

**Verdict**: APPROVED

## High-level view

O domínio separa pendências obrigatórias (que definem o status "adequado") das demais (só "O que falta" e "(pendente)" no texto). Isso evita que o status fique inatingível. `normalizarTipo` preserva os valores antigos (`incidente_duvida` vira `incidente`) e a validação migra os nomes antigos de campos (`resultadoAtual`, `contexto`, `simulacao.conclusao`).

O template é gerado a partir de uma única lista de blocos, que alimenta o HTML e o texto simples. As seções seguem a ordem do template, os títulos saem em negrito literais e os passos em lista numerada. Os prints entram na seção indicada. O Cliente sai como `NOME /codigo/` sem CNPJ.

A tela usa 3 opções, e o toggle define o tipo efetivo enviado ao backend. Servico reaproveita a estrutura de Incidente com TODO e aviso visível. O prompt manteve as regras 12 e 13 e acrescentou só a regra 14, curta.

<details>
<summary>Issues (3)</summary>

1. **Colagem no Azure não validada** (possible, não bloqueante) — o HTML com títulos em negrito e prints inline só pode ser confirmado pelo Evan colando no Azure.
2. **Resposta real do modelo não exercitada** (possible, não bloqueante) — há migração de nomes antigos, mas nenhum teste com JSON real de IA; conferir no primeiro uso pela tela.
3. **Publicação pendente** (informativo) — falta `Restart-Service HubAPI`, que o plano condiciona ao aval do Evan, para o back novo entrar em produção.

</details>

<details>
<summary>Details</summary>

## Ordem do template e formato da saída

Em `template-tarefa.ts`, `blocos()` emite na ordem exata: Identificação, Artefatos, Impacto, Detalhamento, Ambiente do cliente, Frequência, Logs e evidências, Integração e Simulação interna. A Documentação tem bloco próprio, com ARTEFATOS, DESCRIÇÃO DO PROBLEMA e os opcionais omitidos quando vazios. Os títulos são `<p><strong>` com o texto literal `[######### ... #########]`, sem `<h*>` e sem `##`. Os passos usam `<ol>` e o texto simples usa "1. 2. 3.". O "Aberto por" fica em Identificação (Incidente/Erro/Servico) e logo abaixo do cabeçalho na Documentação. Não há emojis no código. A legenda de imagem remove "lido por OCR" e não emite "IMAGEM n". Todo conteúdo da IA passa por `esc()`, e `dataUrlSegura` restringe as imagens a PNG/JPEG em base64.

## Prints e Cliente

As imagens com seção inválida caem em `evidencias` (em `validarTarefa`). Na Documentação, qualquer seção diferente de `artefatos` vai para `resultadoObtido`. Os prints saem logo abaixo do campo da seção. O Cliente sai no formato `Tenant (Cliente: NOME /codigo/)`; o código só é acrescentado se ainda não estiver no nome, e CNPJ não aparece em nenhum campo.

## Tela, tipos e compatibilidade

`normalizarTipo` aceita incidente, erro, servico, documentacao e o antigo `incidente_duvida`; qualquer outro valor vira `undefined`, e a rota responde 400. A tela mostra 3 opções, e o toggle é um radiogroup acessível, visível só em "Incidente / Erro". O título é "Criador de tarefas - <opção>". Servico mostra o aviso "Template de Serviço em validação" e tem `TODO(template-servico)` em domínio, prompt, template e tela. Os campos contorno e Tenant interno existem no front, na rota e no `completarComInformados`.

## Prompt e custo

O prompt segue em 1 chamada de IA. As regras 12 e 13 estão preservadas, e a regra 14 é curta. A regra 10 ainda cita "IMAGEM n" apenas para a IA referenciar o número do print; a regra 12 proíbe esse texto na legenda e a validação remove o que sobrar. O timeout de 180 s não foi tocado.

## Escopo e segurança

Nas buscas feitas nos arquivos de tarefa, prompt e modelos, não há caminho local nem segredo (só os padrões de máscara de credencial, que já existiam). A pasta `app\api\tmp` ficou sem os temporários do teste. Não encontrei no código lido nenhuma alteração em Investigador, outros agentes ou indexação. Não foi possível comparar com o `.env` nem listar os arquivos alterados, porque não há git; a afirmação de que o `.env` não foi tocado vem do registro do coder (`verification.md`).

## Verificação

Segundo `verification.md`: `tsc` do api com exit 0, `ng build` com exit 0 (só o aviso de budget do `chat.scss`) e 17 verificações do script sem IA com exit 0, cobrindo ordem das seções, negrito, ausência de emoji/IMAGEM/OCR, prints nas seções, CNPJ ausente, normalizarTipo e migração de nomes antigos. Não reexecutei as suites. Não verificado: colagem no Azure, execução com IA real, aparência da tela no navegador.

</details>

<details>
<summary>Mapa de arquivos</summary>

- `app/api/src/domain/tarefa.ts`: tipos, contrato, pendências obrigatórias e não obrigatórias, rubrica
- `app/api/src/services/prompt-tarefa.ts`: contrato novo, regra 14, campos contorno e tenant interno
- `app/api/src/routes.ts`: rota `/tarefa/gerar`, `completarComInformados`, evidências anexadas
- `app/api/src/domain/agentes.ts`: descrição do agente
- `app/web/src/app/core/models.ts`: espelho dos tipos
- `app/web/src/app/pages/tarefa/{tarefa.ts,tarefa.html,tarefa.scss}`: 3 opções, toggle, novos campos
- `app/web/src/app/pages/tarefa/template-tarefa.ts`: geração HTML e texto do template

Não há git no projeto, então não há diff para referenciar.

</details>
