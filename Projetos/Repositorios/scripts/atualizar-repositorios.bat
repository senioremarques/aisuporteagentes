@echo off
chcp 65001 > nul
echo.
echo  ================================================
echo   Atualizador de Repositorios Git - Senior HCM
echo  ================================================
echo.
echo  Modo: FORCAR - altera^c^oes locais serao descartadas
echo.
echo  ATENCAO: Todo conteudo local nao commitado sera
echo  perdido. Este e o comportamento esperado para
echo  manter os repos sincronizados com o servidor.
echo.
pause
echo.

powershell.exe -ExecutionPolicy Bypass -File "%~dp0atualizar-repositorios.ps1" -ForcarAtualizacao

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo  Ocorreu um erro na execucao do script.
    echo  Verifique as mensagens acima.
    pause
)
