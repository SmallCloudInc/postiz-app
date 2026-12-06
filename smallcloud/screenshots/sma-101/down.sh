#!/usr/bin/env bash
# Removes the SMA-101 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma101-edge sma101-receiver sma101-orchestrator sma101-backend sma101-temporal sma101-redis sma101-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma101-internal sma101-edge >/dev/null 2>&1
[ -d $SMA101_LOG ] && docker run --rm -v $SMA101_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
