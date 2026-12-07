#!/usr/bin/env sh
set -eu
cd "$(git rev-parse --show-toplevel)"

target="${RELEASE_TARGET:?}"
mkdir -p dist
docker buildx build --platform "$(printf '%s' "$target" | sed 's#-#/#')" --provenance=mode=max --sbom=true \
  --output "type=oci,dest=dist/pumpbuddy-renderer-$target.tar" \
  --file renderer/Dockerfile \
  --build-arg "APP_VERSION=${RELEASE_TAG:?}" \
  --build-arg "BUILD_COMMIT=$(git rev-parse HEAD)" renderer
