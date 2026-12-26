#!/usr/bin/env bash
# Read-only: is the running instance worth driving? Service up, port answering, what code it serves,
# and a real browser boot whose map opens a playable board with the first round's levels listed.
set -uo pipefail
root="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$root"
port="${TUMBLEWORKS_PORT:-5180}"
status=0
docker compose ps dev --format '{{.Service}} {{.State}} {{.Ports}}' | grep -q "running" && echo "PASS dev service running" || { echo "FAIL dev service not running: run scripts/launch.sh"; status=1; }
served="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/app"}}{{.Source}}{{end}}{{end}}' "$(docker compose ps -q dev)" 2>/dev/null)"
[ "$served" = "$root" ] && echo "PASS it serves this checkout" || { echo "FAIL it serves ${served:-nothing}, not $root: set COMPOSE_PROJECT_NAME and TUMBLEWORKS_PORT for this checkout"; status=1; }
code="$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$port/")"
[ "$code" = "200" ] && echo "PASS http://localhost:$port/ answers 200" || { echo "FAIL http://localhost:$port/ answered $code"; status=1; }
echo "INFO serving the working tree at $(git rev-parse --short HEAD) on $(git branch --show-current), $(git status --porcelain | wc -l | tr -d ' ') changed files"
[ "$status" = 0 ] || exit "$status"
.claude/skills/verify-tumbleworks/scripts/tw.sh doctor --run "${RUN_ID:-doctor}" 2>&1 | grep -v "Container \|^$"
exit "${PIPESTATUS[0]}"
