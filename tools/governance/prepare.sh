#!/bin/sh
# Explicit dependency preparation, never invoked by a Rule or Git hook.
set -eu
cd "$(git rev-parse --show-toplevel)"
export PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/playwright"
export PIP_CACHE_DIR="$PWD/.cache/pip"
export npm_config_cache="$PWD/.cache/npm"
mode="${1:-check}"
case "$mode" in check | candidate | readiness | statistics) ;; *) exit 2 ;; esac
expected_node="$(python3 -c 'import pathlib, tomllib; print(tomllib.loads(pathlib.Path("mise.toml").read_text())["tools"]["node"])')"
if [ "$(node --version)" != "v$expected_node" ]; then
  echo "Prepare Node $expected_node before installing dependencies." >&2
  exit 1
fi
npm --prefix renderer ci --ignore-scripts
if [ "$mode" = candidate ]; then
  tools/generate-api-clients.sh
  exit 0
fi
if [ "$mode" = readiness ]; then
  exit 0
fi
uv sync --locked
cargo fetch --locked --manifest-path backend/Cargo.toml
docker image inspect postgres:18-alpine >/dev/null 2>&1 || docker pull postgres:18-alpine
tools/generate-api-clients.sh
if [ "${CI:-}" = true ]; then
  (cd renderer && ./node_modules/.bin/playwright install --with-deps chromium firefox webkit)
else
  (cd renderer && ./node_modules/.bin/playwright install chromium)
fi
