<#
.SYNOPSIS
    LEGADO (13/11/2026): classifica nos 5 grupos ANTIGOS (inclui "HCM Folha X", que nao existe mais).
    NAO USE: a estrutura de pastas agora e a do Evan; clone pela aba "Indice de codigo" do Hub
    (ou validar-e-clonar-repos.ps1 -Destino "<pasta relativa>").
    Clona (read-only) os repositorios do escopo GitHub da org senior-sistemas,
    organizados por produto em subpastas dentro de "Reposit\u00f3rios".

.DESCRIPTION
    Le o catalogo github-repos-cache.json (gerado via gh), classifica cada repo
    por produto usando regras de prioridade (primeiro match vence) e clona
    apenas o escopo acordado:

      1. Gestao de pessoas HCM XT
      2. Integrador HCM
      3. Gestao de pessoas HCM Folha X
      4. Gestao de pessoas HCM X
      5. Plataforma Senior X   (plataforma/tecnologia + Flow + auth + analytics da plataforma + BI)

    Repos de outros dominios (ERP, Agro, YMS, TMS, WMS, CRM) e conectores
    externos (IBGE, BACEN, Receita, etc.) ficam FORA do escopo.

    OPERACAO READ-ONLY: o script apenas executa `git clone` (repo novo) ou
    `git fetch` + `git reset --hard` (repo ja existente). NUNCA faz push/commit.
    O perfil GitHub usado e somente-leitura.

.PARAMETER DryRun
    Nao clona nada. Apenas mostra a classificacao: quantos repos por pasta,
    quais entram e quais ficam de fora, e grava um relatorio.

.PARAMETER PularExistentes
    Se o diretorio do repo ja existir, nao faz fetch/reset; apenas pula.

.PARAMETER Produto
    Opcional. Clona apenas uma pasta especifica (ex.: "Plataforma Senior X").

.EXAMPLE
    .\clonar-repos-github.ps1 -DryRun
    .\clonar-repos-github.ps1
    .\clonar-repos-github.ps1 -Produto "Gestão de pessoas HCM X"
#>
[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$PularExistentes,
    [string]$Produto
)

$ErrorActionPreference = 'Stop'

# ------------------------------------------------------------------
# Caminhos
# ------------------------------------------------------------------
$RepoRoot = Split-Path -Parent $PSScriptRoot          # ...\Reposit\u00f3rios
$Cache    = Join-Path $RepoRoot 'github-repos-cache.json'
$LogDir   = Join-Path $PSScriptRoot 'logs'
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }
$Stamp    = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogFile  = Join-Path $LogDir "clone-$Stamp.log"
$RelFile  = Join-Path $LogDir "relatorio-$Stamp.txt"

# Nomes EXATOS das pastas de destino.
# IMPORTANTE: o acento (a-til = U+00E3) e montado por CODEPOINT, nunca
# digitado no arquivo, para nao depender do encoding com que o PowerShell
# le este .ps1 (ANSI vs UTF-8), que era o que criava a pasta "GestÃ£o".
$aTil = [char]0x00E3                       # 'a' com til
$Gestao = "Gest${aTil}o de pessoas "       # prefixo "Gestao de pessoas "
$P_HCMXT   = "${Gestao}HCM XT"
$P_INTEGR  = 'Integrador HCM'
$P_FOLHA   = "${Gestao}HCM Folha X"
$P_HCMX    = "${Gestao}HCM X"
$P_PLATAF  = 'Plataforma Senior X'

# Casa cada nome calculado com a pasta REAL ja existente no disco (se houver),
# usando o nome fisico exato. Isso garante que o clone sempre caia na pasta
# correta, mesmo que algo no encoding divirja.
$__fisicas = @(Get-ChildItem -LiteralPath $RepoRoot -Directory -ErrorAction SilentlyContinue)
function Resolver-Pasta([string]$calc) {
    foreach ($f in $__fisicas) {
        # compara ignorando diferencas de acento/encoding: remove tudo que
        # nao for ascii-letra/numero/espaco e compara em minusculas
        $a = ($f.Name  -replace '[^A-Za-z0-9 ]','').ToLower().Trim()
        $b = ($calc     -replace '[^A-Za-z0-9 ]','').ToLower().Trim()
        if ($a -eq $b) { return $f.Name }
    }
    return $calc
}
$P_HCMXT  = Resolver-Pasta $P_HCMXT
$P_INTEGR = Resolver-Pasta $P_INTEGR
$P_FOLHA  = Resolver-Pasta $P_FOLHA
$P_HCMX   = Resolver-Pasta $P_HCMX
$P_PLATAF = Resolver-Pasta $P_PLATAF

function Log($msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg
    Write-Host $line
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
}

