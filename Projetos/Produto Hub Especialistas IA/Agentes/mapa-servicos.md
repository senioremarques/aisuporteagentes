# Mapa SERVICO (log) -> REPOSITORIO (workspace)
Gerado em 14/11/2026 11:48 por scripts/gerar-mapa-servicos.ps1.

O log do Kibana traz o nome NATIVO do servico (kubernetes.labels.service), ex.: "recruitment".
No GitHub o repo tem outra grafia, ex.: "snr-recruitment-backend". Use este mapa PRIMEIRO:
pegue o `service` do log, procure a linha `servico=<x>` abaixo e va direto ao `repo=`.
Se o repo estiver marcado (nao clonado), ele existe no GitHub mas nao esta no workspace:
use o fluxo REPO_NAO_ENCONTRADO. Se o servico nao estiver aqui, caia na busca normal.

## Servicos (raiz) -> repositorio  [270 servicos]
servico=access  ->  repo=snr-access-control-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=account  ->  repo=snr-account-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=admissao  ->  repo=snr-hcm-admissao-digital-dpsi-config
servico=advanced  ->  repo=snr-hcm-advanced-filter-general-backend
servico=agentx  ->  repo=snr-agentx-service
servico=agro  ->  repo=snr-agro-shared-reports-backend
servico=ai  ->  repo=snr-ai-agile-assistant
servico=analytics  ->  repo=snr-analytics-payroll-backend
servico=angularjs  ->  repo=snr-angularjs-img-http-src
servico=api  ->  repo=snr-hcm-api-publica-test
servico=apitest  ->  repo=snr-hcm-apitest-core
servico=app  ->  repo=snr-app-employee-notification-backend
servico=application  ->  repo=snr-application-management-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=approval  ->  repo=snr-approval-service-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=arp  ->  repo=snr-arp-clocking-backend
servico=asset  ->  repo=snr-asset-management-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=association  ->  repo=snr-association-user-backend
servico=ats  ->  repo=snr-ats-document-process-backend
servico=atualizador  ->  repo=snr-atualizador-base-hcm
servico=audit  ->  repo=snr-audit-authorization-frontend
servico=auditing  ->  repo=snr-auditing-log-backend
servico=authentication  ->  repo=snr-authentication-backend
servico=authorization  ->  repo=snr-authorization-backend
servico=automacao  ->  repo=snr-automacao-ponto-g7
servico=automation  ->  repo=snr-automation-updater-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=backend  ->  repo=snr-hcm-backend
servico=batch  ->  repo=snr-hcm-batch-engine
servico=beneficios  ->  repo=snr-hcm-benefits-backend
servico=benefits  ->  repo=snr-hcm-benefits-backend
servico=bi  ->  repo=snr-bi-senior-x
servico=bomos  ->  repo=snr-bomos-base-projeto-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=bot  ->  repo=snr-bot-seniorx-notification
servico=botfactory  ->  repo=snr-botfactory-backend
servico=bpm  ->  repo=snr-bpm-timeout-backend
servico=cache  ->  repo=snr-cache-api
servico=candidatesearch  ->  repo=snr-candidatesearch-backend
servico=career  ->  repo=snr-career-questionnaire-backend
servico=careers  ->  repo=snr-careers-notification-backend
servico=carga  ->  repo=snr-hcm-carga-api-test
servico=catalog  ->  repo=snr-hcm-catalog
servico=client  ->  repo=snr-client-area-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=clocking  ->  repo=snr-hcm-clocking-event-time-evaluation-time-card-general-backend
servico=cms  ->  repo=snr-cms-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=cockpit  ->  repo=snr-cockpit-frontend
servico=common  ->  repo=snr-common-backend
servico=commons  ->  repo=snr-hcm-commons
servico=competency  ->  repo=snr-competency-management-backend
servico=conector  ->  repo=snr-conector-backend
servico=config  ->  repo=snr-config-platform-k8s-authentication
servico=connect  ->  repo=snr-connect-dashboard-backend
servico=contact  ->  repo=snr-contact-backend
servico=contest  ->  repo=snr-contest-management-backend
servico=contract  ->  repo=snr-hcm-contract-employment-contract-backend
servico=contrato  ->  repo=snr-hcm-contract-employment-contract-backend
servico=crm  ->  repo=snr-crm-senior-views-visao-dinamica
servico=crmx  ->  repo=snr-crmx-business-receiver-order-erpx-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=curriculo  ->  repo=snr-curriculo-web-frontend
servico=dart  ->  repo=snr-dart-mobile-clocking-event
servico=data  ->  repo=snr-data-studio-backend
servico=database  ->  repo=snr-hcm-database-backend
servico=datalake  ->  repo=snr-datalake-dimensions
servico=dataset  ->  repo=snr-dataset-backend
servico=deadlock  ->  repo=snr-deadlock-killer
servico=decision  ->  repo=snr-decision-center-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=dependent  ->  repo=snr-dependent-backend
servico=digital  ->  repo=snr-digital-hiring-mcp-backend
servico=diversity  ->  repo=snr-hcm-diversity-backend
servico=domain  ->  repo=snr-domain-filter-backend
servico=dpsi  ->  repo=snr-dpsi-control-flex-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=ds  ->  repo=snr-ds-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=dummy  ->  repo=snr-dummy-final-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=dummy2  ->  repo=snr-dummy2-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=dummy3  ->  repo=snr-dummy3-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=e  ->  repo=snr-e-signature
servico=ecm  ->  repo=snr-ecm-ged-backend
servico=edocsx  ->  repo=snr-edocsx-cte-storage-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=email  ->  repo=snr-hcm-email-scheduler
servico=employee  ->  repo=snr-hcm-employee-contract-evaluation-backend
servico=entity  ->  repo=snr-entity-manager
servico=entry  ->  repo=snr-entry-backend
servico=erp  ->  repo=snr-erp-log-int-financas-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=erpx  ->  repo=snr-erpx-bnk-onboarding-backend
servico=erpxt  ->  repo=snr-erpxt-gestor-senior-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=esocial  ->  repo=snr-hcm-esocial-manager-integrator-backend
servico=esocial4integration  ->  repo=snr-esocial4integration-backend
servico=est  ->  repo=snr-est-doc-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=events  ->  repo=snr-events-hub-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=exportarcte  ->  repo=snr-exportarcte-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=face  ->  repo=snr-face-dispatch-epi-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=facial  ->  repo=snr-facial-backend
servico=feature  ->  repo=snr-feature-toggle-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=field  ->  repo=snr-field-customization-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=fiis  ->  repo=snr-fiis-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=fiisjson  ->  repo=snr-fiisjson-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=filter  ->  repo=snr-hcm-filter
servico=fis  ->  repo=snr-fis-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=flexibilization  ->  repo=snr-hcm-flexibilization-engine
servico=flow  ->  repo=snr-flow-jira
servico=flowai  ->  repo=snr-flowai-agent-builder-backend
servico=fluxo  ->  repo=snr-fluxo-integracoes-hcm-x
servico=folha  ->  repo=snr-hcm-payroll-calculation-manager-backend
servico=form  ->  repo=snr-form-customization-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=formio  ->  repo=snr-formio-bootstrap-fork
servico=forms  ->  repo=snr-forms-seniorflow
servico=foundation  ->  repo=snr-hcm-foundation-position-backend
servico=frontend  ->  repo=snr-hcm-frontend
servico=functions  ->  repo=snr-functions-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=g5  ->  repo=snr-g5-soap-client
servico=g7  ->  repo=snr-hcm-g7
servico=gabardo  ->  repo=snr-gabardo-arq-poc-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=gcp  ->  repo=snr-gcp-int-order-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=gdc  ->  repo=snr-gdc-data-viewer
servico=gdp  ->  repo=snr-gdp-copilot-instructions
servico=ged  ->  repo=snr-ged-bulk-backend
servico=general  ->  repo=snr-general-register-backend
servico=gerador  ->  repo=snr-gerador-proposta-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=gestao  ->  repo=snr-gestao-pessoas-report-backend
servico=gestaoponto  ->  repo=snr-hcm-gestaoponto-producao
servico=gitlab  ->  repo=snr-gitlab-copilot-reviewer
servico=go  ->  repo=snr-go-platform-report-database-client
servico=happiness  ->  repo=snr-happiness-index-backend
servico=hcmxt  ->  repo=snr-hcmxt-alert-center-frontend
servico=headcount  ->  repo=snr-headcount-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=hierarchy  ->  repo=snr-hcm-hierarchy-backend
servico=hom  ->  repo=snr-hom-flow-k8s-manifests
servico=iassist  ->  repo=snr-hcm-iassist-filters-backend
servico=idp  ->  repo=snr-idp-cloud-authentication
servico=infra  ->  repo=snr-infra-datalake
servico=initiatives  ->  repo=snr-initiatives-portal-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=instant  ->  repo=snr-instant-messaging-backend
servico=int  ->  repo=snr-int-mnl-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=integracao  ->  repo=snr-integracao-erp-hcm
servico=integration  ->  repo=snr-integration-backend
servico=integrations  ->  repo=snr-integrations-service-frontend
servico=issue  ->  repo=snr-hcm-issue-analysis
servico=jasper  ->  repo=snr-jasper-report-engine
servico=jasperreports  ->  repo=snr-jasperreports-functions
servico=java  ->  repo=snr-hcm-java-compatibility-bridge-backend
servico=job  ->  repo=snr-hcm-job-scheduler
servico=jobboard  ->  repo=snr-jobboard-integration
servico=jornadas  ->  repo=snr-hcm-jornadas-api-test
servico=journey  ->  repo=snr-journey-flexibilization-general-backend
servico=lambda  ->  repo=snr-lambda-compartilhar-vaga
servico=layout  ->  repo=snr-layout-tic-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=ldap  ->  repo=snr-ldap-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=leaf  ->  repo=snr-leaf-hcm-folha05-k8s-manifests
servico=legacy  ->  repo=snr-hcm-legacy-payroll-foundation-extractor-backend
servico=legal  ->  repo=snr-legal-register-shared-backend
servico=leilao  ->  repo=snr-leilao-frete-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=lgpd  ->  repo=snr-lgpd-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=liagro  ->  repo=snr-liagro-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=license  ->  repo=snr-hcm-license
servico=licensing  ->  repo=snr-licensing-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=linkeparser  ->  repo=snr-linkeparser-java
servico=localization  ->  repo=snr-localization-shared-frontend
servico=login  ->  repo=snr-login-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=logs  ->  repo=snr-logs-detail-process-backend
servico=man  ->  repo=snr-man-eng-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=management  ->  repo=snr-management-panel-backend
servico=matcher  ->  repo=snr-matcher
servico=matomo  ->  repo=snr-matomo-analytics-client
servico=maven  ->  repo=snr-maven-dependency-hell
servico=mcp  ->  repo=snr-mcp-logs
servico=menu  ->  repo=snr-menu-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=metrics  ->  repo=snr-metrics-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=mktint  ->  repo=snr-mktint-tenant-authorization-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=mobile  ->  repo=snr-mobile-chat-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=mobilidade  ->  repo=snr-mobilidade-backend
servico=modelador  ->  repo=snr-modelador-frontend
servico=module  ->  repo=snr-module-lambda-arp-healthcheck
servico=monitor  ->  repo=snr-hcm-monitor
servico=monthly  ->  repo=snr-hcm-monthly-metrics-manager
servico=moods  ->  repo=snr-hcm-moods-sender-backend
servico=multi  ->  repo=snr-multi-surveys-hcm-employee-backend
servico=n8n  ->  repo=snr-n8n-gestao-desempenho
servico=notifications  ->  repo=snr-notifications-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=offboarding  ->  repo=snr-hcm-offboarding-gateway-backend
servico=onboarding  ->  repo=snr-onboarding-backend
servico=one  ->  repo=snr-one-management-flow-backend
servico=organization  ->  repo=snr-organization-register-backend
servico=parallel  ->  repo=snr-hcm-parallel-commons
servico=payroll  ->  repo=snr-hcm-payroll-calculation-manager-backend
servico=pbi  ->  repo=snr-pbi-reports-dse
servico=pendency  ->  repo=snr-pendency-legacy-backend
servico=people  ->  repo=snr-hcm-people-analytics-general-backend
servico=performance  ->  repo=snr-performance-hub-backend
servico=performanceappraisal  ->  repo=snr-hcm-performanceappraisal-performanceappraisal-processor-backend
servico=personalization  ->  repo=snr-personalization-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=pipeline  ->  repo=snr-hcm-pipeline
servico=platform  ->  repo=snr-platform-backend
servico=plutao  ->  repo=snr-plutao-app-libs
servico=pocs  ->  repo=snr-pocs-senior-flow
servico=polling  ->  repo=snr-hcm-polling-backend
servico=ponto  ->  repo=snr-ponto-mobile-collector
servico=pontomobile  ->  repo=snr-pontomobile-hris-integrator-backend
servico=process  ->  repo=snr-process-pdf-backend
servico=processor  ->  repo=snr-hcm-processor
servico=producer  ->  repo=snr-producer-net-value-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=profileassessments  ->  repo=snr-profileassessments-backend
servico=projeto  ->  repo=snr-projeto-base-playwright
servico=prompts  ->  repo=snr-hcm-prompts
servico=questionnaire  ->  repo=snr-questionnaire-backend
servico=rating  ->  repo=snr-rating-backend
servico=rcbx  ->  repo=snr-rcbx-ai-intelligence-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=recruitment  ->  repo=snr-recruitment-backend
servico=recrutamento  ->  repo=snr-recruitment-backend
servico=remuneracao  ->  repo=snr-remuneracao-backend
servico=remuneration  ->  repo=snr-remuneracao-backend
servico=replication  ->  repo=snr-hcm-replication-clocking-event-foundation-general
servico=report  ->  repo=snr-report-backend
servico=reports  ->  repo=snr-reports-frontend
servico=s  ->  repo=snr-s-secure-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=s3  ->  repo=snr-s3-sync
servico=salary  ->  repo=snr-hcm-salary-survey-analysis-backend
servico=sam  ->  repo=snr-sam-dashboard-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=sara  ->  repo=snr-sara-hcm
servico=scl  ->  repo=snr-scl-cli
servico=sconnect  ->  repo=snr-sconnect-keycloak-admin
servico=scope  ->  repo=snr-hcm-scope-backend
servico=script  ->  repo=snr-script-n8n-installer
servico=scripts  ->  repo=snr-hcm-scripts
servico=senior  ->  repo=snr-senior-identity
servico=seniorflow  ->  repo=snr-seniorflow-connect-integrator-backend
servico=seniorx  ->  repo=snr-seniorx-integration-backend
servico=service  ->  repo=snr-service-model
servico=servico  ->  repo=snr-servico-ocr-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=shared  ->  repo=snr-hcm-shared-reports-lib
servico=sign  ->  repo=snr-sign-backend
servico=signer  ->  repo=snr-hcm-signer
servico=simple  ->  repo=snr-simple-process-editor
servico=sms  ->  repo=snr-sms-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=social  ->  repo=snr-social-backend
servico=softranweb  ->  repo=snr-softranweb-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=speed  ->  repo=snr-speed-demo-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=sql  ->  repo=snr-sql-executor-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=ssl  ->  repo=snr-ssl-prop-service-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=ssp  ->  repo=snr-ssp-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=sst  ->  repo=snr-sst-commons
servico=stub  ->  repo=snr-stub-svc-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=sup  ->  repo=snr-sup-nco-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=superapp  ->  repo=snr-superapp-jornadas-mobile
servico=talent  ->  repo=snr-hcm-talent-sourcing-backend
servico=tax  ->  repo=snr-hcm-tax-conference-general-backend
servico=tecnologia  ->  repo=snr-tecnologia-aplicativos-lib
servico=telemetry  ->  repo=snr-telemetry-hub-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=template  ->  repo=snr-template-provider-backend
servico=tenant  ->  repo=snr-tenant-replication-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=terraform  ->  repo=snr-terraform-f5xc-hcm-prod
servico=test  ->  repo=snr-hcm-test-domain-test-service-backend
servico=tms  ->  repo=snr-tms-frotas-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=tmschecklist  ->  repo=snr-tmschecklist-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=tmsentregas  ->  repo=snr-tmsentregas-atividades-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=tmsx  ->  repo=snr-tmsx-fnd-replicacao-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=trace  ->  repo=snr-trace-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=treinamento  ->  repo=snr-treinamento-dummy-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=ui  ->  repo=snr-hcm-ui-testes
servico=user  ->  repo=snr-user-backend
servico=users  ->  repo=snr-users-frontend
servico=usuarios  ->  repo=snr-usuarios-backend
servico=vacancy  ->  repo=snr-vacancy-share-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=vacancymanagement  ->  repo=snr-vacancymanagement-backend
servico=vacation  ->  repo=snr-vacation-management-backend
servico=waapi  ->  repo=snr-waapi-jornadas
servico=whatsapp  ->  repo=snr-whatsapp-authentication-frontend
servico=wiipo  ->  repo=snr-wiipo-notas
servico=workflow  ->  repo=snr-workflow-backend
servico=wscoletasentregas  ->  repo=snr-wscoletasentregas-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)
servico=xplatform  ->  repo=snr-xplatform-owner-management-backend
servico=xt  ->  repo=snr-hcm-xt-notas
servico=yms  ->  repo=snr-yms-devices-backend  (NAO CLONADO - use REPO_NAO_ENCONTRADO)