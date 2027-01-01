@echo off
setlocal
cd /d "%~dp0.."
if not exist "ai-backend\.venv\Scripts\python.exe" goto missing
if not exist "node_modules\.bin\vite.cmd" goto missing
set "WALK182_PAD=1"
set "NEXUS_SIZE=320"
set "NEXUS_CPU_TEST=1"
"ai-backend\.venv\Scripts\python.exe" -B Step183\start.py
pause
exit /b
:missing
echo Place Step183 directly inside your existing nexus-ai folder with node_modules and ai-backend.
pause
