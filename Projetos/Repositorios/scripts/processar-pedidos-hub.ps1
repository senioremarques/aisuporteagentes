<#
.SYNOPSIS
    Executa, NA CONTA DO EVAN, o que o Hub pediu pela tela (aba "Indice de codigo") e
    valida a cada 3 h o clone local contra o GitHub.

.DESCRIPTION
    Chamado no fim do validar-e-clonar-repos.ps1 (tarefa "Hub - Validar e clonar repos",
    a cada 30 min, so com o Evan logado). NAO cria tarefa nem mexe em permissao.
    Precisa da conta do Evan porque o clone/pull usa a chave SSH dele.

    1) PEDIDOS DO HUB (scripts\logs\pedidos-hub.jsonl, append-only, escrito pelo Hub):
         clonar    -> git clone <sshUrl> Repositorios\<pasta escolhida na tela, qualquer nivel>\<repo>
                      (pasta relativa; rejeita '..' e caminho absoluto; nao duplica repo ja clonado em outra pasta)
         atualizar -> git pull --ff-only (nunca descarta alteracao local; se nao der, registra erro)
       Resultado em scripts\logs\pedidos-hub-resultados.jsonl (append-only). O Hub indexa sozinho
       depois (verificacao automatica a cada 15 min detecta repo novo/atualizado).

    2) VALIDACAO COM O GITHUB (no maximo a cada -HorasValidacao, padrao 3 h):
         - atualiza Repositorios\github-repos-cache.json (gh repo list; so sobrescreve se vier completo)
         - para cada repo clonado: commit do branch atual no GitHub (git ls-remote, SO LEITURA) x local
         - grava Repositorios\repos-status.json -> o Hub mostra "atualizados no GitHub" e avisa.

.EXAMPLE
    .\processar-pedidos-hub.ps1                 # pedidos + validacao (se ja deu 3 h)
    .\processar-pedidos-hub.ps1 -ForcarValidacao
    .\processar-pedidos-hub.ps1 -DryRun
