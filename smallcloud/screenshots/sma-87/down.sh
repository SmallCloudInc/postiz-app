#!/usr/bin/env bash
# Removes the SMA-87 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma87-edge sma87-orchestrator sma87-backend sma87-temporal sma87-redis sma87-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma87-internal sma87-edge >/dev/null 2>&1
[ -d $SMA87_LOG ] && docker run --rm -v $SMA87_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
