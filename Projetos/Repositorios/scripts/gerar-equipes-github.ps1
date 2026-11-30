<#
.SYNOPSIS
    Gera Repositorios\github-repos-equipes.json: para cada repositorio da org
    senior-sistemas, as EQUIPES (teams) do GitHub a que ele pertence.

.DESCRIPTION
    Usado pelo Hub (aba "Indice de codigo") para agrupar a lista do GitHub por equipe,
    como no proprio GitHub. Precisa rodar na conta do Evan: e ela que esta autenticada
    no gh (escopo read:org). SOMENTE LEITURA na API do GitHub: nao clona, nao altera
    nada no GitHub, nao cria tarefa agendada.

    Saida (UTF-8 sem BOM):
      { "geradoEm": "...", "equipes": [ { "slug", "nome", "repos": n } ],
        "repos": { "<repo>": ["<nome da equipe>", ...] } }

.EXAMPLE
    .\gerar-equipes-github.ps1
#>
param(
    [string]$Org = 'senior-sistemas',
    [string]$Gh = 'C:\Program Files\GitHub CLI\gh.exe'
)
$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$Saida = Join-Path $RepoRoot 'github-repos-equipes.json'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8NoBom

if (-not (Test-Path $Gh)) { throw "GitHub CLI nao encontrado em $Gh" }

Write-Host "Listando equipes da org $Org..."
$linhas = & $Gh api "orgs/$Org/teams?per_page=100" --paginate --jq '.[] | [.slug, .name] | @tsv'
if ($LASTEXITCODE -ne 0) { throw "Falha ao listar equipes (gh exit $LASTEXITCODE)." }
$equipes = @($linhas | Where-Object { $_ } | ForEach-Object { $p = $_ -split "`t"; [pscustomobject]@{ slug = $p[0]; nome = $p[1] } })
Write-Host "$($equipes.Count) equipes."

$porRepo = @{}
$resumo = New-Object System.Collections.Generic.List[object]
$i = 0
foreach ($eq in $equipes) {
    $i++
    $nomes = & $Gh api "orgs/$Org/teams/$($eq.slug)/repos?per_page=100" --paginate --jq '.[].name' 2>$null
    if ($LASTEXITCODE -ne 0) { Write-Host "  [$i/$($equipes.Count)] $($eq.slug): sem acesso (pulado)"; continue }
    $nomes = @($nomes | Where-Object { $_ })
    foreach ($r in $nomes) {
        if (-not $porRepo.ContainsKey($r)) { $porRepo[$r] = New-Object System.Collections.Generic.List[string] }
        $porRepo[$r].Add($eq.nome)
    }
    $resumo.Add([pscustomobject]@{ slug = $eq.slug; nome = $eq.nome; repos = $nomes.Count })
    if ($i % 25 -eq 0) { Write-Host "  [$i/$($equipes.Count)] equipes processadas..." }
}

$repos = [ordered]@{}
foreach ($k in ($porRepo.Keys | Sort-Object)) { $repos[$k] = @($porRepo[$k] | Sort-Object -Unique) }
$json = [ordered]@{ geradoEm = (Get-Date).ToString('s'); equipes = $resumo; repos = $repos } | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText($Saida, $json, $utf8NoBom)
Write-Host "OK: $($repos.Count) repositorios com equipe -> $Saida"
