#!/bin/sh
# Moves a borrowed box's render node to the release the API nodes serve, which its worker wrote
# to release/next once it ran nothing (cuttingfloor-pool-update.path runs this). Only an image of
# cuttingfloor's own repository is run. Every update and refusal goes to the journal.
set -eu
cd "${POOL_DIR:-/opt/cuttingfloor-pool}"
next=$(head -n 1 release/next 2>/dev/null || true)
if ! printf '%s\n' "$next" | grep -Eq '^ghcr\.io/mvp2o-ai/cuttingfloor(:[A-Za-z0-9._-]+|@sha256:[0-9a-f]{64})$'; then
  echo "cuttingfloor-pool: refused release '$next': not an image of ghcr.io/mvp2o-ai/cuttingfloor"
  exit 1
fi
current=$(sed -n 's/^CUTTINGFLOOR_IMAGE=//p' .env)
if [ "$next" = "$current" ]; then
  exit 0
fi
# Compose as the box has it: Docker's plugin, else the standalone docker-compose.
if docker compose version >/dev/null 2>&1; then compose() { docker compose "$@"; }
elif command -v docker-compose >/dev/null 2>&1; then compose() { docker-compose "$@"; }
else
  echo "cuttingfloor-pool: no docker compose on this box" >&2
  exit 1
fi
echo "cuttingfloor-pool: updating $current -> $next"
docker pull "$next"
sed -i "s|^CUTTINGFLOOR_IMAGE=.*|CUTTINGFLOOR_IMAGE=$next|" .env
sed -i "s|^CUTTINGFLOOR_RELEASE=.*|CUTTINGFLOOR_RELEASE=$next|" cuttingfloor.env
compose -p cuttingfloor-pool up -d
echo "cuttingfloor-pool: running $next"
