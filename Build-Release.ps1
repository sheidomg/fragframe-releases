$ErrorActionPreference = 'Stop'
# Windows x64, .NET Framework 4.8. Build in an empty staging directory.
$project = $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath (Join-Path $project 'app\package.json') | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$runtime = Join-Path $project '.runtime-dev'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$name = "FragFrame-Setup-$version"
$dist = Join-Path $project 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$work = Join-Path $project ('.qa\build-' + $version + '-' + [guid]::NewGuid().ToString('N'))
$out = Join-Path $work 'Studio'
if (!(Test-Path -LiteralPath (Join-Path $runtime 'electron.exe'))) { throw 'Сначала запусти Setup-Dev.ps1' }
if (!(Test-Path -LiteralPath $csc)) { throw 'Missing .NET Framework compiler' }

Write-Host '1/5 Тесты'
$tests = Get-ChildItem -LiteralPath (Join-Path $project 'app') -Filter '*.test.cjs' | ForEach-Object FullName
& node --test @tests
if ($LASTEXITCODE -ne 0) { throw 'Тесты не прошли — сборка остановлена' }

Write-Host '2/5 Electron'
New-Item -ItemType Directory -Path $out -Force | Out-Null
foreach ($item in Get-ChildItem -LiteralPath $runtime -Force) {
    if ($item.Name -in @('resources','tools','installed.txt','electron.exe')) { continue }
    Copy-Item -LiteralPath $item.FullName -Destination $out -Recurse -Force
}
& node (Join-Path $project 'tools\windows-brand.mjs') (Join-Path $runtime 'electron.exe') (Join-Path $out 'FragFrame.exe') (Join-Path $project 'brand\FragFrame.ico') $version
if ($LASTEXITCODE -ne 0) {throw 'Failed to build application icon'}

Write-Host '3/5 Приложение'
$appOut = Join-Path $out 'resources\app'
New-Item -ItemType Directory -Path $appOut -Force | Out-Null
foreach ($item in Get-ChildItem -LiteralPath (Join-Path $project 'app') -Force) {
    if ($item.Name -like '*.test.cjs' -or $item.Name -like '*.test.json' -or $item.Name -like '*.bak') { continue }
    Copy-Item -LiteralPath $item.FullName -Destination $appOut -Recurse -Force
}
# Личные ресурсы (небеса GameBanana/CS.CHRONO и т.п.) не должны попасть в релиз: только каталог с названиями и ссылками
# Приватный ключ подписи лицензий не должен попасть в exe; открытый ключ обязателен
if (Get-ChildItem -LiteralPath $appOut -Recurse -File | Where-Object { $_.Name -like 'sign-private*' -or $_.FullName -match '\\secrets\\' }) { throw 'В сборку попал приватный ключ лицензий' }
if (-not (Test-Path -LiteralPath (Join-Path $appOut 'license-public.b64'))) { throw 'Нет app\license-public.b64 (запусти node server\tools\keygen.cjs)' }
$personal = Get-ChildItem -LiteralPath $appOut -Recurse -File | Where-Object { $_.Extension -in '.vtex_c','.vmat_c','.vtf' -or $_.FullName -match '\\(skyboxes|panoramas|previews)\\' }
if ($personal) { throw ('В app найдены личные ресурсы неба, релиз остановлен: ' + (($personal | Select-Object -First 5 | ForEach-Object Name) -join ', ')) }
if (!(Get-ChildItem -LiteralPath (Join-Path $appOut 'vendor\parser') -Filter '*.node')) { throw 'Нет модуля парсера в app\vendor\parser' }

