@echo off
setlocal
cd /d "%~dp0"
start "ComfyUI Server" "%~dp0start-comfy.bat"
timeout /t 10 /nobreak >nul
start "Draw AI Studio" "%~dp0start-app.bat"
echo Draw AI Studio: http://localhost:3000
echo ComfyUI: http://127.0.0.1:8188
pause
