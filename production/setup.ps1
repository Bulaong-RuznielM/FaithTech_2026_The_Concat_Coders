# One-command production setup (Windows PowerShell).
# Generates production/.env (secret) on first run, then starts production
# mode via Docker Compose when Docker is available, otherwise native Node
# with a persistent DB at church-admin/data/production.db.
# Re-running is safe: an already-healthy server is reported, not duplicated.
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Church = Join-Path $Root 'church-admin'
$EnvFile = Join-Path $PSScriptRoot '.env'
$Port = if ($env:PORT) { $env:PORT } else { '3000' }

function New-Secret {
  if (Get-Command node -ErrorAction SilentlyContinue) {
    return (& node -e "console.log(require('crypto').randomBytes(32).toString('hex'))").Trim()
  }
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

if (-not (Test-Path $EnvFile)) {
  $secret = New-Secret
  @(
    "SESSION_SECRET=$secret",
    'APP_ENV=production',
    'NODE_ENV=production',
    'CHURCH_NAME=Bayanihan Bible Church',
    "PORT=$Port"
  ) | Set-Content $EnvFile
  Write-Host "Created $EnvFile with a generated SESSION_SECRET."
}

# Load production/.env into this session (values only; never printed).
Get-Content $EnvFile | ForEach-Object {
  if ($_ -match '^([^#=]+)=(.*)$') { Set-Item -Path "Env:$($Matches[1].Trim())" -Value $Matches[2].Trim() }
}
if (-not $env:SESSION_SECRET -or $env:SESSION_SECRET.Length -lt 32) {
  $env:SESSION_SECRET = New-Secret
  Write-Host 'Generated a fresh SESSION_SECRET for this session (save it to production/.env to persist).'
}
$env:APP_ENV = 'production'
$env:NODE_ENV = 'production'
if (-not $env:PORT) { $env:PORT = $Port }
$Port = $env:PORT

function Test-ProdUp {
  try {
    $h = Invoke-RestMethod -Uri "http://localhost:$Port/healthz" -TimeoutSec 3
    $r = Invoke-RestMethod -Uri "http://localhost:$Port/readyz" -TimeoutSec 3
    return ($h.ok -and $r.ok)
  } catch { return $false }
}

if (Test-ProdUp) {
  Write-Host "Production is already running at http://localhost:$Port"
  exit 0
}

$useDocker = [bool](Get-Command docker -ErrorAction SilentlyContinue)
if ($useDocker) {
  Write-Host 'Docker detected — starting production via Docker Compose (persistent volume)...'
  Push-Location $Church
  try { docker compose up -d --build } finally { Pop-Location }
} else {
  Write-Host 'Docker not found — starting production natively with Node (persistent SQLite file)...'
  if (-not $env:DB_FILE) { $env:DB_FILE = Join-Path $Church 'data\production.db' }
  Push-Location $Church
  try {
    npm ci --omit=dev
    npm run check:config
    if ($LASTEXITCODE -ne 0) { throw 'check:config failed — fix the problems above and re-run.' }
    $log = Join-Path $PSScriptRoot 'prod.log'
    $err = Join-Path $PSScriptRoot 'prod.err.log'
    $proc = Start-Process -FilePath 'node' -ArgumentList 'server/app.js' -WorkingDirectory $Church -PassThru -NoNewWindow -RedirectStandardOutput $log -RedirectStandardError $err
    $proc.Id | Set-Content (Join-Path $PSScriptRoot 'prod.pid')
    Write-Host "Started production server (PID $($proc.Id)). Logs: $log"
  } finally { Pop-Location }
}

for ($i = 0; $i -lt 30; $i++) {
  if (Test-ProdUp) { break }
  Start-Sleep -Seconds 1
}

if (Test-ProdUp) {
  Write-Host ''
  Write-Host "Production is up: http://localhost:$Port"
  Write-Host 'First step: open http://localhost:'$Port'/signup and create the first admin account.'
  Write-Host 'No SMTP configured by default: verification emails are spooled to church-admin\data\mail-outbox.jsonl — open the newest line for the verify link.'
  Write-Host 'Stop: .\production\stop.ps1   Backup: cd church-admin; npm run backup'
} else {
  Write-Error "Production did not become healthy on port $Port. Check the logs above (production\prod.err.log for native mode)."
}
