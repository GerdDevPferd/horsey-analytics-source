@echo off
chcp 65001 >nul
title Rule-Bot auf Lichess
cd /d "%~dp0"
set "NODE=node"
rem vorhandenes Node.js nur nehmen, wenn es neu genug ist (ab 20)
node -e "process.exit(parseInt(process.versions.node) >= 20 ? 0 : 1)" >nul 2>nul && goto los
if exist "node\node.exe" goto eigenes
echo Ein aktuelles Node.js fehlt auf diesem PC. Es wird jetzt einmalig von nodejs.org in diesen Ordner geladen, etwa 35 MB.
curl.exe -fL -o node.zip https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip || goto fehler
tar.exe -xf node.zip || goto fehler
ren "node-v22.24.0-win-x64" node || goto fehler
del node.zip
:eigenes
set "NODE=%~dp0node\node.exe"
:los
"%NODE%" rule-bot.mjs hinzufuegen
echo.
pause
exit /b
:fehler
echo Das Laden hat nicht geklappt. Installiere Node.js bitte von https://nodejs.org und starte dann neu.
pause
