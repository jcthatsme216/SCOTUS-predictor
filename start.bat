@echo off
:: ─────────────────────────────────────────────────────────────────────────────
:: SCOTUS Oracle — start.bat
:: Sets up and runs the backend (FastAPI) and frontend (Vite/React) on Windows.
:: Usage: Double-click start.bat or run from Command Prompt
:: ─────────────────────────────────────────────────────────────────────────────

setlocal EnableDelayedExpansion
set ROOT_DIR=%~dp0
set BACKEND_DIR=%ROOT_DIR%backend
set FRONTEND_DIR=%ROOT_DIR%frontend
set VENV_DIR=%BACKEND_DIR%\venv
set ENV_FILE=%BACKEND_DIR%\.env

echo.
echo   ^<^> SCOTUS ORACLE
echo   AI Supreme Court Ruling Predictor
echo.

:: ── 1. Check for ANTHROPIC_API_KEY ──────────────────────────────────────────
if not exist "%ENV_FILE%" (
  echo   No .env file found in backend\
  set /p api_key="  Enter your Anthropic API key (sk-ant-...): "
  if "!api_key!"=="" (
    echo   Error: API key is required.
    pause
    exit /b 1
  )
  echo ANTHROPIC_API_KEY=!api_key!> "%ENV_FILE%"
  echo   [OK] Saved to backend\.env
) else (
  echo   [OK] Found backend\.env
)

:: ── 2. Check Python ──────────────────────────────────────────────────────────
where python >nul 2>&1
if errorlevel 1 (
  echo   Error: python not found. Install Python 3.9+ from python.org
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('python --version 2^>^&1') do echo   [OK] %%v found

:: ── 3. Backend virtualenv + dependencies ────────────────────────────────────
if not exist "%VENV_DIR%" (
  echo.
  echo   Setting up Python virtual environment...
  python -m venv "%VENV_DIR%"
)

call "%VENV_DIR%\Scripts\activate.bat"
echo   Installing backend dependencies...
pip install -q --upgrade pip
pip install -q -r "%BACKEND_DIR%\requirements.txt"
echo   [OK] Backend dependencies installed

:: ── 4. Check Node ────────────────────────────────────────────────────────────
where node >nul 2>&1
if errorlevel 1 (
  echo   Error: node not found. Install Node.js 18+ from nodejs.org
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('node --version') do echo   [OK] Node %%v found

:: ── 5. Frontend dependencies ─────────────────────────────────────────────────
if not exist "%FRONTEND_DIR%\node_modules" (
  echo   Installing frontend dependencies...
  cd /d "%FRONTEND_DIR%"
  call npm install --silent
  cd /d "%ROOT_DIR%"
)
echo   [OK] Frontend dependencies ready

:: ── 6. Create data directories ───────────────────────────────────────────────
if not exist "%ROOT_DIR%data\pdfs" mkdir "%ROOT_DIR%data\pdfs"
if not exist "%ROOT_DIR%data\csv" mkdir "%ROOT_DIR%data\csv"
if not exist "%ROOT_DIR%data\chroma" mkdir "%ROOT_DIR%data\chroma"

:: ── 7. Start both servers in separate windows ────────────────────────────────
echo.
echo   Starting servers...
echo.

cd /d "%BACKEND_DIR%"
start "SCOTUS Oracle — Backend" cmd /k "call venv\Scripts\activate && uvicorn main:app --reload --port 8000"

timeout /t 2 /nobreak >nul

cd /d "%FRONTEND_DIR%"
start "SCOTUS Oracle — Frontend" cmd /k "npm run dev -- --port 5173"

echo   [OK] Backend  -> http://localhost:8000
echo   [OK] Frontend -> http://localhost:5173
echo   API docs      -> http://localhost:8000/docs
echo.
echo   Both servers are running in separate windows.
echo   Open http://localhost:5173 in your browser.
echo.
echo   First time? Go to the Ingest Data tab and upload:
echo     - A SCDB voting records CSV  (data\csv\sample_votes.csv is included)
echo     - Any SCOTUS opinion PDFs    (drop them in data\pdfs\)
echo.
echo   Close the server windows to stop.
echo.
pause
