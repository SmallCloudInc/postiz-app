#!/usr/bin/env bash
# Removes the SMA-102 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma102-edge sma102-orchestrator sma102-backend sma102-temporal sma102-redis sma102-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma102-internal sma102-edge >/dev/null 2>&1
[ -d $SMA102_LOG ] && docker run --rm -v $SMA102_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
