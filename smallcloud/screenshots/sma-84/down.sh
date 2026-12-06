#!/usr/bin/env bash
# Removes the SMA-84 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma84-edge sma84-orchestrator sma84-backend sma84-temporal sma84-redis sma84-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma84-internal sma84-edge >/dev/null 2>&1
[ -d $SMA84_LOG ] && docker run --rm -v $SMA84_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
