<#
.SYNOPSIS
    Auto-correcao de "repositorio nao encontrado": valida workspace, resolve o
    nome correto no catalogo GitHub, clona o que faltar, indexa no
    codebase-memory e atualiza o catalogo do Hub. Nao usa LLM (custo zero de tokens).

.DESCRIPTION
    Entrada (qualquer combinacao):
      - -Nome "repo1,repo2"
      - scripts\logs\repos-nao-encontrados.txt (1 nome por linha; # = comentario).
      - Logs de casos do Hub (app\api\logs\casos\*.jsonl, ultimos -DiasLogs dias):
        linhas "REPO_NAO_ENCONTRADO: <nome>" escritas pelos agentes. Nomes ja
        tratados ficam em scripts\logs\repos-ja-tratados.txt e nao voltam.

    Agendado no Windows (tarefa "Hub - Validar e clonar repos", a cada 30 min).
    Sem nada a fazer, sai em segundos sem gravar log.

    Para cada nome:
      1. Em disco com o nome informado?                       -> usa a pasta.
      2. No github-repos-cache.json (exato ou equivalente:
         ignora snr-/hcm-, remuneracao = remuneration)?        -> nome real.
      3. Nome real em disco?                                   -> usa a pasta.
         Senao                                                 -> git clone.
      4. Pasta fora do catalogo do Hub, recem-clonada ou -Reindexar
                                                               -> index_repository.
      5. Se indexou algo -> regenera Agentes\catalogo-projetos.md.

    GUARDRAILS
      - So "git clone". Nunca reset, pull, push, commit ou delete.
      - So URLs SSH da org senior-sistemas vindas do catalogo local.
      - Nome validado (^[A-Za-z0-9._-]+$).
      - Ambiguo (mais de 1 candidato) ou so "parecido": nunca clona, so sugere.
      - Limites: -MaximoClones (5) e -MaximoIndexacoes (10) por execucao.
      - -DryRun simula tudo sem alterar nada.
      - Log em scripts\logs\validar-repos-<data>.log.

.EXAMPLE
    .\validar-e-clonar-repos.ps1 -Nome snr-hcm-remuneration-backend -DryRun
    .\validar-e-clonar-repos.ps1 -Nome "snr-remuneracao-backend" -Reindexar
    .\validar-e-clonar-repos.ps1          # processa o arquivo de pendencias
#>
[CmdletBinding()]
param(
    [string[]]$Nome,
    # Pasta de destino RELATIVA a Repositorios (qualquer nivel), ex.: "Gestao de pessoas HCM X\Folha X".
    [string]$Destino,
    [int]$MaximoClones = 5,
    [int]$MaximoIndexacoes = 10,
    [ValidateSet('fast', 'moderate', 'full')]
    [string]$Modo = 'fast',
    [switch]$Reindexar,
    # Desde 09/11 quem indexa e o PROPRIO HUB (indice do servico; o desta conta o Hub nao le).
    # Este script so clona. -IndexarLocal reativa a indexacao antiga nesta conta (uso manual).
    [switch]$IndexarLocal,
    [int]$DiasLogs = 3,
    [switch]$SemLogsHub,
    [switch]$DryRun
)

$ErrorActionPreference = 'Continue'

$RepoRoot   = Split-Path -Parent $PSScriptRoot
$LogDir     = Join-Path $PSScriptRoot 'logs'
$Pending    = Join-Path $LogDir 'repos-nao-encontrados.txt'
$Cache      = Join-Path $RepoRoot 'github-repos-cache.json'
$HubDir     = Join-Path (Split-Path -Parent $RepoRoot) 'Produto Hub Especialistas IA'
$HubCatalog = Join-Path $HubDir 'Agentes\catalogo-projetos.md'
$HubGerador = Join-Path $HubDir 'scripts\gerar-catalogo-disco.ps1'
$HubMapa    = Join-Path $HubDir 'scripts\gerar-mapa-servicos.ps1'
$Cbm        = Join-Path $env:LOCALAPPDATA 'Programs\codebase-memory-mcp\codebase-memory-mcp.exe'
$Org        = 'senior-sistemas'
. (Join-Path $PSScriptRoot 'lib-estrutura.ps1')   # Get-Repos / Get-IndiceRepos / Resolve-Pasta

if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir | Out-Null }

# Uma execucao por vez (agendada + manual nao competem).
$mutex = New-Object System.Threading.Mutex($false, 'Global\validar-e-clonar-repos')
if (-not $mutex.WaitOne(0)) { Write-Host 'Outra execucao em andamento; saindo.'; exit 0 }

