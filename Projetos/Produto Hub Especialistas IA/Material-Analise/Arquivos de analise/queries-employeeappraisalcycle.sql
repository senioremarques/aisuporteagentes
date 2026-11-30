-- =============================================================================
-- QUERIES: Ciclo de Avaliação (EMPLOYEEAPPRAISALCYCLE) - HCM Performance
-- =============================================================================
-- Origem das entidades: hcm-backend (Painel de Gestão) + performance-management-backend
--
-- ENUMERAÇÕES DE REFERÊNCIA
-- ─────────────────────────
-- EmployeeAppraisalCycleStatus (coluna STATUS em EMPLOYEEAPPRAISALCYCLE):
--   0 = Aberto | 1 = Fechado | 2 = Futuro | 3 = Aguardando exclusão | 4 = Erro na exclusão
--
-- EmployeeCompetenciesAppraisalEvaluationSituation (coluna EVALUATIONSITUATION):
--   0 = Não Avaliado | 1 = Avaliado Parcialmente | 2 = Avaliado Totalmente | 3 = Selecionando Competências
--
-- EmployeeCompetenciesAppraisalRevision (coluna REVISIONSITUATION):
--   0 = Não Revisado | 1 = Em Revisão | 2 = Revisado
--
-- EmployeePerformanceAppraisalState (coluna STATE em EMPLOYEEPERFORMANCEAPPRAISAL):
--   0 = Bloqueada | 1 = Em Definição | 2 = Aguardando Aprovação das Metas
--   3 = Em Avaliação | 4 = Aguardando Aprovação do Avaliado | 5 = Concluída
--   6 = Cancelada | 7 = Não Elegível | 8 = Aguardando Aprovação do Gestor
--   9 = Em Revisão | 10 = Aguardando Aprovação das Metas Revisadas
--
-- EmployeePerformanceAppraisalEvaluationResult (coluna EVALUATIONRESULT):
--   0 = Aprovado | 1 = Rejeitado
--
-- MeasureUnitType (coluna MEASUREUNIT em COLLECTIVEGOAL):
--   0 = Porcentagem | 1 = Unidade | 2 = Horas | 3 = Valor Monetário
--
-- MeasurementFrequencyType (coluna MEASUREMENTFREQUENCY em COLLECTIVEGOAL):
--   0 = Diário | 1 = Semanal | 2 = Quinzenal | 3 = Mensal | 4 = Bimestral
--   5 = Trimestral | 6 = Quadrimestral | 7 = Semestral | 8 = Anual
--
-- ResultAccumulationMethodType (coluna RESULTACCUMULATIONMETHOD em COLLECTIVEGOAL):
--   0 = Acumulável | 1 = Médio | 2 = Não Acumulável
--
-- CollectiveGoalSetStatus (coluna STATUS em COLLECTIVEGOALSET):
--   0 = Desabilitado | 1 = Habilitado
--
-- DistributeStatus / CalculateStatus (colunas STRING em COLLECTIVEGOAL):
--   Valores textuais: 'OK' | 'PENDING' | 'ERROR'
-- =============================================================================


