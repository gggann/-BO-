@echo off
chcp 65001 >nul
set PYTHONIOENCODING=utf-8

echo ========================================
echo   자동화 시작 대기 중
echo   (아무 키나 누르면 즉시 시작)
echo ========================================
echo.

for /L %%i in (30,-1,1) do (
    echo   %%i 초 후 시작...
    ping -n 2 127.0.0.1 >nul
    cls
    echo ========================================
    echo   자동화 시작 대기 중
    echo   (아무 키나 누르면 즉시 시작)
    echo ========================================
    echo.
)

python "%~dp0auto_run.py"
