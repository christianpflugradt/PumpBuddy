# Container delivery

PumpBuddy is delivered as container images started through Docker Compose. The
topologies live in `runtime/compose`, the development seed in `runtime/database`, the
database migrations in `backend/migrations`, and the operator guide in `runtime/README.md`.

## Topologies

| File | Purpose |
| --- | --- |
| `compose.dev.yaml` | Builds images from local source and loads the development seed with the one-shot `seed-dev` service after `migrate`. |
| `compose.prod.yaml` | Runs released images and publishes only the renderer on `127.0.0.1:8080`. |

An external reverse proxy terminates TLS and forwards to that loopback port. The
backend and PostgreSQL share the internal compose network and publish no port.

## Services

- `renderer` serves the web client and proxies API calls to the backend.
- `backend` serves the HTTP API described by the HTTP contract.
- `migrate` runs once from the backend image (`pumpbuddy-backend migrate`) and
  applies pending migrations before `backend` and `init-access-key` start.
  Starting the backend never changes the schema.
- `postgres` stores all persistent data.
- `init-access-key` runs once in production, creates the first user and
  access key when the users table is empty and writes the key with owner-only
  permissions to the bootstrap handoff volume.

## Releases

Semantic release derives the version from Conventional Commits and publishes the
images. Renovate owns every tool, action and image pin.
