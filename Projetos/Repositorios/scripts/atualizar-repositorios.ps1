# ==============================================================================
# Script de Atualizacao Automatica de repositorios Git
# Data: 2026-03-05 | Atualizado: 2026-07-06
#
# DESCRICAO:
#   Percorre recursivamente todos os subdiretórios do workspace procurando
#   repositorios Git (.git) e executa 'git pull' em cada um deles.
#
# PRE-REQUISITOS:
#   - Git instalado e no PATH
#   - OpenSSH instalado (vem por padrão no Windows 10/11)
#   - Chave SSH registrada e ativa no GitLab (git.senior.com.br)
#     Chave ativa: ~/.ssh/id_ed25519_gitlab
#     Para renovar: https://git.senior.com.br/-/profile/keys
#
# PARAMETROS:
#   -ForcarAtualizacao  : Descarta alterações locais e força o pull (git reset --hard)
#   -Interativo         : Pergunta o que fazer para cada repo com alterações locais
#   -CaminhoProjetos    : Caminho raiz personalizado (padrão: pasta pai de /scripts/)
#
# EXEMPLOS DE USO:
#   .\atualizar-repositorios.ps1
#   .\atualizar-repositorios.ps1 -ForcarAtualizacao
#   .\atualizar-repositorios.ps1 -Interativo
#   .\atualizar-repositorios.ps1 -CaminhoProjetos "D:\Projetos"
# ==============================================================================

param(
    [switch]$ForcarAtualizacao,
    [switch]$Interativo,
    [string]$CaminhoProjetos = ""
)

# Garante que a saida do console use UTF-8 (evita caracteres garbled no CMD)
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

