#!/usr/bin/env bash
# orchestrator.sh old: the .40 image as it is, no token.
# orchestrator.sh new: this branch's files mounted, the token set.
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"; . "$D/common.sh"
docker rm -f sma101-orchestrator >/dev/null 2>&1
[ "$1" = new ] && EXTRA="$(mounts orchestrator) -e SOCIAL_STATS_WEBHOOK_TOKEN=$SMA101_TOKEN"
docker run -d --name sma101-orchestrator "${COMMON[@]}" $EXTRA -w /app/apps/orchestrator $SMA101_IMAGE \
  node --experimental-require-module ./dist/apps/orchestrator/src/main.js >/dev/null
