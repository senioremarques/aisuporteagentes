<#
.SYNOPSIS
  ATENCAO (reorganizacao de 13/11/2026): NAO use agora. Indexar so no FIM da reorganizacao, pelo proprio
  Hub (aba "Indice de codigo"; indexacao automatica pausada), e nao por este script.
  Indexa todos os repositorios da plataforma Senior X no codebase-memory,
  pulando os que ja estao indexados. Feito para rodar em paralelo (em outro
  terminal), enquanto voce continua trabalhando.

.DESCRIPTION
  - Descobre repositorios sob a RAIZ informada (pastas que contem pom.xml,
    package.json ou .git => sao "codigo").
  - Consulta os projetos ja indexados (list_projects) e os ignora.
  - Indexa os faltantes com o modo escolhido (moderate por padrao).
  - Registra progresso em scripts/indexacao.log.

.PARAMETER Raiz
  Pasta raiz a varrer. Default: a pasta "Projetos Plataforma SeniorX" ao lado do Hub.

.PARAMETER Modo
  Modo de indexacao: fast | moderate | full. Default: moderate.

.EXAMPLE
  ./indexar-repositorios.ps1
  ./indexar-repositorios.ps1 -Modo full
  ./indexar-repositorios.ps1 -Raiz "C:\...\Gestão de Desempenho"
#>

param(
  [string]$Raiz = "C:\Users\Evan.Marques\Desktop\Workspace\Projetos\Projetos Plataforma SeniorX",
  [ValidateSet("fast", "moderate", "full")]
  [string]$Modo = "moderate"
)

$ErrorActionPreference = "Stop"
$mcp = "C:/Users/Evan.Marques/AppData/Local/Programs/codebase-memory-mcp/codebase-memory-mcp.exe"
$logFile = Join-Path $PSScriptRoot "indexacao.log"

# O codebase-memory-mcp le e escreve UTF-8. Sem isso o pwsh usa a codepage do
# console e corrompe caminhos com acento ("Gestão" vira "Gest├úo").
# IMPORTANTE: UTF-8 SEM BOM. Com BOM (o default de [Text.Encoding]::UTF8), o pwsh
# prepende o BOM ao JSON enviado por stdin, o CBM nao parseia e responde
# "repo_path is required". UTF8Encoding($false) = sem BOM.
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8NoBom
$OutputEncoding = $utf8NoBom

function Log($msg) {
  $linha = "[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg
  Write-Host $linha
  Add-Content -Path $logFile -Value $linha -Encoding utf8
}

if (-not (Test-Path $mcp)) { throw "codebase-memory-mcp nao encontrado em $mcp" }
if (-not (Test-Path $Raiz)) { throw "Raiz nao encontrada: $Raiz" }

Log "==== Inicio da indexacao (modo=$Modo) ===="
Log "Raiz: $Raiz"

# 1) Projetos ja indexados (para pular). Compara pelo root_path normalizado.
# Captura via ARQUIVO (redirect), nao por pipe: no CBM 0.11 o pipe com Where-Object
# prende aguardando a saida do daemon e trava o script. --json garante JSON parseavel.
Log "Consultando projetos ja indexados..."
$indexados = @{}
$tmpLp = Join-Path $env:TEMP "cbm_list_$PID.json"
try {
  & $mcp cli --quiet --json list_projects > $tmpLp 2>$null
  $raw = Get-Content $tmpLp -Raw -ErrorAction SilentlyContinue
  $envLp = $raw | ConvertFrom-Json
  # O list_projects devolve o texto tabular em content[0].text; cada linha de projeto
  # traz o root_path entre aspas. Extraimos os caminhos por regex (nao ha array JSON).
  $texto = $envLp.content[0].text
  foreach ($m in [regex]::Matches($texto, '"([A-Za-z]:/[^"]+)"')) {
    $indexados[($m.Groups[1].Value -replace '\\', '/').ToLower()] = $true
  }
} catch { Log "Aviso: nao consegui ler list_projects (seguindo mesmo assim)." }
Remove-Item $tmpLp -Force -ErrorAction SilentlyContinue
Log ("Ja indexados: {0}" -f $indexados.Count)

