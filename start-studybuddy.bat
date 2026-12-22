@echo off
setlocal
cd /d "%~dp0"

title StudyBuddy - Japanese PDF Study Tracker

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH.
    echo Please install Node.js from https://nodejs.org/ and try again.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing dependencies...
    call npm install
    if errorlevel 1 (
        echo [ERROR] Failed to install dependencies.
        pause
        exit /b 1
    )
)

netstat -ano | findstr /r /c:":5173 .*LISTENING" >nul
if not errorlevel 1 (
    echo StudyBuddy can't start: something is already using its address, http://localhost:5173
    echo.
    echo If StudyBuddy is open in another window, just use that address in your browser.
    echo Otherwise close the other program ^(often another project's server^) and start again.
    echo.
    echo Your library is safe. It only shows at that address.
    pause
    exit /b 1
)

echo Starting StudyBuddy...
echo Your browser will open automatically. Press Ctrl+C to stop the server.
echo.
call npm run dev -- --open

if errorlevel 1 (
    echo.
    echo [ERROR] StudyBuddy exited with an error.
    pause
)
