# ==============================================================================
# Buscador de repositorios da org senior-sistemas (GitHub) por palavra-chave
#
# OBJETIVO:
#   Pesquisar no catalogo local (github-repos-cache.json) os repositorios cujo
#   nome OU descricao batem com um ou mais termos. Mostra os resultados com
#   tamanho e, opcionalmente, clona/atualiza os encontrados.
#
# SEGURANCA: somente leitura (clone/fetch/pull). Nunca faz push.
#
# EXEMPLOS:
#   .\buscar-repos.ps1 ponto
#   .\buscar-repos.ps1 folha payroll            # qualquer um dos termos (OR)
#   .\buscar-repos.ps1 gestao-ponto -ETodos     # exige TODOS os termos (AND)
#   .\buscar-repos.ps1 desempenho -Clonar       # ja baixa o que encontrar
#   .\buscar-repos.ps1 carreira -IncluirDescricao   # busca tambem na descricao
#
# PARAMETROS:
#   -Termos            : um ou mais termos de busca (posicional)
#   -ETodos            : exige que TODOS os termos apareçam (padrao: qualquer um)
#   -IncluirDescricao  : busca tambem no campo descricao (padrao: so no nome)
#   -Clonar            : clona/atualiza os repos encontrados (senao, so lista)
#   -ComHistorico      : clone completo (padrao: raso --depth 1)
#   -Destino           : pasta de clone (padrao: ...\Repositorios-GitHub)
# ==============================================================================
[CmdletBinding()]
param(
    [Parameter(Position=0, ValueFromRemainingArguments=$true)]
    [string[]]$Termos,
    [switch]$ETodos,
    [switch]$IncluirDescricao,
    [switch]$Clonar,
    [switch]$ComHistorico,
    [string]$Destino = "",
    [string]$Catalogo = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Continue'

$pastaScript = $PSScriptRoot
if (-not $Catalogo) { $Catalogo = Join-Path $pastaScript "github-repos-cache.json" }
if (-not $Destino)  { $Destino  = Join-Path (Split-Path $pastaScript -Parent) "Repositorios-GitHub" }
$sizesFile = Join-Path $pastaScript "github-repos-sizes.json"

if (-not $Termos -or $Termos.Count -eq 0) {
    Write-Host "Uso: .\buscar-repos.ps1 <termo> [termo2 ...] [-ETodos] [-IncluirDescricao] [-Clonar] [-ComHistorico]" -ForegroundColor Yellow
    exit 1
}
if (-not (Test-Path $Catalogo)) {
    Write-Host "ERRO: catalogo nao encontrado: $Catalogo" -ForegroundColor Red
    Write-Host "Gere com: gh repo list senior-sistemas --limit 5000 --json name,description,sshUrl,isArchived,updatedAt" -ForegroundColor Yellow
    exit 1
}

$repos = Get-Content $Catalogo -Raw | ConvertFrom-Json

# Mapa de tamanhos (opcional)
$sizeMap = @{}
if (Test-Path $sizesFile) {
    Get-Content $sizesFile | Where-Object {$_.Trim() -ne ""} | ForEach-Object {
        try { $o = $_ | ConvertFrom-Json; $sizeMap[$o.name] = $o.size } catch {}
    }
}

# ------------------------------------------------------------------------------
# Filtro de busca
# ------------------------------------------------------------------------------
$encontrados = $repos | Where-Object {
    $alvo = if ($IncluirDescricao) { "$($_.name) $($_.description)" } else { $_.name }
    if ($ETodos) {
        $todos = $true
        foreach ($t in $Termos) { if ($alvo -notmatch [regex]::Escape($t)) { $todos = $false; break } }
        $todos
    } else {
        $algum = $false
        foreach ($t in $Termos) { if ($alvo -match [regex]::Escape($t)) { $algum = $true; break } }
        $algum
    }
} | Sort-Object name

Write-Host ""
Write-Host "Busca: [$($Termos -join ', ')]  (modo: $(if($ETodos){'TODOS'}else{'QUALQUER'}) | campo: $(if($IncluirDescricao){'nome+descricao'}else{'nome'}))" -ForegroundColor Cyan
Write-Host "Encontrados: $($encontrados.Count) repositorios" -ForegroundColor Green
Write-Host ("-" * 70) -ForegroundColor DarkGray

$totalKB = 0
foreach ($r in $encontrados) {
    $kb = $sizeMap[$r.name]
    $totalKB += [int]$kb
    $mb = if ($kb) { "{0,7:N0} MB" -f ($kb/1024) } else { "    ? MB" }
    $arq = if ($r.isArchived) { " [ARQUIVADO]" } else { "" }
    Write-Host ("  {0}  {1}{2}" -f $mb, $r.name, $arq)
    if ($IncluirDescricao -and $r.description) {
        Write-Host ("            {0}" -f $r.description) -ForegroundColor DarkGray
    }
}
Write-Host ("-" * 70) -ForegroundColor DarkGray
if ($totalKB -gt 0) {
    Write-Host ("Tamanho total (.git servidor): {0:N1} GB  |  clone completo em disco ~{1:N0} GB" -f ($totalKB/1MB), ($totalKB/1MB*1.8)) -ForegroundColor Gray
}

# Salva a lista encontrada
$saida = Join-Path $pastaScript "_ultima-busca.txt"
$encontrados | Select-Object -ExpandProperty name | Out-File $saida -Encoding utf8
Write-Host "Lista salva em: $saida" -ForegroundColor DarkGray

# ------------------------------------------------------------------------------
# Clone opcional
# ------------------------------------------------------------------------------
if (-not $Clonar) {
    Write-Host "`n(Somente listagem. Adicione -Clonar para baixar os encontrados.)" -ForegroundColor Yellow
    exit 0
}

if ($encontrados.Count -eq 0) { exit 0 }
if (-not (Test-Path $Destino)) { [System.IO.Directory]::CreateDirectory($Destino) | Out-Null }

$depthArg = if ($ComHistorico) { @() } else { @('--depth','1') }
$i = 0; $ok = 0; $erros = 0
foreach ($r in $encontrados) {
    $i++
    $alvo = Join-Path $Destino $r.name
    Write-Host ("[{0}/{1}] {2}" -f $i, $encontrados.Count, $r.name) -NoNewline
    if (Test-Path (Join-Path $alvo ".git")) {
        git -C $alvo fetch --prune origin 2>&1 | Out-Null
        $branch = git -C $alvo symbolic-ref --short HEAD 2>$null
        git -C $alvo reset --hard "origin/$branch" 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { Write-Host "  ATUALIZADO" -ForegroundColor Green; $ok++ } else { Write-Host "  ERRO" -ForegroundColor Red; $erros++ }
    } else {
        git clone @depthArg $r.sshUrl $alvo 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) { Write-Host "  CLONADO" -ForegroundColor Green; $ok++ } else { Write-Host "  ERRO" -ForegroundColor Red; $erros++ }
    }
}
Write-Host "`nConcluido: $ok ok, $erros erros." -ForegroundColor Cyan
