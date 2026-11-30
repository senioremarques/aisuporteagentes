@echo off
chcp 65001 > nul
echo.
echo  ================================================
echo   Atualizador de Repositorios GitHub - Senior
echo   (somente leitura: clone/fetch/pull, sem push)
echo  ================================================
echo.

powershell.exe -ExecutionPolicy Bypass -File "%~dp0clonar-repos-github.ps1"

if %ERRORLEVEL% NEQ 0 (
    echo.
    echo  Ocorreu um erro na execucao do script.
    echo  Verifique o log na pasta scripts.
)
