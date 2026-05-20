@echo off
setlocal EnableExtensions

title Launch GBP/USD Manual Signal Assistant

echo.
echo ============================================================
echo  GBP/USD Manual Signal Assistant Launcher
echo ============================================================
echo.

REM Always run from the folder this BAT file is inside.
cd /d "%~dp0"

REM Confirm this file is in the project root.
if not exist "package.json" (
  echo ERROR: package.json was not found.
  echo.
  echo Put this launcher inside your project folder:
  echo gbpusd_manual_signal_assistant
  echo.
  echo It should sit beside:
  echo - package.json
  echo - server.js
  echo - public
  echo - src
  echo.
  pause
  exit /b 1
)

REM Check Node.js.
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js was not found.
  echo.
  echo Install Node.js LTS, then run this launcher again.
  echo.
  pause
  exit /b 1
)

REM Check npm.
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo ERROR: npm.cmd was not found.
  echo.
  echo Reinstall Node.js LTS and make sure npm is included.
  echo.
  pause
  exit /b 1
)

REM Install npm dependencies if missing.
if not exist "node_modules" (
  echo node_modules folder not found.
  echo Installing project dependencies now...
  echo.
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo ERROR: npm install failed.
    echo.
    pause
    exit /b 1
  )
)

REM Start Ollama if installed and not already responding.
where ollama >nul 2>nul
if errorlevel 1 (
  echo Ollama was not found in PATH.
  echo Continuing without local AI. The deterministic engines will still work.
  echo.
) else (
  echo Checking Ollama...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>nul

  if errorlevel 1 (
    echo Ollama is not responding. Starting Ollama in a minimized window...
    start "Ollama Local AI" /min cmd /k "ollama serve"
    timeout /t 5 /nobreak >nul
  ) else (
    echo Ollama is already running.
  )
)

REM Start the app server in a separate window.
echo Starting GBP/USD assistant server...
start "GBP/USD Manual Signal Assistant Server" cmd /k "cd /d ""%~dp0"" && npm.cmd start"

REM Give the server a moment to open before launching browser.
timeout /t 3 /nobreak >nul

echo Opening dashboard...
start "" "http://127.0.0.1:8787"

echo.
echo Done.
echo.
echo Keep the server window open while using the app.
echo You can close this launcher window.
echo.
timeout /t 8 /nobreak >nul
exit /b 0
