@echo off
setlocal
set "NEXUS_CPU_TEST=1"
set "NEXUS_SIZE=320"
set "OPENBLAS_NUM_THREADS=1"
set "MKL_NUM_THREADS=1"
cd /d "%~dp0ai-backend"
".venv\Scripts\python.exe" -c "import getpass, runpy, tkinter as tk; from tkinter import simpledialog; root=tk.Tk(); root.withdraw(); root.attributes('-topmost',True); getpass.getpass=lambda prompt: simpledialog.askstring('NEXUS AI - Password',prompt,show='*',parent=root) or ''; runpy.run_path('run_walk.py',run_name='__main__')"
pause
