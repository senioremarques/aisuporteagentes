# ==============================================================================
# Clonador / Atualizador de repositorios da org senior-sistemas (GitHub)
#
# OBJETIVO:
#   Baixar (clone) e manter atualizados (pull) os repositorios de produto da
#   Senior no GitHub, para uso como base de contexto de IA de suporte.
#
# ESCOPO (Escopo B): baixa TUDO, exceto os dominios que claramente nao sao do
#   suporte de Gestao de Pessoas / Plataforma / Flow / XT. A lista de dominios
#   descartados esta em $DominiosDescartar abaixo e pode ser ajustada.
#
# SEGURANCA:
#   - SOMENTE LEITURA: usa apenas clone/fetch/pull. NUNCA faz push/commit.
#   - Autenticacao via SSH (git@github.com), chave ja configurada.
#   - Clone raso (--depth 1) por padrao: baixa so o ultimo snapshot, sem todo o
#     historico. Reduz MUITO o espaco em disco e o tempo. Ideal para contexto
#     de IA (nao precisamos do historico de commits).
#
# PARAMETROS:
#   -DryRun            : So lista o que seria baixado + tamanho estimado. Nao baixa.
#   -ComHistorico      : Clone completo (com historico). Padrao e raso (--depth 1).
#   -Destino <path>    : Pasta raiz onde clonar. Padrao: ...\Repositorios-GitHub
#   -Catalogo <path>   : JSON do catalogo (padrao: github-repos-cache.json ao lado)
# ==============================================================================
param(
    [switch]$DryRun,
    [switch]$ComHistorico,
    [switch]$PularExistentes,   # Nao revalida repos ja clonados; vai direto aos que faltam (retomada rapida apos queda)
    [string]$Destino = "",
    [string]$Catalogo = "",
    [string]$Gh = "C:\Program Files\GitHub CLI\gh.exe"
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Continue'

$pastaScript = $PSScriptRoot
if (-not $Catalogo) { $Catalogo = Join-Path $pastaScript "github-repos-cache.json" }
if (-not $Destino)  { $Destino  = Join-Path (Split-Path $pastaScript -Parent) "Repositorios-GitHub" }

# ------------------------------------------------------------------------------
# Dominios (2o token do nome snr-XXX) a DESCARTAR — produtos de outros negocios
# que claramente NAO fazem parte do suporte de Gestao de Pessoas / Plataforma /
# Flow / XT. Baseado na confirmacao do usuario: fora agro, ERP, CRM, WMS/TMS,
# fretes/logistica e industria.
# Ajuste esta lista conforme necessario.
# ------------------------------------------------------------------------------
$DominiosDescartar = @(
    # ERP (Senior X e legado)
    'erpx','erp','erpxt','erpxlon','erpmad','sreerp',
    # Agro
    'agro','agrox','agr','mobagro','liagro','inmet','cepea','ipea','aneel','camil','gabardo',
    # CRM
    'crm','crmx',
    # WMS / logistica / armazem / fretes / transporte / expedicao
    'wms','wmsx','wmx','siltwms','silt','yms','tms','tmsx','tmsentregas','tmschecklist',
    'gkofrete','wfrete4','freteless','freteweb','fretev2','fretelicenca','frete',
    'logistica','roteirizacao','expedidor','cargopolo','frotas','wscoletasentregas',
    'exportarcte','coletores','gondola','rms','rmsutils',
    # Industria / materiais / producao / construcao
    'canteiro','construcao','leilao','cotei','leadtime','quantitativos',
    # Fiscais / notas / tributos de ERP (nao-HCM)
    'nfc','nfe','nfse','edocs','edocsx','exclusion',
    # Outros produtos nao-HCM
    'novasoft','frente','pdv','ronda','rondax','rondaxt','cef4xt','vetorhxt',
    'uau','uauxt','mega','megaxt','cigam','ecm','ged','documentos','sam',
    'approvo','pratique','hypnobox','likeon','leroymerlin','estadao','correios',
    'bacen','bcb','cvm','pgfn','receitafederal','ministeriotrabalho','govbr','ans','aneel',
    'skyone','seniorcapital','marketingintelligence','mktint','marketing'
)

# Termos que, se aparecerem no nome, FORCAM manter o repo mesmo que o dominio
# caia na lista de descarte (ex: integracao HCM/ponto que comece com outro prefixo).
$ForcarManter = @('hcm','gestao-pessoas','gestao-ponto','careers','career','payroll',
    'esocial','social','desempenho','remunera','remuneration','folha','vacation','ferias',
    'seniorflow','flowai','platform','plataforma','senior-xt','onboard','offboard',
    'recruit','vacancy','candidat','talent','moods','konviva','sara','treinamento','lms',
    'jornada','journey','headcount','diversity','competency','profileassessment',
    'questionnaire','ats','jobboard','jobconvo','pontomobile','pontual','clocking',
    'tenant','authentication','authorization','access-control','acesso','seguranca',
    'agentx','mcp','kcs','dataoffice','data-office')

# Termos que, se aparecerem em QUALQUER parte do nome, DESCARTAM o repo — pega
# produtos de outros negocios cujo 2o token e generico (ex: snr-gestao-...-wms,
# snr-gestao-de-transportes-tms, snr-gestao-empresarial-...). O ForcarManter tem
# prioridade sobre isto: um repo que casa ForcarManter nunca e descartado aqui.
$TermosDescartar = @(
    '-wms','-tms','-erp','-crm','-agro','-frete','armazenagem','transporte',
    'empresarial','logistica','industria','faturamento','estoque','fiscal',
    'edocs','nota-fiscal','gestao-de-transportes','gestao-comercial'
)

Write-Host ""
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "  Clonador de repositorios GitHub - senior-sistemas" -ForegroundColor Cyan
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "Destino : $Destino"
Write-Host "Modo    : $(if ($DryRun){'DRY-RUN (so listar)'}else{'CLONAR/ATUALIZAR'})"
Write-Host "Clone   : $(if ($ComHistorico){'COMPLETO (com historico)'}else{'RASO --depth 1'})"
Write-Host ""

if (-not (Test-Path $Catalogo)) {
    Write-Host "ERRO: catalogo nao encontrado: $Catalogo" -ForegroundColor Red
    Write-Host "Gere com: gh repo list senior-sistemas --limit 5000 --json name,description,sshUrl,isArchived,updatedAt" -ForegroundColor Yellow
    exit 1
}

$repos = Get-Content $Catalogo -Raw | ConvertFrom-Json

# ------------------------------------------------------------------------------
# Filtro
# ------------------------------------------------------------------------------
$selecionados = $repos | Where-Object {
    if ($_.isArchived) { return $false }                      # ignora arquivados
    $nome = $_.name
    $dominio = ($nome -split '-')[1]

    # 1) ForcarManter tem prioridade maxima: se casa, mantem sempre
    foreach ($t in $ForcarManter) { if ($nome -match [regex]::Escape($t)) { return $true } }

    # 2) Descarte por termo em qualquer parte do nome
    foreach ($t in $TermosDescartar) { if ($nome -match [regex]::Escape($t)) { return $false } }

    # 3) Descarte por dominio (2o token)
    return ($dominio -notin $DominiosDescartar)
}

Write-Host "Repositorios no catalogo : $($repos.Count)" -ForegroundColor Gray
Write-Host "Selecionados para baixar : $($selecionados.Count)" -ForegroundColor Green
Write-Host "Descartados              : $($repos.Count - $selecionados.Count)" -ForegroundColor DarkGray
Write-Host ""

# ------------------------------------------------------------------------------
# DRY-RUN: so lista e salva a selecao
# ------------------------------------------------------------------------------
if ($DryRun) {
    $saida = Join-Path $pastaScript "_selecao-clone.txt"
    $selecionados | Select-Object -ExpandProperty name | Sort-Object | Out-File $saida -Encoding utf8
    Write-Host "Lista de selecionados salva em: $saida" -ForegroundColor Cyan
    Write-Host "`nPrimeiros 30 selecionados:" -ForegroundColor Cyan
    $selecionados | Select-Object -ExpandProperty name | Sort-Object | Select-Object -First 30
    Write-Host "`n(DRY-RUN: nada foi baixado. Rode sem -DryRun para clonar.)" -ForegroundColor Yellow
    exit 0
}

# ------------------------------------------------------------------------------
# CLONE / UPDATE
# ------------------------------------------------------------------------------
if (-not (Test-Path $Destino)) { New-Item -ItemType Directory -Path $Destino -Force | Out-Null }

$log = Join-Path $pastaScript ("clone-log-{0:yyyyMMdd-HHmmss}.txt" -f (Get-Date))
$total = $selecionados.Count
$i = 0; $ok = 0; $atualizados = 0; $erros = 0
$depthArg = if ($ComHistorico) { @() } else { @('--depth','1') }

foreach ($repo in $selecionados) {
    $i++
    $nome = $repo.name
    $alvo = Join-Path $Destino $nome
    $pct = [math]::Round(($i/$total)*100)
    Write-Host ("[{0,4}/{1}] ({2,3}%) {3}" -f $i, $total, $pct, $nome) -NoNewline

    try {
        if ((Test-Path (Join-Path $alvo ".git")) -and $PularExistentes) {
            # Retomada rapida: repo ja existe e nao queremos revalidar, so pula
            Write-Host "  (ja existe, pulado)" -ForegroundColor DarkGray; $ok++
        }
        elseif (Test-Path (Join-Path $alvo ".git")) {
            # Ja existe: atualiza (fetch + reset para o estado remoto, somente leitura)
            git -C $alvo fetch --prune origin 2>&1 | Out-Null
            $branch = git -C $alvo symbolic-ref --short HEAD 2>$null
            if (-not $branch) { $branch = (git -C $alvo remote show origin 2>$null | Select-String 'HEAD branch:' ) -replace '.*HEAD branch:\s*','' }
            git -C $alvo reset --hard "origin/$branch" 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0) { Write-Host "  ATUALIZADO" -ForegroundColor Green; $atualizados++; $ok++ }
            else { Write-Host "  ERRO update" -ForegroundColor Red; $erros++; "$nome : erro update" | Add-Content $log }
        } else {
            # Novo: clona
            git clone @depthArg $repo.sshUrl $alvo 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0) { Write-Host "  CLONADO" -ForegroundColor Green; $ok++ }
            else { Write-Host "  ERRO clone" -ForegroundColor Red; $erros++; "$nome : erro clone" | Add-Content $log }
        }
    } catch {
        Write-Host "  EXCECAO" -ForegroundColor Red; $erros++
        "$nome : $($_.Exception.Message)" | Add-Content $log
    }
}

Write-Host ""
Write-Host "==================================================================" -ForegroundColor Cyan
Write-Host "  Concluido" -ForegroundColor Cyan
Write-Host "  Sucesso: $ok  (novos clones + $atualizados atualizados)" -ForegroundColor Green
Write-Host "  Erros  : $erros $(if($erros -gt 0){"(ver $log)"})" -ForegroundColor $(if($erros -gt 0){'Red'}else{'Gray'})
Write-Host "  Espaco usado em disco:" -ForegroundColor Gray
$usoGB = [math]::Round(((Get-ChildItem $Destino -Recurse -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum)/1GB,2)
Write-Host "  $usoGB GB em $Destino" -ForegroundColor Gray
Write-Host "==================================================================" -ForegroundColor Cyan