Write-Host '4/5 HLAE и дополнения'
$tools = Join-Path $out 'tools'
New-Item -ItemType Directory -Path $tools -Force | Out-Null
$hlae = Join-Path $runtime 'tools\hlae'
$dst = Join-Path $tools 'hlae'
# Do not ship per-user sky textures, cached POV installations or local configuration.
foreach ($file in Get-ChildItem -LiteralPath $hlae -Recurse -File) {
    $rel = $file.FullName.Substring($hlae.Length+1)
    if ($rel -match '^(x64pov\\|resources\\AfxHookSource2\\cs2\\|ffmpeg\\ffmpeg.ini$)' -or $rel -match '\.(log|dem|bak|ini)$') { continue }
    $target = Join-Path $dst $rel
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $target
}
# FFmpeg is fetched from the publisher and checked during installation.
# FACEIT is configured separately by each user.
# Скины в демках: DemoTools2 (janglijoshi, MIT)
$dt2 = Join-Path $project 'third_party\demotools2\DemoTools2.dll'
if (Test-Path -LiteralPath $dt2) {
    if ((Get-FileHash -LiteralPath $dt2 -Algorithm SHA256).Hash.ToLower() -ne 'c7b95adfade232f57e6b9f817a2711c791f965edf8a5c7131c05db90dca8919e') { throw 'DemoTools2: контрольная сумма не совпала' }
    Copy-Item -LiteralPath (Join-Path $project 'third_party\demotools2') -Destination (Join-Path $out 'resources\demotools2') -Recurse -Force
    Write-Host '   Скины: DemoTools2 2.3 встроен'
} else { Write-Host '   Скины: third_party\demotools2 нет' }
# ReShade 6.8.0 (BSD-3) + ReShade_advancedfx 1.4.1 (MIT): погода, туман, DOF через собственный шейдер FragFrame.fx
$rsd = Join-Path $project 'third_party\reshade'
if (Test-Path -LiteralPath (Join-Path $rsd 'ReShade64.dll')) {
    if ((Get-FileHash -LiteralPath (Join-Path $rsd 'ReShade64.dll') -Algorithm SHA256).Hash.ToLower() -ne '0cee63f9c9f13f3ac909c5b4903f4dbb4b719a7ab3b4f13b0deaf83c814b94f7') { throw 'ReShade: контрольная сумма не совпала' }
    if ((Get-FileHash -LiteralPath (Join-Path $rsd 'ReShade_advancedfx.addon') -Algorithm SHA256).Hash.ToLower() -ne '3b2e7c9f751551de75afb94a69bb5ee972380afc797fb196e9cd281113b70e74') { throw 'ReShade_advancedfx: контрольная сумма не совпала' }
    Copy-Item -LiteralPath $rsd -Destination (Join-Path $out 'resources\reshade') -Recurse -Force
    Write-Host '   ReShade 6.8.0 + ReShade_advancedfx 1.4.1 встроены'
} else { Write-Host '   ReShade: third_party\reshade нет' }
# Сжатие неба BC6H: texconv (Microsoft DirectXTex, MIT)
$dxt = Join-Path $project 'third_party\directxtex\texconv.exe'
if (Test-Path -LiteralPath $dxt) {
    if ((Get-FileHash -LiteralPath $dxt -Algorithm SHA256).Hash.ToLower() -ne 'dcfdec10244e02cf5037fba089c55fb7e1326b1c8181742d77d15fa5cb5eef06') { throw 'texconv: контрольная сумма не совпала' }
    Copy-Item -LiteralPath (Join-Path $project 'third_party\directxtex') -Destination (Join-Path $out 'resources\directxtex') -Recurse -Force
    Write-Host '   Небо: сжатие BC6H (texconv) встроено'
} else { Write-Host '   Небо: texconv нет — небо будет без сжатия' }
# Старые демки: cs2-demo-upgrade (ChetdeJong, GPL-3.0) + лицензия + исходники
$upg = Join-Path $project 'third_party\cs2-demo-upgrade'
if ((Get-FileHash -LiteralPath (Join-Path $upg 'cs2-demo-upgrade.exe') -Algorithm SHA256).Hash.ToLower() -ne '23ecb3f5e79c53d73e0403e261f6aa145811e99bcab1e17a6e6594f0ad7ac33d') { throw 'cs2-demo-upgrade: контрольная сумма не совпала' }
Copy-Item -LiteralPath $upg -Destination (Join-Path $out 'resources\cs2-demo-upgrade') -Recurse -Force
# HUD как у игрока: AfxHookSource2 с mirv_pov (WangChuDi/advancedfx, AGPL-3.0-only) + лицензии + исходники
$pov = Join-Path $project 'third_party\mirv-pov'
$povDll = Join-Path $pov 'AfxHookSource2.dll'
if (Test-Path -LiteralPath $povDll) {
    if ((Get-FileHash -LiteralPath $povDll -Algorithm SHA256).Hash.ToLower() -ne 'def6372b9a28af2d3fef58ecbfcfb14a9078436c0de1c591b13a05ea4d5ec3cc') { throw 'mirv-pov: контрольная сумма DLL не совпала' }
    Copy-Item -LiteralPath $pov -Destination (Join-Path $out 'resources\mirv-pov') -Recurse -Force
    Write-Host '   POV HUD: mirv_pov встроен (исходники и лицензии в resources\mirv-pov)'
} else { Write-Host '   POV HUD: third_party\mirv-pov нет — HUD как у игрока будет недоступен' }
Copy-Item -LiteralPath (Join-Path $project 'README_FRIENDS.txt') -Destination (Join-Path $out 'ПРОЧТИ.txt')