#>
param(
    [int]$HorasValidacao = 3,
    [switch]$ForcarValidacao,
    # Tempo maximo processando pedidos numa execucao (a tarefa do Windows corta em 60 min).
    [int]$MinutosMaximo = 50,
    # So regrava a lista do GitHub (sem pedidos e sem comparar os clones).
    [switch]$SoLista,
    [switch]$DryRun,
    [string]$Org = 'senior-sistemas',
    [string]$Gh = 'C:\Program Files\GitHub CLI\gh.exe'
)
$ErrorActionPreference = 'Continue'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $PSScriptRoot 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$ArqPedidos = Join-Path $LogDir 'pedidos-hub.jsonl'
$ArqResult = Join-Path $LogDir 'pedidos-hub-resultados.jsonl'
$ArqUltimaValid = Join-Path $LogDir 'ultima-validacao-github.txt'
$ArqCache = Join-Path $RepoRoot 'github-repos-cache.json'
$ArqStatus = Join-Path $RepoRoot 'repos-status.json'
$LogFile = Join-Path $LogDir ("pedidos-hub-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
# O gh devolve UTF-8; sem isto o PowerShell 5.1 decodifica pela codepage do console e
# corrompe os acentos das descricoes ("permissoes" virava "permiss├Áes"). Bug de 09/11.
[Console]::OutputEncoding = $utf8NoBom
$OutputEncoding = $utf8NoBom
$env:GIT_SSH_COMMAND = 'ssh -o BatchMode=yes -o ConnectTimeout=20'
. (Join-Path $PSScriptRoot 'lib-estrutura.ps1')   # Get-Repos / Get-IndiceRepos / Resolve-Pasta (estrutura dinamica)

# Uma execucao por vez (a tarefa agendada e uma execucao manual nao podem rodar juntas).
$mutexHub = New-Object System.Threading.Mutex($false, 'Global\processar-pedidos-hub')
if (-not $mutexHub.WaitOne(0)) { Write-Host 'processar-pedidos-hub: outra execucao em andamento; saindo.'; return }

function Log([string]$m, [string]$nivel = 'INFO') {
    $l = "[{0}] [{1}] {2}" -f (Get-Date -Format 'HH:mm:ss'), $nivel, $m
    Write-Host $l
    [IO.File]::AppendAllText($LogFile, $l + "`r`n", $utf8NoBom)
}
function Resultado([string]$id, [string]$repo, [string]$status, [string]$detalhe, [string]$pasta = '', [string]$caminhoRel = '') {
    if ($DryRun) { Log "[DRY-RUN] resultado $repo = $status ($detalhe)"; return }
    $j = [ordered]@{ id = $id; repo = $repo; status = $status; detalhe = $detalhe; quando = (Get-Date).ToString('o'); pasta = $pasta; caminhoRel = $caminhoRel } | ConvertTo-Json -Compress
    [IO.File]::AppendAllText($ArqResult, $j + "`n", $utf8NoBom)
}
function LerJsonl([string]$arq) {
    if (-not (Test-Path $arq)) { return @() }
    @(Get-Content $arq -Encoding UTF8 | Where-Object { $_.Trim() } | ForEach-Object { try { $_ | ConvertFrom-Json } catch { } })
}

# ---------------- 1) pedidos do Hub ----------------
# Le os pendentes, processa e LE DE NOVO (pedidos feitos na tela durante a execucao entram
# na mesma rodada). Para sozinho em -MinutosMaximo (padrao 50) porque a tarefa do Windows
# tem limite de 1 h por execucao; o que sobrar, a proxima execucao retoma.
if ($SoLista) { $ForcarValidacao = $true }
$inicioPedidos = Get-Date
$tempoEsgotado = $false
$cache = @()
if (Test-Path $ArqCache) { $cache = Get-Content $ArqCache -Raw -Encoding UTF8 | ConvertFrom-Json }
$porNome = @{}; foreach ($c in $cache) { if ($c.name) { $porNome[$c.name.ToLower()] = $c } }
$rodada = 0
while (-not $SoLista -and -not $tempoEsgotado) {
    $feitos = @{}
    foreach ($r in (LerJsonl $ArqResult)) { $feitos[$r.id] = $true }
    $pendentes = @(LerJsonl $ArqPedidos | Where-Object { -not $feitos.ContainsKey($_.id) })
    if (-not $pendentes.Count) { break }
    $rodada++
    Log "Rodada $($rodada): $($pendentes.Count) pedido(s) do Hub pendente(s)."
    foreach ($p in $pendentes) {
        if (((Get-Date) - $inicioPedidos).TotalMinutes -ge $MinutosMaximo) {
            $tempoEsgotado = $true
            Log "Limite de $MinutosMaximo min desta execucao atingido; o restante fica para a proxima execucao." 'AVISO'
            break
        }
        $nome = [string]$p.repo
        if ($nome -notmatch '^[A-Za-z0-9._-]{2,100}$') { Resultado $p.id $nome 'erro' 'nome invalido'; continue }
        if ($p.acao -eq 'clonar') {
            # Destino = pasta ESCOLHIDA na tela (pasta, relativa a Repositorios; 'grupo' = pedido antigo, so o produto).
            $pedida = if ($p.pasta) { [string]$p.pasta } else { [string]$p.grupo }
            $v = Resolve-Pasta $RepoRoot $pedida -Criar -SemCriar:$DryRun
            if (-not $v.Ok) { Resultado $p.id $nome 'erro' "pasta invalida '$pedida': $($v.Erro)"; continue }
            $real = $porNome[$nome.ToLower()]
            if (-not $real) { Resultado $p.id $nome 'erro' 'nao esta no catalogo do GitHub'; continue }
            # Ja clonado em QUALQUER profundidade: nao duplica.
            $existente = (Get-IndiceRepos (Get-Repos $RepoRoot))[$real.name.ToLower()]
            if ($existente) { Resultado $p.id $real.name 'ok' "ja estava clonado em $($existente.Pasta)" $existente.Pasta $existente.Rel; continue }
            $destino = Join-Path $v.Abs $real.name
            if ($DryRun) { Log "[DRY-RUN] clonaria $($real.sshUrl) em $destino (pasta: $($v.Rel))"; continue }
            Log "Clonando $($real.name) em $($v.Rel) ..."
            & git clone --quiet $real.sshUrl $destino 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0 -and (Test-Path (Join-Path $destino '.git'))) {
                Resultado $p.id $real.name 'ok' "clonado em $($v.Rel)" $v.Rel "$($v.Rel)/$($real.name)"; Log "  OK"
            }
            else { Resultado $p.id $real.name 'erro' "falha no clone (exit $LASTEXITCODE): verifique acesso SSH/equipe no GitHub" $v.Rel; Log "  FALHA" 'ERRO' }
        }
        elseif ($p.acao -eq 'atualizar') {
            # Acha o clone pelo NOME em qualquer profundidade e faz pull no caminho real.
            $achado = (Get-IndiceRepos (Get-Repos $RepoRoot))[$nome.ToLower()]
            if (-not $achado) { Resultado $p.id $nome 'erro' 'nao encontrado no disco'; continue }
            $dir = $achado.FullName
            if ($DryRun) { Log "[DRY-RUN] git pull --ff-only em $dir"; continue }
            Log "Atualizando $nome em $($achado.Pasta) (pull --ff-only) ..."
            $saida = & git -C $dir pull --ff-only --quiet 2>&1 | Out-String
            if ($LASTEXITCODE -eq 0) { Resultado $p.id $nome 'ok' 'atualizado (pull)' $achado.Pasta $achado.Rel; Log "  OK" }
            else { Resultado $p.id $nome 'erro' ("pull falhou: " + ($saida.Trim() -replace '\s+', ' ').Substring(0, [Math]::Min(200, $saida.Trim().Length))); Log "  FALHA: $saida" 'ERRO' }
        }
        else { Resultado $p.id $nome 'erro' "acao desconhecida: $($p.acao)" }
    }
    if ($DryRun) { break } # DryRun nao grava resultado: sem isso repetiria para sempre
}
if ($tempoEsgotado) { Log 'Validacao com o GitHub adiada (execucao sem tempo).'; return }

