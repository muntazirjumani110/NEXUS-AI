@echo off
setlocal
cd /d "%~dp0.."
if not exist "ai-backend\.venv\Scripts\python.exe" goto missing
if not exist "node_modules\.bin\vite.cmd" goto missing
if not exist "src\FaceAttendance.jsx" goto missing
if not exist "src\Walk.jsx" goto missing
if not exist "Step184\entries\Walk.jsx" goto missing
if not exist "Step184\entries\FaceAttendance.jsx" goto missing
if not exist "Step184\backup" mkdir "Step184\backup"
for %%F in (FaceAttendance.jsx Walk.jsx) do (
 if not exist "Step184\backup\%%F" (
  copy /b "src\%%F" "Step184\backup\%%F" >nul || goto failed
 )
)
for %%F in (FaceAttendance.jsx Walk.jsx) do (
 copy /y /b "Step184\entries\%%F" "src\%%F" >nul || goto failed
)
set "WALK182_PAD=1"
set "NEXUS_SIZE=320"
set "NEXUS_CPU_TEST=1"
"ai-backend\.venv\Scripts\python.exe" -B Step184\start.py
pause
exit /b
:missing
echo Place Step184 directly inside your existing nexus-ai folder with node_modules and ai-backend.
pause

exit /b 1
:failed
echo Cannot copy source files. Check folder permissions and restore Step184 backup before retrying.
pause
exit /b 1
