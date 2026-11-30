<#
.SYNOPSIS
  Gera o catalogo COMPACTO dos projetos indexados no codebase-memory, usado pelos
  agentes para escolher em quais projetos buscar.

.DESCRIPTION
  O list_projects do MCP (0.11) devolve um TEXTO TABULAR paginado (50 por pagina):
    projects: N  (cols: name root_path branch)
      <name> <root_path | "root path com espaco"> <branch>
  Este script le todas as paginas (via limit/offset), extrai name + root_path e
  grava o essencial (pasta do produto -> repositorios) em Agentes/catalogo-projetos.md,
  que o agente le com fs_read. Mantem o arquivo pequeno (nao joga os metadados git
  inteiros no contexto do modelo).

  Rodar depois de indexar (o indexar-repositorios.ps1 ja chama no final).
#>
$ErrorActionPreference = "Stop"
$mcp = "C:/Users/Evan.Marques/AppData/Local/Programs/codebase-memory-mcp/codebase-memory-mcp.exe"
$saida = Join-Path $PSScriptRoot "..\Agentes\catalogo-projetos.md"
$raizFontes = "C:/Users/Evan.Marques/Desktop/Workspace/Projetos/Repositorios/"

# Chama list_projects com paginacao e devolve o texto de uma pagina (via --json).
function Get-Pagina([int]$limit, [int]$offset) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $mcp
  $psi.Arguments = 'cli --quiet --json list_projects'
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardInput = $true
  $psi.UseShellExecute = $false
  $psi.StandardOutputEncoding = [Text.Encoding]::UTF8
  $p = [Diagnostics.Process]::Start($psi)
  $p.StandardInput.Write((@{ limit = $limit; offset = $offset } | ConvertTo-Json -Compress))
  $p.StandardInput.Close()
  $out = $p.StandardOutput.ReadToEnd()
  $p.WaitForExit()
  # O envelope --json traz o texto tabular em content[0].text.
  try {
    $env = $out | ConvertFrom-Json
    return $env.content[0].text
  } catch {
    return $out
  }
}

# Le todas as paginas e junta os projetos { name; root_path }.
$projetos = New-Object System.Collections.Generic.List[object]
$limit = 100
$offset = 0
$total = $null
while ($true) {
  $texto = Get-Pagina $limit $offset
  if ($texto -match 'projects:\s*(\d+)') { $total = [int]$matches[1] }
  $linhasPag = $texto -split "`r?`n"
  $qtdNaPagina = 0
  foreach ($ln in $linhasPag) {
    # Linha de projeto: comeca com espacos, depois <name> <root_path> <branch>.
    # root_path pode vir entre aspas (quando tem espaco no caminho).
    $m = [regex]::Match($ln, '^\s+(\S+)\s+(?:"([^"]+)"|(\S+))\s+(\S+)\s*$')
    if (-not $m.Success) { continue }
    $name = $m.Groups[1].Value
    $root = if ($m.Groups[2].Success) { $m.Groups[2].Value } else { $m.Groups[3].Value }
    # ignora o cabecalho e linhas que nao parecem caminho
    if ($name -eq 'name' -or $root -notmatch '^[A-Za-z]:/') { continue }
    $projetos.Add([pscustomobject]@{ name = $name; root_path = ($root -replace '\\', '/') })
    $qtdNaPagina++
  }
  $offset += $limit
  if ($qtdNaPagina -eq 0) { break }
  if ($total -ne $null -and $offset -ge $total) { break }
  if ($offset -gt 5000) { break }  # salvaguarda
}

# Agrupa por pasta do produto. Dentro de um grupo, o nome do projeto no indice e
# sempre <prefixo do grupo> + <nome do repositorio>; grava o prefixo uma vez so.
$grupos = @{}
foreach ($x in $projetos) {
  $rel = $x.root_path
  if ($rel.ToLower().StartsWith($raizFontes.ToLower())) { $rel = $rel.Substring($raizFontes.Length) }
  $partes = $rel.Split('/')
  $repo = $partes[-1]
  $grupo = ($partes[0..([Math]::Max(0, $partes.Count - 2))]) -join ' / '
  $prefixo = if ($x.name.EndsWith("-$repo")) { $x.name.Substring(0, $x.name.Length - $repo.Length) } else { '' }
  if (-not $grupos[$grupo]) { $grupos[$grupo] = @{ prefixo = $prefixo; repos = New-Object System.Collections.Generic.List[string] } }
  $item = if ($prefixo -and $prefixo -eq $grupos[$grupo].prefixo) { $repo } else { "$repo (project=$($x.name))" }
  $grupos[$grupo].repos.Add($item)
}

$linhas = New-Object System.Collections.Generic.List[string]
$linhas.Add('# Catalogo de projetos indexados (codebase-memory)')
$linhas.Add("Gerado em $(Get-Date -Format 'dd/MM/yyyy HH:mm') por scripts/gerar-catalogo-projetos.ps1. $($projetos.Count) projetos.")
$linhas.Add('Parametro "project" das ferramentas (search_graph etc.) = <prefixo do grupo> + <repositorio>.')

# Backbone do Painel de gestao: o snr-hcm-backend (Wildfly) e o codigo de PRODUCAO
# de varias telas HCM. Destacado no topo para o agente sempre considera-lo.
$backbone = $projetos | Where-Object { $_.root_path -match '/snr-hcm-backend$' }
$linhas.Add('')
$linhas.Add('## NUCLEO HCM (Painel de gestao - consultar em qualquer tema de HCM X)')
$linhas.Add('project = parametro do MCP (search_graph etc.); path = pasta no disco (para fs_list/fs_read).')
foreach ($l in $backbone) {
  $linhas.Add("- project=$($l.name)")
  $linhas.Add("  path=$($l.root_path)")
}
$linhas.Add('Obs.: o snr-hcm-backend (Painel de gestao, Wildfly, servico hcm/management-panel) e o')
$linhas.Add('codigo de PRODUCAO de varias telas HCM (ex.: Gestao de Desempenho). Nao e "legado sem valor".')
$linhas.Add('Nao ha mais o antigo "gestao-pessoas-fontes" (Delphi/G5) neste workspace: o escopo e o')
$linhas.Add('codigo GitHub (repos snr-*) de HCM X/Folha/XT, Integrador e Plataforma Senior X.')
$linhas.Add('Antes de buscar, confira o escopo do produto em escopo-produtos.md (projetos-alvo e exclusoes).')
$linhas.Add('Quando o indice nao achar um metodo (arquivos grandes/metodos privados nao viram simbolo),')
$linhas.Add('abra os arquivos com fs_list/fs_read a partir do "path" acima.')
$linhas.Add('')
foreach ($g in ($grupos.Keys | Sort-Object)) {
  $linhas.Add("## $g | prefixo: $($grupos[$g].prefixo)")
  $linhas.Add((($grupos[$g].repos | Sort-Object) -join ', '))
}
[IO.File]::WriteAllLines($saida, $linhas, (New-Object Text.UTF8Encoding $false))
Write-Host ("Catalogo gravado: {0} ({1} projetos, {2} KB)" -f $saida, $projetos.Count, [math]::Round((Get-Item $saida).Length / 1KB, 1))
