#!/usr/bin/env bash
# Removes the SMA-82 stack: its containers and networks, by exact name.
for c in sma82-edge sma82-orchestrator sma82-backend sma82-temporal sma82-redis sma82-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma82-internal sma82-edge >/dev/null 2>&1
echo down
