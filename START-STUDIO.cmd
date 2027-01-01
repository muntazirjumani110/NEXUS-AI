@echo off
cd /d "%~dp0"
if not exist studio\.venv\Scripts\python.exe (echo Run SETUP-STUDIO.cmd first & pause & exit /b 1)
start "NEXUS Studio" studio\.venv\Scripts\python.exe -m uvicorn server:app --app-dir studio --host 127.0.0.1 --port 8017
call npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
pause
