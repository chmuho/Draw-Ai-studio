@echo off
setlocal
cd /d "%~dp0tools\ComfyUI"
"..\comfy-venv\Scripts\python.exe" main.py --listen 127.0.0.1 --port 8188
pause
