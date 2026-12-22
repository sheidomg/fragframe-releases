# Запуск из исходников с отдельным профилем %LOCALAPPDATA%\FragFrameStudio\profile-dev
$ErrorActionPreference = 'Stop'
$electron = Join-Path $PSScriptRoot '.runtime-dev\electron.exe'
if (!(Test-Path -LiteralPath $electron)) { & (Join-Path $PSScriptRoot 'Setup-Dev.ps1') }
$env:FRAGFRAME_DEV = '1'
$p = Start-Process -FilePath $electron -WorkingDirectory (Split-Path $electron) -ArgumentList ('"{0}"' -f (Join-Path $PSScriptRoot 'app')) -PassThru -Wait
exit $p.ExitCode
