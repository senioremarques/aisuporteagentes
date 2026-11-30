# ==============================================================================
# Script de Atualizacao Automatica de repositorios Git (VERSÃO 2 - Com tratamento de conflitos)
# Data: 2026-03-05 | Atualizado: 2026-07-10
#
# DESCRICAO:
#   Percorre recursivamente todos os subdiretórios do workspace procurando
#   repositorios Git (.git) e executa 'git pull' em cada um deles.
#   NOVO: Trata automaticamente merge conflicts com múltiplas estratégias.
#
# PRE-REQUISITOS:
#   - Git instalado e no PATH
#   - OpenSSH instalado (vem por padrão no Windows 10/11)
#   - Chave SSH registrada e ativa no GitLab (git.senior.com.br)
#
# PARAMETROS:
#   -ForcarAtualizacao     : Descarta alterações locais e força o pull (git reset --hard)
#   -Interativo            : Pergunta o que fazer para cada repo com alterações locais
#   -ResolverConflitos     : Resolve automaticamente merge conflicts usando estratégia remota
#   -EstrategiaConflito    : 'remote' (padrão), 'local', ou 'abort'
#   -CaminhoProjetos       : Caminho raiz personalizado
#
# EXEMPLOS:
#   .\atualizar-repositorios-v2.ps1 -ResolverConflitos
#   .\atualizar-repositorios-v2.ps1 -ResolverConflitos -EstrategiaConflito remote
#   .\atualizar-repositorios-v2.ps1 -ResolverConflitos -EstrategiaConflito local
# ==============================================================================

param(
    [switch]$ForcarAtualizacao,
    [switch]$Interativo,
    [switch]$ResolverConflitos,
    [ValidateSet('remote', 'local', 'abort')]
    [string]$EstrategiaConflito = 'remote',
    [string]$CaminhoProjetos = ""
)

