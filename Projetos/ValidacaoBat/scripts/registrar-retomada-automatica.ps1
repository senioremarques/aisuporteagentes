# ==============================================================================
# Registra uma tarefa agendada que RETOMA o clone em massa automaticamente
# toda vez que voce fizer logon no Windows — util porque o PC vem desligando
# inesperadamente (eventos kernel-power 41 / 6008 = queda de energia/hardware).
#
# Assim, apos cada queda, basta ligar e logar: o download continua sozinho,
# pulando o que ja baixou e clonando apenas o que falta. Somente leitura.
#
# Quando o clone terminar (todos os repos presentes), a propria tarefa pode ser
# removida com: Unregister-ScheduledTask -TaskName "Retomar clone repos GitHub"
#
# PRECISA DE ADMIN — o script se auto-eleva (UAC).
# ==============================================================================

$ehAdmin = ([System.Security.Principal.WindowsPrincipal][System.Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $ehAdmin) {
    Write-Host "Elevando para administrador (UAC)..." -ForegroundColor Yellow
    Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -Verb RunAs
    exit
}

$bat = Join-Path $PSScriptRoot "retomar-clone-boot.bat"
$nome = "Retomar clone repos GitHub"

if (-not (Test-Path $bat)) { Write-Host "ERRO: nao encontrei $bat" -ForegroundColor Red; Read-Host "Enter"; exit 1 }

# Remove versao anterior se existir
Unregister-ScheduledTask -TaskName $nome -Confirm:$false -ErrorAction SilentlyContinue

$acao    = New-ScheduledTaskAction -Execute $bat
$gatilho = New-ScheduledTaskTrigger -AtLogOn
# Roda com o usuario atual, so quando logado (nao precisa de senha armazenada)
$princ   = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$config  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 12)

Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Principal $princ -Settings $config -Description "Retoma o clone/atualizacao dos repos da org senior-sistemas apos cada logon, pulando os ja baixados." | Out-Null

Write-Host "[OK] Tarefa '$nome' registrada. Vai retomar o clone a cada logon." -ForegroundColor Green
Write-Host "     Para remover depois que concluir:" -ForegroundColor Gray
Write-Host "       Unregister-ScheduledTask -TaskName '$nome' -Confirm:`$false" -ForegroundColor Gray
Read-Host "`nEnter para fechar"
