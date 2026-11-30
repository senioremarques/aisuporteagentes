# Indicadores do Hub de Especialistas IA

Dicionário dos indicadores do produto. Define **o que** cada métrica significa e
**como** é calculada. Os dados vêm dos logs de execução (`app/api/logs/casos/*.jsonl`),
não de planilhas manuais — o endpoint `GET /api/metricas` faz a agregação.

> Princípio: medir **valor**, não só volume. Volume e velocidade o sistema mede
> sozinho; **qualidade** depende do feedback humano (ver seção Qualidade).

---

## Fonte dos dados

Cada análise gera eventos no arquivo `logs/casos/<caseId>.jsonl`. Os campos usados:

| Campo | Origem | Exemplo |
|-------|--------|---------|
| `caso` | id da chamada | `994ee828` |
| `status` | etapa | `requisicao`, `concluido`, `feedback` |
| `ts` / `data` / `hora` | carimbo de tempo | `2026-09-24` `18:00:46` |
| `tempo` | duração da análise | `29.6s` |
| `classificacao` | qualificação do parecer | `Contexto Insuficiente/Incorreto` |
| `confianca` | confiança do parecer | `alto` |
| `creditos` | consumo Kiro | `0.2762` |
| `promptChars` | tamanho do prompt enviado | `2764` |
| `util` | feedback do curador (evento `feedback`) | `true` / `false` |

---

## 1. Uso

- **Total de análises**: nº de casos com evento `concluido`.
- **Análises por dia**: contagem de `concluido` agrupada por `data`.

## 2. Classificações (distribuição)

Contagem de casos por `classificacao` do evento `concluido`. Qualificações oficiais:
- Artigo Inexistente
- Artigo Incompleto/Inadequado
- Documentação Inexistente
- Documentação Incompleta/Inadequada
- Contexto Insuficiente/Incorreto
- Falha Cognitiva da IA
- Falha Técnica do APP
- Feedback alterado para Positivo
- Não determinado

Serve para responder: *quais causas de feedback negativo aparecem mais?*

## 3. Necessidade de KCS

Distribuição de `necessidadeKcs` (quando disponível no parecer):
- `nenhuma`, `revisar_existente`, `criar_novo`, `nao_determinado`.

- **KCS evitados**: casos com `necessidadeKcs = nenhuma` ou `revisar_existente`
  (o conhecimento já existe; não se cria artigo à toa).
- **KCS necessários**: casos com `criar_novo`.

Serve para responder: *o agente está evitando criar KCS desnecessário?*

## 4. Efetividade

- **% sem ação adicional**: proporção de casos cuja `proximaValidacao` indica que
  nenhuma validação extra é necessária. (Aproximação textual; refinar depois.)
- **Confiança média**: distribuição de `confianca` (alto/médio/baixo).

## 5. Consumo (custo)

- **Créditos totais**: soma de `creditos` de todos os casos.
- **Créditos médios por análise**: média de `creditos`.
- **Prompt médio (chars)**: média de `promptChars` (indicador de eficiência da
  limpeza/otimização de entrada).

## 6. Desempenho

- **Tempo médio de análise**: média de `tempo` (segundos) dos casos `concluido`.

## 7. Qualidade (requer feedback humano)

O sistema **não sabe** sozinho se o parecer estava certo. Por isso há um loop de
feedback: na tela do parecer, o curador marca **útil** ou **não útil**, gerando um
evento `feedback` com `util=true|false`.

- **% de pareceres úteis**: `util=true` / (total com feedback).
- **Cobertura de feedback**: casos com feedback / total de análises.

Enquanto a cobertura for baixa, tratar a qualidade como **preliminar**.

## 8. Economia de tempo (requer baseline — ainda não disponível)

Comparar tempo manual vs tempo com agente exige um **baseline** de quanto uma
curadoria leva manualmente. Esse dado **não existe** no sistema e precisa ser
coletado com os analistas. Até lá, este indicador fica marcado como *pendente de
baseline* e não deve ser apresentado como número fechado.

---

## Observações de leitura

- Métricas de volume/tempo/custo são **confiáveis** (medidas automaticamente).
- Métricas de **qualidade** dependem do volume de feedback coletado.
- Métricas de **economia** dependem de baseline manual (a coletar).
