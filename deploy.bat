@echo off
echo ========================================================
echo       Project SIL - Automated Deployment Script
echo ========================================================

echo [1] Checking for Python installation...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not installed or not added to PATH. 
    echo Please install Python 3.10 or higher.
    pause
    exit /b 1
)

echo [2] Creating isolated Virtual Environment (venv)...
if not exist "venv" (
    python -m venv venv
    echo [+] venv created successfully.
) else (
    echo [+] venv already exists.
)

echo [3] Activating venv and installing dependencies...
call venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt

echo.
echo ========================================================
echo Deployment Complete! 
echo Your environment is completely isolated and ready.
echo Double-click 'run.bat' to start the application.
echo ========================================================
pause