# Pedidos feitos pela TELA do Hub (clonar/atualizar) + validacao com o GitHub a cada 3 h.
# Roda ANTES de tudo porque este script sai cedo quando nao ha pendencia de agente.
# Falha aqui nao interrompe o restante.
$ProcHub = Join-Path $PSScriptRoot 'processar-pedidos-hub.ps1'
if (-not $DryRun -and (Test-Path $ProcHub)) {
    try { & $ProcHub } catch { Write-Host "processar-pedidos-hub falhou: $($_.Exception.Message)" }
}

# Mantem so os 30 logs mais recentes deste script.
Get-ChildItem -Path $LogDir -Filter 'validar-repos-*.log' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -Skip 30 | Remove-Item -ErrorAction SilentlyContinue

$LogFile = Join-Path $LogDir ("validar-repos-{0}.log" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))

function Log([string]$msg, [string]$nivel = 'INFO') {
    $linha = "{0} [{1}] {2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $nivel, $msg
    Add-Content -Path $LogFile -Value $linha -Encoding UTF8
    Write-Host $linha
}

function Normalizar([string]$n) {
    $x = $n.ToLower()
    $x = $x -replace '^snr-', ''
    $x = $x -replace '(^|-)hcm(-|$)', '$1'
    $x = $x -replace 'remuneracao', 'remuneration'
    $x = $x -replace '-+', '-'
    return $x.Trim('-')
}

# --- entrada (checada primeiro: sem pendencias, sai sem ler nada pesado) ----
$entrada = @()
if ($Nome) { $entrada += $Nome }
if (Test-Path $Pending) {
    $entrada += Get-Content $Pending | Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('#') }
}
# Logs de casos do Hub: agentes escrevem "REPO_NAO_ENCONTRADO: <nome>" quando nao acham um repo.
# So arquivos dos ultimos $DiasLogs dias; nomes ja tratados nao voltam (anti-loop).
$Tratados = Join-Path $LogDir 'repos-ja-tratados.txt'
$HubCasos = Join-Path $HubDir 'app\api\logs\casos'
$deLogs = @()
if (-not $SemLogsHub -and (Test-Path $HubCasos)) {
    $arqs = @(Get-ChildItem -LiteralPath $HubCasos -Filter *.jsonl -ErrorAction SilentlyContinue |
              Where-Object { $_.LastWriteTime -ge (Get-Date).AddDays(-$DiasLogs) })
    if ($arqs.Count) {
        $deLogs = @(Select-String -Path $arqs.FullName -Pattern 'REPO_NAO_ENCONTRADO:\s*`?([A-Za-z0-9._-]+)' -AllMatches |
                    ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)
        $jaTratados = if (Test-Path $Tratados) { @(Get-Content $Tratados) } else { @() }
        $deLogs = @($deLogs | Where-Object { $jaTratados -notcontains $_ })
        $entrada += $deLogs
    }
}
$entrada = @($entrada | ForEach-Object { $_ -split '[,;\s]+' } | ForEach-Object { $_.Trim() } |
    Where-Object { $_ } | Select-Object -Unique)
if ($entrada.Count -eq 0) { Remove-Item $LogFile -ErrorAction SilentlyContinue; exit 0 }

# --- catalogo GitHub --------------------------------------------------------
if (-not (Test-Path $Cache)) { Log "Catalogo nao encontrado: $Cache" 'ERRO'; exit 1 }
# Atribuir antes de filtrar: no PowerShell 5.1, "ConvertFrom-Json | Where-Object"
# entrega o array inteiro como 1 objeto e o filtro nao roda item a item.
$todosRepos = Get-Content $Cache -Raw | ConvertFrom-Json
$catalogo = @($todosRepos | Where-Object { -not $_.isArchived -and $_.sshUrl -like "git@github.com:$Org/*" })
if ($catalogo.Count -eq 0) { Log 'Catalogo vazio apos filtro; abortando por seguranca.' 'ERRO'; exit 1 }