-- =============================================================================
-- QUERY 1 — Configuração do Ciclo para Avaliação de Competências
-- Tabelas: EMPLOYEEAPPRAISALCYCLE + EMPLOYEECOMPETENCIESAPPRAISAL
-- Propósito: Exibe os ciclos configurados para avaliação de competências
--            juntamente com todas as avaliações de competência geradas,
--            situação do colaborador, níveis de proficiência e configurações
--            de foco (autoavaliação, liderado, consenso, pares, etc.)
-- =============================================================================
SELECT

    -- ─── Identificação do Ciclo ───────────────────────────────────────────
    eac.id                              AS ciclo_id,
    eac.name                            AS ciclo_nome,
    eac.startdate                       AS ciclo_data_inicio,
    eac.enddate                         AS ciclo_data_fim,
    CASE eac.status
        WHEN 0 THEN 'Aberto'
        WHEN 1 THEN 'Fechado'
        WHEN 2 THEN 'Futuro'
        WHEN 3 THEN 'Aguardando exclusão'
        WHEN 4 THEN 'Erro na exclusão'
        ELSE 'Desconhecido'
    END                                 AS ciclo_status,
    eac.startevaluationperiod           AS ciclo_periodo_avaliacao_inicio,
    eac.endevaluationperiod             AS ciclo_periodo_avaliacao_fim,
    eac.hireduntil                      AS ciclo_admitidos_ate,
    eac.minimalexperience               AS ciclo_experiencia_minima_dias,

    -- ─── Configurações de Competência do Ciclo ────────────────────────────
    eac.continuousappraisal             AS ciclo_avaliacao_continua,
    eac.selectcompetency                AS ciclo_permite_selecao_competencias,
    eac.minimalcompetencycount          AS ciclo_min_competencias,
    eac.maximumcompetencycount          AS ciclo_max_competencias,
    eac.indicatortechnicalcompetency    AS ciclo_usa_competencia_tecnica,
    eac.minimumtechnicalcompetencies    AS ciclo_min_comp_tecnicas,
    eac.maximumtechnicalcompetencies    AS ciclo_max_comp_tecnicas,
    eac.appraiseevidence                AS ciclo_avaliar_nota_evidencia,
    eac.delegateevaluator               AS ciclo_permite_delegar_avaliador,
    eac.managerindividualevaluator      AS ciclo_exibe_gestor_manutencao_avaliadores,
    eac.cancelappraisal                 AS ciclo_cancela_avaliacao_ao_demitir,
    eac.displayevidenceofcompetence     AS ciclo_exibe_nota_na_evidencia,
    eac.consensusevaluatedapproval      AS ciclo_consenso_exige_aprovacao_avaliado,
    eac.needsubordinate                 AS ciclo_exige_aval_liderado_para_consenso,
    eac.needleader                      AS ciclo_exige_aval_superior_para_consenso,

    -- ─── Pesos de Avaliação por Foco ──────────────────────────────────────
    eac.selfweight                      AS peso_autoavaliacao,
    eac.subordinateweight               AS peso_liderado,
    eac.pairweight                      AS peso_pares,
    eac.leaderweight                    AS peso_superior,
    eac.clientweight                    AS peso_cliente,
    eac.providerweight                  AS peso_fornecedor,

    -- ─── Obrigatoriedade de Comentário por Foco ───────────────────────────
    eac.selfevaluationcomment           AS obrig_comentario_autoavaliacao,
    eac.subordinateevaluationcomment    AS obrig_comentario_liderado,
    eac.consensusevaluationcomment      AS obrig_comentario_consenso,
    eac.pairevaluationcomment           AS obrig_comentario_pares,
    eac.leaderevaluationcomment         AS obrig_comentario_superior,
    eac.clientevaluationcomment         AS obrig_comentario_cliente,
    eac.providerevaluationcomment       AS obrig_comentario_fornecedor,

    -- ─── Obrigatoriedade de Comentário em Evidência por Foco ──────────────
    eac.selfevidenceevaluationcomment           AS obrig_comentario_evidencia_autoaval,
    eac.subordinateevidenceevaluationcomment    AS obrig_comentario_evidencia_liderado,
    eac.consensusevidenceevaluationcomment      AS obrig_comentario_evidencia_consenso,
    eac.pairevidenceevaluationcomment           AS obrig_comentario_evidencia_pares,

    -- ─── Tabelas de Proficiência do Ciclo ─────────────────────────────────
    cspt_comp.id                        AS tabela_proficiencia_competencia_id,
    cspt_comp.name                      AS tabela_proficiencia_competencia_nome,
    cspt_rating.id                      AS tabela_classificacao_resultado_id,
    cspt_rating.name                    AS tabela_classificacao_resultado_nome,
    cspt_tech.id                        AS tabela_proficiencia_comp_tecnica_id,
    cspt_tech.name                      AS tabela_proficiencia_comp_tecnica_nome,
    cspt_talent.id                      AS tabela_proficiencia_potencial_id,
    cspt_talent.name                    AS tabela_proficiencia_potencial_nome,

    -- ─── Avaliação de Competências ────────────────────────────────────────
    eca.id                              AS aval_competencia_id,
    eca.createdate                      AS aval_competencia_data_criacao,
    eca.conclusiondate                  AS aval_competencia_data_conclusao,
    eca.percentageofachievement         AS aval_competencia_percentual_atingimento,
    eca.realresult                      AS aval_competencia_nota_real,
    CASE eca.evaluationsituation
        WHEN 0 THEN 'Não Avaliado'
        WHEN 1 THEN 'Avaliado Parcialmente'
        WHEN 2 THEN 'Avaliado Totalmente'
        WHEN 3 THEN 'Selecionando Competências'
        ELSE 'Desconhecido'
    END                                 AS aval_competencia_situacao,
    CASE eca.revisionsituation
        WHEN 0 THEN 'Não Revisado'
        WHEN 1 THEN 'Em Revisão'
        WHEN 2 THEN 'Revisado'
        ELSE 'Desconhecido'
    END                                 AS aval_competencia_situacao_revisao,
    eca.revisionextensiondate           AS aval_competencia_data_prorrogacao_revisao,
    eca.selectable                      AS aval_competencia_pode_selecionar,
    eca.technicalcompetenciesselectable AS aval_competencia_pode_selecionar_tecnicas,
    eca.external_id                     AS aval_competencia_id_externo_g5,

    -- ─── Nível de Proficiência Atingido ───────────────────────────────────
    cspl.id                             AS nivel_proficiencia_id,
    cspl.level                          AS nivel_proficiencia_nivel,
    cspl.name                           AS nivel_proficiencia_nome,
    cspl.valueofscore                   AS nivel_proficiencia_pontuacao,
    cspl.initialpercentageofscorerange  AS nivel_proficiencia_percentual_inicial,
    cspl.finalpercentageofscorerange    AS nivel_proficiencia_percentual_final,

    -- ─── Colaborador Avaliado ─────────────────────────────────────────────
    emp.id                              AS colaborador_id,
    p.fullname                          AS colaborador_nome,
    p.external_id                       AS colaborador_codigo_g5,

    -- ─── Cargo e Posto de Trabalho da Avaliação ───────────────────────────
    jp.id                               AS cargo_id,
    jp.name                             AS cargo_nome,
    ws.id                               AS posto_trabalho_id,
    ws.name                             AS posto_trabalho_nome

