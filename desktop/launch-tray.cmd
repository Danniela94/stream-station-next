@echo off
setlocal
set "WSCRIPT=%SystemRoot%\System32\wscript.exe"
if not exist "%WSCRIPT%" exit /b 1
start "" "%WSCRIPT%" "%~dp0launch-tray.vbs"
endlocal