# ==============================================================================
# Função: Garantir que o SSH Agent esteja ativo e com a chave carregada
#
# O SSH Agent é o serviço do Windows responsável por manter chaves SSH
# descriptografadas em memória. Sem ele, cada operação 'git pull' precisaria
# da passphrase da chave (ou falharia se a chave expirou/não está registrada).
#
# INTEGRAÇÃO COM GITLAB (git.senior.com.br):
#   - Toda autenticação Git via SSH passa por esta chave
#   - A chave pública DEVE estar registrada em: https://git.senior.com.br/-/profile/keys
#   - Se a chave expirar no GitLab, todos os git pull falharão com:
#     "remote: Your SSH key has expired"
#   - Para renovar: gere nova chave com 'ssh-keygen -t ed25519' e re-cadastre no GitLab
#
# ORDEM DE PRIORIDADE DAS CHAVES:
#   1. id_ed25519_gitlab  (chave dedicada ao GitLab Senior - preferida)
#   2. id_ed25519         (chave genérica ed25519 - fallback)
#   3. id_rsa             (chave RSA legada - último recurso)
# ==============================================================================
function Ensure-SSHReady {
    Write-Host "----------------------------------------" -ForegroundColor DarkGray
    Write-Host "  Verificando SSH Agent..." -ForegroundColor Cyan

    # Caminhos das chaves SSH em ordem de prioridade.
    # id_ed25519_gitlab é a chave dedicada ao GitLab da Senior (criada em 2026-07-06).
    # Sem passphrase, permite uso em processos não-interativos (scripts, CI).
    $sshKeyPath = "$env:USERPROFILE\.ssh\id_ed25519_gitlab"
    $sshKeyPathFallback = "$env:USERPROFILE\.ssh\id_ed25519"
    $sshKeyPathFallback2 = "$env:USERPROFILE\.ssh\id_rsa"
    $gitServer = "git.senior.com.br"

    # Determina qual chave usar, respeitando a ordem de prioridade definida acima.
    # Se nenhuma chave for encontrada, o script exibe instruções de como criar uma.
    if (Test-Path $sshKeyPath) {
        $keyToLoad = $sshKeyPath
    } elseif (Test-Path $sshKeyPathFallback) {
        $keyToLoad = $sshKeyPathFallback
    } elseif (Test-Path $sshKeyPathFallback2) {
        $keyToLoad = $sshKeyPathFallback2
    } else {
        Write-Host "  [AVISO] Nenhuma chave SSH encontrada em ~/.ssh/" -ForegroundColor Yellow
        Write-Host "  Para criar uma nova chave e registrar no GitLab:" -ForegroundColor Yellow
        Write-Host "    1. Execute: cmd /c 'ssh-keygen -t ed25519 -C evan.marques -f $env:USERPROFILE\.ssh\id_ed25519_gitlab -N ""'" -ForegroundColor Gray
        Write-Host "    2. Copie a chave publica: cat ~\.ssh\id_ed25519_gitlab.pub" -ForegroundColor Gray
        Write-Host "    3. Cadastre em: https://git.senior.com.br/-/profile/keys" -ForegroundColor Gray
        Write-Host "----------------------------------------" -ForegroundColor DarkGray
        Write-Host ""
        return
    }

    # Verifica o serviço 'ssh-agent' do Windows (OpenSSH Authentication Agent).
    # Este serviço deve estar rodando para que as chaves SSH fiquem em memória.
    # Sem ele, 'git pull' via SSH falha com 'Permission denied (publickey)'.
    # O script tenta iniciá-lo automaticamente; se não tiver permissão, solicita elevação.
    $sshAgent = Get-Service ssh-agent -ErrorAction SilentlyContinue
    if ($null -eq $sshAgent) {
        Write-Host "  [ERRO] Servico ssh-agent nao encontrado. Verifique se o OpenSSH esta instalado." -ForegroundColor Red
        Write-Host "----------------------------------------" -ForegroundColor DarkGray
        Write-Host ""
        return
    }

    if ($sshAgent.StartType -eq 'Disabled' -or $sshAgent.Status -ne 'Running') {
        Write-Host "  SSH Agent: $($sshAgent.Status) (Startup: $($sshAgent.StartType))" -ForegroundColor Yellow
        Write-Host "  Tentando habilitar e iniciar o SSH Agent..." -ForegroundColor Yellow

        # Tenta sem elevacao primeiro (pode funcionar se ja for admin)
        try {
            if ($sshAgent.StartType -eq 'Disabled') {
                Set-Service ssh-agent -StartupType Automatic -ErrorAction Stop
                Write-Host "  [OK] Startup alterado para Automatic" -ForegroundColor Green
            }
            if ($sshAgent.Status -ne 'Running') {
                Start-Service ssh-agent -ErrorAction Stop
                Write-Host "  [OK] SSH Agent iniciado" -ForegroundColor Green
            }
        } catch {
            # Sem permissao de admin: tenta elevar apenas para essa operacao
            Write-Host "  [INFO] Permissao de administrador necessaria para habilitar o SSH Agent." -ForegroundColor Yellow
            Write-Host "  Iniciando processo elevado para corrigir o servico..." -ForegroundColor Yellow
            try {
                $fixCmd = "Set-Service ssh-agent -StartupType Automatic; Start-Service ssh-agent"
                Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -Command `"$fixCmd`"" -Verb RunAs -Wait -ErrorAction Stop
                Write-Host "  [OK] Servico corrigido via processo elevado" -ForegroundColor Green
            } catch {
                Write-Host "  [ERRO] Nao foi possivel habilitar o SSH Agent: $($_.Exception.Message)" -ForegroundColor Red
                Write-Host "  Execute manualmente como Administrador:" -ForegroundColor Yellow
                Write-Host "    Set-Service ssh-agent -StartupType Automatic" -ForegroundColor Gray
                Write-Host "    Start-Service ssh-agent" -ForegroundColor Gray
                Write-Host "----------------------------------------" -ForegroundColor DarkGray
                Write-Host ""
                return
            }
        }
    } else {
        Write-Host "  SSH Agent: Running (Startup: $($sshAgent.StartType))" -ForegroundColor Green
    }

    # Aguarda o servico estabilizar
    Start-Sleep -Milliseconds 500

    # Verifica se a chave já está carregada no agente (evita carregar duplicada).
    # 'ssh-add -l' lista as chaves em memória; exit code 0 = tem chaves, 1 = sem chaves.
    $loadedKeys = ssh-add -l 2>&1
    $keyLoaded = ($LASTEXITCODE -eq 0) -and ($loadedKeys -notmatch "no identities")

    if (-not $keyLoaded) {
        Write-Host "  Carregando chave SSH: $(Split-Path $keyToLoad -Leaf)..." -ForegroundColor Yellow
        $addOutput = ssh-add $keyToLoad 2>&1
        if ($LASTEXITCODE -eq 0) {
            Write-Host "  [OK] Chave carregada com sucesso" -ForegroundColor Green
        } else {
            Write-Host "  [ERRO] Falha ao carregar chave: $addOutput" -ForegroundColor Red
        }
    } else {
        Write-Host "  [OK] Chave SSH ja esta carregada" -ForegroundColor Green
    }

    # Garante que o arquivo ~/.ssh/config tem a entrada para git.senior.com.br.
    # 'StrictHostKeyChecking accept-new' aceita automaticamente a host key do servidor
    # na primeira conexão, sem travar o script aguardando confirmação manual do usuário.
    # 'ServerAliveInterval 60' envia keepalive a cada 60s para evitar timeout em repos grandes.
    # IMPORTANTE: A diretiva 'IdentityFile' deve apontar para a chave ativa no GitLab.
    $sshConfigFile = "$env:USERPROFILE\.ssh\config"
    $configEntry = @"

Host $gitServer
    StrictHostKeyChecking accept-new
    ServerAliveInterval 60
"@

    $configEntryExists = $false
    if (Test-Path $sshConfigFile) {
        $configContent = Get-Content $sshConfigFile -Raw -ErrorAction SilentlyContinue
        $configEntryExists = ($configContent -match [regex]::Escape("Host $gitServer"))
    }

    if (-not $configEntryExists) {
        Write-Host "  Configurando aceitacao automatica de host key para $gitServer..." -ForegroundColor Yellow
        if (-not (Test-Path (Split-Path $sshConfigFile))) {
            New-Item -ItemType Directory -Path (Split-Path $sshConfigFile) -Force | Out-Null
        }
        Add-Content -Path $sshConfigFile -Value $configEntry -Encoding UTF8 -ErrorAction SilentlyContinue
        Write-Host "  [OK] SSH config atualizado (StrictHostKeyChecking accept-new)" -ForegroundColor Green
    } else {
        Write-Host "  [OK] SSH config ja esta configurado para $gitServer" -ForegroundColor Green
    }

    Write-Host "----------------------------------------" -ForegroundColor DarkGray
    Write-Host ""
}