FROM employeeappraisalcycle eac

JOIN employeecompetenciesappraisal eca
    ON eca.cycle = eac.id

LEFT JOIN competencyskillproficiencytable cspt_comp
    ON cspt_comp.id = eac.competencyskillproficiencytable

LEFT JOIN competencyskillproficiencytable cspt_rating
    ON cspt_rating.id = eac.ratingscale

LEFT JOIN competencyskillproficiencytable cspt_tech
    ON cspt_tech.id = eac.proficiencytabletechnicalcompetency

LEFT JOIN competencyskillproficiencytable cspt_talent
    ON cspt_talent.id = eac.proficiencytabletalent

LEFT JOIN competencyskillproficiencylevel cspl
    ON cspl.id = eca.levelofachievement

LEFT JOIN employee emp
    ON emp.id = eca.evaluated

LEFT JOIN person p
    ON p.id = emp.person

LEFT JOIN jobposition jp
    ON jp.id = eca.jobposition

LEFT JOIN workstation ws
    ON ws.id = eca.workstation

ORDER BY
    eac.startdate DESC,
    p.fullname ASC,
    eca.createdate DESC;


-- =============================================================================
-- QUERY 2 — Ciclo e Cadastro de Matriz de Gestão
-- Tabelas: EMPLOYEEAPPRAISALCYCLE + MANAGEMENTMATRIXCYCLE + MANAGEMENTMATRIX
-- Propósito: Exibe todos os ciclos e as matrizes de gestão vinculadas,
--            indicando qual tipo de análise cada ciclo utiliza
--            (Competência x Resultado, Resultado x Potencial ou Tipo de Competência)
-- =============================================================================
SELECT

    -- ─── Identificação do Ciclo ───────────────────────────────────────────
    eac.id                              AS ciclo_id,
    eac.name                            AS ciclo_nome,
    eac.startdate                       AS ciclo_data_inicio,
    eac.enddate                         AS ciclo_data_fim,
    CASE eac.status
        WHEN 0 THEN 'Aberto'
        WHEN 1 THEN 'Fechado'
        WHEN 2 THEN 'Futuro'
        WHEN 3 THEN 'Aguardando exclusão'
        WHEN 4 THEN 'Erro na exclusão'
        ELSE 'Desconhecido'
    END                                 AS ciclo_status,
    eac.startevaluationperiod           AS ciclo_periodo_avaliacao_inicio,
    eac.endevaluationperiod             AS ciclo_periodo_avaliacao_fim,
    eac.comments                        AS ciclo_observacoes,

    -- ─── Configuração da Matriz no Ciclo ──────────────────────────────────
    mmc.id                              AS config_matriz_ciclo_id,
    mmc.usecompetencyperformance        AS usa_matriz_competencia_x_resultado,
    mmc.useperformancepotential         AS usa_matriz_resultado_x_potencial,
    mmc.usecompetencytype               AS usa_matriz_tipo_competencia_x_tipo,
    CASE
        WHEN mmc.usecompetencyperformance = TRUE AND mmc.useperformancepotential = TRUE AND mmc.usecompetencytype = TRUE
            THEN 'Todos os tipos'
        WHEN mmc.usecompetencyperformance = TRUE AND mmc.useperformancepotential = TRUE
            THEN 'Competência x Resultado + Resultado x Potencial'
        WHEN mmc.usecompetencyperformance = TRUE AND mmc.usecompetencytype = TRUE
            THEN 'Competência x Resultado + Tipo de Competência'
        WHEN mmc.useperformancepotential = TRUE AND mmc.usecompetencytype = TRUE
            THEN 'Resultado x Potencial + Tipo de Competência'
        WHEN mmc.usecompetencyperformance = TRUE
            THEN 'Competência x Resultado'
        WHEN mmc.useperformancepotential = TRUE
            THEN 'Resultado x Potencial'
        WHEN mmc.usecompetencytype = TRUE
            THEN 'Tipo de Competência'
        WHEN mmc.id IS NULL
            THEN 'Sem matriz configurada'
        ELSE 'Nenhum tipo selecionado'
    END                                 AS config_matriz_tipos_ativos,

    -- ─── Matriz de Gestão ─────────────────────────────────────────────────
    mm.id                               AS matriz_gestao_id,
    mm.name                             AS matriz_gestao_nome

