@echo off
setlocal
cd /d "%~dp0"

echo Stopping server on port 4173...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":4173 .*LISTENING"') do taskkill /F /PID %%p >nul 2>&1

echo Building...
call npm run build || exit /b 1

echo Starting preview on http://127.0.0.1:4173
call npx vite preview --host 127.0.0.1 --port 4173
