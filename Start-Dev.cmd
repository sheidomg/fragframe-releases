@echo off
setlocal
powershell.exe -NoProfile -File "%~dp0Start-Dev.ps1"
if errorlevel 1 pause
