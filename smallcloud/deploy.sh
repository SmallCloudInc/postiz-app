#!/usr/bin/env bash
# Roll out origin/smallcloud to the running Postiz on forge.
# Backup, build, swap the postiz container, health check, roll back if unhealthy.
#
#   ./smallcloud/deploy.sh [--dry-run] [--allow-schema-change] [--tag vX.Y.Z-smallcloud.N]
#
# Exit codes: 0 deployed (or already current), 10 schema change needs approval,
# 11 a scheduled post is due soon (try again later), 20 new image unhealthy and
# rolled back, other non-zero: refused or failed before the swap.
set -euo pipefail
cd "$(dirname "$0")/.."
DEPLOY_DIR="${DEPLOY_DIR:-$HOME/Projects/postiz}"
ALLOW_SCHEMA=0; DRY=0; TAG=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --allow-schema-change) ALLOW_SCHEMA=1 ;;
    --dry-run) DRY=1 ;;
    --tag) TAG="$2"; shift ;;
    *) echo "unknown argument: $1" >&2; exit 64 ;;
  esac
  shift
done

[[ -z "$(git status --porcelain)" ]] || { echo "Working tree not clean; refusing." >&2; exit 65; }
git fetch -q origin --tags
git fetch -q gitroom --tags 2>/dev/null || true
git checkout -q smallcloud
git merge -q --ff-only origin/smallcloud
head=$(git rev-parse HEAD)

running_image=$(docker inspect -f '{{.Config.Image}}' postiz)
running_rev=$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' postiz)
if [[ "$running_rev" == "$head" ]]; then
  echo "Already deployed: $running_image ($head)"; exit 0
fi
[[ -n "$running_rev" ]] || { echo "Running image has no revision label; deploy by hand." >&2; exit 66; }

echo "Changes since the running image ($running_image, ${running_rev:0:8}):"
git log --oneline --first-parent "$running_rev..HEAD"

schema=libraries/nestjs-libraries/src/database/prisma/schema.prisma
if ! git diff --quiet "$running_rev" HEAD -- "$schema"; then
  echo "SCHEMA CHANGE in $schema since the running image (applied by prisma db push at start; rollback can't undo it):"
  git diff --stat "$running_rev" HEAD -- "$schema"
  if [[ $ALLOW_SCHEMA != 1 ]]; then
    echo "Needs Tharshan's approval; then rerun with --allow-schema-change." >&2; exit 10
  fi
fi

busy=$(docker exec postiz-postgres psql -U postiz-user -d postiz-db-local -Atc \
  "select count(*) from \"Post\" where \"deletedAt\" is null and state = 'QUEUE' and \"publishDate\" between now() - interval '5 minutes' and now() + interval '20 minutes'")
if (( busy > 0 )); then
  echo "$busy scheduled post(s) due within 20 minutes; try again later." >&2; exit 11
fi

if [[ -z "$TAG" ]]; then
  TAG=$(git tag --points-at HEAD --list 'v*-smallcloud.*' | sort -V | tail -1)
fi
if [[ -z "$TAG" ]]; then
  last=$(git describe --tags --abbrev=0 --match 'v*-smallcloud.*')
  upstream=$(git describe --tags --abbrev=0 --match 'v[0-9]*' --exclude '*-*' 2>/dev/null || echo "${last%-smallcloud.*}")
  if [[ "${last%-smallcloud.*}" == "$upstream" ]]; then
    TAG="${last%.*}.$(( ${last##*.} + 1 ))"
  else
    TAG="${upstream}-smallcloud.1"
  fi
fi
echo "Release: $TAG (${head:0:8})"
if (( DRY )); then echo "Dry run: stopping before backup, tag and build."; exit 0; fi

if [[ -z "$(git tag --list "$TAG")" ]]; then
  git tag "$TAG"
  git push -q origin "$TAG"
fi

backup="$DEPLOY_DIR/backups/deploy-$TAG-$(date +%Y%m%d-%H%M%S).dump"
docker exec postiz-postgres pg_dump -U postiz-user -d postiz-db-local -Fc > "$backup"
echo "Backup: $backup"

log="$HOME/Projects/postiz-app-build-logs/build-$TAG.log"
mkdir -p "$(dirname "$log")"
echo "Building (log: $log)"
./smallcloud/build.sh > "$log" 2>&1 || { echo "Build failed; nothing changed. Tail:" >&2; tail -20 "$log" >&2; exit 67; }
new_image="smallcloud/postiz-app:$TAG"
docker image inspect "$new_image" >/dev/null

compose="$DEPLOY_DIR/docker-compose.yaml"
swap() {
  sed -i "s#image: smallcloud/postiz-app:.*#image: $1#" "$compose"
  (cd "$DEPLOY_DIR" && docker compose up -d postiz >/dev/null 2>&1)
}
healthy() {
  local s
  for _ in $(seq 1 60); do
    s=$(docker inspect -f '{{.State.Health.Status}}' postiz)
    [[ $s == healthy ]] && break
    [[ $s == unhealthy ]] && return 1
    sleep 10
  done
  [[ $s == healthy ]] && curl -sS -o /dev/null --max-time 10 -w '%{http_code}' http://127.0.0.1:14007/ | grep -q '^[23]'
}

swap "$new_image"
if healthy; then
  git -C "$DEPLOY_DIR" add docker-compose.yaml
  git -C "$DEPLOY_DIR" commit -q -m "deploy: $TAG (${head:0:8})"
  docker image ls smallcloud/postiz-app --format '{{.Tag}}' | grep -- '-smallcloud' | sort -V | head -n -3 \
    | xargs -r -I{} docker image rm -f smallcloud/postiz-app:{} >/dev/null 2>&1 || true
  echo "DEPLOYED $TAG (${head:0:8}). Previous: $running_image"
  exit 0
fi

echo "New image unhealthy; rolling back to $running_image" >&2
docker logs --tail 40 postiz >&2 || true
swap "$running_image"
if healthy; then
  echo "ROLLED BACK to $running_image. $TAG is not deployed." >&2
else
  echo "ROLLBACK ALSO UNHEALTHY. Tell Tharshan now. Backup: $backup" >&2
fi
exit 20
