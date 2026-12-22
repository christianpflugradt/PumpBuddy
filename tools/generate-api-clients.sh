#!/bin/sh
# Generates the backend and renderer API models from the OpenAPI contract.
# With --if-outdated, only when an input changed since the last generation.
set -eu
cd "$(git rev-parse --show-toplevel)"

OPENAPI_GENERATOR_IMAGE="openapitools/openapi-generator-cli:v7.28.0@sha256:249e571fca62e542534772bbc20a9f9f76bccedd3632c865a9c12a0450cbfb30"
contract="why/contracts/http/openapi.yaml"
backend_output="backend/target/generated/openapi/rust"
renderer_output="renderer/generated/openapi/typescript"
renderer_legacy_output="renderer/dist/generated/openapi/typescript"
inputs_stamp="$backend_output/.inputs"
inputs="$(find "$contract" tools/openapi tools/generate-api-clients.sh -type f | LC_ALL=C sort | git hash-object --stdin-paths)"

if [ "${1:-}" = --if-outdated ] && [ -d "$renderer_output" ] &&
  [ -f "$inputs_stamp" ] && [ "$(cat "$inputs_stamp")" = "$inputs" ]; then
  exit 0
fi

if [ ! -x renderer/node_modules/.bin/tsc ]; then
  echo "Renderer TypeScript missing; run mise run setup." >&2
  exit 1
fi
docker image inspect "$OPENAPI_GENERATOR_IMAGE" >/dev/null 2>&1 || docker pull "$OPENAPI_GENERATOR_IMAGE"

generate() {
  docker run --pull never --network none --rm -u "$(id -u):$(id -g)" -v "$PWD:/local" "$OPENAPI_GENERATOR_IMAGE" generate "$@"
}

rm -rf "$backend_output"
generate \
  -i "/local/$contract" \
  -g rust \
  -t /local/tools/openapi/rust \
  -o "/local/$backend_output" \
  --type-mappings UUID=String,Uuid=String,uuid=String,date-time=String,DateTime=String \
  --model-name-mappings application/json=ApplicationJson \
  --global-property models,apis=false,supportingFiles=false,modelDocs=false,modelTests=false

mkdir -p .cache "$(dirname "$renderer_output")"
stage="$(mktemp -d .cache/renderer-openapi.XXXXXX)"
trap 'rm -rf "$stage"' EXIT
generate \
  -i "/local/$contract" \
  -g typescript-fetch \
  -o "/local/$stage/source" \
  --additional-properties=modelPropertyNaming=original,importFileExtension=.js \
  --global-property models,apis=false,supportingFiles=runtime.ts,modelDocs=false,modelTests=false
renderer/node_modules/.bin/tsc --target ES2022 --module ESNext --moduleResolution Bundler \
  --strict --noEmitOnError --declaration --rootDir "$stage/source" --outDir "$stage/client" \
  "$stage/source/runtime.ts" "$stage/source/models/"*.ts
printf '%s\n' '{"type":"module"}' >"$stage/client/package.json"
rm -rf "$renderer_legacy_output" "$renderer_output"
mv "$stage/client" "$renderer_output"
printf '%s\n' "$inputs" >"$inputs_stamp"
