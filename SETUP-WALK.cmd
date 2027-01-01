@echo off
cd /d "%~dp0"
call npm.cmd ci || goto fail
py -3.11 -m venv ai-backend\.venv || goto fail
ai-backend\.venv\Scripts\python.exe -m pip install -r ai-backend\requirements-walk.txt || goto fail
echo Packages installed. Read WALKTHROUGH.md for manual weight installation. Ollama is optional.
pause
exit /b 0
:fail
echo Setup incomplete. Check Python 3.11, Node.js and your connection.
pause
exit /b 1