# --- destino de clone -------------------------------------------------------
# -Destino = pasta RELATIVA a Repositorios (ex.: "Gestao de pessoas HCM X\Moods Pesquisa e clima"),
# em qualquer nivel; rejeita '..', caminho absoluto e pasta dentro de repo. Sem -Destino: o produto
# (1o nivel) cujo nome termina em "HCM X", descoberto no disco.
if (-not $Destino) {
    $pasta = Get-ChildItem -LiteralPath $RepoRoot -Directory | Where-Object { $_.Name -match 'HCM X$' } | Select-Object -First 1
    if (-not $pasta) { Log 'Pasta "HCM X" nao encontrada. Use -Destino <pasta relativa>.' 'ERRO'; exit 1 }
    $Destino = $pasta.Name
}
$vDest = Resolve-Pasta $RepoRoot $Destino
if (-not $vDest.Ok) { Log "Destino invalido '$Destino': $($vDest.Erro)" 'ERRO'; exit 1 }
if (-not (Test-Path -LiteralPath $vDest.Abs)) { Log "Destino inexistente: $($vDest.Rel)" 'ERRO'; exit 1 }
$Destino = $vDest.Abs

# --- repos em disco (qualquer profundidade) e catalogo do Hub ---------------
$emDisco = @{}
$repoPorNome = Get-IndiceRepos (Get-Repos $RepoRoot)
foreach ($k in $repoPorNome.Keys) { $emDisco[$k] = $repoPorNome[$k].FullName }
$hubTexto = if (Test-Path $HubCatalog) { Get-Content $HubCatalog -Raw } else { '' }
function NoCatalogoHub([string]$repo) { $hubTexto -match ("(?m)^- " + [regex]::Escape($repo) + "\s+path=") }

$env:GIT_TERMINAL_PROMPT = '0'
$env:GIT_SSH_COMMAND = 'ssh -o BatchMode=yes -o ConnectTimeout=20'

Log ("Inicio. Entradas={0} DryRun={1} Reindexar={2} Modo={3}" -f $entrada.Count, [bool]$DryRun, [bool]$Reindexar, $Modo)

$resolvidos = @(); $paraIndexar = [ordered]@{}; $clones = 0

function Marcar([string]$dir, [bool]$novo) {
    $repo = Split-Path $dir -Leaf
    if ($novo -or $Reindexar -or -not (NoCatalogoHub $repo)) { $script:paraIndexar[$dir] = $repo }
}

foreach ($n in $entrada) {
    if ($n -notmatch '^[A-Za-z0-9._-]+$') { Log "Nome invalido ignorado: '$n'" 'AVISO'; continue }

    if ($emDisco.ContainsKey($n.ToLower())) {
        $dir = $emDisco[$n.ToLower()]
        $st = if (NoCatalogoHub $n) { 'no catalogo do Hub' } else { 'FORA do catalogo do Hub' }
        Log "$n -> ja existe em disco ($st)."
        Marcar $dir $false; $resolvidos += $n; continue
    }

    $alvo = @($catalogo | Where-Object { $_.name -ieq $n })
    if ($alvo.Count -eq 0) {
        $nn = Normalizar $n
        $alvo = @($catalogo | Where-Object { (Normalizar $_.name) -eq $nn })
        if ($alvo.Count -eq 1) { Log "$n -> nome real no GitHub: $($alvo[0].name)" }
    }

    if ($alvo.Count -eq 0) {
        $nn = Normalizar $n
        $sug = @($catalogo | Where-Object { $m = Normalizar $_.name; $m -like "*$nn*" -or $nn -like "*$m*" } |
                 Select-Object -First 5 -ExpandProperty name)
        if ($sug.Count) { Log "$n -> nao existe no GitHub. Parecidos (nao clonado): $($sug -join ', ')" 'AVISO' }
        else            { Log "$n -> nao existe no GitHub e sem parecidos." 'AVISO' }
        continue
    }
    if ($alvo.Count -gt 1) { Log "$n -> ambiguo ($($alvo.name -join ', ')). Nao clonado." 'AVISO'; continue }

    $real = $alvo[0]
    if ($emDisco.ContainsKey($real.name.ToLower())) {
        Log "$($real.name) -> ja existe em disco. Use este nome nas analises."
        Marcar $emDisco[$real.name.ToLower()] $false; $resolvidos += $n; continue
    }

    if ($clones -ge $MaximoClones) { Log "$($real.name) -> limite de $MaximoClones clones; fica pendente." 'AVISO'; continue }
    $alvoDir = Join-Path $Destino $real.name
    if ($DryRun) { Log "[DRY-RUN] clonaria $($real.sshUrl) em $alvoDir"; $clones++; $paraIndexar[$alvoDir] = $real.name; continue }

    Log "Clonando $($real.sshUrl) ..."
    & git clone --quiet $real.sshUrl $alvoDir 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path $alvoDir '.git'))) {
        Log "$($real.name) -> clonado."; $clones++; $resolvidos += $n; Marcar $alvoDir $true
    } else {
        Log "$($real.name) -> FALHA no clone (exit $LASTEXITCODE). Verifique acesso SSH." 'ERRO'
    }
}