Write-Host '5/5 Один exe'
$exe = Join-Path $dist "$name.exe"
$forbidden = Get-ChildItem -LiteralPath $out -File -Recurse | Where-Object {
    $_.Name -match 'faceit-app-key|sign-private|\.vmat_c$|\.vtex_c$|\.dem$|\.vpk$|^queue-v|^DemoTools2\.cfg$|^settings\.json$' -or $_.FullName -match '\\secrets\\'
}
if ($forbidden) {throw "Unexpected private content in the release: $($forbidden[0].Name)"}
foreach ($rel in @('tools\hlae\HLAE.exe','tools\hlae\x64\AfxHookSource2.dll','resources\demotools2\DemoTools2.dll','resources\reshade\ReShade64.dll','resources\mirv-pov\AfxHookSource2.dll','resources\cs2-demo-upgrade\cs2-demo-upgrade.exe')) {
    if (!(Test-Path -LiteralPath (Join-Path $out $rel))) {throw "Missing $rel"}
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$ico = Join-Path $out 'FragFrame.ico'
Copy-Item -LiteralPath (Join-Path $project 'brand\FragFrame.ico') -Destination $ico
$archive = Join-Path $work 'Studio.zip'
[IO.Compression.ZipFile]::CreateFromDirectory($out,$archive,[IO.Compression.CompressionLevel]::Optimal,$false)
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
$meta = Join-Path $work 'Build.cs'
Set-Content -LiteralPath $meta -Encoding ascii -Value "static class Build { public const string Version = ""$version"", Hash = ""$hash""; }"
$built = Join-Path $work "$name.exe"
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /r:System.IO.Compression.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:Microsoft.CSharp.dll "/win32icon:$ico" "/resource:$archive,Studio.zip" "/out:$built" $meta (Join-Path $project 'installer\Setup.cs')
if ($LASTEXITCODE -ne 0) {throw 'Setup compilation failed'}
Copy-Item -LiteralPath $built -Destination $exe -Force
$exeHash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLowerInvariant()
Set-Content -LiteralPath "$exe.sha256" -Encoding ascii -Value "$exeHash  $name.exe"
Write-Host "Готово: $exe ($([math]::Round((Get-Item -LiteralPath $exe).Length/1MB)) МБ)"
$latest=Join-Path $dist 'latest.json'
if(Test-Path -LiteralPath $latest){
    $previous=(Get-Content -LiteralPath $latest -Raw | ConvertFrom-Json).version
    if($previous -match '^\d+\.\d+\.\d+$' -and $previous -ne $version) {
        Copy-Item -LiteralPath $latest -Destination (Join-Path $dist "latest-$previous.json")
    }
}
# Подписанный манифест обновления (latest.json) — если в app\update.json задан адрес GitHub Releases
$updCfg = Join-Path $project 'app\update.json'
if ((Test-Path -LiteralPath $updCfg) -and (Test-Path -LiteralPath (Join-Path $project 'server\secrets\sign-private.b64'))) {
    $u = Get-Content -LiteralPath $updCfg -Raw | ConvertFrom-Json
    if ($u.assets) {
        $assetUrl = ($u.assets -replace '\{version\}', $version) + "$name.exe"
        & node (Join-Path $project 'server\tools\release.cjs') $exe $assetUrl 'Временные файлы удаляются сразу после каждого клипа: 30 клипов больше не занимают около 100 ГБ, а остатки прошлых остановленных записей убираются сами. Готовые клипы сохраняются при остановке. Во время сборки видно, что происходит. Старые видеокарты NVIDIA реже переходят на медленное сжатие процессором. Если CS2 открыта, запись подождёт её закрытия. English: Temporary files are removed right after each clip: 30 clips no longer take about 100 GB, and leftovers of earlier stopped recordings are cleaned up. Finished clips are kept when you stop. The assembly stage now shows progress. Older NVIDIA cards fall back to slow CPU encoding less often. If CS2 is open, recording waits until you close it.'
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось подписать манифест обновления' }
        Write-Host "   Обновление: загрузи $name.exe и latest.json в релиз v$version"
    }
}
