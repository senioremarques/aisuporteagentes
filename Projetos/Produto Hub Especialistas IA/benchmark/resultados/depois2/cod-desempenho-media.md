# cod-desempenho-media (consulta-codigo)

Gabarito: hcm-backend calcula. Com 'nivel de proficiencia' (roundResult=true) o percentageOfAchievement do foco Consenso e o percentual do nivel da escala (94,903) e o realResult e a media real (86,1423). A Media da avaliacao usa so o consenso concluido.

Nota: 83% | 87s | creditos 3.6757

---

## Resposta direta

Os dois valores vêm de dois campos distintos gravados na avaliação de competências por foco Consenso (`EmployeeCompetenciesAppraisalByFocus`), calculados no backend de produção da Plataforma X (hcm-backend, serviço `hcm/management-panel`, Wildfly):

- `realresult = 86,1423` é a média real das competências — a média aritmética dos percentuais atingidos nas competências, SEM arredondar pela escala de proficiência.
- `percentageofachievement = 94,903` é o percentual de atingimento mapeado pela escala/nível de proficiência (a “nota do conceito”), que é o valor usado quando a opção “Visualizar resultado com nível de proficiência” está ligada e “Visualizar média real” não controla este campo.
- A “Média da avaliação 94,9%” exibida na tela é o `percentageOfachievement` arredondado para exibição (94,903 → 94,9%). O `realresult` 86,1423 aparece em “média real” truncado para 86,14.

Portanto diferem porque são conceitos diferentes: um é a média crua (realResult), o outro é o resultado já convertido/mapeado para o nível de proficiência da escala (percentageOfAchievement). Não é bug: é o comportamento esperado quando o ciclo arredonda pela escala (`roundResult = true`).

## Como o código faz

O cálculo que grava os dois campos no Consenso está em `calculateCompetenciesAppraisalPercentage`. Ele calcula separadamente `result` (média dos `percentageOfAchievement` dos focos) e `resultReal` (média dos `realResult`), e decide qual vira `percentageOfAchievement` conforme as flags do ciclo:

[hcm-backend/.../EmployeeCompetenciesAppraisalService.java (linha 2127)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisal/EmployeeCompetenciesAppraisalService.java:2127)

```java
BigDecimal result = Fn.avg(Fn.map(EmployeeCompetenciesAppraisalByFocus::getPercentageOfAchievement, appraisals));
BigDecimal resultReal = Fn.avg(Fn.map(EmployeeCompetenciesAppraisalByFocus::getRealResult, appraisals));
...
if (cycle != null && Boolean.FALSE.equals(cycle.getRoundResult())) {
    appraisal.setPercentageOfAchievement(resultReal);   // sem arredondar pela escala
    appraisal.setRealResult(resultReal);
} else {
    appraisal.setPercentageOfAchievement(result);       // mapeado pela escala/nível
    appraisal.setRealResult(resultReal);                // guarda a média real para exibição
}
```

Repare que, com `roundResult = true` (padrão), `percentageOfAchievement` recebe `result` (valor derivado dos níveis de proficiência = 94,903) e `realResult` recebe `resultReal` (média crua = 86,1423). As duas opções do ciclo citadas na pergunta apenas controlam a EXIBIÇÃO: “Visualizar resultado com nível de proficiência” mostra o `percentageOfAchievement`/nível; “Visualizar média real” mostra o `realResult`.

Na camada de exibição, a “média real” é truncada (DOWN) para 2 casas — por isso 86,1423 aparece como 86,14, enquanto a “Média da avaliação” 94,903 é apresentada arredondada como 94,9%:

[hcm-backend/.../EmployeeCompetenciesAppraisalMapper.java (linha ~1012)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisal/EmployeeCompetenciesAppraisalMapper.java:1012)

```java
dto.realResultAchievement = entity.getRealResult() != null
    ? BigDecimalDTO.create(entity.getRealResult().setScale(2, RoundingMode.DOWN)) : null;
```

A onde cada valor por foco nasce: ao concluir o Consenso (`applyEmployeeCompetenciesAppraisalDetailConsensus` → `calculationsOfEmployeeCompetenciesAppraisal`), o nível de proficiência atribuído a cada competência vira `percentageOfValueOfScore` (valor “central” do nível) em `percentageOfAchievement`, enquanto `realResult` guarda a média crua das notas. A média dos focos reproduz essa separação. Rótulo da evidência: PLATAFORMA X - hcm-backend (serviço hcm/management-panel, Wildfly).

## Lacunas e pontos não confirmados

- Não li a implementação de `t.getLevelByPercentageOfAchievement(...)` nem de `CompetencySkillProficiencyLevel.getPercentageOfValueOfScore()` (classes `CompetencySkillProficiencyTable`/`...Level`), que definem exatamente como o nível converte a nota crua em 94,903. Não confirmado o algoritmo interno dessa conversão (provável média entre faixa inicial/final do nível, conforme comentário “função definida pelo Rafael Souza” em `calculateAppraisalResult`).
- Não confirmei no banco os valores do ciclo específico (`roundResult`, `isRealResultCompetencyAppraisal`); a explicação assume `roundResult = true` por ser o caso em que `percentageOfAchievement` difere de `realResult`.
- Formatação final na tela (94,903 → 94,9%) ocorre no frontend; não abri o fonte Angular para confirmar a casa decimal exibida.

## Próximo passo sugerido

Para fechar o algoritmo da conversão, o analista deve abrir `CompetencySkillProficiencyTable.getLevelByPercentageOfAchievement` e `CompetencySkillProficiencyLevel.getPercentageOfValueOfScore` em `java/hcm-services/src/main/java/com/senior/hcm/model/competencyskillproficiencytable/` e `.../competencyskillproficiencylevel/`, e confirmar no ciclo os valores de `roundResult`/`isRealResultCompetencyAppraisal`.
