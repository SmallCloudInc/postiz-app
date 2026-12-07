#!/usr/bin/env bash
# Removes the Ideas stack: its containers and networks, by exact name, and
# empties its log dir (the containers own some of its files).
D=$(cd "$(dirname "$0")" && pwd); . "$D/env.sh"
for c in ideas-edge ideas-social ideas-images ideas-orchestrator ideas-backend ideas-temporal ideas-redis ideas-postgres; do docker rm -f $c >/dev/null 2>&1; done
docker network rm ideas-internal ideas-edge >/dev/null 2>&1
[ -d $IDEAS_LOG ] && docker run --rm -v $IDEAS_LOG:/l redis:7-alpine sh -c 'rm -rf /l/* /l/.[!.]*' >/dev/null 2>&1
echo down
