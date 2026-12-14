@echo off
REM Double-click this file to run the eKYC demo on this machine.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
start "" http://localhost:8080/
node serve.js
pause
