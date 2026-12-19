# AIME 3.1.0 for Windows: install for this user (no administrator needed).
# Installs to %LOCALAPPDATA%\AIME and adds AIME shortcuts to the Desktop and the Start menu.
# Settings and data stay in %APPDATA%\AIME; the runtime folder and the AIME window profile stay in %LOCALAPPDATA%\AIME.
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$dest = Join-Path $env:LOCALAPPDATA 'AIME'
foreach ($f in @('AIME.exe', 'AIME.ico', 'app\node\node.exe', 'app\src\server.mjs', 'app\windows\aime-launcher.mjs')) {
  if (-not (Test-Path -LiteralPath (Join-Path $src $f))) { throw "This AIME package is incomplete (missing $f). Download it again." }
}
# Stop a running AIME first.
$oldNode = Join-Path $dest 'app\node\node.exe'; $oldLauncher = Join-Path $dest 'app\windows\aime-launcher.mjs'
if ((Test-Path -LiteralPath $oldNode) -and (Test-Path -LiteralPath $oldLauncher)) { & $oldNode $oldLauncher --stop | Out-Null }
New-Item -ItemType Directory -Force -Path $dest | Out-Null
$appDest = Join-Path $dest 'app'
if (Test-Path -LiteralPath $appDest) { Remove-Item -LiteralPath $appDest -Recurse -Force }
Copy-Item -LiteralPath (Join-Path $src 'app') -Destination $appDest -Recurse -Force
foreach ($f in @('AIME.exe', 'AIME.ico', 'uninstall.ps1', 'README-WINDOWS.txt')) { Copy-Item -LiteralPath (Join-Path $src $f) -Destination $dest -Force }
# Files from a downloaded zip carry the internet mark; clear it on the installed copy only.
Get-ChildItem -LiteralPath $dest -Recurse -File | Where-Object { $_.FullName -notlike "$dest\runtime\*" -and $_.FullName -notlike "$dest\EdgeProfile\*" } | Unblock-File
$ws = New-Object -ComObject WScript.Shell
$links = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'AIME.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'AIME.lnk'))
foreach ($l in $links) {
  $s = $ws.CreateShortcut($l)
  $s.TargetPath = Join-Path $dest 'AIME.exe'
  $s.WorkingDirectory = $dest
  $s.IconLocation = (Join-Path $dest 'AIME.ico') + ',0'
  $s.Description = 'AIME, the offline AI super-agent'
  $s.Save()
}
Write-Output "AIME 3.2.1 installed in $dest"
Write-Output ("Shortcuts: " + ($links -join ', '))
