@echo off
setlocal
cd /d "%~dp0"

set "MARGINALIA_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%MARGINALIA_NODE%" goto runtime_ready
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found. Please ask for help setting up the runtime.
  pause
  exit /b 1
)
set "MARGINALIA_NODE=node.exe"

:runtime_ready
if not exist "node_modules\vite\bin\vite.js" (
  echo Project dependencies are missing. Please ask for help restoring them.
  pause
  exit /b 1
)

echo.
echo Starting Marginalia...
echo Open http://127.0.0.1:5173/ in your browser when Vite is ready.
echo Keep this window open while using the app. You can minimize it.
echo Press Ctrl+C to stop. Saved reading data stays in your browser.
echo.
"%MARGINALIA_NODE%" "node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173 --strictPort
set "MARGINALIA_EXIT=%ERRORLEVEL%"
if not "%MARGINALIA_EXIT%"=="0" (
  echo.
  echo Startup stopped. If port 5173 is already in use, open the URL above.
  echo For other errors, keep this window and share the error message.
  pause
)
exit /b %MARGINALIA_EXIT%