# ==============================================================================

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Atualizador de repositorios Git" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

if ($ForcarAtualizacao) {
    Write-Host "Modo: FORÇAR Atualizacao (descarta alteracoes locais)" -ForegroundColor Yellow
    Write-Host ""
}
elseif ($Interativo) {
    Write-Host "Modo: INTERATIVO (pergunta para cada repositorio)" -ForegroundColor Yellow
    Write-Host ""
}

# Garante SSH pronto antes de qualquer operacao Git
Ensure-SSHReady

# Diretório raiz onde estão os projetos
# Se não for especificado, usa o diretório pai da pasta 'scripts'
if ([string]::IsNullOrWhiteSpace($CaminhoProjetos)) {
    $raizProjetos = Split-Path -Parent $PSScriptRoot
    Write-Host "Detectado automaticamente: $raizProjetos" -ForegroundColor Gray
    Write-Host ""
} else {
    $raizProjetos = $CaminhoProjetos
}

# Valida se o caminho existe
if (-not (Test-Path $raizProjetos)) {
    Write-Host "ERRO: Caminho nao encontrado: $raizProjetos" -ForegroundColor Red
    Read-Host "Pressione Enter para sair"
    exit 1
}

# ==============================================================================
# Função: Verifica se um diretório é um repositório Git
# Checa a existência da pasta .git, que é a assinatura de todo repositório Git.
# Diretórios sem .git são ignorados (podem ser pastas organizacionais do workspace).
# ==============================================================================
function Test-IsGitRepository {
    param([string]$path)
    return Test-Path (Join-Path $path ".git")
}

# ==============================================================================
# Função: Verifica se o repositório remoto está completamente vazio
#
# Repositórios recém-criados no GitLab existem mas não têm nenhum commit ou branch.
# 'git pull' falha nesses casos com erros de 'ref not found'.
# Esta função detecta esse cenário para evitar reportar como erro real,
# exibindo em vez disso 'PULADO (remote vazio)' no resumo final.
# ==============================================================================
function Test-RemoteIsEmpty {
    param([string]$repoPath)
    Push-Location $repoPath
    try {
        # 2>$null descarta stderr (avisos SSH) para nao contaminar o check de vazio
        $lsRemote = git ls-remote origin 2>$null | Out-String
        Pop-Location
        return ([string]::IsNullOrWhiteSpace($lsRemote))
    }
    catch {
        Pop-Location
        return $false
    }
}

# ==============================================================================
# Função: Tenta corrigir branch tracking desconfigurado
#
# Ocorre quando o branch local não tem upstream configurado para o remote.
# Causa comum: repositório clonado manualmente, branch renomeado no GitLab
# (ex: 'master' → 'main'), ou checkout local de branch que não existe mais no remote.
#
# O que faz:
#   1. Verifica se o remote está vazio (repo sem commits no GitLab)
#   2. Descobre o branch padrão do remote via 'git remote show origin'
#   3. Faz checkout para o branch correto se necessário
#   4. Reconfigura o upstream tracking com 'git branch --set-upstream-to'
# ==============================================================================
function Fix-BranchTracking {
    param([string]$repoPath, [string]$currentBranch)
    
    Push-Location $repoPath
    
    try {
        # Verifica se o remote esta vazio antes de tentar qualquer coisa
        # 2>$null descarta stderr (avisos SSH) para nao contaminar o check de vazio
        $lsRemote = git ls-remote origin 2>$null | Out-String
        if ([string]::IsNullOrWhiteSpace($lsRemote)) {
            Pop-Location
            return @{ Success = $false; EmptyRemote = $true }
        }

        # Busca informações do remote
        git fetch --all 2>&1 | Out-Null
        
        # Tenta descobrir o branch default no remote
        # Regex atualizado para suportar nomes com hífens, barras e pontos (ex: main, develop, feature/xyz)
        $remoteInfo = git remote show origin 2>&1 | Out-String
        
        if ($remoteInfo -match "HEAD branch: ([\w/.\-]+)") {
            $defaultBranch = $matches[1]
            
            # Se o branch atual não é o default, faz checkout
            if ($currentBranch -ne $defaultBranch) {
                Write-Host "  [INFO] Mudando para branch default: $defaultBranch" -ForegroundColor Cyan
                git checkout $defaultBranch 2>&1 | Out-Null
                git branch --set-upstream-to=origin/$defaultBranch $defaultBranch 2>&1 | Out-Null
                Pop-Location
                return @{ Success = $true; Branch = $defaultBranch; EmptyRemote = $false }
            }
            
            # Se já está no branch correto, só corrige o tracking
            git branch --set-upstream-to=origin/$currentBranch $currentBranch 2>&1 | Out-Null
            Pop-Location
            return @{ Success = $true; Branch = $currentBranch; EmptyRemote = $false }
        }
        
        Pop-Location
        return @{ Success = $false; EmptyRemote = $false }
    }
    catch {
        Pop-Location
        return @{ Success = $false; EmptyRemote = $false }
    }
}

