@echo off
title Cube Engine
cd /d "%~dp0"

rem Find Python 3
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (where python >nul 2>nul && set "PY=python")
if not defined PY (
  echo Python 3 was not found.
  echo Install it from python.org and tick "Add python.exe to PATH", then run this again.
  pause
  exit /b 1
)

rem Find Chrome, or Edge if Chrome is missing
set "B=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%B%" set "B=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%B%" set "B=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%B%" set "B=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"

rem Start the engine server in its own minimised window. Close that window to stop the engine.
start "Cube Engine server - close to stop" /min %PY% server.py
timeout /t 2 /nobreak >nul

rem Open the control panel
if exist "%B%" (
  start "" "%B%" --user-data-dir="%LocalAppData%\CubeEngineBrowser" --no-first-run --autoplay-policy=no-user-gesture-required --app=http://localhost:8765/control --window-size=1300,880
) else (
  start "" http://localhost:8765/control
)