# 2) Descobre repositorios de forma EFICIENTE: varredura iterativa por fila,
#    SEM descer em node_modules/.git/etc. Um repo = pasta que contem .git,
#    pom.xml ou package.json. Ao identificar um repo, NAO desce mais nele.
$ignorar = @('node_modules', '.git', 'dist', 'build', '.angular', 'target', 'coverage', '.idea', '.vscode', 'bin', 'obj')
Log "Descobrindo repositorios sob a raiz (varredura dirigida)..."

$reposFinais = New-Object System.Collections.Generic.List[string]
$fila = New-Object System.Collections.Generic.Queue[string]
$fila.Enqueue($Raiz)

while ($fila.Count -gt 0) {
  $dir = $fila.Dequeue()
  $nome = Split-Path $dir -Leaf
  if ($ignorar -contains $nome) { continue }

  # E um repo? (tem marcador de projeto)
  $ehRepo = (Test-Path (Join-Path $dir '.git')) -or
            (Test-Path (Join-Path $dir 'pom.xml')) -or
            (Test-Path (Join-Path $dir 'package.json'))

  if ($ehRepo) {
    $reposFinais.Add($dir) | Out-Null
    continue   # nao desce dentro do repo (evita subprojetos/monorepo ruido)
  }

  # Nao e repo: enfileira os subdiretorios para continuar procurando.
  try {
    Get-ChildItem -Path $dir -Directory -Force -ErrorAction SilentlyContinue |
      ForEach-Object { $fila.Enqueue($_.FullName) }
  } catch { }
}

Log ("Repositorios candidatos: {0}" -f $reposFinais.Count)

# 3) Indexa os que faltam.
$ok = 0; $pulados = 0; $falhas = 0
foreach ($repo in $reposFinais) {
  $chave = ($repo -replace '\\', '/').ToLower()
  if ($indexados.ContainsKey($chave)) {
    $pulados++
    Log "PULADO (ja indexado): $repo"
    continue
  }
  $repoFwd = $repo -replace '\\', '/'
  $payload = (@{ repo_path = $repoFwd; mode = $Modo } | ConvertTo-Json -Compress)
  Log "INDEXANDO: $repo"
  $tmpIdx = Join-Path $env:TEMP ("cbm_idx_{0}.json" -f ([Guid]::NewGuid().ToString('N')))
  try {
    # INPUT por stdin (unica forma aceita pelo CBM 0.11); OUTPUT por arquivo (nao por
    # pipe com Where-Object, que prende aguardando o daemon e trava o script).
    $payload | & $mcp cli --quiet --json index_repository > $tmpIdx 2>$null
    $envelope = (Get-Content $tmpIdx -Raw -ErrorAction SilentlyContinue) | ConvertFrom-Json
    $res = if ($envelope.structuredContent) { $envelope.structuredContent } else { $envelope }
    if ($res.status -eq 'indexed') {
      $ok++
      Log ("  OK ({0}): {1} nos, {2} arestas" -f $Modo, $res.nodes, $res.edges)
    } else {
      $falhas++
      Log ("  FALHA: {0}" -f ($res.error, $res.hint -join ' '))
    }
  } catch {
    $falhas++
    Log ("  ERRO: {0}" -f $_.Exception.Message)
  }
  Remove-Item $tmpIdx -Force -ErrorAction SilentlyContinue
}

Log "==== Fim: indexados=$ok, pulados=$pulados, falhas=$falhas ===="

# Atualiza o catalogo compacto que os agentes leem para escolher os projetos.
# Usa o gerador por DISCO (rapido e robusto): o list_projects do MCP e lento e
# paginado, o que tornava a geracao fragil. O catalogo so precisa de produto->repo->path.
try {
  & (Join-Path $PSScriptRoot 'gerar-catalogo-disco.ps1')
  Log "Catalogo de projetos atualizado (Agentes/catalogo-projetos.md)."
  & (Join-Path $PSScriptRoot 'gerar-mapa-servicos.ps1')
  Log "Mapa servico->repo atualizado (Agentes/mapa-servicos.md)."
} catch {
  Log ("Aviso: nao consegui gerar o catalogo: {0}" -f $_.Exception.Message)
}
Write-Host ""
Write-Host "Concluido. Log completo em: $logFile" -ForegroundColor Green