FROM employeeappraisalcycle eac

LEFT JOIN managementmatrixcycle mmc
    ON mmc.cycle = eac.id

LEFT JOIN managementmatrix mm
    ON mm.id = mmc.managementmatrix

ORDER BY
    eac.startdate DESC,
    mm.name ASC;


-- =============================================================================
-- QUERY 3 — Ciclo e Avaliação de Resultado
-- Tabelas: EMPLOYEEAPPRAISALCYCLE + EMPLOYEEPERFORMANCEAPPRAISAL
-- Propósito: Exibe os ciclos com todas as avaliações de resultado geradas,
--            situação de cada avaliação, dados do avaliado/avaliador,
--            percentuais de atingimento, datas-limite e comentários.
-- =============================================================================
SELECT

    -- ─── Identificação do Ciclo ───────────────────────────────────────────
    eac.id                              AS ciclo_id,
    eac.name                            AS ciclo_nome,
    eac.startdate                       AS ciclo_data_inicio,
    eac.enddate                         AS ciclo_data_fim,
    CASE eac.status
        WHEN 0 THEN 'Aberto'
        WHEN 1 THEN 'Fechado'
        WHEN 2 THEN 'Futuro'
        WHEN 3 THEN 'Aguardando exclusão'
        WHEN 4 THEN 'Erro na exclusão'
        ELSE 'Desconhecido'
    END                                 AS ciclo_status,

    -- ─── Configurações de Metas/Resultado do Ciclo ────────────────────────
    eac.startdategoalproposal           AS ciclo_proposicao_metas_inicio,
    eac.enddategoalproposal             AS ciclo_proposicao_metas_fim,
    eac.startdategoaldefinition         AS ciclo_definicao_metas_inicio,
    eac.enddategoaldefinition           AS ciclo_definicao_metas_fim,
    eac.startdategoalfollowup           AS ciclo_acompanhamento_metas_inicio,
    eac.enddategoalfollowup             AS ciclo_acompanhamento_metas_fim,
    eac.startevaluationperiod           AS ciclo_periodo_avaliacao_inicio,
    eac.endevaluationperiod             AS ciclo_periodo_avaliacao_fim,
    eac.minimalnumberofgoals            AS ciclo_min_metas,
    eac.maximumnumberofgoals            AS ciclo_max_metas,
    eac.minimumdaysworked               AS ciclo_min_dias_trabalhados,
    eac.performanceappraisalneedaprove  AS ciclo_resultado_exige_aprovacao,
    eac.cancelresultappraisal           AS ciclo_cancela_resultado_ao_demitir,
    eac.showemployeeperformancescore    AS ciclo_exibe_pontuacao_desempenho,
    eac.proposegoalsevaluator           AS ciclo_proposta_metas_pelo_gestor,
    eac.approvegoalsdepartmental        AS ciclo_aprovacao_metas_departamentais,
    eac.hasabsenceperformanceappraisal  AS ciclo_considera_afastamento_resultado,

    -- ─── Avaliação de Resultado ───────────────────────────────────────────
    epa.id                              AS aval_resultado_id,
    CASE epa.state
        WHEN 0  THEN 'Bloqueada'
        WHEN 1  THEN 'Em Definição'
        WHEN 2  THEN 'Aguardando Aprovação das Metas'
        WHEN 3  THEN 'Em Avaliação'
        WHEN 4  THEN 'Aguardando Aprovação do Avaliado'
        WHEN 5  THEN 'Concluída'
        WHEN 6  THEN 'Cancelada'
        WHEN 7  THEN 'Não Elegível'
        WHEN 8  THEN 'Aguardando Aprovação do Gestor'
        WHEN 9  THEN 'Em Revisão'
        WHEN 10 THEN 'Aguardando Aprovação das Metas Revisadas'
        ELSE 'Desconhecido'
    END                                 AS aval_resultado_situacao,
    epa.percentageofachievement         AS aval_resultado_percentual_atingimento,
    epa.managementmatrixachievement     AS aval_resultado_percentual_9box,
    CASE epa.evaluationresult
        WHEN 0 THEN 'Aprovado'
        WHEN 1 THEN 'Rejeitado'
        ELSE NULL
    END                                 AS aval_resultado_aprovacao_avaliado,
    epa.limitdateforgoaldefinition      AS aval_resultado_prazo_definicao_metas,
    epa.limitdateforappraisal           AS aval_resultado_prazo_avaliacao,
    epa.definitionextensiondate         AS aval_resultado_prorrogacao_definicao,
    epa.monitoringextensiondate         AS aval_resultado_prorrogacao_acompanhamento,
    epa.proposalextensiondate           AS aval_resultado_prorrogacao_proposicao,
    epa.revisionextensiondate           AS aval_resultado_prorrogacao_revisao,
    epa.conclusiondate                  AS aval_resultado_data_conclusao,
    epa.revised                         AS aval_resultado_revisada,
    epa.acceptorientation               AS aval_resultado_orientacao_aceita_avaliado,
    epa.acceptorientationevaluator      AS aval_resultado_orientacao_aceita_avaliador,
    epa.evaluatedresultcomment          AS aval_resultado_comentario_resultado_avaliado,
    epa.evaluatorresultcomment          AS aval_resultado_comentario_resultado_avaliador,
    epa.evaluatedgoalcomment            AS aval_resultado_comentario_metas_avaliado,
    epa.evaluatorgoalcomment            AS aval_resultado_comentario_metas_avaliador,
    epa.cancellationcomment             AS aval_resultado_comentario_cancelamento,

    -- ─── Nível de Proficiência do Resultado ───────────────────────────────
    cspl.id                             AS nivel_proficiencia_resultado_id,
    cspl.level                          AS nivel_proficiencia_resultado_nivel,
    cspl.name                           AS nivel_proficiencia_resultado_nome,
    cspl.valueofscore                   AS nivel_proficiencia_resultado_pontuacao,
    cspl.initialpercentageofscorerange  AS nivel_proficiencia_resultado_perc_inicial,
    cspl.finalpercentageofscorerange    AS nivel_proficiencia_resultado_perc_final,

    -- ─── Colaborador Avaliado ─────────────────────────────────────────────
    emp_ev.id                           AS colaborador_avaliado_id,
    p_ev.fullname                       AS colaborador_avaliado_nome,
    p_ev.external_id                    AS colaborador_avaliado_codigo_g5,

    -- ─── Gestor Avaliador ─────────────────────────────────────────────────
    emp_gr.id                           AS gestor_avaliador_id,
    p_gr.fullname                       AS gestor_avaliador_nome,

    -- ─── Avaliador Original (quando houve substituição) ───────────────────
    emp_orig.id                         AS avaliador_original_id,
    p_orig.fullname                     AS avaliador_original_nome

