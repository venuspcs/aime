@echo off
rem AIME 3.1.0 for Windows: install for this user (no administrator needed).
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
if errorlevel 1 (echo. & echo AIME was not installed. & pause & exit /b 1)
echo.
echo Done. Open AIME from the AIME icon on your Desktop.
pause
