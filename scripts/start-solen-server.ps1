$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$node = (Get-Command node -ErrorAction Stop).Source
$listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue
if (-not $listener) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $logDirectory = Join-Path (Get-Location) '.solen'
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    Start-Process -FilePath $node -ArgumentList 'node_modules/next/dist/bin/next dev --hostname 0.0.0.0 --port 3000' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDirectory "startup-$stamp.out.log") -RedirectStandardError (Join-Path $logDirectory "startup-$stamp.err.log") | Out-Null
}
& $node scripts/wait-for-solen.mjs
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Startup stopped. Check .solen/startup-*.log or the existing server on port 3000.'
    exit 1
}
