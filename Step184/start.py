"""Run the supervised Walk extension in this Python process only."""
import os, sys, runpy, getpass
from pathlib import Path
here=Path(__file__).resolve().parent
backend=here.parent/'ai-backend'
os.chdir(backend)
sys.path.insert(0,str(backend))
sys.path.insert(0,str(here))
import walk182, walk_api182
sys.modules['walk_api']=walk_api182
if __name__=='__main__':
    import tkinter as tk
    from tkinter import simpledialog
    root=tk.Tk()
    root.withdraw()
    root.attributes('-topmost',True)
    getpass.getpass=lambda prompt: simpledialog.askstring('NEXUS 18.4',prompt,show='*',parent=root) or ''
    import secrets, subprocess, uvicorn
    import run_walk
    run_walk.configure()
    import cloud_demo_sync
    cloud_demo_sync.configure()
    root.destroy()
    key=secrets.token_urlsafe(32)
    os.environ['NEXUS_FACE_ADMIN_KEY']=key
    import api
    env=os.environ.copy()
    for k in list(env):
        if k.startswith('NEXUS_'): del env[k]
    env['LOCAL_FACE_SESSION']=key
    proc=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--config','Step184/vite.config.js','--host','127.0.0.1','--port','5173','--strictPort'],cwd=here.parent,env=env)
    try:
        uvicorn.run(api.app,host='127.0.0.1',port=8000,access_log=False)
    finally:
        cloud_demo_sync.shutdown()
        if proc.poll() is None: proc.terminate()
