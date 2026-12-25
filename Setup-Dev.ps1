# Готовит папку к запуску из исходников: берёт Electron, HLAE, FFmpeg и библиотеки из установленной FragFrame.
$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$root = Join-Path $env:LOCALAPPDATA 'FragFrame'
$installed = Get-ChildItem -LiteralPath $root -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match '^\d+\.\d+\.\d+-' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'FragFrame.exe')) } |
    Sort-Object { [version]($_.Name -replace '-.*$') }, LastWriteTime | Select-Object -Last 1
if (!$installed) { throw 'Сначала установи FragFrame: https://github.com/sheidomg/fragframe-releases/releases/latest' }
$from = $installed.FullName
Write-Host "Компоненты: $from"

$vendor = Join-Path $project 'app\vendor'
if (!(Test-Path -LiteralPath $vendor)) { Copy-Item -LiteralPath (Join-Path $from 'resources\app\vendor') -Destination $vendor -Recurse }
foreach ($file in @('mirv-pov\AfxHookSource2.dll','reshade\ReShade64.dll','reshade\ReShade_advancedfx.addon','demotools2\DemoTools2.dll','directxtex\texconv.exe','cs2-demo-upgrade\cs2-demo-upgrade.exe')) {
    Copy-Item -LiteralPath (Join-Path $from "resources\$file") -Destination (Join-Path $project "third_party\$file") -Force
}

# Electron запускает resources\app, если такая папка есть, поэтому в копию она не попадает.
$dev = Join-Path $project '.runtime-dev'
if (!(Test-Path -LiteralPath (Join-Path $dev 'electron.exe'))) {
    New-Item -ItemType Directory -Force -Path $dev | Out-Null
    foreach ($item in Get-ChildItem -LiteralPath $from -Force) {
        if ($item.Name -in @('resources','FragFrame.exe')) { continue }
        Copy-Item -LiteralPath $item.FullName -Destination $dev -Recurse -Force
    }
    Copy-Item -LiteralPath (Join-Path $from 'FragFrame.exe') -Destination (Join-Path $dev 'electron.exe')
}
Write-Host 'Готово. Запуск: Start-Dev.cmd, тесты: Test.cmd'
