#!/usr/bin/env bash
# Removes the SMA-89 stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in sma89-edge sma89-backend sma89-temporal sma89-redis sma89-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma89-internal sma89-edge >/dev/null 2>&1
[ -d $SMA89_LOG ] && docker run --rm -v $SMA89_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
