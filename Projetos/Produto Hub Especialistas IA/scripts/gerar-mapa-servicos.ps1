<#
.SYNOPSIS
  Gera o mapa SERVICO (do log) -> REPOSITORIO (no workspace/GitHub).

.DESCRIPTION
  Os logs do Kibana trazem o nome NATIVO do servico (campo kubernetes.labels.service),
  ex.: "recruitment", "remuneration". No GitHub (versionamento novo da Senior) os repos
  tem outra nomenclatura, ex.: "snr-recruitment-backend", "snr-remuneracao-backend".
  Este script cria um mapa compacto para o agente resolver, em UMA leitura barata,
  qual repo corresponde ao servico do log — ANTES de ir ao indice/codigo.

  Como monta o mapa:
   - Le os repos clonados no disco (Repositorios/<produto>/[<modulo>/]<repo>) — sao os que o agente
     pode abrir de fato.
   - Para cada repo, deriva "chaves de servico" candidatas removendo prefixo snr-/hcm- e
     sufixos -backend/-frontend/-general/-bff/etc., e registra a chave -> repo.
   - Tambem le o github-repos-cache.json para cobrir repos ainda NAO clonados (marcados
     como "nao clonado" no mapa, para o agente saber que existe mas precisa clonar).
   - Equivalencia pt/en conhecida (remuneration=remuneracao) entra como alias.

  Saida: Agentes/mapa-servicos.md (lido pelo agente) — compacto, 1 linha por servico.

.NOTA
  Operacao de LEITURA + escrita de 1 arquivo .md do projeto. Nao toca no SO.
#>
$ErrorActionPreference = 'Stop'
$raizRepos = 'C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios'
$cache     = Join-Path $raizRepos 'github-repos-cache.json'
$saida     = Join-Path $PSScriptRoot '..\Agentes\mapa-servicos.md'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Aliases pt<->en conhecidos (o log pode vir em qualquer um).
$aliases = @{
  'remuneration'  = @('remuneracao')
  'remuneracao'   = @('remuneration')
  'recruitment'   = @('recrutamento')
  'recrutamento'  = @('recruitment')
  'payroll'       = @('folha')
  'contract'      = @('contrato')
  'benefits'      = @('beneficios')
}

# "Peso" do repo como MOTOR do servico: quanto menor, mais provavel ser o repo
# principal daquele servico (menos sufixos tecnicos = mais central).
function Peso-Repo([string]$repo) {
  $p = 0
  foreach ($suf in @('batch','analytics','proposal','bonus','pre-processamento','monitor','orchestrator','processor','database','report','client','cache','integration','settings','bff','e2e-test','api-test','datalake','config','commons','shared')) {
    if ($repo -match "(^|-)$suf(-|$)") { $p += 1 }
  }
  if ($repo -match '-backend$') { $p -= 2 } # backend e o alvo preferido
  return $p
}

# Deriva as "chaves de servico" candidatas a partir do nome do repo.
# Retorna so a RAIZ (1a palavra) e o nome-limpo completo; nada de combinacoes
# intermediarias, para o mapa nao inflar.
function Chaves-De-Repo([string]$repo) {
  $n = $repo.ToLower()
  $n = $n -replace '^snr-', ''
  $n = $n -replace '(^|-)hcm-', '$1'
  $n = $n -replace '-(backend|frontend|bff|general|database|processor|service|api|api-test|datalake|config|dpsi-config|commons|lib|shared|batch|e2e-test|test)$', ''
  $n = $n -replace '-(backend|frontend|bff|general|database|processor|service|api)$', ''
  $n = $n.Trim('-')
  $chaves = New-Object System.Collections.Generic.HashSet[string]
  if ($n) { [void]$chaves.Add($n) }
  $primeira = ($n -split '-')[0]
  if ($primeira) { [void]$chaves.Add($primeira) }
  return $chaves
}

# 1) Repos clonados no disco (os que o agente consegue abrir).
. (Join-Path $raizRepos 'scripts\lib-estrutura.ps1')   # Get-Repos / Get-IndiceRepos (estrutura dinamica)
$emDisco = @{}
# Qualquer profundidade (produto\[modulo\]repo); produto = 1o nivel.
foreach ($r in (Get-Repos $raizRepos)) {
  $k = $r.Name.ToLower()
  if (-not $emDisco.ContainsKey($k)) { $emDisco[$k] = @{ produto = $r.Produto; nome = $r.Name } }
}

# 2) Catalogo GitHub (para saber o que existe mesmo sem estar clonado).
$noGit = @{}
if (Test-Path $cache) {
  $todos = Get-Content $cache -Raw | ConvertFrom-Json
  foreach ($r in @($todos | Where-Object { -not $_.isArchived })) { $noGit[$r.name.ToLower()] = $true }
}

