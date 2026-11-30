# ==============================================================================
# Organiza os repos clonados em subpastas por PRODUTO / TEMA.
#
# Move cada repo de  Repositorios-GitHub\<repo>  para
#                    Repositorios-GitHub\<Categoria>\<repo>
#
# As regras sao avaliadas EM ORDEM (primeira que casar vence). O que nao casar
# nenhuma regra vai para "_Outros" — nada se perde.
#
# PARAMETROS:
#   -DryRun   : so mostra para onde cada repo iria + resumo por categoria. Nao move.
# ==============================================================================
param(
    [switch]$DryRun,
    [string]$Destino = "c:\Users\evan.marques\Desktop\Workstation\Projetos\Projetos Plataforma SeniorX\Repositorios-GitHub"
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# ------------------------------------------------------------------------------
# Regras: @{ Pasta = "..."; Match = "regex no nome do repo" }
# Avaliadas na ordem. Use termos especificos primeiro, genericos depois.
# ------------------------------------------------------------------------------
$regras = @(
    # ----- HCM / Gestao de Pessoas: sub-temas -----
    @{ Pasta = "HCM - Ponto (Clocking)";        Match = 'hcm-clocking|gestao-ponto|controle-ponto|marcacao-ponto|pontomobile|ponto-xt|pontox' }
    @{ Pasta = "HCM - Folha (Payroll)";          Match = 'hcm-payroll|-folha|payroll' }
    @{ Pasta = "HCM - eSocial";                  Match = 'esocial|e-social' }
    @{ Pasta = "HCM - Remuneracao";              Match = 'remuneration|remuneracao|-salary|salario' }
    @{ Pasta = "HCM - Admissao e Onboarding";    Match = 'onboarding|admissao|digital-hiring|digital-admission' }
    @{ Pasta = "HCM - Offboarding";              Match = 'offboarding' }
    @{ Pasta = "HCM - Recrutamento e Selecao";   Match = 'recruit|vacancy|candidate|candidat|jobboard|jobconvo|ats\b|selection' }
    @{ Pasta = "HCM - Carreira e Desempenho";    Match = 'careers|career|performanceappraisal|performance-appraisal|competency|desempenho|succession|sucessao' }
    @{ Pasta = "HCM - Treinamento (LMS)";        Match = '\blms\b|labor-|treinamento|learning|curso' }
    @{ Pasta = "HCM - Clima e Engajamento";      Match = 'moods|konviva|happiness|diversity|pulse' }
    @{ Pasta = "HCM - Contratos e Cadastros";    Match = 'hcm-contract|hcm-employee|hcm-people|hcm-foundation|hcm-hierarchy|hcm-benefits|hcm-tax' }
    @{ Pasta = "HCM - Integracao e Replicacao";  Match = 'hcm-replication|hcm-legacy|integracao-hcm|hcm-integration|hcm-int\b|pendency' }
    @{ Pasta = "HCM - Geral";                    Match = '^snr-hcm|hcm-' }
    @{ Pasta = "HCM - Gestao de Pessoas - Fontes e Legado"; Match = 'gestao-pessoas|acesso-fontes|acesso-modelagem|acesso-seguranca' }

    # ----- Senior Flow / BPM / Workflow -----
    @{ Pasta = "Senior Flow e BPM";              Match = 'seniorflow|flowai|bpm-workflow|-workflow|-bpm' }

    # ----- Plataforma / Tecnologia Senior X -----
    @{ Pasta = "Plataforma Senior X";            Match = '^snr-platform|^snr-plataforma|-tenant|keycloak|authentication|authorization|^snr-access-control|-idp|login-|oauth' }
    @{ Pasta = "Astro (Design System)";          Match = '^snr-astro' }
    @{ Pasta = "Connect e Integracoes";          Match = '^snr-connect|^snr-sconnect|-connect|integration' }

    # ----- Dados / Analytics / IA -----
    @{ Pasta = "Dados e Analytics";              Match = 'datalake|-analytics|^snr-data|dataoffice|data-office|redshift|trino|teiid|openmetadata|-bi\b|pbi|pwbi' }
    @{ Pasta = "IA e Agentes";                   Match = '^snr-ai|-ai-|agentx|^snr-mcp|-mcp|seniorx-mcp|cognitive|chatbot|botfactory|traduzai|documentai|revai|jusreply' }
    @{ Pasta = "Sara (KCS)";                     Match = '^snr-sara' }

    # ----- Infra / DevOps / Qualidade -----
    @{ Pasta = "Infra e DevOps (IaC, K8s, Terraform)"; Match = '^snr-module|^snr-iac|terraform|k8s-manifests|-leaf|^snr-infra|argo|kubernetes|aws|gcp|^snr-sre|cloud|docker|nexus|kong|s3\b|redis|rabbitmq|shovel' }
    @{ Pasta = "Qualidade e Testes";             Match = 'playwright|-testes|-test\b|-qa\b|gkoqa|gatling|cobertura|sonarqube|tdd|apitest|qaespecify' }

    # ----- Nucleo / Plataforma / Tecnologia (prefixos especificos) -----
    @{ Pasta = "Plataforma Senior X";            Match = '^snr-senior-core|^snr-senior-central|^snr-senior-design-system|^snr-senior-context|^snr-senior-client|^snr-tecnologia|^snr-ecossistema|^snr-management-panel|^snr-management-matrix|^snr-foundation' }
    @{ Pasta = "Bibliotecas Go";                 Match = '^snr-go-' }
    @{ Pasta = "Processamento e Batch - CF e Lambdas"; Match = '^snr-cf-|-batch|-lambda|-loader|-processor\b' }
    @{ Pasta = "HCM - Treinamento (LMS)";        Match = '^snr-management-training' }

    # ----- Outras ferramentas Senior -----
    @{ Pasta = "Ferramentas e Utilitarios";      Match = 'seniortools|^snr-util|-utils|-commons|-lib\b|scaffold|template|^snr-sdk|archetype|-cli\b|^snr-senior-|^snr-s-|^snr-service|^snr-messaging|^snr-cache|^snr-logs|^snr-email|^snr-translation|^snr-localization|^snr-personalization|formio|wso2' }
    @{ Pasta = "Documentacao";                   Match = 'documentacao|-docs\b|-documentation|glossarios|manual|cartilha' }
    @{ Pasta = "Assinatura e Documentos";        Match = '^snr-sign|signer|-ged\b|edocs|documentos|blob|thumbnail' }
    @{ Pasta = "LGPD e Seguranca";               Match = 'lgpd|-security\b|antifraude|biometric|facial|recaptcha|saml|ldap|audit|credentials' }
)

# Considera repo APENAS pastas que comecam com 'snr-' (pastas de categoria tem
# hifen mas nao esse prefixo, entao nao sao confundidas com repos).
$repos = Get-ChildItem -LiteralPath $Destino -Directory | Where-Object { $_.Name -like 'snr-*' }
$plano = @{}
$semCategoria = @()

foreach ($repo in $repos) {
    $nome = $repo.Name
    $cat = $null
    foreach ($regra in $regras) {
        if ($nome -match $regra.Match) { $cat = $regra.Pasta; break }
    }
    if (-not $cat) { $cat = "_Outros"; $semCategoria += $nome }
    if (-not $plano.ContainsKey($cat)) { $plano[$cat] = [System.Collections.Generic.List[object]]::new() }
    $plano[$cat].Add($repo)
}

# Resumo
Write-Host ""
Write-Host "Resumo da organizacao ($($repos.Count) repos):" -ForegroundColor Cyan
Write-Host ("-"*60)
foreach ($cat in ($plano.Keys | Sort-Object)) {
    Write-Host ("{0,4}  {1}" -f $plano[$cat].Count, $cat)
}
Write-Host ("-"*60)
Write-Host ("Sem categoria (_Outros): {0}" -f ($semCategoria.Count)) -ForegroundColor $(if($semCategoria.Count -gt 150){'Yellow'}else{'Gray'})

if ($DryRun) {
    $semCategoria | Sort-Object | Out-File "$PSScriptRoot\_sem-categoria.txt" -Encoding utf8
    Write-Host "`n(DRY-RUN: nada movido. Lista _Outros em scripts\_sem-categoria.txt)" -ForegroundColor Yellow
    exit 0
}

# Move de verdade
$movidos = 0
foreach ($cat in $plano.Keys) {
    $pastaCat = Join-Path $Destino $cat
    if (-not (Test-Path -LiteralPath $pastaCat)) { [System.IO.Directory]::CreateDirectory($pastaCat) | Out-Null }
    foreach ($repo in $plano[$cat]) {
        $alvo = Join-Path $pastaCat $repo.Name
        if (Test-Path -LiteralPath $alvo) { continue }
        Move-Item -LiteralPath $repo.FullName -Destination $alvo -Force
        $movidos++
    }
}
Write-Host "`nMovidos: $movidos repos para suas categorias." -ForegroundColor Green
