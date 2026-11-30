@echo off
chcp 65001 > nul
REM Retoma o clone em massa apos uma queda/boot. Pula repos ja baixados e
REM clona apenas os que faltam. Somente leitura. Chamado pela tarefa agendada
REM "Retomar clone repos GitHub" no logon/inicializacao.
powershell.exe -ExecutionPolicy Bypass -File "%~dp0clonar-repos-github.ps1" -ComHistorico -PularExistentes *>&1 >> "%~dp0clone-execucao.log"
