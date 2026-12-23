@echo off
chcp 65001 >nul
echo ======================================================
echo   Compilation Windows .EXE - ZitouniPDA (PC)
echo ======================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERREUR] Node.js n'est pas installe sur ce PC.
  echo Telechargez Node.js LTS depuis https://nodejs.org puis relancez ce script.
  pause
  exit /b 1
)

echo [1/3] Installation des dependances et build web...
call npm install --legacy-peer-deps --no-audit --no-fund
if errorlevel 1 goto :error

call npm run build
if errorlevel 1 goto :error

echo [2/3] Installation temporaire de Electron et electron-builder...
call npm install --no-save --legacy-peer-deps --no-audit --no-fund electron@^33.4.0 electron-builder@^25.1.8
if errorlevel 1 goto :error

echo [3/3] Generation des fichiers .EXE (Installateur + Portable)...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npx electron-builder --win --x64 --config electron/electron-builder.json --publish never
if errorlevel 1 goto :error

echo.
echo ======================================================
echo   SUCCES ! Vos fichiers .EXE sont dans le dossier :
echo   release\
echo ======================================================
explorer release
pause
exit /b 0

:error
echo.
echo [ERREUR] La compilation a echoue. Verifiez votre connexion Internet puis reessayez.
pause
exit /b 1
