@echo off
rem Starts the Cube Engine every time this Windows user signs in.
set "TARGET=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Cube Engine.bat"
> "%TARGET%" echo @echo off
>> "%TARGET%" echo timeout /t 10 /nobreak ^>nul
>> "%TARGET%" echo call "%~dp0start-engine.bat"
echo The Cube Engine will now start when you sign in.
echo Tip: tick "Open the cube windows automatically" in the Setup tab too.
pause
