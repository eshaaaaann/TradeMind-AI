@echo off
rem Starts the TradeMind API (Node.js) on http://localhost:5000
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing backend packages...
  call npm install
)
call npm start
pause
