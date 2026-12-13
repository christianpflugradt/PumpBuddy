#!/usr/bin/env sh
set -eu
cd "$(git rev-parse --show-toplevel)"

target="${RELEASE_TARGET:?}"
mkdir -p dist
docker buildx build --platform "$(printf '%s' "$target" | sed 's#-#/#')" --provenance=mode=max --sbom=true \
  --output "type=oci,dest=dist/pumpbuddy-backend-$target.tar" \
  --file backend/Dockerfile \
  --build-arg "APP_VERSION=${RELEASE_TAG:?}" \
  --build-arg "BUILD_COMMIT=$(git rev-parse HEAD)" \
  --build-arg "BUILD_TIMESTAMP=$(git show --no-patch --date=iso-strict --format=%cd HEAD)" backend
