# Stop the production server started by setup.ps1 (native mode), or the
# Docker Compose stack when it is running.
$PidFile = Join-Path $PSScriptRoot 'prod.pid'
if (Test-Path $PidFile) {
  $procId = Get-Content $PidFile | Select-Object -First 1
  if ($procId) { Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue }
  Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
  Write-Host "Stopped native production server (PID $procId)."
}
$Church = Join-Path (Split-Path -Parent $PSScriptRoot) 'church-admin'
if (Get-Command docker -ErrorAction SilentlyContinue) {
  Push-Location $Church
  try { docker compose down 2>$null | Out-Null } finally { Pop-Location }
  Write-Host 'Stopped Docker Compose production stack (data volume kept).'
}
