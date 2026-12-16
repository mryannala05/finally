# Stop FinAlly. The data volume is kept.
docker info | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker is not running."; exit 1 }

if (docker ps -aq -f "name=^finally$") {
    docker rm -f finally | Out-Null
    Write-Host "FinAlly stopped. Data is kept in the finally-data volume."
} else {
    Write-Host "FinAlly is not running."
}