# ------------------------------------------------------------------
# Classificador repo -> pasta de produto (ordem = prioridade)
# Retorna o nome da pasta, ou $null se estiver FORA do escopo.
# ------------------------------------------------------------------
function Classificar([string]$name) {

    # --- EXCLUSOES explicitas (outros dominios / conectores externos) ---
    # Esses nunca entram, mesmo que contenham "analytics", "platform", etc.
    $foraPorDominio = @(
        '^snr-agro-', '^snr-erp-', '^snr-erpx', '^snr-erpxt',
        '^snr-yms-', '^snr-tms', '^snr-wms', '^snr-crm',
        '^snr-leaf-', '^snr-sam-', '^snr-edocs', '^snr-bpmn?-form-external'
    )
    $conectoresExternos = @(
        '^snr-ibge-', '^snr-bacen-', '^snr-bcb-', '^snr-cvm-', '^snr-receitafederal-',
        '^snr-pgfn-', '^snr-nfe-', '^snr-estadao-', '^snr-ipea-', '^snr-inmet-',
        '^snr-marketingintelligence-', '^snr-mktint-'
    )
    foreach ($rx in ($foraPorDominio + $conectoresExternos)) {
        if ($name -match $rx) { return $null }
    }

    # --- 1. HCM XT + tecnologia XT transversal (antes do HCM X generico) ---
    #     Inclui os modulos XT do HCM e a tecnologia/plataforma do ambiente XT
    #     (frontend, iac, tools, telemetry, mcp, version portal, cliente G5).
    #     NAO inclui produtos de negocio em XT (ERP/Ronda/VetorH/TMS/WMS/SAM/eDocs).
    if ($name -match '^snr-hcm-xt($|-)' -or $name -match '^snr-hcmxt-') { return $P_HCMXT }
    $tecnologiaXT = @(
        '^snr-senior-xt-',            # senior-xt-frontend, -iac, -tools
        '^snr-xt-',                   # xt-mcp-platform, xt-telemetry-*, xt-version-portal
        '^snr-bi-senior-xt',          # BI do ambiente XT
        '^snr-g5-soap-client$'        # cliente SOAP do G5 (base de integracao XT)
    )
    foreach ($rx in $tecnologiaXT) {
        if ($name -match $rx) { return $P_HCMXT }
    }

    # --- 2. Integrador HCM (legacy / integracao / replication) ---
    if ($name -match '^snr-hcm-(legacy|integracao|integration|replication)') { return $P_INTEGR }

    # --- 3. Folha X (payroll) ---
    if ($name -match '^snr-hcm-payroll' -or $name -match '^snr-analytics-payroll') { return $P_FOLHA }

    # --- 4. HCM X (resto do HCM, inclui analytics do HCM e SST) ---
    if ($name -match '^snr-hcm-' -or
        $name -match '^snr-analytics-hcm' -or
        $name -match '^snr-analytics-sst' -or
        $name -match '^snr-happiness-index-analytics') { return $P_HCMX }

    # --- 5. Plataforma Senior X (plataforma + tecnologia + Flow + auth + analytics da plataforma + BI) ---
    $plataforma = @(
        # core plataforma
        '^snr-platform-',
        # autenticacao / identidade / keycloak
        '^snr-authentication-', '^snr-idp-cloud-authentication', '^snr-senior-identity',
        '^snr-senior-platform-', '^snr-senior-x-keycloak-', '^snr-senior-x-menu-',
        '^snr-java-senior-identity-client', '^snr-config-platform-k8s-authentication',
        # tecnologia base Senior X
        '^snr-senior-core$', '^snr-senior-design-', '^snr-senior-observability$',
        '^snr-senior-context-', '^snr-senior-scaffolds$', '^snr-senior-schematics$',
        '^snr-senior-sql-transpiler$', '^snr-senior-matomo-analytics$',
        '^snr-senior-api-scanner$', '^snr-senior-developer$',
        # Flow (ecossistema)
        '^snr-seniorflow-', '^snr-senior-flow($|-)', '^snr-forms-seniorflow',
        '^snr-bpm($|-)', '^snr-ged($|-)', '^snr-sign-', '^snr-connect-',
        '^snr-sconnect-', '^snr-bot-seniorx-',
        # analytics da plataforma / data studio / datalake de base / BI
        '^snr-analytics-backend$', '^snr-analytics-frontend$', '^snr-data-studio-',
        '^snr-data-analytics-generator$', '^snr-datalake-commons', '^snr-datalake-service$',
        '^snr-datalake-dimensions$', '^snr-datalake-etl-jobs$', '^snr-infra-datalake$',
        '^snr-bi-senior-x', '^snr-matomo-analytics-client$'
    )
    foreach ($rx in $plataforma) {
        if ($name -match $rx) { return $P_PLATAF }
    }

    # --- fora do escopo ---
    return $null
}

# ------------------------------------------------------------------
# Carregar catalogo
# ------------------------------------------------------------------
if (-not (Test-Path $Cache)) { throw "Catalogo nao encontrado: $Cache" }
Log "Lendo catalogo: $Cache"
$repos = Get-Content $Cache -Raw | ConvertFrom-Json
Log "Total de repos no catalogo: $($repos.Count)"

