@echo off
setlocal
cd /d "%~dp0"
title OBS DONATION PARTY - Launcher

echo ========================================================
echo   OBS DONATION PARTY - Local Web Server (127.0.0.1:3000)
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or not in PATH.
  echo         Please install Node.js 26 ^(64-bit / x64^) from https://nodejs.org/
  pause
  exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] npm was not found in PATH. Reinstall Node.js 26 ^(64-bit / x64^).
  pause
  exit /b 1
)

for /f "delims=" %%V in ('node -p "process.version + ' (' + process.arch + ')'"') do set "NODE_INFO=%%V"
echo Installed Node.js: %NODE_INFO%

node -e "const maj = Number(process.versions.node.split('.')[0]); if (maj !== 26 || process.arch !== 'x64') { console.error('[ERROR] Unsupported Node.js runtime:', process.version, process.arch); console.error('        Required: Node.js 26.x (64-bit / x64).'); process.exit(1); }"
if errorlevel 1 goto :unsupported_node

if exist "node_modules\.package-lock.json" goto :after_install

if not exist "package-lock.json" goto :missing_lockfile

echo Installing reproducible dependencies via npm ci (built-in node:sqlite, no node-gyp)...
call npm ci
if errorlevel 1 goto :install_failed

:after_install
if not exist ".env" (
  if exist ".env.example" (
    echo Creating .env from .env.example...
    copy ".env.example" ".env" >nul
  )
)

if not exist "dist\index.html" (
  echo Building production web assets...
  call npm run build
  if errorlevel 1 goto :build_failed
)

if not exist "data" mkdir "data"

echo Starting Node.js backend on http://localhost:3000 ^(127.0.0.1^)...
set "NODE_ENV=production"
start "OBS DONATION PARTY Server" /MIN cmd /c "npx tsx server.ts"

timeout /t 3 /nobreak >nul
echo Opening Dashboard in your browser: http://localhost:3000
start "" "http://localhost:3000"

echo.
echo Server is running locally in the background.
echo Keep YouTube Studio open in another tab, and add OBS Browser Sources from http://localhost:3000.
echo To stop the server safely, run stop.bat.
echo.
endlocal
exit /b 0

:unsupported_node
echo.
echo [ERROR] Installation aborted. Please use Windows 10 64-bit with Node.js 26.x x64.
pause
exit /b 1

:missing_lockfile
echo.
echo [ERROR] package-lock.json is missing. Cannot run reproducible npm ci installation.
pause
exit /b 1

:install_failed
set "INSTALL_ERR=%errorlevel%"
echo.
echo [ERROR] npm ci failed with exit code %INSTALL_ERR%.
echo         Cannot start OBS DONATION PARTY without complete dependencies.
echo         Check network access to registry.npmjs.org and remove any partial
echo         node_modules folder before retrying.
pause
exit /b %INSTALL_ERR%

:build_failed
set "BUILD_ERR=%errorlevel%"
echo.
echo [ERROR] Production build ^(npm run build^) failed with exit code %BUILD_ERR%.
echo         Server startup aborted.
pause
exit /b %BUILD_ERR%