# ---------------- 2) validacao com o GitHub (a cada N horas) ----------------
$ultima = if (Test-Path $ArqUltimaValid) { [datetime](Get-Content $ArqUltimaValid -Raw).Trim() } else { [datetime]::MinValue }
if (-not $ForcarValidacao -and ((Get-Date) - $ultima).TotalHours -lt $HorasValidacao) { Log "Validacao com o GitHub: ultima em $ultima; proxima apos $HorasValidacao h."; return }

Log "Validacao com o GitHub: iniciando."
# 2a) lista completa da org (so sobrescreve se vier completa, para nao estragar o catalogo)
if (Test-Path $Gh) {
    $tmp = Join-Path $env:TEMP ("gh_repos_{0}.json" -f $PID)
    & $Gh repo list $Org --limit 5000 --json name,description,sshUrl,isArchived,updatedAt,pushedAt > $tmp 2>$null
    try {
        # PS 5.1: atribuir antes de contar (ConvertFrom-Json direto em @() conta o array como 1).
        $novo = Get-Content $tmp -Raw -Encoding UTF8 | ConvertFrom-Json
        $atual = 0
        if (Test-Path $ArqCache) { $lido = Get-Content $ArqCache -Raw -Encoding UTF8 | ConvertFrom-Json; $atual = $lido.Count }
        if (@($novo).Count -ge [Math]::Max(1000, [int]($atual * 0.9))) {
            if (-not $DryRun) { [IO.File]::WriteAllText($ArqCache, (Get-Content $tmp -Raw -Encoding UTF8), $utf8NoBom) }
            Log "Lista do GitHub atualizada: $(@($novo).Count) repos (antes $atual)."
        } else { Log "Lista do GitHub veio incompleta ($(@($novo).Count)); mantive a atual ($atual)." 'AVISO' }
    } catch { Log "Nao consegui ler a lista do GitHub: $($_.Exception.Message)" 'AVISO' }
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
}

if ($SoLista) { Log 'SoLista: lista do GitHub regravada; comparacao dos clones nao executada.'; return }

# 2b) clone local x GitHub (branch atual), SO LEITURA no GitHub
$status = [ordered]@{}
$atrasados = 0; $verificados = 0
# Todos os repos, em qualquer profundidade (produto\[modulo\]repo); grava o caminho REAL de cada um.
foreach ($rp in (Get-Repos $RepoRoot)) {
    $g = $rp.Produto
    foreach ($d in @([pscustomobject]@{ FullName = $rp.FullName; Name = $rp.Name })) {
        $branch = (& git -C $d.FullName rev-parse --abbrev-ref HEAD 2>$null | Out-String).Trim()
        $local = (& git -C $d.FullName rev-parse HEAD 2>$null | Out-String).Trim()
        $rem = (& git -C $d.FullName ls-remote origin "refs/heads/$branch" 2>$null | Out-String).Trim()
        $remoto = if ($rem) { ($rem -split '\s+')[0] } else { '' }
        $atrasado = [bool]($remoto -and $local -and $remoto -ne $local)
        if ($atrasado) { $atrasados++ }
        $verificados++
        if ($verificados % 50 -eq 0) { Log "  ... $verificados repos comparados com o GitHub ($atrasados atras ate agora; grupo atual: $g)" }
        $status[$d.Name] = [ordered]@{ grupo = $g; pasta = $rp.Pasta; modulo = $rp.Modulo; caminhoRel = $rp.Rel; branch = $branch; local = $local; remoto = $remoto; atrasado = $atrasado; erro = (-not $remoto) }
    }
}
$saida = [ordered]@{ geradoEm = (Get-Date).ToString('o'); verificados = $verificados; atrasados = $atrasados; repos = $status } | ConvertTo-Json -Depth 4
if (-not $DryRun) {
    [IO.File]::WriteAllText($ArqStatus, $saida, $utf8NoBom)
    [IO.File]::WriteAllText($ArqUltimaValid, (Get-Date).ToString('o'), $utf8NoBom)
}
Log "Validacao concluida: $verificados repos verificados, $atrasados atualizados no GitHub (local atras)."
