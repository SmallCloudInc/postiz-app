#!/usr/bin/env bash
# Removes the SMA-103 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma103-edge sma103-orchestrator sma103-backend sma103-temporal sma103-redis sma103-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma103-internal sma103-edge >/dev/null 2>&1
[ -d $SMA103_LOG ] && docker run --rm -v $SMA103_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
