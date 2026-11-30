# cxd-desempenho-media (codigo-x-documentacao)

Gabarito: Aderente no essencial; a doc preve consenso como unico foco e o arredondamento pela escala. Lacuna: doc diz que o valor convertido 'nao e mostrado em tela', mas a Media da avaliacao exibe o convertido; e o conceito usa a media real quando isRealResult=true.

Nota: 100% | 144s | creditos 5.0318

---

## Resumo (veredito: aderente)

O comportamento do código de produção está aderente à documentação oficial de "Formas de cálculo — Avaliação por competências". A divergência numérica que você observou (Média 94,9% × Consenso 86,14 em realresult) é exatamente o que a documentação descreve quando os dois parâmetros estão habilitados: a documentação diz que "Visualizar resultado com nível de proficiência" **arredonda a média real para coincidir com o valor cadastrado na escala**, enquanto "Visualizar média real" mostra o **percentual da média real** (sem conversão). São dois valores distintos por definição — não é inconsistência.

Fonte do código (produção): PLATAFORMA X - hcm-backend (serviço hcm/management-panel, Wildfly).

[EmployeeCompetenciesAppraisalByFocusService.java (linha ~1310)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1310)

```java
// Calcula o resultado final da avaliação de competencia.
EmployeeAppraisalCycle cycle = appraisal.getCycle();
if (Boolean.FALSE.equals(cycle.getRoundResult()) && validate == 0) {
    appraisal.setPercentageOfAchievement(sumRealByFocus);
    appraisal.setRealResult(sumRealByFocus);
} else {
    appraisal.setPercentageOfAchievement(sum);     // sum = média aritmética do percentual convertido p/ escala -> "Média" (94,9%)
    appraisal.setRealResult(sum);
}
List<CompetencySkillProficiencyLevel> cycleLevels = Fn.maybe(cycle.getCompetencySkillProficiencyTable(), CompetencySkillProficiencyTable::getLevels);
BigDecimal valueToClassify = validate == 0 && (Boolean.TRUE.equals(cycle.getIsRealResultCompetencyAppraisal()) || Boolean.FALSE.equals(cycle.getRoundResult()))
        ? sumRealByFocus : sum;
```

O filtro que faz o Consenso ser o único foco considerado:

[EmployeeCompetenciesAppraisalByFocusService.java (linha ~1348)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1348)

```java
private Predicate<EmployeeCompetenciesAppraisalByFocus> getPredicateFinish(EmployeeCompetenciesAppraisal appraisal) {
    if (haveConsensus(appraisal)) {
        return e -> e.getFocus() == EmployeeCompetenciesAppraisalFocus.CONSENSUS && e.getSituation() == EmployeeCompetenciesAppraisalSituation.DONE;
    }
    return e -> e.getSituation() == EmployeeCompetenciesAppraisalSituation.DONE;
}
```

## De-para

| Comportamento | Código | Documentação | Situação |
|---|---|---|---|
| Com foco Consenso, só o Consenso compõe a nota final | `getPredicateFinish` filtra `focus == CONSENSUS && DONE` (linha ~1348) | "Avaliações que têm o foco Consenso consideram **somente a média desse foco** para compor a nota final" ([link](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-desempenho-carreira/calculos-da-avaliacao-por-competencias/)) | Aderente |
| Dois valores por avaliação: média do percentual convertido (Média) e média real (realResult) | `sum` (percentageOfAchievement convertido) × `sumRealByFocus`/`realResult` (linhas 1264-1313) | "Para cada nota... o sistema grava valor em percentual equivalente... chamado de **média real**"; e observação de que a média convertida à escala "é usada para o cálculo final" | Aderente |
| "Visualizar resultado com nível de proficiência" habilitado → arredonda/converte para a escala (gera 94,9%) | `valueToClassify = ... getIsRealResultCompetencyAppraisal() ? ... ; setPercentageOfAchievement(sum)` quando `roundResult==true` (linha ~1308-1313) | "quando habilitado, **arredonda o valor da média real para coincidir com o valor cadastrado na escala**" ([link](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-desempenho-carreira/calculos-da-avaliacao-por-competencias/)) | Aderente |
| "Visualizar média real" habilitado → exibe o percentual da média real (86,14) | `realResult`/`getRealResult()` por foco; `recalculateAppraisalResult` usa `result.getRealResult()` quando `roundResult==false` (ServiceStateless, linha ~335) | "quando habilitado, a ficha... mostra a nota escolhida pelo avaliador e **o percentual da média real**" | Aderente |
| Média do foco = média aritmética das competências | `sum.divide(count)` e `sumRealByFocus` com `divide(focus.size())` (linhas 1296-1301) | "o sistema faz uma **média** das notas obtidas... média aritmética dos focos" | Aderente |
| Precisão: 4 casas internas, exibição com 2 | `MathContext.DECIMAL64`, `setScale(4, HALF_EVEN)` (AppraisalCalculator/createFakeDTO) | "internamente o sistema usa **quatro casas**... telas... **duas casas decimais**" | Aderente |

## Divergências

Nenhuma divergência de contradição foi encontrada. O caso relatado (Média 94,9% diferente do realresult 86,14 do Consenso) é o resultado esperado da combinação dos dois parâmetros: o 94,9% é a média do percentual **já convertido para a escala de proficiência** (`sum` → `percentageOfAchievement`), e o 86,14 é a **média real** não convertida (`realResult`). A própria documentação ressalta que a conversão à escala tende a "puxar" o valor para o percentual final da faixa (ex.: 91,66% real vira 100,00% na escala), justificando a média final maior que a média real.

## Comportamentos sem documentação

- Variável de controle `validate` (código): quando algum `realResult` de foco é nulo, o sistema força o uso do `sum` (média da escala) em vez de `sumRealByFocus`, mesmo com `roundResult==false`. Esse fallback de consistência não é descrito na documentação.
- `getIsRealResultCompetencyAppraisal()` como gatilho de `valueToClassify` para classificar o nível: a documentação descreve o efeito ("arredonda para a escala") mas não detalha que a classificação do nível final usa `sumRealByFocus` quando média real está ativa.
- Combinação específica de "ambos os parâmetros habilitados" não tem um exemplo numérico dedicado na página (há exemplos de cada parâmetro habilitado/desabilitado isoladamente).

## Sugestão de atualização da documentação (para validação humana)

Acrescentar à página "Formas de cálculo — Avaliação por competências" um exemplo com **os dois parâmetros habilitados ao mesmo tempo** (média real + nível de proficiência), deixando explícito que, nesse cenário, o campo "Média da avaliação" exibe a média **convertida para a escala** (que pode ser maior) e o campo de média real exibe o percentual **sem conversão** — e que, portanto, é esperado que os dois números sejam diferentes (ex.: 94,9% × 86,14%). Também vale documentar o comportamento de fallback quando algum foco não possui média real (uso da média da escala).

Observação de escopo: a análise usou apenas o `hcm-backend` (serviço hcm/management-panel), que é o código de produção da tela de Gestão de Desempenho; o legado XT foi explicitamente excluído pelo escopo do produto e não foi consultado.
