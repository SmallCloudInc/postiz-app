#!/usr/bin/env bash
# Removes the SMA-99 stack: its containers and networks, by exact name.
for c in sma99-edge sma99-backend sma99-temporal sma99-redis sma99-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma99-internal sma99-edge >/dev/null 2>&1
echo down