# ------------------------------------------------------------------
# Classificar tudo
# ------------------------------------------------------------------
$mapa = @{}   # pasta -> lista de repos
$fora = New-Object System.Collections.Generic.List[object]
foreach ($r in $repos) {
    if ($r.isArchived) { continue }     # ignora arquivados
    $pasta = Classificar $r.name
    if ($null -eq $pasta) { $fora.Add($r.name); continue }
    if (-not $mapa.ContainsKey($pasta)) { $mapa[$pasta] = New-Object System.Collections.Generic.List[object] }
    $mapa[$pasta].Add($r)
}

# ------------------------------------------------------------------
# Relatorio de classificacao
# ------------------------------------------------------------------
$ordem = @($P_HCMX, $P_FOLHA, $P_HCMXT, $P_INTEGR, $P_PLATAF)
$totalEscopo = ($mapa.Values | ForEach-Object { $_.Count } | Measure-Object -Sum).Sum

$rel = [System.Text.StringBuilder]::new()
[void]$rel.AppendLine("Relatorio de classificacao - $Stamp")
[void]$rel.AppendLine("Catalogo: $($repos.Count) repos | No escopo: $totalEscopo | Fora: $($fora.Count)")
[void]$rel.AppendLine("")
foreach ($p in $ordem) {
    $c = if ($mapa.ContainsKey($p)) { $mapa[$p].Count } else { 0 }
    [void]$rel.AppendLine("===== $p ($c) =====")
    if ($mapa.ContainsKey($p)) {
        $mapa[$p] | Sort-Object name | ForEach-Object { [void]$rel.AppendLine("    "+$_.name) }
    }
    [void]$rel.AppendLine("")
}
[void]$rel.AppendLine("===== FORA DO ESCOPO ($($fora.Count)) =====")
$fora | Sort-Object | ForEach-Object { [void]$rel.AppendLine("    "+$_) }
Set-Content -Path $RelFile -Value $rel.ToString() -Encoding UTF8
Log "Relatorio de classificacao gravado em: $RelFile"

Log "Resumo por pasta:"
foreach ($p in $ordem) {
    $c = if ($mapa.ContainsKey($p)) { $mapa[$p].Count } else { 0 }
    Log ("    {0,-32} {1}" -f $p, $c)
}
Log ("    {0,-32} {1}" -f 'TOTAL NO ESCOPO', $totalEscopo)
Log ("    {0,-32} {1}" -f 'FORA DO ESCOPO', $fora.Count)

if ($DryRun) {
    Log "DryRun ativo: nenhum repo foi clonado. Revise o relatorio acima."
    return
}

# ------------------------------------------------------------------
# Clonar / atualizar (read-only)
# ------------------------------------------------------------------
# -Produto aceita um apelido SEM acento (evita problema de encoding ao
# comparar com as chaves do hashtable). Mapeia para o nome real da pasta.
$apelidos = @{
    'hcmx'       = $P_HCMX
    'folha'      = $P_FOLHA
    'xt'         = $P_HCMXT
    'integrador' = $P_INTEGR
    'plataforma' = $P_PLATAF
}
if ($Produto) {
    $chave = $Produto.ToLower().Trim()
    if ($apelidos.ContainsKey($chave)) {
        $pastasAlvo = @($apelidos[$chave])
    } else {
        # tenta casar pelo nome real ignorando diferencas de acento/caixa
        $match = $ordem | Where-Object { $_ -eq $Produto }
        if ($match) { $pastasAlvo = @($match) }
        else {
            Log "Produto '$Produto' nao reconhecido. Use um apelido: hcmx, folha, xt, integrador, plataforma."
            return
        }
    }
} else {
    $pastasAlvo = $ordem
}

$ok = 0; $erro = 0; $pulado = 0
foreach ($p in $pastasAlvo) {
    if (-not $mapa.ContainsKey($p)) { Log "Pasta sem repos no escopo: $p"; continue }
    $destRoot = Join-Path $RepoRoot $p
    if (-not (Test-Path -LiteralPath $destRoot)) { New-Item -ItemType Directory -Path $destRoot | Out-Null }

    Log "=== Processando '$p' ($($mapa[$p].Count) repos) ==="
    foreach ($r in ($mapa[$p] | Sort-Object name)) {
        $dest = Join-Path $destRoot $r.name
        try {
            if (Test-Path $dest) {
                if ($PularExistentes) { Log "  PULADO (existe): $($r.name)"; $pulado++; continue }
                Log "  ATUALIZANDO: $($r.name)"
                git -C $dest fetch --all --prune --quiet 2>&1 | Out-Null
                git -C $dest reset --hard '@{u}' --quiet 2>&1 | Out-Null
                $ok++
            } else {
                Log "  CLONANDO: $($r.name)"
                git clone --quiet $r.sshUrl $dest 2>&1 | Out-Null
                if ($LASTEXITCODE -ne 0) { throw "git clone saiu com codigo $LASTEXITCODE" }
                $ok++
            }
        } catch {
            Log "  ERRO em $($r.name): $_"
            $erro++
        }
    }
}

Log "=== FIM === OK=$ok  ERRO=$erro  PULADO=$pulado"
Log "Log completo: $LogFile"
