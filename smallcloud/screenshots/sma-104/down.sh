#!/usr/bin/env bash
# Removes the SMA-104 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma104-edge sma104-orchestrator sma104-backend sma104-temporal sma104-redis sma104-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma104-internal sma104-edge >/dev/null 2>&1
[ -d $SMA104_LOG ] && docker run --rm -v $SMA104_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