# ==============================================================================
# Função: Atualiza um repositório Git individual via 'git pull'
#
# Fluxo de execução:
#   1. Verifica alterações locais não commitadas (git status --porcelain)
#      - Se -ForcarAtualizacao: descarta com git reset --hard + git clean -fd
#      - Se -Interativo: pergunta ao usuário
#      - Caso contrário: pula o repositório
#   2. Executa 'git pull' no branch atual
#   3. Em caso de erro, tenta auto-correção conforme o tipo:
#      - Branch sem upstream → Fix-BranchTracking
#      - Remote vazio → marca como Skipped (não é erro real)
#      - Refs corrompidas → git fsck + prune + fetch
#      - Caminhos inválidos no Windows → sparse-checkout automático
#
# Retorna um hashtable com: Name, Path, Status (Updated/UpToDate/Skipped/Error),
# Branch, Reason (motivo do skip/erro), ErrorType (para sugestões de fix).
# ==============================================================================
function Update-GitRepository {
    param([string]$path, [bool]$forcar, [bool]$interativo, [int]$counter, [int]$total)
    
    $repoName = Split-Path $path -Leaf
    Write-Host "[$counter/$total]" -ForegroundColor DarkGray -NoNewline
    Write-Host " $repoName" -ForegroundColor Yellow -NoNewline
    Write-Host " ..." -NoNewline
    
    Push-Location $path
    
    try {
        # -----------------------------------------------------------------------
        # PASSO 1: Verificar alterações locais não commitadas
        # 'git status --porcelain' retorna saída vazia se o repo está limpo.
        # Se houver alterações, o comportamento depende do modo de execução.
        # -----------------------------------------------------------------------
        $status = git status --porcelain 2>&1
        
        if ($status) {
            $descartarAlteracoes = $false
            
            if ($forcar) {
                # Modo -ForcarAtualizacao: descarta tudo automaticamente sem perguntar
                $descartarAlteracoes = $true
            }
            elseif ($interativo) {
                Write-Host ""
                Write-Host "  -> Ha alteracoes locais não commitadas" -ForegroundColor Yellow
                $resposta = Read-Host "    Descartar alteracoes e atualizar? (S/N)"
                $descartarAlteracoes = ($resposta -eq 'S' -or $resposta -eq 's')
            }
            
            if ($descartarAlteracoes) {
                Write-Host " DESCARTANDO..." -ForegroundColor Cyan -NoNewline
                
                # Descarta todas as mudanças em arquivos rastreados (tracked files).
                # 'git reset --hard HEAD' reverte o working tree e o index para o último commit.
                $resetOutput = git reset --hard HEAD 2>&1
                if ($LASTEXITCODE -ne 0) {
                    $resetOutputString = ($resetOutput | Out-String).Trim()
                    
                    # Detecta erro de caminho inválido no Windows
                    if ($resetOutputString -match "error: invalid path" -or $resetOutputString -match "fatal: Could not reset index") {
                        Write-Host " CORRIGINDO (sparse-checkout)..." -ForegroundColor Yellow

                        # Extrai o diretório problemático do erro (ex: .pub/, .dart_tool/, etc.)
                        $problematicDir = ".pub/"
                        if ($resetOutputString -match "error: invalid path '([^/]+)/") {
                            $problematicDir = $matches[1] + "/"
                        }

                        # Tenta auto-corrigir: desabilita protectNTFS + configura sparse-checkout
                        try {
                            # 1. Permite caminhos Windows-inválidos no index (necessário para repos Flutter/Dart)
                            git config core.protectNTFS false 2>&1 | Out-Null

                            # 2. Ativa sparse-checkout para excluir diretório problemático do working tree
                            git sparse-checkout init --no-cone 2>&1 | Out-Null
                            $sparseFile = Join-Path $path ".git\info\sparse-checkout"
                            "/*`n!$problematicDir" | Set-Content $sparseFile -Encoding UTF8

                            # 3. Tenta o reset novamente
                            $branch = git branch --show-current 2>&1
                            git fetch origin 2>&1 | Out-Null
                            $retryReset = git reset --hard "origin/$branch" 2>&1
                            if ($LASTEXITCODE -eq 0) {
                                Write-Host " CORRIGIDO" -ForegroundColor Green
                                Write-Host "  -> sparse-checkout configurado (excluindo '$problematicDir')" -ForegroundColor Gray
                                # Continua para fazer o pull
                            } else {
                                throw "Reset ainda falhou após correção: $retryReset"
                            }
                        } catch {
                            Write-Host " ERRO - Caminho Invalido Windows" -ForegroundColor Red
                            Write-Host "  -> Repositorio contem arquivos com nomes invalidos no Windows" -ForegroundColor Gray
                            Pop-Location
                            return @{
                                Name = $repoName
                                Path = $path
                                Status = "Error"
                                Reason = "Caminho inválido no Windows. Repositório contém arquivos/pastas com nomes que terminam em '.' ou outros caracteres inválidos. Tentativa de correção automática falhou. Solução manual: Use WSL ou execute 'git config core.protectNTFS false && git sparse-checkout init --no-cone' dentro do repositório."
                                ErrorType = "InvalidWindowsPath"
                            }
                        }
                    }
                    
                    Write-Host " ERRO NO RESET" -ForegroundColor Red
                    Write-Host "  -> $resetOutput" -ForegroundColor Gray
                    Pop-Location
                    return @{
                        Name = $repoName
                        Path = $path
                        Status = "Error"
                        Reason = "Erro ao descartar alteracoes: $resetOutputString"
                    }
                }
                
                # Remove arquivos não rastreados (untracked) e diretórios.
                # -f = force, -d = incluir diretórios não rastreados.
                $cleanOutput = git clean -fd 2>&1
                if ($LASTEXITCODE -ne 0) {
                    Write-Host " ERRO NO CLEAN" -ForegroundColor Red
                    Write-Host "  -> $cleanOutput" -ForegroundColor Gray
                    Pop-Location
                    return @{
                        Name = $repoName
                        Path = $path
                        Status = "Error"
                        Reason = "Erro ao limpar arquivos nao rastreados: $($cleanOutput | Out-String)".Trim()
                    }
                }
                
                # Continua para fazer o pull
            }
            else {
                Write-Host " PULADO" -ForegroundColor Magenta
                Write-Host "  -> Motivo: Ha alteracoes locais não commitadas" -ForegroundColor Gray
                Pop-Location
                return @{
                    Name = $repoName
                    Path = $path
                    Status = "Skipped"
                    Reason = "alteracoes locais"
                }
            }
        }
        
        # -----------------------------------------------------------------------
        # PASSO 2: Atualizar o branch local
        #
        # Modo FORCAR:
        #   - Não usa 'git pull' (que faz merge e pode gerar conflitos).
        #   - Faz fetch + reset --hard para origin/<branch>, garantindo espelho
        #     exato do servidor e evitando conflitos em repos muito divergentes.
        #
        # Modo normal/interativo:
        #   - Mantém comportamento anterior com 'git pull'.
        # -----------------------------------------------------------------------
        $branch = git branch --show-current 2>&1
        
        if ($forcar) {
            # Se houver merge/rebase/cherry-pick em andamento, aborta para liberar o reset.
            git merge --abort 2>&1 | Out-Null
            git rebase --abort 2>&1 | Out-Null
            git cherry-pick --abort 2>&1 | Out-Null

            $beforeSha = git rev-parse HEAD 2>&1

            $fetchOutput = git fetch --prune origin 2>&1
            if ($LASTEXITCODE -ne 0) {
                $fetchOutputString = ($fetchOutput | Out-String).Trim()
                Write-Host " ERRO" -ForegroundColor Red
                Write-Host "  -> $fetchOutput" -ForegroundColor Gray
                Pop-Location
                return @{
                    Name = $repoName
                    Path = $path
                    Status = "Error"
                    Reason = "Erro no fetch: $fetchOutputString"
                }
            }

            $remoteRef = "refs/remotes/origin/$branch"
            git show-ref --verify --quiet $remoteRef
            if ($LASTEXITCODE -ne 0) {
                Write-Host " CORRIGINDO BRANCH..." -ForegroundColor Yellow
                $fixResult = Fix-BranchTracking -repoPath $path -currentBranch $branch

                if ($fixResult.EmptyRemote) {
                    Write-Host " PULADO (remote vazio)" -ForegroundColor Magenta
                    Pop-Location
                    return @{
                        Name = $repoName
                        Path = $path
                        Status = "Skipped"
                        Reason = "Repositório remoto está vazio (sem branches/commits). O repositório provavelmente foi criado mas nunca populado."
                        ErrorType = "EmptyRemote"
                    }
                }

                if (-not $fixResult.Success) {
                    Write-Host " ERRO" -ForegroundColor Red
                    Pop-Location
                    return @{
                        Name = $repoName
                        Path = $path
                        Status = "Error"
                        Reason = "Branch '$branch' não existe no remote. Solução: Execute 'git checkout main' (ou branch correto) dentro do repositório."
                        ErrorType = "BranchNotFound"
                    }
                }

                $branch = $fixResult.Branch
                $remoteRef = "refs/remotes/origin/$branch"
            }

            $resetOutput = git reset --hard "origin/$branch" 2>&1
            if ($LASTEXITCODE -ne 0) {
                $resetOutputString = ($resetOutput | Out-String).Trim()
                Write-Host " ERRO NO RESET" -ForegroundColor Red
                Write-Host "  -> $resetOutput" -ForegroundColor Gray
                Pop-Location
                return @{
                    Name = $repoName
                    Path = $path
                    Status = "Error"
                    Reason = "Erro ao sincronizar com origin/$branch: $resetOutputString"
                }
            }

            $cleanOutput = git clean -fd 2>&1
            if ($LASTEXITCODE -ne 0) {
                Write-Host " ERRO NO CLEAN" -ForegroundColor Red
                Write-Host "  -> $cleanOutput" -ForegroundColor Gray
                Pop-Location
                return @{
                    Name = $repoName
                    Path = $path
                    Status = "Error"
                    Reason = "Erro ao limpar arquivos nao rastreados: $($cleanOutput | Out-String)".Trim()
                }
            }

            $afterSha = git rev-parse HEAD 2>&1
            if ($beforeSha -eq $afterSha) {
                Write-Host " OK" -ForegroundColor Green
                Write-Host "  -> Ja estava atualizado ($branch)" -ForegroundColor Gray
                $resultStatus = "UpToDate"
            } else {
                Write-Host " ATUALIZADO" -ForegroundColor Green
                Write-Host "  -> Branch: $branch" -ForegroundColor Gray
                $resultStatus = "Updated"
            }

            Pop-Location
            return @{
                Name = $repoName
                Path = $path
                Status = $resultStatus
                Branch = $branch
            }
        }
        
        $output = git pull 2>&1
        $exitCode = $LASTEXITCODE
        
        if ($exitCode -eq 0) {
            if ($output -match "Already up to date" -or $output -match "Ja está atualizado") {
                Write-Host " OK" -ForegroundColor Green
                Write-Host "  -> Ja estava atualizado ($branch)" -ForegroundColor Gray
                $resultStatus = "UpToDate"
            } else {
                Write-Host " ATUALIZADO" -ForegroundColor Green
                Write-Host "  -> Branch: $branch" -ForegroundColor Gray
                $resultStatus = "Updated"
            }
            
            Pop-Location
            return @{
                Name = $repoName
                Path = $path
                Status = $resultStatus
                Branch = $branch
            }
        } else {
            $outputString = ($output | Out-String).Trim()
            
            # -----------------------------------------------------------------------
            # PASSO 3: Tratamento de erros — tenta auto-correção conforme o tipo
            # -----------------------------------------------------------------------

            # CASO 1: Branch local não existe no remote (ex: branch renomeado no GitLab)
            # Sintoma: 'no such ref was fetched' no output do git pull
            if ($outputString -match "no such ref was fetched" -or $outputString -match "but no such ref was fetched") {
                Write-Host " CORRIGINDO BRANCH..." -ForegroundColor Yellow
                $fixResult = Fix-BranchTracking -repoPath $path -currentBranch $branch
                
                # Verifica se o remote está vazio
                if ($fixResult.EmptyRemote) {
                    Write-Host " PULADO (remote vazio)" -ForegroundColor Magenta
                    Pop-Location
                    return @{
                        Name = $repoName
                        Path = $path
                        Status = "Skipped"
                        Reason = "Repositório remoto está vazio (sem branches/commits). O repositório provavelmente foi criado mas nunca populado."
                        ErrorType = "EmptyRemote"
                    }
                }

                if ($fixResult.Success) {
                    # Tenta pull novamente
                    $output = git pull 2>&1
                    if ($LASTEXITCODE -eq 0) {
                        Write-Host " CORRIGIDO E ATUALIZADO" -ForegroundColor Green
                        Write-Host "  -> Branch corrigido: $($fixResult.Branch)" -ForegroundColor Gray
                        
                        Pop-Location
                        return @{
                            Name = $repoName
                            Path = $path
                            Status = "Updated"
                            Branch = $fixResult.Branch
                        }
                    }
                }
                
                Write-Host " ERRO" -ForegroundColor Red
                Pop-Location
                return @{
                    Name = $repoName
                    Path = $path
                    Status = "Error"
                    Reason = "Branch '$branch' não existe no remote. Solução: Execute 'git checkout main' (ou branch correto) dentro do repositório."
                    ErrorType = "BranchNotFound"
                }
            }
            
            # CASO 2: Refs Git corrompidas
            # Ocorre quando um fetch anterior foi interrompido, deixando ponteiros inválidos.
            # O script tenta identificar e remover as refs problemáticas via 'git fsck'.
            if ($outputString -match "does not point to a valid object" -or
                $outputString -match "invalid sha1 pointer" -or
                $outputString -match "not something we can merge") {
                Write-Host " CORRIGINDO (refs corrompidas)..." -ForegroundColor Yellow
                
                $fsckLines = git fsck 2>&1
                $fixedAny = $false
                
                foreach ($line in $fsckLines) {
                    if ($line -match "error: refs/(.+): invalid sha1") {
                        $corruptRef = "refs/$($matches[1])"
                        git update-ref -d $corruptRef 2>&1 | Out-Null
                        Write-Host "  -> Removida ref corrompida: $corruptRef" -ForegroundColor Gray
                        $fixedAny = $true
                    }
                }
                
                if ($fixedAny) {
                    git remote prune origin 2>&1 | Out-Null
                    git fetch --all --tags 2>&1 | Out-Null
                    
                    if ($LASTEXITCODE -eq 0) {
                        $pullRetry = git pull 2>&1
                        if ($LASTEXITCODE -eq 0) {
                            Write-Host " CORRIGIDO E ATUALIZADO" -ForegroundColor Green
                            Pop-Location
                            return @{
                                Name = $repoName
                                Path = $path
                                Status = "Updated"
                                Branch = $branch
                            }
                        }
                    }
                }
                
                Write-Host " ERRO (refs corrompidas)" -ForegroundColor Red
                Pop-Location
                return @{
                    Name = $repoName
                    Path = $path
                    Status = "Error"
                    Reason = "Refs Git corrompidas. Corrija manualmente: git fsck; git remote prune origin; git fetch --all --tags"
                    ErrorType = "CorruptedRefs"
                }
            }
            
            # CASO 3: Remote vazio (repositório criado no GitLab mas sem commits ainda)
            # Não é um erro real — o repositório existe mas nunca foi populado.
            # Reportado como 'Skipped' no resumo, não como 'Error'.
            if ($outputString -match "couldn't find remote ref" -or
                $outputString -match "Remote branch.+not found" -or
                $outputString -match "There is no tracking information" -or
                $outputString -match "no upstream configured" -or
                $outputString -match "fatal.*does not point to a valid") {
                if (Test-RemoteIsEmpty -repoPath $path) {
                    Write-Host " PULADO (remote vazio)" -ForegroundColor Magenta
                    Pop-Location
                    return @{
                        Name = $repoName
                        Path = $path
                        Status = "Skipped"
                        Reason = "Repositório remoto está vazio (sem branches/commits). O repositório provavelmente foi criado mas nunca populado."
                        ErrorType = "EmptyRemote"
                    }
                }
            }
            
            Write-Host " ERRO" -ForegroundColor Red
            Write-Host "  -> $output" -ForegroundColor Gray
            
            Pop-Location
            return @{
                Name = $repoName
                Path = $path
                Status = "Error"
                Reason = $outputString
            }
        }
    }
    catch {
        Write-Host " ERRO" -ForegroundColor Red
        Write-Host "  -> $($_.Exception.Message)" -ForegroundColor Gray
        Pop-Location
        return @{
            Name = $repoName
            Path = $path
            Status = "Error"
            Reason = $_.Exception.Message
        }
    }
}

