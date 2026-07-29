@echo off
echo ========================================================
echo       Project SIL - Launching Environment
echo ========================================================

if not exist "venv\Scripts\activate.bat" (
    echo [ERROR] Virtual environment not found! Please run deploy.bat first.
    pause
    exit /b 1
)

call venv\Scripts\activate
set PYTHONPATH=%cd%\BE

echo [+] Virtual Environment Activated.
echo [+] PYTHONPATH set to %PYTHONPATH% to strictly prevent phantom-cache bugs.

echo.
cmd /k "echo You can now safely run your entry scripts (e.g., python BE\main.py or cd BE & python main.py)"
