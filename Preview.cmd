@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto pythonpath
py -3 preview.py %*
goto done
:pythonpath
python preview.py %*
:done
if errorlevel 1 pause