# ==============================================================================
# Função: Busca recursiva de repositórios Git
#
# Percorre a árvore de diretórios a partir de $rootPath buscando pastas .git.
# Para em $maxDepth (padrão 4 níveis) para evitar varredura excessiva.
# Quando encontra um .git, não desce mais nessa árvore (sub-repos são raros aqui).
#
# Pastas ignoradas (não contêm repos, só aumentariam o tempo de varredura):
#   node_modules, build, target, dist, .gradle, out, bin
# ==============================================================================
function Find-GitRepositories {
    param([string]$rootPath, [int]$maxDepth = 4, [int]$currentDepth = 0)
    
    $repositories = @()
    
    # Limite de profundidade para evitar varredura infinita em árvores muito profundas
    if ($currentDepth -gt $maxDepth) {
        return $repositories
    }
    
    try {
        $directories = Get-ChildItem -Path $rootPath -Directory -ErrorAction SilentlyContinue
        
        foreach ($dir in $directories) {
            # Ignora pastas de build/dependências que nunca contêm repositórios Git raiz
            if ($dir.Name -in @('node_modules', 'build', 'target', 'dist', '.gradle', 'out', 'bin')) {
                continue
            }
            
            # Se encontrou um repositório Git (.git existe), adiciona e para de descer
            if (Test-IsGitRepository $dir.FullName) {
                $repositories += $dir.FullName
            }
            else {
                # Pasta organizacional (ex: 'Gestão do Ponto/', 'Analytics/') — continua descendo
                $repositories += Find-GitRepositories -rootPath $dir.FullName -maxDepth $maxDepth -currentDepth ($currentDepth + 1)
            }
        }
    }
    catch {
        Write-Host "Erro ao acessar $rootPath : $($_.Exception.Message)" -ForegroundColor Red
    }
    
    return $repositories
}

