@echo off
cd /d "%~dp0ai-backend"
".venv\Scripts\python.exe" -c "import getpass, runpy, tkinter as tk; from tkinter import simpledialog; root=tk.Tk(); root.withdraw(); root.attributes('-topmost',True); getpass.getpass=lambda prompt: simpledialog.askstring('NEXUS AI - Password',prompt,show='*',parent=root) or ''; runpy.run_path('run_walk.py',run_name='__main__')"
pause
