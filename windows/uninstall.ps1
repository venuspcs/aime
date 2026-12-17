# AIME 3.1.0 for Windows: uninstall for this user. Your settings, memories and projects are kept
# (%APPDATA%\AIME and %USERPROFILE%\AIME-Projects) unless you pass -RemoveData.
param([switch]$RemoveData)
$ErrorActionPreference = 'Stop'
$dest = Join-Path $env:LOCALAPPDATA 'AIME'
$node = Join-Path $dest 'app\node\node.exe'; $launcher = Join-Path $dest 'app\windows\aime-launcher.mjs'
if ((Test-Path -LiteralPath $node) -and (Test-Path -LiteralPath $launcher)) { & $node $launcher --stop | Out-Null }
foreach ($l in @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'AIME.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'AIME.lnk'))) { if (Test-Path -LiteralPath $l) { Remove-Item -LiteralPath $l -Force } }
foreach ($f in @('app', 'AIME.exe', 'AIME.ico', 'README-WINDOWS.txt', 'runtime', 'EdgeProfile')) { $p = Join-Path $dest $f; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force } }
if ($RemoveData) { $d = Join-Path $env:APPDATA 'AIME'; if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
Write-Output 'AIME removed.'
Remove-Item -LiteralPath (Join-Path $dest 'uninstall.ps1') -Force -ErrorAction SilentlyContinue
