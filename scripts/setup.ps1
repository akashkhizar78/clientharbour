# ClientHarbour one-step setup for Windows (PowerShell).
# Run from the clientharbour folder:  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
# Safe to run again: it never overwrites an existing .env file.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

function Say($t)  { Write-Host "`n$t" -ForegroundColor Cyan }
function Fail($t) { Write-Host "`nProblem: $t" -ForegroundColor Red; exit 1 }
function RandomHex($bytes) {
  $b = New-Object byte[] $bytes
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  ($b | ForEach-Object { $_.ToString("x2") }) -join ""
}

Say "1/4  Checking Docker"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail "Docker is not installed. Install Docker Desktop first (docs\INSTALL-GUIDE.md, Part 1)." }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail "Docker is installed but not running. Open Docker Desktop, wait for 'Engine running', then run this again." }
Write-Host "Docker is running."

Say "2/4  Creating your settings file (.env)"
if (Test-Path .env) {
  Write-Host ".env already exists, keeping it."
} else {
  $pg = RandomHex 24; $key = RandomHex 32
  (Get-Content .env.example) `
    -replace '^POSTGRES_PASSWORD=.*', "POSTGRES_PASSWORD=$pg" `
    -replace '^SECRET_KEY=.*', "SECRET_KEY=$key" |
    Set-Content -Encoding ascii .env
  Write-Host "Created .env with a random database password and secret key."
}

Say "3/4  Starting ClientHarbour (the first time takes 3 to 10 minutes)"
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { Fail "Docker could not start the app. See Troubleshooting in docs\INSTALL-GUIDE.md." }
Write-Host -NoNewline "Waiting for the app to be ready"
$ready = $false
for ($i = 0; $i -lt 90; $i++) {
  docker compose exec -T api python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/api/health')" *> $null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  Write-Host -NoNewline "."; Start-Sleep -Seconds 2
}
Write-Host ""
if (-not $ready) { Fail "The app didn't start. Run 'docker compose logs api' and see Troubleshooting in docs\INSTALL-GUIDE.md." }
Write-Host "The app is running."

Say "4/4  Your first account"
Write-Host "  1) Create my administrator account (recommended)"
Write-Host "  2) Load demo data to look around first"
Write-Host "  3) Skip"
$choice = Read-Host "Choose 1, 2 or 3"
switch ($choice) {
  "1" {
    $email = Read-Host "Your email"
    $name = Read-Host "Your full name"
    docker compose exec api python -m app.cli create-admin --email $email --name $name
  }
  "2" { docker compose exec -T api python -m app.cli seed-demo }
  default { Write-Host "Skipped. You can do this later (docs\INSTALL-GUIDE.md, Part 5)." }
}

$origin = (Select-String -Path .env -Pattern '^FRONTEND_ORIGIN=(.*)$').Matches.Groups[1].Value
if (-not $origin) { $origin = "http://localhost" }
Say "Done. Open $origin in your browser."
