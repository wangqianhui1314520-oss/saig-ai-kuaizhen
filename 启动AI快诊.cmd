@echo off
setlocal
title AI Kuaizhen - Enterprise AI quick diagnosis
cd /d "%~dp0app"
set "NODE_EXE=node"
if exist "%~dp0app\runtime\node.exe" set "NODE_EXE=%~dp0app\runtime\node.exe"
if "%PORT%"=="" set "PORT=8787"
set "KZ_OPEN=1"
"%NODE_EXE%" server.mjs
if errorlevel 1 (
  echo.
  echo [AI Kuaizhen] Could not start. Install Node.js 18 or later from https://nodejs.org/ and try again.
)
pause
