<#
.SYNOPSIS
  Gera o catalogo de projetos a partir do DISCO (rapido, sem depender do list_projects
  do codebase-memory, que e lento e paginado).

.DESCRIPTION
  Varre a pasta de fontes (Repositorios) e lista, por pasta (produto/modulo/..., qualquer nivel), cada
  repositorio (pasta com pom.xml/package.json/.git) com:
   - o nome do repo,
   - o caminho REAL no disco (para fs_list/fs_read),
   - o "project" do indice (parametro do search_graph etc.), derivado do caminho.

  O nome do "project" no codebase-memory 0.11 e o root_path com ':' removido e '/' e
  espaco trocados por '-'. Ex.:
    C:/Users/Evan.Marques/.../Repositorios/Gestao de pessoas HCM X/snr-hcm-backend
    -> C-Users-Evan.Marques-...-Repositorios-Gestao-de-pessoas-HCM-X-snr-hcm-backend

.OUTPUT
  Sobrescreve Agentes/catalogo-projetos.md.
#>

$ErrorActionPreference = 'Stop'
$raiz = 'C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Repositorios'
$saida = Join-Path $PSScriptRoot '..\Agentes\catalogo-projetos.md'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path $raiz)) { throw "Raiz nao encontrada: $raiz" }

$ignorar = @('node_modules', '.git', 'dist', 'build', '.angular', 'target', 'coverage', '.idea', '.vscode', 'bin', 'obj', 'scripts')

function EhRepo($dir) {
  (Test-Path (Join-Path $dir '.git')) -or
  (Test-Path (Join-Path $dir 'pom.xml')) -or
  (Test-Path (Join-Path $dir 'package.json'))
}

# Nome do "project" no indice: root_path (com /) sem ':' e com '/' e espaco -> '-'.
function NomeProject($pathFwd) {
  ($pathFwd -replace ':', '') -replace '[/ ]', '-'
}

# Descobre os repos agrupados pela PASTA PAI (o "grupo" = produto).
$grupos = [ordered]@{}
$fila = New-Object System.Collections.Generic.Queue[string]
$fila.Enqueue($raiz)
while ($fila.Count -gt 0) {
  $dir = $fila.Dequeue()
  $nome = Split-Path $dir -Leaf
  if ($ignorar -contains $nome) { continue }
  if ($dir -ne $raiz -and $nome.StartsWith('.')) { continue }   # .github, .idea etc. nao sao estrutura
  if ($dir -ne $raiz -and (EhRepo $dir) -and ((Split-Path $dir -Parent) -eq $raiz.TrimEnd('\'))) { continue } # repo solto na raiz nao tem produto
  if (EhRepo $dir) {
    # Grupo = PASTA que contem o repo, relativa a Repositorios (ex.: "Gestao de pessoas HCM X/Folha X"),
    # em qualquer profundidade. (Antes era so o nome da pasta pai imediata.)
    $grupo = (Split-Path $dir -Parent).Substring($raiz.TrimEnd('\').Length).TrimStart('\') -replace '\\', '/'
    if (-not $grupos.Contains($grupo)) { $grupos[$grupo] = New-Object System.Collections.Generic.List[string] }
    $grupos[$grupo].Add($dir) | Out-Null
    continue
  }
  Get-ChildItem -Path $dir -Directory -Force -ErrorAction SilentlyContinue |
    ForEach-Object { $fila.Enqueue($_.FullName) }
}

$total = ($grupos.Values | ForEach-Object { $_.Count } | Measure-Object -Sum).Sum
$linhas = New-Object System.Collections.Generic.List[string]
$linhas.Add("# Catalogo de projetos indexados (codebase-memory)")
$linhas.Add("Gerado em $(Get-Date -Format 'dd/MM/yyyy HH:mm') por scripts/gerar-catalogo-disco.ps1. $total repositorios.")
$linhas.Add("project = parametro do MCP (search_graph/query_graph/get_code_snippet).")
$linhas.Add("path = pasta no disco (para fs_list/fs_read). Caminhos SEM acento (exigencia do codebase-memory).")
$linhas.Add("")

# Nucleo HCM: snr-hcm-backend (Painel de gestao, Wildfly) - codigo de PRODUCAO de varias telas.
$backbone = ($grupos.Values | ForEach-Object { $_ } | Where-Object { (Split-Path $_ -Leaf) -eq 'snr-hcm-backend' } | Select-Object -First 1)
$linhas.Add("## NUCLEO HCM (Painel de gestao - consultar em qualquer tema de HCM X)")
if ($backbone) {
  $bFwd = $backbone -replace '\\', '/'
  $linhas.Add("- project=$(NomeProject $bFwd)")
  $linhas.Add("  path=$bFwd")
}
$linhas.Add('Obs.: o snr-hcm-backend (servico hcm/management-panel, Wildfly) e o codigo de PRODUCAO de')
$linhas.Add('varias telas HCM (ex.: Gestao de Desempenho). Nao e "legado sem valor".')
$linhas.Add('Nao ha mais o antigo "gestao-pessoas-fontes" (Delphi/G5): o escopo e o codigo GitHub (snr-*)')
$linhas.Add('de HCM X/Folha/XT, Integrador e Plataforma Senior X. Confira o escopo em escopo-produtos.md.')
$linhas.Add('Quando o indice nao achar um metodo (arquivos grandes/metodos privados nao viram simbolo),')
$linhas.Add('abra os arquivos com fs_list/fs_read a partir do "path".')
$linhas.Add("")

foreach ($grupo in ($grupos.Keys | Sort-Object)) {
  $linhas.Add("## $grupo")
  # Prefixo comum do project neste grupo (para nao repetir o caminho todo em cada repo).
  $exemplo = $grupos[$grupo] | Select-Object -First 1
  $prefixo = ''
  if ($exemplo) {
    $exFwd = $exemplo -replace '\\', '/'
    $exProj = NomeProject $exFwd
    $exRepo = Split-Path $exemplo -Leaf
    if ($exProj.EndsWith("-$exRepo")) { $prefixo = $exProj.Substring(0, $exProj.Length - $exRepo.Length) }
  }
  $linhas.Add("prefixo do project: $prefixo")
  foreach ($repo in ($grupos[$grupo] | Sort-Object)) {
    $nomeRepo = Split-Path $repo -Leaf
    $pathFwd = $repo -replace '\\', '/'
    $linhas.Add("- $nomeRepo  path=$pathFwd")
  }
  $linhas.Add("")
}

[System.IO.File]::WriteAllText((Resolve-Path $saida).Path, ($linhas -join "`r`n"), $utf8NoBom)
Write-Host "Catalogo gerado: $total repositorios em $($grupos.Count) grupos."
Write-Host "Arquivo: $saida"