# 3) Monta servico -> repo. So indexa servico de repos BACKEND (onde a primitiva vive);
#    o log aponta o servico do backend. Mantem tambem o repo-fonte para o agente.
$mapa = @{}  # chave-servico -> @{ repo; produto; clonado }
function Registrar($chaves, $repo, $produto, $clonado) {
  foreach ($k in $chaves) {
    if (-not $k) { continue }
    $novo = @{ repo = $repo; produto = $produto; clonado = $clonado; peso = (Peso-Repo $repo) }
    if (-not $mapa.ContainsKey($k)) { $mapa[$k] = $novo; continue }
    $atual = $mapa[$k]
    # Prioridade: clonado > nao clonado; depois MENOR peso (repo mais central/motor).
    $trocar = $false
    if ($clonado -and -not $atual.clonado) { $trocar = $true }
    elseif ($clonado -eq $atual.clonado -and $novo.peso -lt $atual.peso) { $trocar = $true }
    if ($trocar) { $mapa[$k] = $novo }
  }
}

foreach ($repoNome in $emDisco.Keys) {
  $info = $emDisco[$repoNome]
  Registrar (Chaves-De-Repo $repoNome) $info.nome $info.produto $true
}
# repos do catalogo que NAO estao em disco: so backend, para nao poluir
foreach ($repoNome in $noGit.Keys) {
  if ($emDisco.ContainsKey($repoNome)) { continue }
  if ($repoNome -notmatch '-backend$') { continue }
  Registrar (Chaves-De-Repo $repoNome) $repoNome '(nao clonado)' $false
}

# aplica aliases pt<->en: a chave equivalente aponta para o MESMO repo do alias quando
# este for mais "motor" (peso menor) ou quando a chave ainda nao existe. Assim
# "remuneration" (ingles, do log) resolve para o motor "snr-remuneracao-backend"
# em vez de um repo satelite como "-batch".
foreach ($k in @($mapa.Keys)) {
  if (-not $aliases.ContainsKey($k)) { continue }
  foreach ($a in $aliases[$k]) {
    if (-not $mapa.ContainsKey($a)) { $mapa[$a] = $mapa[$k]; continue }
    if ($mapa[$k].clonado -and (-not $mapa[$a].clonado -or $mapa[$k].peso -lt $mapa[$a].peso)) {
      $mapa[$a] = $mapa[$k]
    }
  }
}

# 4) Escreve o .md compacto.
$linhas = New-Object System.Collections.Generic.List[string]
$linhas.Add('# Mapa SERVICO (log) -> REPOSITORIO (workspace)')
$linhas.Add("Gerado em $(Get-Date -Format 'dd/MM/yyyy HH:mm') por scripts/gerar-mapa-servicos.ps1.")
$linhas.Add('')
$linhas.Add('O log do Kibana traz o nome NATIVO do servico (kubernetes.labels.service), ex.: "recruitment".')
$linhas.Add('No GitHub o repo tem outra grafia, ex.: "snr-recruitment-backend". Use este mapa PRIMEIRO:')
$linhas.Add('pegue o `service` do log, procure a linha `servico=<x>` abaixo e va direto ao `repo=`.')
$linhas.Add('Se o repo estiver marcado (nao clonado), ele existe no GitHub mas nao esta no workspace:')
$linhas.Add('use o fluxo REPO_NAO_ENCONTRADO. Se o servico nao estiver aqui, caia na busca normal.')
$linhas.Add('')
# Escreve so as chaves RAIZ (1 palavra, sem hifen) — e o que o log traz como `service`.
# As chaves compostas (ex.: payroll-calculation-manager) ficam de fora para o mapa ser
# enxuto; se o service do log for composto, o agente usa a raiz + a busca normal.
$raizes = @($mapa.Keys | Where-Object { $_ -notmatch '-' } | Sort-Object)
$linhas.Add("## Servicos (raiz) -> repositorio  [$($raizes.Count) servicos]")
foreach ($k in $raizes) {
  $v = $mapa[$k]
  $flag = if ($v.clonado) { '' } else { '  (NAO CLONADO - use REPO_NAO_ENCONTRADO)' }
  $linhas.Add("servico=$k  ->  repo=$($v.repo)$flag")
}
$saidaAbs = [System.IO.Path]::GetFullPath($saida)
[System.IO.File]::WriteAllText($saidaAbs, ($linhas -join "`r`n"), $utf8NoBom)
Write-Host "Mapa gerado: $($raizes.Count) servicos-raiz (de $($mapa.Count) chaves). Arquivo: $saidaAbs"
