$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $repoRoot ".env.local"

if (-not (Test-Path -LiteralPath $envPath)) {
  New-Item -Path $envPath -ItemType File | Out-Null
}

$secure = Read-Host "Paste OpenRouter API key" -AsSecureString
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

$lines = if (Test-Path -LiteralPath $envPath) {
  Get-Content -LiteralPath $envPath
} else {
  @()
}

$hasApiKey = $false
$hasModel = $false
$hasBaseUrl = $false

$next = foreach ($line in $lines) {
  if ($line -match "^OPENROUTER_API_KEY=") {
    $hasApiKey = $true
    "OPENROUTER_API_KEY=$key"
  } elseif ($line -match "^OPENROUTER_MODEL=") {
    $hasModel = $true
    "OPENROUTER_MODEL=openrouter/free"
  } elseif ($line -match "^OPENROUTER_BASE_URL=") {
    $hasBaseUrl = $true
    "OPENROUTER_BASE_URL=https://openrouter.ai/api/v1"
  } else {
    $line
  }
}

if (-not $hasApiKey) {
  $next += "OPENROUTER_API_KEY=$key"
}

if (-not $hasModel) {
  $next += "OPENROUTER_MODEL=openrouter/free"
}

if (-not $hasBaseUrl) {
  $next += "OPENROUTER_BASE_URL=https://openrouter.ai/api/v1"
}

$next | Set-Content -LiteralPath $envPath -Encoding utf8
Write-Host "OpenRouter key saved to .env.local. Restart the dev server before testing."
