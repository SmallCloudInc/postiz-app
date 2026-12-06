#!/usr/bin/env bash
# Removes the SMA-96 stack: its containers and networks, by exact name.
for c in sma96-edge sma96-backend sma96-temporal sma96-redis sma96-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma96-internal sma96-edge >/dev/null 2>&1
echo down
