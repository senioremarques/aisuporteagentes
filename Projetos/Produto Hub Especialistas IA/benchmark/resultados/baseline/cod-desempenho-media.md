# cod-desempenho-media (consulta-codigo)

Gabarito: hcm-backend calcula. Com 'nivel de proficiencia' (roundResult=true) o percentageOfAchievement do foco Consenso e o percentual do nivel da escala (94,903) e o realResult e a media real (86,1423). A Media da avaliacao usa so o consenso concluido.

Nota: 83% | 147s | creditos 4.7059

---

## Resposta direta

Os dois números vêm de campos diferentes gravados no foco **Consenso** (`EmployeeCompetenciesAppraisalByFocus`), e a tela mostra o `percentageOfAchievement`:

- **realResult = 86,1423** é a *nota real / média real* — a média das notas atribuídas às competências, sem arredondar para a escala de conceitos.
- **percentageOfAchievement = 94,903** é o *percentual de atingimento do conceito atingido na escala*: a nota real cai dentro de uma faixa da escala de proficiência e assume o percentual daquele nível (`CompetencySkillProficiencyLevel.getPercentageOfValueOfScore()`).
- A "Média da avaliação" exibida (**94,9%**) é o `percentageOfAchievement` (94,903 arredondado para 1 casa na apresentação).

Eles diferem porque o ciclo está com **"Visualizar resultado com nível de proficiência"** ligado (campo `roundResult = true`): nesse caso o percentual exibido é o do conceito da escala, não a média real. O `realResult` continua guardado separadamente para a opção "Visualizar média real".

## Como o código faz

Rótulo: **PLATAFORMA X - hcm-backend (serviço hcm/management-panel, Wildfly)**.

A entidade do foco guarda os três valores em colunas distintas — `RESULT` (nota do conceito), `REALRESULT` (nota real) e `PERCENTAGEOFACHIEVEMENT`:

[EmployeeCompetenciesAppraisalByFocus.java (linha 126)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/model/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocus.java:126)

```java
@Column(name = "RESULT")        private BigDecimal result;        // nota do conceito
@Column(name = "REALRESULT")    private BigDecimal realResult;    // nota real (média sem arredondar)
@Column(name = "PERCENTAGEOFACHIEVEMENT") private BigDecimal percentageOfAchievement;
```

O cálculo que decide qual valor vira o `percentageOfAchievement` está em `recalculateAppraisalResult`. O serviço calcula o nível (`result.getLevel()`) e a média real (`result.getRealResult()`) e então ramifica pela flag `roundResult` do ciclo:

[EmployeeCompetenciesAppraisalServiceStateless.java (linha ~318)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisal/EmployeeCompetenciesAppraisalServiceStateless.java:318)

```java
entity.setProficiencyLevel(result.getLevel());
if (Boolean.FALSE.equals(entity.getCycle().getRoundResult()) && result.getRealResult() != null) {
    entity.setPercentageOfAchievement(result.getRealResult());          // média real pura
} else {
    entity.setPercentageOfAchievement(result.getLevel().getPercentageOfValueOfScore()); // % do conceito da escala
}
entity.setResult(result.getLevel().getValueOfScore());
```

- Como no seu caso `percentageOfAchievement` (94,903) ≠ `realResult` (86,1423), o fluxo caiu no **ramo `else`**: `getRoundResult()` não é `false` (ou seja, "arredondar pela escala"/"Visualizar resultado com nível de proficiência" está ativo). Por isso o percentual é o do nível de proficiência atingido, e não a média real.
- O `realResult` (86,1423) é a média bruta das competências, preservada para quando a tela usa "Visualizar média real".

As duas flags do ciclo que controlam esse comportamento existem na entidade do ciclo: `getRoundResult()` e `getIsRealResultCompetencyAppraisal()`:

[EmployeeAppraisalCycle.java (campos roundResult / isRealResultCompetencyAppraisal)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/model/employeeappraisalcycle/EmployeeAppraisalCycle.java:1)

Resumo da diferença:

| Valor | Campo / origem | Significado | Exemplo |
|---|---|---|---|
| Média real | `realResult` (`REALRESULT`) | média das notas das competências, sem arredondar | 86,1423 |
| Percentual atingido | `percentageOfAchievement` ← `level.getPercentageOfValueOfScore()` | % do conceito/nível em que a média real se enquadra na escala | 94,903 |
| Tela "Média da avaliação" | exibe `percentageOfAchievement` | 94,903 → 94,9% | 94,9% |

## Lacunas e pontos não confirmados

- **Não confirmado (índice não cobre):** o corpo de `EmployeeCompetenciesAppraisalByFocusService.getCompetencyProficiencyLevel(...)` (arquivo de 236 KB, método não indexado) — ou seja, exatamente *como* a média 86,1423 é somada/dividida entre as competências e como o nível (94,903) é escolhido na escala. A classe de retorno `ResultEmployeeCompetenciesAppraisal` (level + realResult) foi lida e confirmada; o algoritmo interno não foi aberto por limite de orçamento.
- **Não confirmado:** o trecho exato de montagem do DTO da tela (`EmployeeCompetenciesAppraisalByFocusSummaryDTO` no mapper) que rotula o campo como "Média da avaliação". A associação tela→`percentageOfAchievement` é inferida do campo gravado; não li o binding do frontend (`hcm-frontend`).
- A linha ~318 do `recalculateAppraisalResult` foi lida integralmente e é confiável; o número de linha é aproximado (arquivo lido do início).

## Próximo passo sugerido

Se quiser fechar 100%, posso: (1) abrir `getCompetencyProficiencyLevel` e o cálculo da média no `EmployeeCompetenciesAppraisalByFocusService.java` para mostrar a fórmula exata da média real e do enquadramento na escala; e (2) abrir o `EmployeeCompetenciesAppraisalByFocusMapper.java` para confirmar que a tela ("Média da avaliação") exibe `percentageOfAchievement` e qual campo é exibido quando "Visualizar média real" está marcado.
