@echo off
cd /d "%~dp0"
where ollama >nul 2>&1 || (echo Install and open Ollama first. See AI-STUDIO.txt & pause & exit /b 1)
call npm.cmd ci || goto fail
py -3.11 -m venv studio\.venv || goto fail
studio\.venv\Scripts\python.exe -m pip install -r studio\requirements.txt || goto fail
ollama pull qwen2.5:3b || goto fail
echo Setup complete. Run START-STUDIO.cmd
pause
exit /b 0
:fail
echo Setup stopped. Check the error above.
pause
exit /b 1
