#!/usr/bin/env bash
# Removes the SMA-100 stack: its containers and networks, by exact name.
for c in sma100-edge sma100-backend sma100-temporal sma100-redis sma100-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma100-internal sma100-edge >/dev/null 2>&1
echo down
