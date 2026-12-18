@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -Command "try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:41738/browser.js).Content.Contains('TripoSR')) { Start-Process http://127.0.0.1:41738/; exit 0 } } catch {} exit 1"
if not errorlevel 1 exit /b
node ai-server.cjs --open
if errorlevel 1 pause
