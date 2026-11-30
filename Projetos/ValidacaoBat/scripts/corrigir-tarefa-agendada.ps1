# ==============================================================================
# Reaponta a tarefa agendada "Atualizar repositórios" para o novo script GitHub.
# PRECISA DE ADMINISTRADOR. Rode com: botao direito > Executar com PowerShell,
# ou o script se auto-eleva (UAC) se nao estiver elevado.
# ==============================================================================

# Auto-elevacao
$ehAdmin = ([System.Security.Principal.WindowsPrincipal][System.Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $ehAdmin) {
    Write-Host "Elevando para administrador (UAC)..." -ForegroundColor Yellow
    Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -Verb RunAs
    exit
}

$novoBat = Join-Path $PSScriptRoot "atualizar-repos-github.bat"
if (-not (Test-Path $novoBat)) {
    Write-Host "ERRO: nao encontrei $novoBat" -ForegroundColor Red
    Read-Host "Enter para sair"; exit 1
}

try {
    $acao = New-ScheduledTaskAction -Execute $novoBat
    Set-ScheduledTask -TaskName "Atualizar repositórios" -Action $acao | Out-Null
    Write-Host "[OK] Tarefa 'Atualizar repositórios' reapontada para:" -ForegroundColor Green
    Write-Host "     $novoBat"
    $t = Get-ScheduledTask -TaskName "Atualizar repositórios"
    Write-Host "     Estado: $($t.State)"
} catch {
    Write-Host "[ERRO] $($_.Exception.Message)" -ForegroundColor Red
}
Read-Host "`nEnter para fechar"
