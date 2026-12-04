@echo off
rem Starts the TradeMind API on http://localhost:5000 using the project's virtual environment.
cd /d "%~dp0"
if not exist venv\Scripts\python.exe (
  echo Creating virtual environment...
  python -m venv venv
  venv\Scripts\python.exe -m pip install flask flask-cors flask-jwt-extended pymongo python-dotenv requests
)
venv\Scripts\python.exe app.py
pause
