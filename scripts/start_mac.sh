#!/usr/bin/env bash
# Start FinAlly. Usage: start_mac.sh [--build] [--no-open]
set -euo pipefail
cd "$(dirname "$0")/.."

URL="http://localhost:8000"
build=false
open_browser=true
for arg in "$@"; do
  case "$arg" in
    --build) build=true ;;
    --no-open) open_browser=false ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

docker info >/dev/null 2>&1 || { echo "Docker is not running." >&2; exit 1; }

if $build || [ -z "$(docker images -q finally)" ]; then
  docker build -t finally .
  build=true
fi

if ! $build && [ -n "$(docker ps -q -f 'name=^finally$')" ]; then
  echo "FinAlly is already running."
else
  docker rm -f finally >/dev/null 2>&1 || true
  env_args=()
  if [ -f .env ]; then
    env_args=(--env-file .env)
  else
    echo "No .env file found: starting with the simulator and without AI chat."
  fi
  docker run -d --name finally \
    -p 127.0.0.1:8000:8000 \
    -v finally-data:/app/db \
    ${env_args[@]+"${env_args[@]}"} \
    -e DB_PATH=/app/db/finally.db \
    finally >/dev/null
fi

ready=false
for _ in $(seq 1 30); do
  if curl -fs "$URL/api/health" >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
$ready || { echo "FinAlly did not become ready. See: docker logs finally" >&2; exit 1; }

echo "FinAlly is running at $URL"
if $open_browser; then
  if command -v open >/dev/null 2>&1; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
  fi
fi
