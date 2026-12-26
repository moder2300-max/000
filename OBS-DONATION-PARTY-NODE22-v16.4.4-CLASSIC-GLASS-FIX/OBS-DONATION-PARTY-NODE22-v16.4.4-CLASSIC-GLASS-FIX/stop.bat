@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title OBS DONATION PARTY - Stop Server

echo Stopping OBS DONATION PARTY local server...

set "PID_FILE=%~dp0data\server.pid"
set "STOP_FLAG=%~dp0data\stop.flag"
if not exist "%~dp0data" mkdir "%~dp0data"
echo stop>"%STOP_FLAG%"

if not exist "%PID_FILE%" (
  echo [INFO] No PID file found at data\server.pid. Server does not appear to be running.
  del /Q "%STOP_FLAG%" >nul 2>&1
  timeout /t 2 /nobreak >nul
  exit /b 0
)

set "SERVER_PID="
set /p SERVER_PID=<"%PID_FILE%"
set "SERVER_PID=!SERVER_PID: =!"

if not defined SERVER_PID (
  echo [WARN] PID file is empty. Removing stale PID file without terminating any process.
  del /Q "%PID_FILE%" >nul 2>&1
  del /Q "%STOP_FLAG%" >nul 2>&1
  timeout /t 2 /nobreak >nul
  exit /b 0
)

powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command ^
  "$pidRaw = '%SERVER_PID%';" ^
  "if ($pidRaw -notmatch '^[1-9][0-9]*$') { Write-Host '[WARN] Invalid PID in server.pid. Refusing to kill any process.'; exit 2 };" ^
  "$targetPid = [int]$pidRaw;" ^
  "$proc = Get-CimInstance Win32_Process -Filter \"ProcessId = $targetPid\" -ErrorAction SilentlyContinue;" ^
  "if (-not $proc) { Write-Host '[INFO] Process' $targetPid 'is not running. Cleaning stale PID file.'; exit 0 };" ^
  "$cmd = [string]$proc.CommandLine;" ^
  "$name = [string]$proc.Name;" ^
  "if (($name -match '^(node|cmd)\.exe$') -and ($cmd -match 'server\.ts')) {" ^
  "  Stop-Process -Id $targetPid -Force -ErrorAction Stop;" ^
  "  Write-Host '[OK] Verified and stopped OBS DONATION PARTY process PID' $targetPid;" ^
  "  exit 0;" ^
  "} else {" ^
  "  Write-Host ('[WARN] PID ' + $targetPid + ' does not match OBS DONATION PARTY (Name=' + $name + '). Refusing to terminate unrelated process.');" ^
  "  exit 3;" ^
  "}"

set "PS_EXIT=%ERRORLEVEL%"

if "%PS_EXIT%"=="0" (
  del /Q "%PID_FILE%" >nul 2>&1
) else if "%PS_EXIT%"=="2" (
  del /Q "%PID_FILE%" >nul 2>&1
  del /Q "%STOP_FLAG%" >nul 2>&1
) else if "%PS_EXIT%"=="3" (
  del /Q "%PID_FILE%" >nul 2>&1
  del /Q "%STOP_FLAG%" >nul 2>&1
)

timeout /t 2 /nobreak >nul
endlocal
