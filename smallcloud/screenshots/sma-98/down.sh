#!/usr/bin/env bash
# Removes the SMA-98 stack: its containers and networks, by exact name.
for c in sma98-edge sma98-frontend-dev sma98-frontend-before sma98-frontend sma98-backend sma98-temporal sma98-redis sma98-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm sma98-internal sma98-edge >/dev/null 2>&1
echo down