FROM employeeappraisalcycle eac

JOIN employeeperformanceappraisal epa
    ON epa.cycle = eac.id

LEFT JOIN competencyskillproficiencylevel cspl
    ON cspl.id = epa.competencyskillproficiencylevel

LEFT JOIN employee emp_ev
    ON emp_ev.id = epa.evaluated

LEFT JOIN person p_ev
    ON p_ev.id = emp_ev.person

LEFT JOIN employee emp_gr
    ON emp_gr.id = epa.evaluator

LEFT JOIN person p_gr
    ON p_gr.id = emp_gr.person

LEFT JOIN employee emp_orig
    ON emp_orig.id = epa.originalevaluator

LEFT JOIN person p_orig
    ON p_orig.id = emp_orig.person

ORDER BY
    eac.startdate DESC,
    p_ev.fullname ASC,
    epa.conclusiondate DESC;


-- =============================================================================
-- QUERY 4 — Ciclo e Metas Compartilhadas (Coletivas)
-- Tabelas: EMPLOYEEAPPRAISALCYCLE + COLLECTIVEGOALCYCLE + COLLECTIVEGOALSET + COLLECTIVEGOAL
-- Propósito: Exibe os ciclos habilitados para metas coletivas com a configuração
--            de pesos, blocos de metas (sets) e cada meta coletiva cadastrada,
--            incluindo resultado, percentual de atingimento, status de
--            distribuição e cálculo.
-- =============================================================================
SELECT

    -- ─── Identificação do Ciclo ───────────────────────────────────────────
    eac.id                              AS ciclo_id,
    eac.name                            AS ciclo_nome,
    eac.startdate                       AS ciclo_data_inicio,
    eac.enddate                         AS ciclo_data_fim,
    CASE eac.status
        WHEN 0 THEN 'Aberto'
        WHEN 1 THEN 'Fechado'
        WHEN 2 THEN 'Futuro'
        WHEN 3 THEN 'Aguardando exclusão'
        WHEN 4 THEN 'Erro na exclusão'
        ELSE 'Desconhecido'
    END                                 AS ciclo_status,

    -- ─── Configuração de Metas Coletivas no Ciclo (1:1 com o ciclo) ───────
    cgc.id                              AS config_meta_coletiva_ciclo_id,
    cgc.enableforcollectivegoal         AS ciclo_habilita_meta_coletiva,
    cgc.individualgoalweight            AS ciclo_peso_meta_individual,
    cgc.collectivegoalweight            AS ciclo_peso_meta_coletiva,
    cgc.usegoalstandardcalculation      AS ciclo_usa_calculo_padrao,
    cgc.usegoalinterpolationcalculation AS ciclo_usa_interpolacao,
    cgc.minimumvalueinterpolation       AS ciclo_interpolacao_valor_minimo,
    cgc.targetvalueinterpolation        AS ciclo_interpolacao_valor_alvo,
    cgc.maximumvalueinterpolation       AS ciclo_interpolacao_valor_maximo,

    -- ─── Bloco de Metas (CollectiveGoalSet) ───────────────────────────────
    cgs.id                              AS bloco_metas_id,
    cgs.name                            AS bloco_metas_nome,
    cgs.description                     AS bloco_metas_descricao,
    cgs.sequence                        AS bloco_metas_sequencia,
    cgs.weight                          AS bloco_metas_peso,
    CASE cgs.status
        WHEN 0 THEN 'Desabilitado'
        WHEN 1 THEN 'Habilitado'
        ELSE 'Desconhecido'
    END                                 AS bloco_metas_situacao,

    -- ─── Meta Coletiva (CollectiveGoal) ───────────────────────────────────
    cg.id                               AS meta_coletiva_id,
    cg.name                             AS meta_coletiva_nome,
    cg.description                      AS meta_coletiva_descricao,
    cg.termdate                         AS meta_coletiva_prazo,
    cg.publishdate                      AS meta_coletiva_data_publicacao,
    cg.isactive                         AS meta_coletiva_ativa,
    cg.removedate                       AS meta_coletiva_data_remocao,

    -- Valores da Meta
    cg.minimumvalue                     AS meta_coletiva_valor_minimo,
    cg.idealvalue                       AS meta_coletiva_valor_ideal,
    cg.maximumvalue                     AS meta_coletiva_valor_maximo,
    cg.goalresult                       AS meta_coletiva_resultado_real,
    cg.percentageofachievement          AS meta_coletiva_percentual_atingimento,
    cg.percentageofachievementpartial   AS meta_coletiva_percentual_atingimento_parcial,
    cg.impactsindividualresult          AS meta_coletiva_impacta_resultado_individual,

    -- Configurações de Medição
    CASE cg.measureunit
        WHEN 0 THEN 'Porcentagem'
        WHEN 1 THEN 'Unidade'
        WHEN 2 THEN 'Horas'
        WHEN 3 THEN 'Valor Monetário'
        ELSE 'Desconhecido'
    END                                 AS meta_coletiva_unidade_medida,
    CASE cg.measurementfrequency
        WHEN 0 THEN 'Diário'
        WHEN 1 THEN 'Semanal'
        WHEN 2 THEN 'Quinzenal'
        WHEN 3 THEN 'Mensal'
        WHEN 4 THEN 'Bimestral'
        WHEN 5 THEN 'Trimestral'
        WHEN 6 THEN 'Quadrimestral'
        WHEN 7 THEN 'Semestral'
        WHEN 8 THEN 'Anual'
        ELSE 'Desconhecido'
    END                                 AS meta_coletiva_frequencia_medicao,
    CASE cg.resultaccumulationmethod
        WHEN 0 THEN 'Acumulável'
        WHEN 1 THEN 'Médio'
        WHEN 2 THEN 'Não Acumulável'
        ELSE 'Desconhecido'
    END                                 AS meta_coletiva_metodo_acumulacao_resultado,
    cg.resultformula                    AS meta_coletiva_formula_resultado,
    cg.percentageofachievementformula   AS meta_coletiva_formula_percentual_atingimento,

    -- Status de Processamento (armazenados como texto: OK / PENDING / ERROR)
    CASE cg.distributestatus
        WHEN 'OK'      THEN 'Distribuição OK'
        WHEN 'PENDING' THEN 'Distribuição Pendente'
        WHEN 'ERROR'   THEN 'Erro na Distribuição'
        ELSE cg.distributestatus
    END                                 AS meta_coletiva_status_distribuicao,
    CASE cg.calculatestatus
        WHEN 'OK'      THEN 'Cálculo OK'
        WHEN 'PENDING' THEN 'Cálculo Pendente'
        WHEN 'ERROR'   THEN 'Erro no Cálculo'
        ELSE cg.calculatestatus
    END                                 AS meta_coletiva_status_calculo

FROM employeeappraisalcycle eac

LEFT JOIN collectivegoalcycle cgc
    ON cgc.cycle = eac.id

LEFT JOIN collectivegoalset cgs
    ON cgs.cycle = eac.id

LEFT JOIN collectivegoal cg
    ON cg.collectivegoalset = cgs.id
    AND cg.removedate IS NULL       -- Exclui metas marcadas como removidas

ORDER BY
    eac.startdate DESC,
    cgs.sequence  ASC,
    cg.termdate   ASC;
