@echo off
cd /d "%~dp0"
if not exist ai-backend\.venv\Scripts\python.exe (echo Run SETUP-WALK.cmd first & pause & exit /b 1)
start "NEXUS Face" /D "%~dp0ai-backend" "%~dp0ai-backend\.venv\Scripts\python.exe" run_walk.py
if exist studio\.venv\Scripts\python.exe (
 start "NEXUS Studio" studio\.venv\Scripts\python.exe -m uvicorn server:app --app-dir studio --host 127.0.0.1 --port 8017
) else (
 start "NEXUS Chat" ai-backend\.venv\Scripts\python.exe -m uvicorn server:app --app-dir studio --host 127.0.0.1 --port 8017
)
call npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort --open
pause
