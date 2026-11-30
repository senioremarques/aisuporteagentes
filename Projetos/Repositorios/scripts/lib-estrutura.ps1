<#
.SYNOPSIS
    Funcoes compartilhadas (dot-source) para a estrutura de pastas de Repositorios.
    Usado por processar-pedidos-hub.ps1 e validar-e-clonar-repos.ps1. So define funcoes; nao executa nada.

.DESCRIPTION
    Estrutura (definida pelo Evan, 13/11/2026):
      - repo  = pasta com .git, em QUALQUER profundidade (produto\repo, produto\modulo\repo, ...);
      - pasta sem .git = estrutura (produto = 1o nivel; modulo = niveis intermediarios);
      - ignora 'scripts', 'node_modules', 'logs' e nomes que comecam com '.'.
    Nenhuma lista fixa de produtos/modulos: tudo e descoberto no disco.
#>

$script:IgnorarPastas = @('scripts', 'node_modules', 'logs')

function Test-PastaIgnorada([string]$nome) {
    return ($nome.StartsWith('.') -or ($script:IgnorarPastas -contains $nome.ToLower()))
}

# Descobre todos os repos (pastas com .git) a partir de $Root. Sem descer dentro de repo.
function Get-Repos([string]$Root, [int]$ProfundidadeMax = 6) {
    $rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\')
    $saida = New-Object System.Collections.Generic.List[object]
    $fila = New-Object System.Collections.Generic.Queue[object]
    foreach ($d in (Get-ChildItem -LiteralPath $rootFull -Directory -ErrorAction SilentlyContinue)) {
        if (Test-PastaIgnorada $d.Name) { continue }
        if (Test-Path -LiteralPath (Join-Path $d.FullName '.git')) { continue } # repo solto na raiz: sem produto
        $fila.Enqueue(@($d.FullName, 1))
    }
    while ($fila.Count -gt 0) {
        $item = $fila.Dequeue()
        $dir = $item[0]; $nivel = $item[1]
        foreach ($d in (Get-ChildItem -LiteralPath $dir -Directory -ErrorAction SilentlyContinue)) {
            if (Test-PastaIgnorada $d.Name) { continue }
            if ($d.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
            if (Test-Path -LiteralPath (Join-Path $d.FullName '.git')) {
                $rel = $d.FullName.Substring($rootFull.Length).TrimStart('\') -replace '\\', '/'
                $segs = $rel.Split('/')
                $pasta = ($segs[0..($segs.Length - 2)]) -join '/'
                $modulo = if ($segs.Length -gt 2) { ($segs[1..($segs.Length - 2)]) -join ' > ' } else { $null }
                $saida.Add([pscustomobject]@{
                    Name = $d.Name; FullName = $d.FullName; Rel = $rel; Pasta = $pasta
                    Produto = $segs[0]; Modulo = $modulo
                })
            }
            elseif ($nivel -lt $ProfundidadeMax) {
                $fila.Enqueue(@($d.FullName, ($nivel + 1)))
            }
        }
    }
    return $saida.ToArray()
}

# Indice por nome (minusculo). Nome duplicado: o caminho mais raso vence.
function Get-IndiceRepos($repos) {
    $ix = @{}
    foreach ($r in ($repos | Sort-Object { $_.Rel.Split('/').Length })) {
        $k = $r.Name.ToLower()
        if (-not $ix.ContainsKey($k)) { $ix[$k] = $r }
    }
    return $ix
}

# Valida e resolve a pasta de destino de um clone (relativa a $Root; aceita / ou \).
# Rejeita vazio, '..', '.', caminho absoluto/drive/UNC, segmento oculto, 'scripts', caracteres estranhos,
# caminho que escapa de $Root e pasta dentro de um repo. Cria a pasta SO se faltar e -Criar for passado.
# Devolve objeto { Ok; Erro; Rel; Abs; Criada }.
function Resolve-Pasta([string]$Root, [string]$Pedida, [switch]$Criar, [switch]$SemCriar) {
    $falha = { param($m) [pscustomobject]@{ Ok = $false; Erro = $m; Rel = $null; Abs = $null; Criada = $false } }
    if ([string]::IsNullOrWhiteSpace($Pedida)) { return (& $falha 'pasta vazia') }
    $t = $Pedida.Trim() -replace '\\', '/'
    if ($t.StartsWith('/') -or $t -match '^[A-Za-z]:' -or $t.StartsWith('//')) { return (& $falha 'caminho absoluto nao e permitido') }
    $segs = $t.Split('/')
    foreach ($s in $segs) {
        if ($s -eq '') { return (& $falha 'caminho com segmento vazio') }
        if ($s -eq '.' -or $s -eq '..') { return (& $falha "caminho com '.' ou '..' nao e permitido") }
        if ($s.StartsWith('.')) { return (& $falha 'pasta oculta nao e permitida') }
        if ($script:IgnorarPastas -contains $s.ToLower()) { return (& $falha "pasta '$s' reservada") }
        if ($s -notmatch '^[\p{L}\p{N} ._()\-]+$') { return (& $falha "caracteres invalidos em '$s'") }
        if ($s -ne $s.TrimEnd(' ', '.')) { return (& $falha "nome '$s' termina com espaco ou ponto") }
    }
    $rootFull = [IO.Path]::GetFullPath($Root).TrimEnd('\')
    $abs = [IO.Path]::GetFullPath((Join-Path $rootFull ($segs -join '\')))
    if (-not $abs.StartsWith($rootFull + '\', [StringComparison]::OrdinalIgnoreCase)) { return (& $falha 'fora de Repositorios') }
    # Pasta dentro de um repo (algum ancestral, entre a raiz e o destino, tem .git)?
    $acc = $rootFull
    foreach ($s in $segs) {
        $acc = Join-Path $acc $s
        if (Test-Path -LiteralPath (Join-Path $acc '.git')) { return (& $falha 'a pasta esta dentro de um repositorio') }
    }
    $criada = $false
    if (-not (Test-Path -LiteralPath $abs)) {
        if ($Criar -and -not $SemCriar) { New-Item -ItemType Directory -Force -Path $abs | Out-Null; $criada = $true }
    }
    return [pscustomobject]@{ Ok = $true; Erro = $null; Rel = ($segs -join '/'); Abs = $abs; Criada = $criada }
}
