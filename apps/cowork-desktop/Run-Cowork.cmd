@echo off
python -c "import fastapi, uvicorn, PIL, google.auth, requests" >nul 2>&1
if errorlevel 1 (
  echo Python 3.12+ and the host dependencies are required.
  echo Run: python -m pip install -r "%~dp0host\requirements.txt"
  pause
  exit /b 1
)
start "" "%~dp0cowork-desktop.exe" --python python %*
