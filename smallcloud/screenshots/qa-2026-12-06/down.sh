#!/usr/bin/env bash
# Removes every qa-* container, volume and network made by up.sh.
docker rm -f qa-frontend qa-backend qa-orchestrator qa-temporal qa-redis qa-postgres 2>/dev/null
docker volume rm qa-pg qa-uploads 2>/dev/null
docker network rm qa-internal qa-edge 2>/dev/null
[ -f /tmp/qa-desk-log/mock-x.pid ] && kill "$(cat /tmp/qa-desk-log/mock-x.pid)" 2>/dev/null; rm -rf /tmp/qa-desk-log; true
