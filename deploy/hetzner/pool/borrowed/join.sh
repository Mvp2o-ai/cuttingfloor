#!/bin/sh
# Starts a render node on a registered box (`cuttingfloor pool register` sends this over SSH, as
# root, with TOKEN, ENV_URL and IMAGE set on the lines before it, on stdin, never in an
# argument). Installs nothing but its own files: Docker with compose must already be there.
# The environment comes once from the API node, for the token, from this box's address.
set -eu
: "${TOKEN:?}" "${ENV_URL:?}" "${IMAGE:?}"
command -v docker >/dev/null || { echo "join: no docker on this box" >&2; exit 1; }
# Compose as the box has it: Docker's plugin, else the standalone docker-compose.
if docker compose version >/dev/null 2>&1; then compose() { docker compose "$@"; }
elif command -v docker-compose >/dev/null 2>&1; then compose() { docker-compose "$@"; }
else
  echo "cuttingfloor-pool: no docker compose on this box" >&2
  exit 1
fi
dir=/opt/cuttingfloor-pool
mkdir -p "$dir/release" /var/lib/cuttingfloor-pool
chown 1000:1000 "$dir/release" /var/lib/cuttingfloor-pool
cd "$dir"
(umask 077; curl -fsS --retry 5 --retry-connrefused --retry-delay 3 -X POST \
  -H "authorization: Bearer $TOKEN" -o cuttingfloor.env "$ENV_URL")
test -s cuttingfloor.env
docker pull "$IMAGE"
c=$(docker create "$IMAGE")
docker cp "$c:/app/deploy/hetzner/pool/borrowed/compose.yaml" compose.yaml
docker cp "$c:/app/deploy/hetzner/pool/borrowed/update.sh" update.sh
docker cp "$c:/app/deploy/hetzner/pool/borrowed/cuttingfloor-pool-update.path" /etc/systemd/system/
docker cp "$c:/app/deploy/hetzner/pool/borrowed/cuttingfloor-pool-update.service" /etc/systemd/system/
docker rm "$c" >/dev/null
echo "CUTTINGFLOOR_IMAGE=$IMAGE" > .env
grep -E '^CUTTINGFLOOR_POOL_(CPUS|MEMORY)=' cuttingfloor.env >> .env || true
systemctl daemon-reload
systemctl enable --now cuttingfloor-pool-update.path
compose -p cuttingfloor-pool up -d
echo "join: render node started ($IMAGE)"
