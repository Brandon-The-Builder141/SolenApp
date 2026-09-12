$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot ".env.local"

if (-not (Test-Path -LiteralPath $envPath)) {
  New-Item -Path $envPath -ItemType File | Out-Null
}

$secure = Read-Host "Paste rotated OpenAI API key" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)

try {
  $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
} finally {
  if ($ptr -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  }
}

if ([string]::IsNullOrWhiteSpace($key)) {
  throw "No key entered."
}

if ($key -notmatch "^sk-") {
  throw "That does not look like an OpenAI API key."
}

$lines = if (Test-Path -LiteralPath $envPath) {
  Get-Content -LiteralPath $envPath
} else {
  @()
}

$updated = $false
$next = foreach ($line in $lines) {
  if ($line -match "^OPENAI_API_KEY=") {
    $updated = $true
    "OPENAI_API_KEY=$key"
  } else {
    $line
  }
}

if (-not $updated) {
  $next += "OPENAI_API_KEY=$key"
}

$next | Set-Content -LiteralPath $envPath -Encoding utf8
Write-Host "OpenAI key saved to .env.local. Restart the dev server before testing."
