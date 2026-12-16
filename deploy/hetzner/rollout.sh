#!/usr/bin/env bash
# Puts an image into service on this server with no request refused (the Deploy workflow runs it
# in /opt/cuttingfloor):  ./rollout.sh ghcr.io/mvp2o-ai/cuttingfloor:<sha>
#
# The node takes over a minute to start, so it is never replaced while it serves:
#   1. cuttingfloor-next starts on the new image, beside the running node.
#   2. Caddy sends new requests to it (caddy/upstream, a graceful reload).
#   3. The old node finishes its running jobs, up to IDLE_SECONDS, then is replaced, with the
#      sandbox launcher.
#   4. Caddy sends requests back to it, and cuttingfloor-next goes once its own jobs end.
# A copy that does not start leaves traffic where it was, and the script fails.
set -euo pipefail
cd "$(dirname "$0")"

image=${1:?usage: rollout.sh <image>}
IDLE_SECONDS=${IDLE_SECONDS:-900}
export CUTTINGFLOOR_NEXT_NODE="$(hostname)-next"

# Prints the container's /healthz/drain answer, or fails while it does not answer.
probe() {
  docker exec "$1" node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/healthz/drain').then(r=>r.ok?r.text():process.exit(1)).then(t=>console.log(t),()=>process.exit(1))" 2>/dev/null
}

ready() {
  local i
  for i in $(seq 1 150); do
    probe "$1" >/dev/null && { echo "$1 answers"; return 0; }
    sleep 2
  done
  echo "$1 did not answer in 5 minutes" >&2
  return 1
}

# Waits while the container runs jobs, up to IDLE_SECONDS; past that they end interrupted.
idle() {
  local left=$IDLE_SECONDS jobs
  while [ "$left" -gt 0 ]; do
    jobs=$(probe "$1" | sed -n 's/.*"jobs_running":\([0-9]*\).*/\1/p')
    [ "${jobs:-0}" = 0 ] && return 0
    echo "$1 runs $jobs job(s)"
    sleep 10
    left=$((left - 10))
  done
  echo "$1 still runs jobs after ${IDLE_SECONDS}s; they end interrupted" >&2
}

route() {
  echo "to $1:8787" > caddy/upstream
  docker exec caddy caddy reload --config /etc/caddy/Caddyfile
  echo "traffic → $1"
}

mkdir -p caddy
[ -f caddy/upstream ] || echo 'to cuttingfloor:8787' > caddy/upstream
# The Caddyfile may be new with this deploy.
docker exec caddy caddy reload --config /etc/caddy/Caddyfile

# .env pins the image for compose, so a reboot or a later `compose up` keeps this one.
prev=$(sed -n 's/^CUTTINGFLOOR_IMAGE=//p' .env 2>/dev/null || true)
echo "CUTTINGFLOOR_IMAGE=$image" > .env
docker compose pull cuttingfloor motion

docker compose --profile rollout up -d --no-deps --force-recreate cuttingfloor-next
if ! ready cuttingfloor-next; then
  docker compose --profile rollout rm -sf cuttingfloor-next
  [ -n "$prev" ] && echo "CUTTINGFLOOR_IMAGE=$prev" > .env
  exit 1
fi
route cuttingfloor-next
idle cuttingfloor

docker compose up -d --no-deps cuttingfloor motion
# Should the new node not start, cuttingfloor-next keeps serving and the deploy fails.
ready cuttingfloor
route cuttingfloor
idle cuttingfloor-next
docker compose --profile rollout rm -sf cuttingfloor-next

# Each image is about 8 GB: every image but this one and the one it replaced (kept for a
# rollback) is removed, and the build cache with it, so deploys never fill the disk. Older
# images stay in the registry.
repo=${image%:*}
docker images --format '{{.Repository}}:{{.Tag}}' "$repo" | grep -vxF -e "$image" -e "${prev:-$image}" \
  | xargs -r docker rmi >/dev/null || true
docker image prune -f >/dev/null
docker builder prune -af >/dev/null
df -h / | tail -1
