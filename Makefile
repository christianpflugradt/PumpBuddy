.PHONY: \
	check \
	check-framework \
	check-api-contract \
	check-bootstrap-secret-handoff \
	check-backend \
	check-renderer \
	check-release-artifacts \
	check-release-candidate-backend \
	check-release-candidate-renderer \
	prepare \
	coverage-backend \
	coverage-renderer \
	run-app \
	stop-app \
	rebuild-app \
	rebuild-renderer \
	refresh-api-clients \
	refresh-backend-api-client \
	refresh-frontend-api-client

OPENAPI_CONTRACT := why/contracts/http/openapi.yaml
OPENAPI_GENERATOR_IMAGE ?= openapitools/openapi-generator-cli:v7.28.0@sha256:249e571fca62e542534772bbc20a9f9f76bccedd3632c865a9c12a0450cbfb30
OPENAPI_BACKEND_OUTPUT := backend/target/generated/openapi/rust
OPENAPI_RENDERER_OUTPUT := renderer/generated/openapi/typescript
OPENAPI_RENDERER_LEGACY_OUTPUT := renderer/dist/generated/openapi/typescript
COMPOSE_DEV_FILE := runtime/compose/compose.dev.yaml

OPENAPI_DOCKER_RUN = docker run --pull never --network none --rm -u "$$(id -u):$$(id -g)" -v "$(CURDIR):/local" "$(OPENAPI_GENERATOR_IMAGE)"

check:
	please run --at pre-push --checks-only

check-framework:
	python3 -B -m unittest discover -s tools/governance -p 'test_*.py'
	@PATH="$(CURDIR)/.venv/bin:$(PATH)" tools/check/validate-docs.sh

check-bootstrap-secret-handoff:
	tools/check/check-bootstrap-secret-handoff.sh

check-api-contract:
	tools/check/verify-api-contract-alignment.sh

check-backend:
	tools/run-quality.sh backend

check-renderer:
	tools/run-quality.sh renderer

check-release-artifacts:
	tools/run-quality.sh release-artifacts

check-release-candidate-backend:
	tools/run-quality.sh release-candidate-backend

check-release-candidate-renderer:
	tools/run-quality.sh release-candidate-renderer

prepare:
	tools/governance/prepare.sh check

coverage-backend:
	BACKEND_CHECK_WITH_COVERAGE=1 WRITE_COVERAGE_METRICS=1 $(MAKE) check-backend

coverage-renderer:
	WRITE_COVERAGE_METRICS=1 $(MAKE) check-renderer

run-app: refresh-api-clients
	docker compose -f "$(COMPOSE_DEV_FILE)" up -d

stop-app:
	docker compose -f "$(COMPOSE_DEV_FILE)" stop

rebuild-app: refresh-api-clients
	docker compose -f "$(COMPOSE_DEV_FILE)" down --volumes --remove-orphans
	docker compose -f "$(COMPOSE_DEV_FILE)" build --no-cache
	docker compose -f "$(COMPOSE_DEV_FILE)" up -d --force-recreate
	COMPOSE_FILE="$(COMPOSE_DEV_FILE)" tools/seed-dev-access-key.sh

rebuild-renderer: refresh-frontend-api-client
	docker compose -f "$(COMPOSE_DEV_FILE)" build --no-cache renderer
	docker compose -f "$(COMPOSE_DEV_FILE)" up -d --no-deps --force-recreate renderer

refresh-api-clients: refresh-backend-api-client refresh-frontend-api-client

refresh-backend-api-client:
	rm -rf "$(OPENAPI_BACKEND_OUTPUT)"
	$(OPENAPI_DOCKER_RUN) generate \
		-i "/local/$(OPENAPI_CONTRACT)" \
		-g rust \
		-t /local/tools/openapi/rust \
		-o "/local/$(OPENAPI_BACKEND_OUTPUT)" \
		--type-mappings UUID=String,Uuid=String,uuid=String,date-time=String,DateTime=String \
		--model-name-mappings application/json=ApplicationJson \
		--global-property models,apis=false,supportingFiles=false,modelDocs=false,modelTests=false

refresh-frontend-api-client:
	@test -x renderer/node_modules/.bin/tsc || { echo "Renderer TypeScript missing; run mise run setup." >&2; exit 1; }
	mkdir -p .cache "$(dir $(OPENAPI_RENDERER_OUTPUT))"
	@set -eu; \
	stage=$$(mktemp -d .cache/renderer-openapi.XXXXXX); \
	trap 'rm -rf "$$stage"' 0; \
	$(OPENAPI_DOCKER_RUN) generate \
		-i "/local/$(OPENAPI_CONTRACT)" \
		-g typescript-fetch \
		-o "/local/$$stage/source" \
		--additional-properties=modelPropertyNaming=original,importFileExtension=.js \
		--global-property models,apis=false,supportingFiles=runtime.ts,modelDocs=false,modelTests=false; \
	renderer/node_modules/.bin/tsc --target ES2022 --module ESNext --moduleResolution Bundler \
		--strict --noEmitOnError --declaration --rootDir "$$stage/source" --outDir "$$stage/client" \
		"$$stage/source/runtime.ts" "$$stage/source/models/"*.ts; \
	printf '%s\n' '{"type":"module"}' > "$$stage/client/package.json"; \
	rm -rf "$(OPENAPI_RENDERER_LEGACY_OUTPUT)" "$(OPENAPI_RENDERER_OUTPUT)"; \
	mv "$$stage/client" "$(OPENAPI_RENDERER_OUTPUT)"
