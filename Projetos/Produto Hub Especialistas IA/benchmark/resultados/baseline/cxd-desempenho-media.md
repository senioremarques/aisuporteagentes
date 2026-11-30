# cxd-desempenho-media (codigo-x-documentacao)

Gabarito: Aderente no essencial; a doc preve consenso como unico foco e o arredondamento pela escala. Lacuna: doc diz que o valor convertido 'nao e mostrado em tela', mas a Media da avaliacao exibe o convertido; e o conceito usa a media real quando isRealResult=true.

Nota: 71% | 119s | creditos 3.434

---

## Resumo (veredito: aderente)

O comportamento do código está aderente à documentação oficial. Os dois valores exibidos (94,9% como "Média/nota final" e 86,14 como `realResult`/"média real") correspondem a dois cálculos distintos e documentados: a **média real** (média aritmética dos percentuais, sem converter para a escala) e o **resultado convertido para o nível de proficiência** (média arredondada à faixa da escala). O código produz os dois em paralelo no `ResultEmployeeCompetenciesAppraisal` (`realResult` e `level`), exatamente como a documentação descreve para os parâmetros "Visualizar média real" e "Visualizar resultado com nível de proficiência". A diferença entre 94,9% e 86,14 é esperada: são métricas diferentes, não um erro de cálculo.

Todas as evidências são de PLATAFORMA X - hcm-backend (serviço hcm/management-panel, Wildfly). O produto legado XT está fora do escopo e não foi consultado.

## De-para

| Comportamento | Código (hcm-backend) | Documentação | Situação |
|---|---|---|---|
| Dois valores por foco: "média real" (`realResult`) e "nível/percentual da escala" (`level`) | `ResultEmployeeCompetenciesAppraisal` tem `realResult` e `level` separados | "o sistema grava valor em percentual equivalente... média real" + "Média do foco convertida para a escala" | Aderente |
| Foco Consenso considera só a média do próprio consenso | `arithmeticLevelRealSult`/`arithmeticLevel` operam sobre as competências do foco de consenso | "Avaliações que têm o foco Consenso consideram somente a média desse foco" | Aderente |
| "Visualizar média real" habilitado → tela mostra o percentual real (86,14) | `recalculateConsensus`: `appraisalRealResult = realResult.setScale(2, RoundingMode.DOWN)` | "a ficha mostra a nota escolhida pelo avaliador e o percentual da média real" | Aderente |
| "Visualizar resultado com nível de proficiência" habilitado → arredonda à escala (94,9%) | `recalculateAppraisalResult`: quando `roundResult != false`, `percentageOfAchievement = level.getPercentageOfValueOfScore()` | "quando habilitado, arredonda o valor da média real para coincidir com o valor cadastrado na escala" | Aderente |
| Média real = média aritmética dos percentuais | `calculateConsensusRealResultLevel`: `sum.divide(totalCompetenciesWithResult)` | "média aritmética dos focos" | Aderente |
| Internamente 4 casas; tela 2 casas | cálculo `setScale(4,...)`; exibição `setScale(2, RoundingMode.DOWN)` | "nas telas... duas casas decimais, mas internamente... quatro casas" | Aderente |

Trechos decisivos:

[AppraisalCalculator... recalculateAppraisalResult (EmployeeCompetenciesAppraisalServiceStateless.java, linha ~348)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisal/EmployeeCompetenciesAppraisalServiceStateless.java:348)

```java
if (Boolean.FALSE.equals(entity.getCycle().getRoundResult()) && result.getRealResult() != null) {
    entity.setPercentageOfAchievement(result.getRealResult());        // média real (86,14)
} else {
    entity.setPercentageOfAchievement(result.getLevel().getPercentageOfValueOfScore()); // escala (94,9%)
}
```

[EmployeeCompetenciesAppraisalByFocusService.recalculateConsensus (linha ~1575)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1575)

```java
dto.appraisalRealResult = resultEmployeeCompetenciesAppraisal != null && resultEmployeeCompetenciesAppraisal.getRealResult() != null
    ? BigDecimalDTO.create(resultEmployeeCompetenciesAppraisal.getRealResult().setScale(2, RoundingMode.DOWN))
    : BigDecimalDTO.create(BigDecimal.ZERO);
```

## Divergências

Nenhuma divergência comportamental identificada. Uma observação de precisão: a documentação diz que a conversão para a escala "arredonda" a média real; no código a média real usa `RoundingMode.DOWN` (truncamento, não arredondamento aritmético) tanto em `calculateConsensusRealResultLevel` quanto na exibição (`setScale(2, DOWN)`). Isso é coerente com a nota da própria documentação sobre diferença entre tela e cálculo manual, mas o verbo "arredonda" pode induzir expectativa de arredondamento HALF_* onde há truncamento.

## Comportamentos sem documentação

- O detalhe técnico de que a média real por consenso é truncada (`RoundingMode.DOWN`) e não arredondada não está explícito na página.
- O cálculo quando há **pesos por tipo de competência** combinado com média real (`valuesFromCompetencyTypeRealResult`/`weightLevel`) existe no código, mas a seção de pesos da documentação não detalha a interação com a média real.
- A regra de que competências marcadas como `N/A`, técnicas (`notTechnical`) ou quiz (`notQuiz`) são excluídas da média não está descrita na página de formas de cálculo.

## Sugestão de atualização da documentação (para validação humana)

1. Trocar/qualificar o termo "arredonda" por "ajusta para a faixa da escala (truncando em 4 casas)", alinhando ao `RoundingMode.DOWN` do código, para explicar diferenças como 94,9% × 86,14 sem gerar dúvida de "erro de cálculo".
2. Acrescentar, na nota sobre casas decimais, que o truncamento (e não arredondamento) é o motivo técnico das pequenas diferenças.
3. Documentar, mesmo que brevemente, que competências `N/A`, técnicas e de quiz não entram na média do foco.
4. Na seção de pesos, incluir uma linha sobre o comportamento quando "Visualizar média real" está habilitado junto de pesos por tipo de competência.

Observação de escopo: toda a lógica confirmada vive no hcm-backend (serviço hcm/management-panel) — é a regra de produção da tela. O produto legado XT ficou fora do escopo conforme `escopo-produtos.md` e não foi consultado.
