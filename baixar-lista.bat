@echo off
setlocal
REM Download em lote. Uso:
REM   baixar-lista.bat                      -> usa lista.txt
REM   baixar-lista.bat minhas.txt           -> outra lista (.txt ou .csv do Spotify/Exportify)
REM   arraste um .txt/.csv em cima deste arquivo
REM   baixar-lista.bat lista.txt -Paralelo 6 -Retentar -AceitarAacAiff
REM   baixar-lista.bat lista.txt -Versoes "extended,club,original+semnome"   (valor com virgula entre aspas)
cd /d "%~dp0"
title Download em lote - Soulcrate
set "LISTA=%~1"
if "%LISTA%"=="" set "LISTA=lista.txt"
if /I "%LISTA%"=="lista.txt" if not exist lista.txt (
  copy /Y lista.exemplo.txt lista.txt >nul
  echo [!] lista.txt criada a partir do modelo. Coloque suas faixas, salve e rode de novo.
  notepad lista.txt
  pause
  exit /b 1
)
if not exist "%LISTA%" (
  echo [!] Arquivo "%LISTA%" nao encontrado. Crie um lista.txt com uma faixa por linha.
  pause
  exit /b 1
)
docker info >nul 2>&1 || (
  echo [!] Docker Desktop nao esta rodando. Abra o Docker Desktop, rode subir.bat e tente de novo.
  pause
  exit /b 1
)
REM repassa TODAS as opcoes depois da lista (antes parava na oitava; -Versoes "a,b" ocupa duas)
set "EXTRA="
:proxima_opcao
shift
if "%~1"=="" goto rodar
set EXTRA=%EXTRA% %1
goto proxima_opcao
:rodar
REM motor do lote (baixar-lista.mjs): o app instalado serve de Node; sem ele, o Node 24 ou mais novo
set "APP=%LOCALAPPDATA%\Programs\soulcrate-app\Soulcrate.exe"
if not exist "%~dp0baixar-lista.mjs" (
  echo [!] O arquivo baixar-lista.mjs nao esta nesta pasta. Atualize a pasta ^(git pull^) ou reinstale pelo app Soulcrate.
  pause
  exit /b 1
)
if exist "%APP%" goto com_app
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1 && goto com_node
echo [!] O download em lote precisa do app Soulcrate instalado ou do Node.js 24 ou mais novo (https://nodejs.org).
pause
exit /b 1
:com_app
set "ELECTRON_RUN_AS_NODE=1"
"%APP%" "%~dp0baixar-lista.mjs" -Lista "%LISTA%"%EXTRA%
goto fim
:com_node
node "%~dp0baixar-lista.mjs" -Lista "%LISTA%"%EXTRA%
:fim
echo.
pause
