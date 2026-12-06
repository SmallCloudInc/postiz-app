#!/usr/bin/env bash
# Removes the SMA-79 stack: its containers and networks, by exact name.
for c in sma79-edge sma79-backend sma79-orchestrator sma79-temporal sma79-redis sma79-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma79-internal sma79-edge >/dev/null 2>&1
echo down
