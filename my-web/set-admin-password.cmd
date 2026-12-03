@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PATH=%ProgramFiles%\nodejs;%PATH%"
call npm.cmd run admin:password
set "result=%errorlevel%"
pause
exit /b %result%

