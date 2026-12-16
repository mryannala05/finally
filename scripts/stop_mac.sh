#!/usr/bin/env bash
# Stop FinAlly. The data volume is kept.
set -euo pipefail

docker info >/dev/null 2>&1 || { echo "Docker is not running." >&2; exit 1; }

if [ -n "$(docker ps -aq -f 'name=^finally$')" ]; then
  docker rm -f finally >/dev/null
  echo "FinAlly stopped. Data is kept in the finally-data volume."
else
  echo "FinAlly is not running."
fi
