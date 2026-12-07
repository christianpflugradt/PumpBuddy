#!/usr/bin/env sh
set -eu
cd "$(git rev-parse --show-toplevel)"

source_commit="$(git rev-parse HEAD)"
source_timestamp="$(git show --no-patch --date=iso-strict --format=%cd HEAD)"
version="${RELEASE_TAG:-quality-check}"
docker build --provenance=false --sbom=false --file backend/Dockerfile \
  --tag pumpbuddy-backend:candidate \
  --build-arg "APP_VERSION=$version" \
  --build-arg "BUILD_COMMIT=$source_commit" \
  --build-arg "BUILD_TIMESTAMP=$source_timestamp" backend
docker build --provenance=false --sbom=false --file renderer/Dockerfile \
  --tag pumpbuddy-renderer:candidate \
  --build-arg "APP_VERSION=$version" --build-arg "BUILD_COMMIT=$source_commit" renderer