# ==============================================================================
# EXECUÇÃO PRINCIPAL
# 1. Busca todos os repositórios Git no workspace
# 2. Executa Update-GitRepository em cada um (sequencialmente)
# 3. Exibe resumo com contagem por status e sugestões de correção
# ==============================================================================
Write-Host "Procurando repositorios Git em: $raizProjetos" -ForegroundColor Cyan
Write-Host ""

$repositories = Find-GitRepositories -rootPath $raizProjetos

if ($repositories.Count -eq 0) {
    Write-Host "Nenhum repositorio Git encontrado!" -ForegroundColor Yellow
    exit
}

Write-Host "Encontrados $($repositories.Count) repositorios Git" -ForegroundColor Cyan
Write-Host ""

# Atualiza cada repositorio
$results = @()
$total = $repositories.Count
$counter = 0
foreach ($repo in $repositories) {
    $counter++
    $result = Update-GitRepository -path $repo -forcar $ForcarAtualizacao -interativo $Interativo -counter $counter -total $total
    $results += $result
    Write-Host ""
}

# Resumo
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Resumo da Atualizacao" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$updated = ($results | Where-Object { $_.Status -eq "Updated" }).Count
$upToDate = ($results | Where-Object { $_.Status -eq "UpToDate" }).Count
$skipped = ($results | Where-Object { $_.Status -eq "Skipped" }).Count
$errors = ($results | Where-Object { $_.Status -eq "Error" }).Count