[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

# ==============================================================================
# NOVA FUNÇÃO: Resolver Merge Conflicts Automaticamente
# ==============================================================================
function Resolve-MergeConflict {
    param(
        [string]$repoPath,
        [string]$estrategia
    )
    
    Write-Host "    [Detectado] Merge conflict detectado" -ForegroundColor Yellow
    Write-Host "    [Tentando] Resolvendo com estratégia: $estrategia" -ForegroundColor Yellow
    
    Push-Location $repoPath
    
    try {
        if ($estrategia -eq 'abort') {
            Write-Host "    [Abortando] Merge abortado. Repositório mantém estado local." -ForegroundColor Yellow
            git merge --abort 2>&1 | Out-Null
            Pop-Location
            return @{ Success = $false; Message = "Merge abortado manualmente" }
        }
        elseif ($estrategia -eq 'remote') {
            Write-Host "    [Resolvendo] Usando versão REMOTA para todos os conflitos..." -ForegroundColor Yellow
            # Usa versão remota para todos os conflitos
            git pull --no-edit -X theirs 2>&1 | Out-Null
        }
        elseif ($estrategia -eq 'local') {
            Write-Host "    [Resolvendo] Usando versão LOCAL para todos os conflitos..." -ForegroundColor Yellow
            # Usa versão local para todos os conflitos
            git pull --no-edit -X ours 2>&1 | Out-Null
        }
        
        if ($LASTEXITCODE -eq 0) {
            Write-Host "    [Sucesso] Conflito resolvido e merge concluído!" -ForegroundColor Green
            Pop-Location
            return @{ Success = $true; Message = "Conflito resolvido com estratégia $estrategia" }
        }
        else {
            Write-Host "    [Erro] Falha ao resolver conflito com estratégia $estrategia" -ForegroundColor Red
            git merge --abort 2>&1 | Out-Null
            Pop-Location
            return @{ Success = $false; Message = "Falha na estratégia $estrategia" }
        }
    }
    catch {
        Write-Host "    [Erro] Exceção ao resolver: $($_.Exception.Message)" -ForegroundColor Red
        git merge --abort 2>&1 | Out-Null
        Pop-Location
        return @{ Success = $false; Message = $_.Exception.Message }
    }
}

# ==============================================================================
# Função auxiliar para detectar merge conflicts
# ==============================================================================
function Test-MergeConflict {
    param([string]$output)
    
    return ($output -match "CONFLICT" -or 
            $output -match "Automatic merge failed" -or
            $output -match "Merge made by" -or
            $output -match "conflict in")
}

# ==============================================================================
# Função: Garantir que o SSH Agent esteja ativo
# ==============================================================================
function Ensure-SSHReady {
    Write-Host "----------------------------------------" -ForegroundColor DarkGray
    Write-Host "  Verificando SSH Agent..." -ForegroundColor Cyan
    
    $sshKeyPath = "$env:USERPROFILE\.ssh\id_ed25519_gitlab"
    $sshKeyPathFallback = "$env:USERPROFILE\.ssh\id_ed25519"
    $sshKeyPathFallback2 = "$env:USERPROFILE\.ssh\id_rsa"
    
    if (Test-Path $sshKeyPath) {
        $keyToLoad = $sshKeyPath
    } elseif (Test-Path $sshKeyPathFallback) {
        $keyToLoad = $sshKeyPathFallback
    } elseif (Test-Path $sshKeyPathFallback2) {
        $keyToLoad = $sshKeyPathFallback2
    } else {
        Write-Host "  [AVISO] Nenhuma chave SSH encontrada em ~/.ssh/" -ForegroundColor Yellow
        return
    }
    
    $sshAgent = Get-Service ssh-agent -ErrorAction SilentlyContinue
    if ($null -eq $sshAgent) {
        Write-Host "  [ERRO] Servico ssh-agent nao encontrado." -ForegroundColor Red
        return
    }
    
    if ($sshAgent.Status -ne 'Running') {
        Write-Host "  Iniciando ssh-agent..." -ForegroundColor Cyan
        Start-Service ssh-agent -ErrorAction SilentlyContinue
    }
    
    $addedKeys = ssh-add -l 2>&1
    if ($addedKeys -notmatch [System.IO.Path]::GetFileName($keyToLoad)) {
        Write-Host "  Adicionando chave: $keyToLoad" -ForegroundColor Cyan
        ssh-add $keyToLoad 2>&1 | Out-Null
    }
    
    Write-Host "  SSH pronto" -ForegroundColor Green
    Write-Host "----------------------------------------" -ForegroundColor DarkGray
    Write-Host ""
}

# ==============================================================================
# Função: Atualizar um repositório individual
# ==============================================================================
function Update-Repository {
    param(
        [string]$path,
        [string]$repoName
    )
    
    if (-not (Test-Path "$path\.git")) {
        return $null
    }
    
    Push-Location $path
    Write-Host "  • $repoName" -ForegroundColor Cyan -NoNewline
    
    try {
        # Verifica status local
        $status = git status --porcelain 2>&1
        
        if ($status) {
            if ($ForcarAtualizacao) {
                Write-Host " FORÇANDO..." -ForegroundColor Yellow
                git reset --hard 2>&1 | Out-Null
                git pull 2>&1 | Out-Null
                Write-Host " OK (reset forçado)" -ForegroundColor Green
            } elseif ($Interativo) {
                Write-Host " [alterações locais]" -ForegroundColor Yellow
                Write-Host "    Descartar? (S/n): " -NoNewline
                $response = Read-Host
                if ($response -eq 'S' -or $response -eq '') {
                    git reset --hard 2>&1 | Out-Null
                    git pull 2>&1 | Out-Null
                    Write-Host " OK" -ForegroundColor Green
                } else {
                    Write-Host " PULADO" -ForegroundColor Gray
                }
            } else {
                Write-Host " PULADO (alterações locais)" -ForegroundColor Magenta
            }
            Pop-Location
            return $null
        }
        
        # Executa git pull
        $output = git pull 2>&1
        $exitCode = $LASTEXITCODE
        
        if ($exitCode -eq 0) {
            if ($output -match "Already up to date") {
                Write-Host " OK (atualizado)" -ForegroundColor Green
            } else {
                Write-Host " ATUALIZADO" -ForegroundColor Green
            }
        }
        else {
            # Detecta merge conflicts
            if (Test-MergeConflict $output) {
                if ($ResolverConflitos) {
                    $result = Resolve-MergeConflict -repoPath $path -estrategia $EstrategiaConflito
                    if ($result.Success) {
                        Write-Host " RESOLVIDO" -ForegroundColor Green
                    } else {
                        Write-Host " ERRO (conflito não resolvido)" -ForegroundColor Red
                        Write-Host "    Solução manual necessária" -ForegroundColor Yellow
                    }
                } else {
                    Write-Host " CONFLITO (merge conflicts)" -ForegroundColor Red
                    Write-Host "    Use: -ResolverConflitos para tentar resolução automática" -ForegroundColor Yellow
                }
            }
            else {
                Write-Host " ERRO" -ForegroundColor Red
                Write-Host "    $output" -ForegroundColor Gray
            }
        }
    }
    catch {
        Write-Host " ERRO" -ForegroundColor Red
        Write-Host "    $($_.Exception.Message)" -ForegroundColor Gray
    }
    finally {
        Pop-Location
    }
}

# ==============================================================================
# Função: Buscar todos os repositórios
# ==============================================================================
function Find-GitRepositories {
    param([string]$rootPath, [int]$maxDepth = 4, [int]$currentDepth = 0)
    
    if ($currentDepth -ge $maxDepth) {
        return @()
    }
    
    $repos = @()
    
    try {
        $items = Get-ChildItem -Path $rootPath -Force -ErrorAction SilentlyContinue |
                 Where-Object { $_.PSIsContainer }
        
        foreach ($item in $items) {
            if ($item.Name -eq '.git') {
                $repos += @{
                    Name = Split-Path -Leaf (Split-Path -Parent $rootPath)
                    Path = Split-Path -Parent $rootPath
                }
            }
            elseif ($item.Name -notmatch '^\.|node_modules|build|dist|\.cargo|\.gradle') {
                $repos += Find-GitRepositories -rootPath $item.FullName -maxDepth $maxDepth -currentDepth ($currentDepth + 1)
            }
        }
    }
    catch {
        # Ignora erros de acesso
    }
    
    return $repos
}

# ==============================================================================
# MAIN
# ==============================================================================

Write-Host ""
Write-Host "╔════════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║  Git Auto-Update com Tratamento de Merge Conflicts (v2)       ║" -ForegroundColor Cyan
Write-Host "╚════════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Determina caminho
if (-not $CaminhoProjetos) {
    $CaminhoProjetos = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
}

Write-Host "Caminho: $CaminhoProjetos" -ForegroundColor Gray
Write-Host "Estratégia de Conflitos: $EstrategiaConflito" -ForegroundColor Gray
Write-Host ""

# Prepara SSH
Ensure-SSHReady

# Busca repositórios
Write-Host "Buscando repositórios..." -ForegroundColor Cyan
$repos = Find-GitRepositories -rootPath $CaminhoProjetos
Write-Host "Encontrados: $($repos.Count) repositórios" -ForegroundColor Green
Write-Host ""

# Atualiza cada um
if ($repos.Count -gt 0) {
    foreach ($repo in $repos) {
        Update-Repository -path $repo.Path -repoName $repo.Name
    }
}

Write-Host ""
Write-Host "Concluído!" -ForegroundColor Green
Write-Host "Pressione Enter para fechar:"
Read-Host | Out-Null
