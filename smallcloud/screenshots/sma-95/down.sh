#!/usr/bin/env bash
# Removes the SMA-95 stack: its containers and networks, by exact name.
for c in sma95-edge sma95-backend sma95-temporal sma95-redis sma95-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma95-internal sma95-edge >/dev/null 2>&1
echo down