Write-Host "Total de repositorios: $($results.Count)" -ForegroundColor White
Write-Host "  Atualizados:    $updated" -ForegroundColor Green
Write-Host "  Ja atualizados: $upToDate" -ForegroundColor Green
Write-Host "  Pulados:        $skipped" -ForegroundColor Magenta
Write-Host "  Erros:          $errors" -ForegroundColor $(if ($errors -gt 0) { 'Red' } else { 'Green' })
Write-Host ""

if ($updated -gt 0) {
    Write-Host "repositorios atualizados com sucesso:" -ForegroundColor Green
    $results | Where-Object { $_.Status -eq "Updated" } | ForEach-Object {
        Write-Host "  - $($_.Name)" -ForegroundColor Gray
    }
    Write-Host ""
}

if ($skipped -gt 0) {
    Write-Host "repositorios pulados (com alteracoes locais ou remote vazio):" -ForegroundColor Magenta
    $results | Where-Object { $_.Status -eq "Skipped" } | ForEach-Object {
        Write-Host "  - $($_.Name)" -ForegroundColor Gray
        if ($_.ErrorType -eq "EmptyRemote") {
            Write-Host "    -> Remote vazio: repositorio criado mas sem commits/branches" -ForegroundColor DarkMagenta
        }
    }
    Write-Host ""
}

