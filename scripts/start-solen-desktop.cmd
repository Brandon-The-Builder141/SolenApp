@echo off
setlocal
cd /d "%~dp0\.."

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-solen-server.ps1"
if errorlevel 1 (
  pause
  exit /b 1
)

npm run dev:desktop
