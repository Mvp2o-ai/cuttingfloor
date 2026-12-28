#!/bin/sh
# Reads a box for `cuttingfloor pool probe`: what it has and what it uses now, one key=value a
# line. Read-only: it changes nothing, installs nothing and starts nothing. SAMPLE (seconds,
# default 60) is how long CPU use is measured over.
set -u
sample=${SAMPLE:-60}
echo "cpus=$(nproc)"
awk '/^MemTotal:/{print "mem_kb="$2} /^MemAvailable:/{print "avail_kb="$2}' /proc/meminfo
df -Pk / | awk 'NR==2{print "disk_free_kb="$4}'
echo "docker=$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo none)"
echo "compose=$(docker compose version --short 2>/dev/null || docker-compose version --short 2>/dev/null || echo none)"
if command -v runsc >/dev/null 2>&1; then echo "runsc=yes"; else echo "runsc=none"; fi
echo "os=$(. /etc/os-release 2>/dev/null; echo "${PRETTY_NAME:-unknown}")"
echo "load=$(cut -d' ' -f1-3 /proc/loadavg)"
echo "containers=$(docker ps --format '{{.Names}}' 2>/dev/null | tr '\n' ' ')"
a=$(head -n 1 /proc/stat)
sleep "$sample"
b=$(head -n 1 /proc/stat)
printf '%s\n%s\n' "$a" "$b" | awk -v n="$(nproc)" '
  { t = 0; for (i = 2; i <= 9; i++) t += $i; idle[NR] = $5 + $6; total[NR] = t }
  END { dt = total[2] - total[1]; if (dt > 0) printf "busy_cpus=%.2f\n", (dt - (idle[2] - idle[1])) / dt * n }'
echo "sample_seconds=$sample"
