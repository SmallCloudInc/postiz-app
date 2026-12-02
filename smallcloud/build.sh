#!/usr/bin/env bash
# Build the SmallCloud Postiz image from this checkout.
# Tags smallcloud/postiz-app:<describe> and smallcloud/postiz-app:current.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree not clean; commit first so the image matches a commit." >&2
  exit 1
fi

version="$(git describe --tags --always)-smallcloud"
echo "Building smallcloud/postiz-app:${version}"
docker build -f Dockerfile.dev \
  --build-arg NEXT_PUBLIC_VERSION="${version}" \
  --label org.opencontainers.image.source=https://github.com/SmallCloudInc/postiz-app \
  --label org.opencontainers.image.revision="$(git rev-parse HEAD)" \
  -t "smallcloud/postiz-app:${version}" \
  -t smallcloud/postiz-app:current \
  --pull .
