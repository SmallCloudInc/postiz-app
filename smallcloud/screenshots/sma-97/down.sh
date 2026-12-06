#!/usr/bin/env bash
# Removes the SMA-97 stack: its containers and networks, by exact name.
for c in sma97-edge sma97-backend sma97-temporal sma97-redis sma97-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma97-internal sma97-edge >/dev/null 2>&1
echo down
