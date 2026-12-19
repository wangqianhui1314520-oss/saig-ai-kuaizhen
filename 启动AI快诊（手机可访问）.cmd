@echo off
setlocal
title AI Kuaizhen - LAN mode (phones on the same Wi-Fi can open it)
cd /d "%~dp0app"
set "NODE_EXE=node"
if exist "%~dp0app\runtime\node.exe" set "NODE_EXE=%~dp0app\runtime\node.exe"
if "%PORT%"=="" set "PORT=8787"
set "HOST=0.0.0.0"
set "KZ_OPEN=1"
echo LAN mode: close this window after the demo.
"%NODE_EXE%" server.mjs
if errorlevel 1 (
  echo.
  echo [AI Kuaizhen] Could not start. Install Node.js 18 or later from https://nodejs.org/ and try again.
)
pause
