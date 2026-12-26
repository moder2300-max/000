@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
set "PORT=49173"
if /I "%~1"=="--server-loop" goto :server_loop
title OBS DONATION PARTY - Launcher

echo ========================================================
echo   OBS DONATION PARTY - Local Web Server (127.0.0.1:49173)
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo         Please install Node.js 22.16+ ^(64-bit / x64^) from https://nodejs.org/
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm was not found in PATH. Reinstall Node.js 22.16+ ^(64-bit / x64^).
  pause
  exit /b 1
)

for /f "delims=" %%V in ('node -p "process.version + ' (' + process.arch + ')'"') do set "NODE_INFO=%%V"
echo Installed Node.js: %NODE_INFO%

node -e "const maj = Number(process.versions.node.split('.')[0]); if (maj !== 22 || Number(process.versions.node.split('.')[1]) < 16 || process.arch !== 'x64') { console.error('[ERROR] Unsupported Node.js runtime:', process.version, process.arch); console.error('        Required: Node.js 22.16 or newer in the 22.x line (64-bit / x64).'); process.exit(1); }"
if errorlevel 1 goto :unsupported_node

powershell -NoProfile -Command "$l = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 49173); try { $l.Start(); $l.Stop(); exit 0 } catch { exit 1 }" >nul 2>&1
if errorlevel 1 goto :port_in_use

if exist "node_modules\tsx\dist\cli.mjs" if exist "node_modules\vite\bin\vite.js" goto :after_install
if not exist "package-lock.json" goto :missing_lockfile

echo Installing reproducible dependencies via npm ci...
call npm ci
if errorlevel 1 goto :install_failed

:after_install
if not exist ".env" if exist ".env.example" copy ".env.example" ".env" >nul
echo Building production web assets to prevent stale dashboard files...
call npm run build
if errorlevel 1 goto :build_failed

if not exist "data" mkdir "data"
if exist "data\stop.flag" del /Q "data\stop.flag" >nul 2>&1

echo Starting Node.js backend on http://localhost:49173 ^(127.0.0.1^)...
set "NODE_ENV=production"
start "OBS DONATION PARTY Server" /MIN cmd /c call "%~f0" --server-loop
timeout /t 3 /nobreak >nul
echo Opening Dashboard in your browser: http://localhost:49173
start "" "http://localhost:49173"
echo.
echo Server is running locally in the background.
echo Crash logs are saved to data\server.log.
echo Add OBS Browser Sources from http://localhost:49173.
echo To stop the server safely, run stop.bat.
echo.
endlocal
exit /b 0

:server_loop
title OBS DONATION PARTY Server (Auto-Restart Active)
set "NODE_ENV=production"
if not exist "data" mkdir "data"
set "FAIL_COUNT=0"
:loop_tick
if exist "data\stop.flag" (
  del /Q "data\stop.flag" >nul 2>&1
  echo [%date% %time%] Clean stop requested by stop.bat.>> "data\server.log"
  exit /b 0
)
echo [%date% %time%] Starting server.ts...>> "data\server.log"
if exist "node_modules\tsx\dist\cli.mjs" (
  node "node_modules\tsx\dist\cli.mjs" server.ts >> "data\server.log" 2>&1
) else (
  call npx tsx server.ts >> "data\server.log" 2>&1
)
set "EXIT_CODE=%errorlevel%"
if exist "data\stop.flag" (
  del /Q "data\stop.flag" >nul 2>&1
  echo [%date% %time%] Server stopped by stop.bat ^(exit=%EXIT_CODE%^).>> "data\server.log"
  exit /b 0
)
if "%EXIT_CODE%"=="0" exit /b 0
set /a FAIL_COUNT+=1
echo [%date% %time%] [WARN] Server exited unexpectedly ^(exit=%EXIT_CODE%, attempt=%FAIL_COUNT%/10^). Restarting in 3 seconds...>> "data\server.log"
if %FAIL_COUNT% GEQ 10 (
  echo [%date% %time%] [ERROR] Server crashed 10 times in a row. Check data\server.log.>> "data\server.log"
  pause
  exit /b %EXIT_CODE%
)
timeout /t 3 /nobreak >nul
goto :loop_tick

:port_in_use
echo.
echo [ERROR] Port 49173 is already in use. Close the application using it, then retry.
pause
exit /b 1

:unsupported_node
echo.
echo [ERROR] Requires Node.js 22.16+ x64. Installed: %NODE_INFO%
pause
exit /b 1

:missing_lockfile
echo.
echo [ERROR] package-lock.json is missing. Cannot run reproducible npm ci.
pause
exit /b 1

:install_failed
set "INSTALL_ERR=%errorlevel%"
echo.
echo [ERROR] npm ci failed with exit code %INSTALL_ERR%. Check network access and retry.
pause
exit /b %INSTALL_ERR%

:build_failed
set "BUILD_ERR=%errorlevel%"
echo.
echo [ERROR] Production build failed with exit code %BUILD_ERR%. Server startup aborted.
pause
exit /b %BUILD_ERR%
