#!/usr/bin/env bash
# Removes the SMA-88 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma88-edge sma88-backend sma88-temporal sma88-redis sma88-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma88-internal sma88-edge >/dev/null 2>&1
[ -d $SMA88_LOG ] && docker run --rm -v $SMA88_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
