<#
  AmeHarness AME-Omega Launcher (ASCII only).
    .\start.ps1                 Launch Electron 33 desktop app (spawns `node omega/runtime/daemon.ts --port 0`)
    .\start.ps1 -Port 7420      Bind AME-Omega daemon to a specific loopback port
    .\start.ps1 -Hub <dir>      Use an alternate HUB directory
    .\start.ps1 -Selftest       Run headless Electron 33 offscreen verification
#>
param(
  [int]$Port = 0,
  [string]$Hub = '',
  [switch]$Selftest,
  [switch]$Wait
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$electron = if ($env:AME_ELECTRON_EXE) { $env:AME_ELECTRON_EXE } elseif ($env:HB_ELECTRON) { $env:HB_ELECTRON } else { 'C:\dev\electron33\electron.exe' }
if (-not (Test-Path $electron)) { throw "Electron not found: $electron (set AME_ELECTRON_EXE)" }

$argv = @('.', '--')
if ($Selftest) { $argv += '--selftest' }
if ($Port -gt 0) { $argv += @('--port', "$Port") }
if ($Hub) { $argv += @('--hub', $Hub) }

$p = Start-Process -FilePath $electron -ArgumentList $argv -WorkingDirectory $root -WindowStyle Normal -PassThru
if ($Wait -or $Selftest) { $p.WaitForExit(); exit $p.ExitCode }
