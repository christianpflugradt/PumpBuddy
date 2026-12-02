#!/usr/bin/env sh
set -eu
repo_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo_root"

verify_toolchain() {
  sh tools/governance/require-release-rust.sh
}

require_models() {
  if [ ! -d backend/target/generated/openapi/rust/src/models ] ||
    [ ! -f renderer/generated/openapi/typescript/runtime.js ] ||
    [ ! -f renderer/generated/openapi/typescript/runtime.d.ts ]; then
    echo "Generated API models missing; run make prepare before targeted checks." >&2
    exit 1
  fi
}

build_candidate() {
  name="$1"
  shift
  target="${RELEASE_TARGET:?}"
  require_models
  mkdir -p dist
  docker buildx build --platform "$(printf '%s' "$target" | sed 's#-#/#')" --provenance=mode=max --sbom=true \
    --output "type=oci,dest=dist/$name-$target.tar" "$@"
}

cleanup_testcontainers() {
  container_ids="$(docker ps -aq --filter label=org.testcontainers.managed-by=testcontainers || true)"
  if [ -n "$container_ids" ]; then
    printf '%s\n' "$container_ids" | xargs docker rm --force --volumes >/dev/null 2>&1 || true
  fi
}

case "${1:-check}" in
backend)
  trap cleanup_testcontainers 0
  verify_toolchain
  require_models
  docker image inspect postgres:18-alpine >/dev/null
  TESTCONTAINERS_COMMAND=remove cargo clippy --offline --locked --manifest-path backend/Cargo.toml --all-targets --all-features -- -D warnings
  if [ "${BACKEND_CHECK_WITH_COVERAGE:-0}" = "1" ]; then
    tools/check-backend-coverage.sh
  else
    TESTCONTAINERS_COMMAND=remove cargo test --offline --locked --manifest-path backend/Cargo.toml
  fi
  ;;
renderer)
  export PLAYWRIGHT_BROWSERS_PATH="$repo_root/.cache/playwright"
  require_models
  # Installed local tools only; npm/npx fallback paths cannot download packages.
  (cd renderer && npm_config_offline=true npm run check)
  ;;
release-artifacts)
  require_models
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
  ;;
release-candidate-backend)
  build_candidate pumpbuddy-backend --file backend/Dockerfile \
    --build-arg "APP_VERSION=${RELEASE_TAG:?}" \
    --build-arg "BUILD_COMMIT=$(git rev-parse HEAD)" \
    --build-arg "BUILD_TIMESTAMP=$(git show --no-patch --date=iso-strict --format=%cd HEAD)" backend
  ;;
release-candidate-renderer)
  build_candidate pumpbuddy-renderer --file renderer/Dockerfile \
    --build-arg "APP_VERSION=${RELEASE_TAG:?}" --build-arg "BUILD_COMMIT=$(git rev-parse HEAD)" renderer
  ;;
check) exec make check ;;
*)
  echo "Usage: tools/run-quality.sh [backend|renderer|release-artifacts|release-candidate-backend|release-candidate-renderer|check]" >&2
  exit 2
  ;;
esac
