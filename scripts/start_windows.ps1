# Start FinAlly. Usage: start_windows.ps1 [-Build] [-NoOpen]
param(
    [switch]$Build,
    [switch]$NoOpen
)

Set-Location (Split-Path $PSScriptRoot -Parent)
$url = "http://localhost:8000"

docker info | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker is not running."; exit 1 }

if ($Build -or -not (docker images -q finally)) {
    docker build -t finally .
    if ($LASTEXITCODE -ne 0) { Write-Host "Build failed."; exit 1 }
    $Build = $true
}

if (-not $Build -and (docker ps -q -f "name=^finally$")) {
    Write-Host "FinAlly is already running."
} else {
    if (docker ps -aq -f "name=^finally$") { docker rm -f finally | Out-Null }
    $envArgs = @()
    if (Test-Path .env) {
        $envArgs = @("--env-file", ".env")
    } else {
        Write-Host "No .env file found: starting with the simulator and without AI chat."
    }
    docker run -d --name finally `
        -p 127.0.0.1:8000:8000 `
        -v finally-data:/app/db `
        @envArgs `
        -e DB_PATH=/app/db/finally.db `
        finally | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "Could not start the container."; exit 1 }
}

$ready = $false
foreach ($i in 1..30) {
    try {
        Invoke-WebRequest "http://127.0.0.1:8000/api/health" -UseBasicParsing -TimeoutSec 5 | Out-Null
        $ready = $true
        break
    } catch {
        Start-Sleep -Seconds 1
    }
}
if (-not $ready) { Write-Host "FinAlly did not become ready. See: docker logs finally"; exit 1 }

Write-Host "FinAlly is running at $url"
if (-not $NoOpen) { Start-Process $url }
