# cod-desempenho-media (consulta-codigo)

Gabarito: hcm-backend calcula. Com 'nivel de proficiencia' (roundResult=true) o percentageOfAchievement do foco Consenso e o percentual do nivel da escala (94,903) e o realResult e a media real (86,1423). A Media da avaliacao usa so o consenso concluido.

Nota: 100% | 189s | creditos 9.4098

---

## Resposta direta

Os dois valores saem do backend de produção da tela (PLATAFORMA X – hcm-backend, serviço hcm/management-panel, Wildfly) e representam coisas diferentes:

- realResult 86,1423 = média real (média aritmética bruta dos percentuais das competências avaliadas no foco Consenso). É o que aparece quando a opção “Visualizar média real” está ligada (exibida como 86,14).
- percentageOfAchievement 94,903 ≈ “Média da avaliação 94,9%” = percentual de atingimento derivado do nível de proficiência em que a média real se enquadrou. Com “Visualizar resultado com nível de proficiência” ligado, o resultado é “encaixado” na faixa do conceito atingido e passa a usar o percentual representativo desse conceito, não a média crua.

Ou seja, 86,1423 é a nota crua; 94,903 é essa nota reclassificada pela escala de proficiência do ciclo. Elas divergem exatamente porque uma é o valor contínuo e a outra é o valor da faixa/conceito.

## Como o código faz

O cálculo do Consenso está em `getCompetencyProficiencyLevel` → `arithmeticLevelRealSult`/`calculateConsensusRealResultLevel`. A média real é a soma dos `percentageOfValueOfScore` (ou `realResultCompetency`) das competências dividida pela quantidade, truncada em 4 casas (RoundingMode.DOWN) — por isso 86,1423:

[...ByFocusService.java (linha ~1618)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1618)

```java
public static ResultEmployeeCompetenciesAppraisal calculateConsensusRealResultLevel(int totalCompetenciesWithResult, BigDecimal sum, List<CompetencySkillProficiencyLevel> cycleLevels) {
    ...
    sum = sum.divide(new BigDecimal(totalCompetenciesWithResult), MathContext.DECIMAL64).setScale(4, RoundingMode.DOWN);
    // procura o nível cuja faixa [initial,final]PercentageOfScoreRange contém sum
    ResultEmployeeCompetenciesAppraisal result = new ResultEmployeeCompetenciesAppraisal();
    result.setRealResult(sum);            // 86,1423
    result.setLevel(foundLevel);          // conceito atingido
    return result;
}
```

Esse `realResult` vai cru para a tela no campo exibido como “média real” (truncado em 2 casas → 86,14):

[...ByFocusMapper.java (linha ~310)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusMapper.java:310)

```java
dto.appraisalRealResult = focus.getRealResult() != null
    ? BigDecimalDTO.create(focus.getRealResult().setScale(2, RoundingMode.DOWN))
    : BigDecimalDTO.create(BigDecimal.ZERO);
```

Já o `percentageOfAchievement` é um campo próprio da entidade (coluna PERCENTAGEOFACHIEVEMENT), separado de `realResult` (REALRESULT) e de `result` (RESULT):

[...EmployeeCompetenciesAppraisalByFocus.java (linha 127)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/model/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocus.java:127)

```java
@Column(name = "REALRESULT")                 private BigDecimal realResult;              // 86,1423
@Column(name = "PERCENTAGEOFACHIEVEMENT")    private BigDecimal percentageOfAchievement; // 94,903
@Column(name = "PROFICIENCYLEVEL")           private String proficiencyLevelId;          // conceito
```

A classificação do nível usa a faixa de pontuação; o percentual de cada conceito é calculado por interpolação linear dentro da faixa (`getPercentageOfValueOfScore`), e é esse percentual do conceito (não a média crua) que alimenta o atingimento 94,903. Com as duas opções ligadas, a tela mostra a média crua (86,14) e, como “Média da avaliação”, o atingimento pelo conceito (94,9%).

Regra de arredondamento do resultado do ciclo (flag `getRoundResult`): quando `roundResult=false` usa-se a via `...RealSult` (média crua); caso contrário, a via que reclassifica pelo conceito — governando a diferença entre os dois números.

## Lacunas e pontos não confirmados

- Não confirmei no código a linha exata que grava `percentageOfAchievement = percentual do conceito atingido` no `byFocus` durante a conclusão (o método de persistência fica em trecho não lido do arquivo de ~236 KB). O vínculo “94,903 = percentual representativo do conceito” é inferido dos campos e do fluxo lidos, não da linha de atribuição.
- Os nomes exatos das labels/flags de UI (“Visualizar média real” / “…nível de proficiência”) foram confirmados só na tradução (pista do Hub), não na leitura do frontend.
- Valores numéricos (86,1423 / 94,903 / 94,9%) vieram do enunciado; não executei o cálculo com os dados reais do tenant.

## Próximo passo sugerido

Se quiser fechar 100%, posso abrir o método de conclusão/gravação no `EmployeeCompetenciesAppraisalByFocusService.java` para citar a linha exata do `setPercentageOfAchievement`/`setProficiencyLevel` e confirmar a fórmula que transforma 86,1423 em 94,903 (percentual do conceito via `getPercentageOfValueOfScore`/`consideredPercentage`).
