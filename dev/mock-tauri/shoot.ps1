<#
.SYNOPSIS
  Browser-only screenshot harness: starts vite with MOCK_TAURI=1 (Tauri APIs mocked by
  dev/mock-tauri/*), waits for it, takes headless Edge/Chrome screenshots, stops vite.
  Everything happens inside this one script run.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File dev\mock-tauri\shoot.ps1
  powershell -ExecutionPolicy Bypass -File dev\mock-tauri\shoot.ps1 -Themes dark -OutDir C:\tmp\shots
  powershell -ExecutionPolicy Bypass -File dev\mock-tauri\shoot.ps1 -Queries "view=logs","view=settings"

  Output files: <OutDir>\<Prefix>-<theme>[-<sanitized query>].png
  URL shot:     http://127.0.0.1:<Port>/?theme=<theme>[&<query>]
#>
param(
  [string]$OutDir = (Join-Path $env:TEMP "bdh-shots"),
  [string[]]$Themes = @("light", "dark"),
  # Extra query strings (without leading ? or &). One screenshot per theme x query. "" = plain.
  [string[]]$Queries = @(""),
  [string]$Prefix = "mock",
  # NOTE: 1420 (the Tauri dev port) currently falls inside a Windows/Hyper-V excluded
  # port range on this machine (1340-1439, see `netsh interface ipv4 show
  # excludedportrange protocol=tcp`) and fails with EACCES, so default to 5173.
  [int]$Port = 5173,
  [string]$BindHost = "127.0.0.1",
  [int]$Width = 1280,
  [int]$Height = 820,
  # Virtual time given to the page before capture (ms) so React/animations settle.
  [int]$SettleMs = 4000,
  [int]$StartupTimeoutSec = 60,
  # Project root to serve (defaults to this repo). Must contain vite.config.ts + node_modules.
  [string]$Root = ""
)

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
if ($Root) { $repo = (Resolve-Path $Root).Path }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = [System.IO.Path]::GetFullPath($OutDir)

# --- locate browser ---------------------------------------------------------
$candidates = @(
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
$browser = $candidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) { throw "No Edge/Chrome found under Program Files." }
Write-Host "[shoot] browser: $browser"

# --- start vite ---------------------------------------------------------------
$viteJs = Join-Path $repo "node_modules\vite\bin\vite.js"
if (-not (Test-Path $viteJs)) { throw "vite not installed ($viteJs). Run pnpm install." }
$logOut = Join-Path $env:TEMP "mock-tauri-vite.out.log"
$logErr = Join-Path $env:TEMP "mock-tauri-vite.err.log"

$env:MOCK_TAURI = "1"
$vite = Start-Process -FilePath "node" -ArgumentList @("`"$viteJs`"", "--host", $BindHost, "--port", "$Port", "--strictPort") `
  -WorkingDirectory $repo -PassThru -WindowStyle Hidden `
  -RedirectStandardOutput $logOut -RedirectStandardError $logErr
$baseUrl = "http://${BindHost}:$Port/"
Write-Host "[shoot] vite pid $($vite.Id), waiting for $baseUrl ..."
$profileDir = Join-Path $env:TEMP "mock-tauri-browser-profile"
$results = @()
try {
  $deadline = (Get-Date).AddSeconds($StartupTimeoutSec)
  $up = $false
  while ((Get-Date) -lt $deadline) {
    if ($vite.HasExited) { break }
    try {
      $r = Invoke-WebRequest -Uri $baseUrl -UseBasicParsing -TimeoutSec 3
      if ($r.StatusCode -eq 200) { $up = $true; break }
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $up) {
    Write-Host "---- vite stdout ----"; Get-Content $logOut -ErrorAction SilentlyContinue
    Write-Host "---- vite stderr ----"; Get-Content $logErr -ErrorAction SilentlyContinue
    throw "vite did not respond on $baseUrl within $StartupTimeoutSec s"
  }
  # Warm up: let vite pre-bundle deps / transform modules before the first capture.
  try { Invoke-WebRequest -Uri ($baseUrl + "src/main.tsx") -UseBasicParsing -TimeoutSec 60 | Out-Null } catch {}

  foreach ($theme in $Themes) {
    foreach ($q in $Queries) {
      $query = "theme=$theme"
      $suffix = ""
      if ($q) {
        $query += "&" + $q.TrimStart("?", "&")
        $suffix = "-" + (($q -replace "[^A-Za-z0-9]+", "-").Trim("-"))
      }
      $url = "$baseUrl`?$query"
      $png = Join-Path $OutDir "$Prefix-$theme$suffix.png"
      if (Test-Path $png) { Remove-Item $png -Force }
      $bargs = @(
        "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
        "--no-default-browser-check", "--disable-extensions",
        "--user-data-dir=`"$profileDir`"",
        "--window-size=$Width,$Height",
        "--virtual-time-budget=$SettleMs",
        "--screenshot=`"$png`"",
        "`"$url`""
      )
      $p = Start-Process -FilePath $browser -ArgumentList $bargs -PassThru -WindowStyle Hidden
      if (-not $p.WaitForExit(60000)) { try { $p.Kill() } catch {} }
      if (Test-Path $png) {
        Write-Host "[shoot] OK  $url -> $png"
        $results += $png
      } else {
        Write-Host "[shoot] FAIL $url (no screenshot written)"
      }
    }
  }
}
finally {
  if ($vite -and -not $vite.HasExited) {
    # node may have spawned children (esbuild); kill the tree.
    & taskkill.exe /PID $vite.Id /T /F 2>$null | Out-Null
  }
  Write-Host "[shoot] vite stopped"
}

if ($results.Count -eq 0) { exit 1 }
$results