if ($errors -gt 0) {
    Write-Host "repositorios com erros:" -ForegroundColor Red
    $results | Where-Object { $_.Status -eq "Error" } | ForEach-Object {
        Write-Host "  - $($_.Name)" -ForegroundColor Gray
        if ($_.Reason) {
            Write-Host "    -> Erro: $($_.Reason)" -ForegroundColor DarkRed
        }
        
        # Exibe sugestões de solução com base no tipo de erro
        if ($_.ErrorType -eq "InvalidWindowsPath") {
            Write-Host "    -> Solucao: Use WSL ou delete e clone novamente" -ForegroundColor Yellow
            Write-Host "       Comando: cd '$($_.Path)'; cd ..; Remove-Item -Recurse -Force '$($_.Name)'; git clone <URL>" -ForegroundColor DarkGray
        }
        elseif ($_.ErrorType -eq "BranchNotFound") {
            Write-Host "    -> Solucao: Acesse o repositorio e mude para o branch correto" -ForegroundColor Yellow
            Write-Host "       Comandos: cd '$($_.Path)'; git fetch --all; git checkout main" -ForegroundColor DarkGray
        }
        elseif ($_.ErrorType -eq "CorruptedRefs") {
            Write-Host "    -> Solucao: Refs Git corrompidas - corrija manualmente" -ForegroundColor Yellow
            Write-Host "       Comandos: cd '$($_.Path)'; git fsck; git remote prune origin; git fetch --all --tags" -ForegroundColor DarkGray
        }
    }
    Write-Host ""
    Write-Host ""
}

Write-Host "Concluido!" -ForegroundColor Green
Write-Host ""

# Pausa para visualizar os resultados
Read-Host "Pressione Enter para fechar"