# --- indexacao (mesmo metodo do indexar-repositorios.ps1 do Hub) ------------
# JSON por stdin em UTF-8 SEM BOM e saida por ARQUIVO: no CBM 0.11 pipe na
# saida trava aguardando o daemon, e BOM no stdin gera "repo_path is required".
$indexados = 0; $falhasIdx = 0
if ($paraIndexar.Count -and -not $IndexarLocal) {
    Log ("{0} repo(s) para indexar: o Hub indexa sozinho (verificacao a cada 15 min). Nada a fazer aqui." -f $paraIndexar.Count)
}
if ($paraIndexar.Count -and $IndexarLocal) {
    if (-not (Test-Path $Cbm)) { Log "codebase-memory-mcp nao encontrado em $Cbm" 'ERRO' }
    else {
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [Console]::OutputEncoding = $utf8NoBom; $OutputEncoding = $utf8NoBom
        $i = 0
        foreach ($dir in $paraIndexar.Keys) {
            if ($i -ge $MaximoIndexacoes) { Log "Limite de $MaximoIndexacoes indexacoes; restante fica para a proxima." 'AVISO'; break }
            $i++
            if ($DryRun) { Log "[DRY-RUN] indexaria $dir ($Modo)"; continue }
            $payload = @{ repo_path = ($dir -replace '\\', '/'); mode = $Modo } | ConvertTo-Json -Compress
            $tmp = Join-Path $env:TEMP ("cbm_idx_{0}.json" -f [Guid]::NewGuid().ToString('N'))
            Log "Indexando $($paraIndexar[$dir]) ..."
            try {
                $payload | & $Cbm cli --quiet --json index_repository > $tmp 2>$null
                $env_ = (Get-Content $tmp -Raw -ErrorAction SilentlyContinue) | ConvertFrom-Json
                $res = if ($env_.structuredContent) { $env_.structuredContent } else { $env_ }
                if ($res.status -eq 'indexed') { $indexados++; Log ("  OK: {0} nos, {1} arestas" -f $res.nodes, $res.edges) }
                else { $falhasIdx++; Log ("  FALHA: {0} {1}" -f $res.error, $res.hint) 'ERRO' }
            } catch { $falhasIdx++; Log "  ERRO: $($_.Exception.Message)" 'ERRO' }
            Remove-Item $tmp -Force -ErrorAction SilentlyContinue
        }
    }
}

# --- catalogo do Hub --------------------------------------------------------
if ($indexados -gt 0 -and (Test-Path $HubGerador)) {
    try { & $HubGerador | Out-Null; Log 'Catalogo do Hub regenerado (Agentes\catalogo-projetos.md).' }
    catch { Log "Falha ao regenerar catalogo do Hub: $($_.Exception.Message)" 'ERRO' }
}
# Regenera o mapa servico->repo sempre que clonar algo (reflete repos novos), mesmo
# sem indexacao, pois o mapa so depende do disco/catalogo GitHub.
if ($clones -gt 0 -and (Test-Path $HubMapa)) {
    try { & $HubMapa | Out-Null; Log 'Mapa servico->repo regenerado (Agentes\mapa-servicos.md).' }
    catch { Log "Falha ao regenerar o mapa servico->repo: $($_.Exception.Message)" 'ERRO' }
}

# --- pendencias: remove so o que foi resolvido ------------------------------
if (-not $DryRun -and (Test-Path $Pending) -and $resolvidos.Count) {
    $restante = @(Get-Content $Pending | Where-Object { $resolvidos -notcontains $_.Trim() })
    Set-Content -Path $Pending -Value $restante -Encoding UTF8
}

# nomes vindos dos logs do Hub ficam marcados como tratados (resolvidos ou nao),
# para nao repetir clone/aviso a cada execucao. Para reprocessar, use -Nome.
if (-not $DryRun -and $deLogs.Count) {
    Add-Content -Path $Tratados -Value $deLogs -Encoding UTF8
    Log ("Vindos dos logs do Hub: {0}" -f ($deLogs -join ', '))
}

Log ("Fim. Clonados={0} Indexados={1} FalhasIndexacao={2} Resolvidos={3}" -f $clones, $indexados, $falhasIdx, $resolvidos.Count)
