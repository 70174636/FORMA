@echo off
cd /d "%~dp0"
echo Keep this window open to let forma-studio-3d.vercel.app use the local FORMA engine.
node ai-server.cjs --web --open
if errorlevel 1 pause
