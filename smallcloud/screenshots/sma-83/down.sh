#!/usr/bin/env bash
# Removes the SMA-83 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma83-edge sma83-orchestrator sma83-backend sma83-temporal sma83-redis sma83-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma83-internal sma83-edge >/dev/null 2>&1
[ -d $SMA83_LOG ] && docker run --rm -v $SMA83_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
