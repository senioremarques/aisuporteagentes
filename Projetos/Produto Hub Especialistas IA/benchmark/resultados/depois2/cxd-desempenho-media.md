# cxd-desempenho-media (codigo-x-documentacao)

Gabarito: Aderente no essencial; a doc preve consenso como unico foco e o arredondamento pela escala. Lacuna: doc diz que o valor convertido 'nao e mostrado em tela', mas a Media da avaliacao exibe o convertido; e o conceito usa a media real quando isRealResult=true.

Nota: 100% | 80s | creditos 1.4784

---

## Resumo (veredito: parcialmente aderente)

O comportamento do código está consistente com a documentação quanto à mecânica (a tela, com os dois parâmetros ligados, exibe lado a lado dois valores diferentes: o "Resultado" arredondado/convertido pela escala e a "média real") e quanto ao foco Consenso ser o único considerado. A divergência numérica relatada (Média 94,9% × Consenso/realResult 86,14) é esperada: são grandezas distintas, calculadas por caminhos diferentes no mesmo método. A doc é **parcialmente aderente** porque documenta os dois parâmetros apenas de forma mutuamente exclusiva (um exemplo com nível habilitado, outro desabilitado) e **não descreve o cenário com os dois habilitados simultaneamente** — exatamente o caso do analista —, nem explica que a coluna "média real" na listagem usa o `realResult` do foco (sem conversão à escala), enquanto a coluna "Resultado" usa o valor arredondado para a escala.

## De-para

| Comportamento | Código | Documentação | Situação |
|---|---|---|---|
| Com foco Consenso, só o foco Consenso compõe a nota final | `getPredicateFinish` filtra `focus == CONSENSUS` quando `haveConsensus` ([linha 1356](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1356)) | "Avaliações que têm o foco Consenso consideram somente a média desse foco" ([Formas de cálculo](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-desempenho-carreira/calculos-da-avaliacao-por-competencias/)) | Aderente |
| "Resultado" (nota final exibida) = média aritmética dos `percentageOfAchievement` quando arredonda pela escala | `appraisal.setPercentageOfAchievement(sum)`, `sum = sum.divide(count,...)` ([linhas 1314-1316](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1314)) | "Nota final = média aritmética dos focos", nível habilitado converte à escala | Aderente |
| "Média real" exibida = soma dos `realResult` por foco ÷ nº de focos, 6 casas HALF_EVEN | `sumRealByFocus = ...divide(focus.size(), new MathContext(6, HALF_EVEN))` ([linha 1301](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1301)) | "média real: soma as notas e obtém a média"; "internamente usa 4 casas" | Parcial (doc fala em 4 casas; código usa precisão de 6) |
| Dois parâmetros ligados → tela mostra 2 colunas distintas (Resultado + Média real) | `list.html` th `isRealResultCompetencyAppraisal` ([linha 103](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-frontend/src/hcm-frontend/build/app/src/modules/team-management/views/my-team-competencies-appraisal/list.html:103)) | Não há seção para os dois parâmetros juntos | Lacuna |
| Classificação de nível usa a média real quando `isRealResultCompetencyAppraisal=TRUE` ou `roundResult=FALSE` | `valueToClassify = ... ? sumRealByFocus : sum` ([linha 1317](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Painel%20de%20gest%C3%A3o/hcm-backend/java/hcm-services/src/main/java/com/senior/hcm/service/employeecompetenciesappraisalbyfocus/EmployeeCompetenciesAppraisalByFocusService.java:1317)) | Não detalhado para a combinação dos parâmetros | Lacuna |

## Divergências

Não há contradição direta entre o que o código faz e o que a doc afirma. O ponto de atrito é a **precisão**: a doc diz "internamente o sistema usa 4 casas", mas o cálculo da média real por foco usa `MathContext(6, HALF_EVEN)` e `DECIMAL64` nas somas intermediárias. Isso reforça (não contradiz) a observação da doc de que o valor manual pode diferir do exibido, mas o número de casas citado está desatualizado.

A diferença 94,9% × 86,14 **não é bug nem divergência**: 94,9% é o "Resultado" (média dos `percentageOfAchievement`, convertida/arredondada pela escala) e 86,14 é o `realResult` do foco Consenso (média real sem conversão à escala). São colunas diferentes exibidas simultaneamente porque os dois parâmetros estão ligados.

## Comportamentos sem documentação

1. Cenário com **"Visualizar média real" E "Visualizar nível de proficiência" habilitados ao mesmo tempo** — a doc só mostra os dois casos isolados (nível habilitado = resultado convertido à escala; desabilitado = média real crua). Não há exemplo do caso misto, que é o do analista.
2. A listagem da equipe exibe uma **coluna separada de média real** (`real_result_competency_appraisal_value`) ao lado da coluna "Resultado"; a doc descreve a média real genericamente, sem documentar essa coluna específica na tela de resultados.
3. Regra de classificação de nível por `valueToClassify` (quando usa média real vs média simples) não está documentada.

## Sugestão de atualização da documentação (para validação humana)

- Acrescentar, em [Formas de cálculo – Avaliação por competências](https://documentacao.senior.com.br/seniorxplatform/manual-do-usuario/hcm/gestao-desempenho-carreira/calculos-da-avaliacao-por-competencias/), um exemplo com **os dois parâmetros habilitados**, deixando claro que a tela exibe duas colunas: "Resultado" (nota final convertida/arredondada à escala) e "Média real" (percentual sem conversão), que naturalmente divergem — como no caso 94,9% vs 86,14.
- Corrigir a observação de precisão: o cálculo da média real por foco usa 6 casas (`HALF_EVEN`), não 4, para evitar confusão em conferências manuais.
- Documentar que, com foco Consenso, a "média real" apresentada corresponde ao `realResult` do foco Consenso, único considerado.

Observação de escopo: toda a lógica foi confirmada no **PLATAFORMA X - hcm-backend (serviço hcm/management-panel, Wildfly)** e no `hcm-frontend` do Painel de gestão. O legado XT (`gestao-pessoas-fontes`) está explicitamente FORA DO ESCOPO deste produto e não foi consultado.
