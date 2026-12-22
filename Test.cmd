@echo off
setlocal
pushd "%~dp0"
node --test "app/*.test.cjs"
set "rc=%ERRORLEVEL%"
popd
if not "%rc%"=="0" pause
exit /b %rc%
