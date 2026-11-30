# Revisão: campos obrigatórios (Consulta de Código, Investigador de Logs, Criador de Tarefas)

Implementa os três pedidos do Evan com validação dupla. O front mostra o aviso de topo (`role="alert"`), "Campo obrigatório." sob cada campo e borda vermelha. O back devolve 400 em português com `{erro, faltando}` antes de OCR, vaga e IA. A revisão foi por leitura dos arquivos, porque a pasta não é um repositório git (`git diff` indisponível). Os arquivos alterados desde 15/11 são exatamente os listados em `verification.md`. O `.env` tem data de 11/11 e não foi tocado. A evidência de build (`tsc --noEmit` e `ng build` com exit 0) está registrada em `verification.md` e não foi reexecutada.

Watch for: (1) o back novo ainda não está ativo, pois falta build e `Restart-Service HubAPI` (confirmado em verification.md); (2) `plan.md` está desatualizado e contradiz a implementação; (3) Prints (≥1) e Primitiva no Legado são decisões a confirmar com o Evan.

**Verdict**: APPROVED

## High-level view

Consulta de Rotina de Produto: Código-fonte fica marcado e travado, com "* obrigatório" no rótulo. O back responde 400 se `consultarCodigo` não vier, na 1ª mensagem do chat e no `/analisar`. Isso segue a mensagem literal do Evan. Contrapartida: o card deixa de permitir consulta só de Documentação ou só de KCS.

Investigador de Logs, etapa 1: Kibana, Período (atalho, ou início e fim ambos) e Primitiva bloqueiam o envio no front e no back. Mensagem do log e Usuário têm legenda "Recomendado (opcional)" e não bloqueiam. A etapa 2, "Sim, analisar" e "Tentar de novo" ficam fora da validação, no front por `!iniciada()` e no back por `!continuacao`.

Criador de Tarefas Incidente/Erro: 11 entradas obrigatórias, todas exceto o .har, validadas em `faltandoEntradaIncidente` no back e em `faltando` no front. O 400 "Anexe o ticket..." continua vindo primeiro quando não há nenhuma entrada, o que preserva o teste-fila. Serviço e Documentação não passam pela validação nova (`usaTemplateIncidente`).

<details>
<summary>Issues (4)</summary>

1. **plan.md desatualizado (confirmed)**: `plan.md` registra Consulta de Código "cancelada pelo Evan", Criador sem bloqueio e campo Prints removido. A implementação faz o contrário nos três pontos, o que casa com a mensagem verbatim. Atualizar `plan.md` ou registrar a decisão final para não induzir o próximo agente ao erro.
2. **Back não exercitado (confirmed)**: os 400 só foram conferidos por leitura, sem teste de API. Após o restart autorizado pelo Evan, rodar `teste-fila` e os POSTs sem `fonte`/`periodo`/`primitiva`.
3. **Consulta só Documentação/KCS deixa de existir (confirmed)**: confirmar com o Evan se "agente código fonte" era essa fonte, como em verification.md, e não outro campo.
4. **Cores fixas no tarefa.scss (possible)**: há `rgba(...)` e `#0a7a3f`/`#b03030` nas linhas 70-325. Sem git não dá para provar que são anteriores. O bloco novo (linhas 19-45) usa só variáveis de tema, e o steering já lista essas cores como pendência antiga.

</details>

<details>
<summary>Details</summary>

### Código-fonte obrigatório na Consulta de Produto

O back em `routes.ts` (`/agente/:id/analisar` ~l.385 e `/conversa/:id/mensagem` ~l.547) devolve 400 "Código-fonte (fonte obrigatória)" via `montarErroObrigatorios`. Na conversa a regra vale só na 1ª mensagem (`!continuacao`). No front, `chat.ts` e `agente.ts` iniciam com `codigo: true` e travam o checkbox (`alternarFonte` e `fonteFixa` ignoram o desmarcar). O rótulo mostra "* obrigatório". Como o campo é travado, o aviso de bloqueio do front nunca dispara. O 400 do back cobre chamadas diretas (confidence: confirmed).

### Investigador: etapa 1 versus continuação

`faltandoLogs` retorna vazio quando `iniciada()`. `enviar()` só bloqueia em `ehLogs() && !iniciada()`. `tentarDeNovo()` reenvia com os sinais `logKibana`, `logPeriodo` e `logPrimitiva` ainda preenchidos, então passa na validação. No back, a checagem em `routes.ts` ~l.565 usa `fonte ∈ {opensearch, elastic}` (valores batem com o `<option>` do HTML), `periodo` e `primitiva` não vazios. `periodoLog()` devolve '' quando o modo "intervalo" não tem início e fim, então o back também barra período incompleto. Início/fim invertidos só são barrados no front, o que é aceitável. As legendas de Mensagem e Usuário estão visíveis acima dos campos, mais um parágrafo "Obrigatórios: ..." no topo (confidence: confirmed).

### Criador: lista espelhada entre front e back

As 11 chaves de `CAMPOS_OBRIGATORIOS_ENTRADA_INCIDENTE` coincidem com as de `faltando` em `tarefa.ts`. O ambiente aceita Produção/Homologação (back normaliza acento). O `.har` fica fora da lista e é rotulado "(opcional)". Há mensagem "Campo obrigatório." junto a cada campo em `tarefa.html`. A validação do back fica depois da checagem "Anexe o ticket..." e antes de `extrairTextoBruto`, da vaga e da IA. Ficou como no plano: a lista é duplicada nos dois lados, sem fonte única, e um desvio futuro entre as duas listas é o risco (possible).

</details>

## File map

<details>
<summary>Arquivos alterados</summary>

- `app/api/src/domain/obrigatorios.ts` (novo): frase padrão e `montarErroObrigatorios`.
- `app/api/src/domain/tarefa.ts`: lista e função de obrigatórios do Incidente/Erro.
- `app/api/src/routes.ts`: 400 na Consulta, Investigador etapa 1 e `/tarefa/gerar`.
- `app/web/src/app/core/obrigatorios.ts` (novo): mesma frase do back.
- `app/web/src/app/pages/chat/{chat.ts,chat.html,chat.scss}`: validação do Investigador, legendas, estilos de alerta.
- `app/web/src/app/pages/tarefa/{tarefa.ts,tarefa.html,tarefa.scss}`: validação do Incidente/Erro, mensagens por campo.
- `app/web/src/app/pages/agente/agente.ts`: Código-fonte travado na Consulta.

</details>
