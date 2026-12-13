# Runtime Quickstart

This folder contains runtime-ready Docker Compose setup for local development and production deployment.

Production deployment assumes an external reverse proxy terminates TLS before requests
reach PumpBuddy. The bundled production compose file exposes the renderer only on
`127.0.0.1:8080` for that upstream hop and is not intended to be published directly
to the internet.

## Files

- `compose/compose.dev.yaml`: builds images from local source (development)
- `compose/compose.prod.yaml`: runs published GHCR images (production)
- `compose/.env.example`: environment variable template for production
- `database/10-seed-dev.sql`: development seed data, applied by the `seed-dev` service only while `users` is empty
- `database/seed-if-empty.sh`: guard script of the `seed-dev` service

The schema lives in `backend/migrations` and is applied by the one-shot `migrate` service.

## Production Start

1. Prepare an environment file:

```bash
cp runtime/compose/.env.example runtime/compose/.env.prod
```

2. Set required values in `runtime/compose/.env.prod`:

- `APP_VERSION`
- `POSTGRES_PASSWORD`
- `POSTGRES_VOLUME_NAME` (recommended default: `pumpbuddy-postgres-data`)
- `BOOTSTRAP_SECRET_VOLUME_NAME` (recommended default: `pumpbuddy-bootstrap-secret-handoff`)
- `COMPOSE_PROJECT_NAME` (recommended default: `pumpbuddy`)

3. Create the persistent production volume once (safe to re-run):

```bash
docker volume create pumpbuddy-postgres-data
docker volume create pumpbuddy-bootstrap-secret-handoff
```

4. Start the production stack:

```bash
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml up -d
```

5. Point your external reverse proxy at `http://127.0.0.1:8080` on the Docker host.
   Terminate TLS at that proxy. Do not publish the PumpBuddy renderer port directly
   to the internet. Internet-facing client identity, request-volume controls, and
   tools such as fail2ban belong at that external proxy layer. PumpBuddy itself
   deliberately ignores forwarded client-address headers, does not store source
   IPs for auth/session state, and keeps app-local login throttling keyed only
   to the submitted application login/password-change attempt.
   Preserve PumpBuddy's response cache headers. The renderer marks Vite's hashed
   `/assets/*` build outputs as long-lived immutable files, while the unversioned
   app shell and API/auth responses are revalidated or not stored so deployments do
   not leave browsers running stale UI bundles. Do not configure the external proxy
   to replace those headers with broader cache rules.

6. Retrieve the initial access key from the one-time handoff file (first startup only):

The one-shot `init-access-key` service creates an access key only when `users` is empty and writes it with restrictive permissions to `/bootstrap-secrets/initial-access-key` inside the bootstrap handoff volume.

This service is the approved narrow exception to the usual rule that only the backend
accesses PostgreSQL directly: it runs only as the internal bootstrap service, only
when `users` is empty, and only writes the generated key to the handoff volume. Do
not turn it into a public admin endpoint or a general maintenance path.

Use login name `admin` together with that initial access key on the first sign-in.

```bash
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml run --rm --no-deps --entrypoint /bin/cat init-access-key /bootstrap-secrets/initial-access-key
```

7. Rotate the bootstrap key immediately and remove the handoff file:

```bash
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml run --rm --no-deps --entrypoint /bin/sh init-access-key -lc 'rm -f /bootstrap-secrets/initial-access-key'
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml run --rm --no-deps --entrypoint /bin/sh init-access-key -lc 'test ! -e /bootstrap-secrets/initial-access-key'
```

## Strava (optional)

PumpBuddy can connect to a user's Strava account. The backend talks to Strava, so it needs outbound internet access, and it encrypts the stored Strava credentials with `STRAVA_ENCRYPTION_KEY`.

1. Generate the key once and keep it with the other production secrets:

```bash
openssl rand -base64 32
```

2. Set `STRAVA_ENCRYPTION_KEY` in `runtime/compose/.env.prod` and restart the backend. Without the key the backend starts as before, the Strava section of the settings says that the integration is not enabled and every Strava endpoint answers `503`. A set but malformed key stops the backend at startup.
3. Each user registers their own Strava application at <https://www.strava.com/settings/api> and enters the host shown in the PumpBuddy settings as its Authorization Callback Domain.
4. In the PumpBuddy settings the user enters the client ID and client secret of that application and selects Connect Strava. Strava asks for the `activity:write` scope and returns to the settings.

### Sharing workouts

A connected user can post each completed workout to Strava as one manual `WeightTraining` activity with the plan name, the start and duration, and a compact description of the exercises and sets that ends with `Tracked with PumpBuddy` and the link to the repository. No GPS, heart-rate or other data is sent, and Strava's own default decides who sees the activity. The user shares from the Share on Strava button on the completion screen and the workout detail, or turns on `auto_share` in the settings so that every completed workout is shared in the background without delaying the completion. `auto_share` is off by default, and the gym name is part of the activity name (`<plan> @ <gym>`) only while `include_gym_name` is on. Each exercise and variant maps to one of Strava's exercise types: the backend finds it from the name, a manual mapping overrides it, and a variant falls back to its exercise. With `share_exercises` on, the workout is uploaded to Strava with its recorded sets instead of as a manual activity: one set per recorded set with the exercise type, the repetitions or seconds and the load in kilograms (a load entered per side is halved, because Strava counts the volume once), and the left and right sets of unilateral exercises as separate sets. The name stays the same, and the description is only the footer, because Strava shows the sets itself, and the upload needs no new Strava permission. Strava processes the upload a few seconds later; if it is not done yet, the share stays pending and the next press on the share button picks it up. When an exercise has no Strava exercise type, nothing is uploaded and the share fails with a hint to map the exercises. The start screen warns about unmapped exercises before the workout when this option is on and lets you start anyway.

A workout is shared at most once. A failed share can be retried from the same button; the backend stores why it failed. The start time uses the UTC offset of the browser at completion or at the manual share, so it can be off by an hour across a daylight-saving change.

Whoever loses or replaces the key can no longer decrypt stored values; those users appear as not connected and reconnect. The key is not rotated.

## Safe Production Updates

Do not run `docker compose down --volumes` in production.

Use this update pattern instead:

```bash
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml pull
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml run --rm migrate
docker compose --env-file runtime/compose/.env.prod -f runtime/compose/compose.prod.yaml up -d
```

The `migrate` step applies pending database migrations and logs each applied migration or that the schema is up to date. Starting the backend never migrates. On a fresh installation a plain `up -d` works because `backend` and `init-access-key` wait for `migrate`. The `backend` answers `GET /ready` with 200 only when every migration of its release is applied.

Schema changes ship in two steps (expand, then contract), so rolling back means redeploying the earlier release, never reverting the schema. The `migrate` service connects as the database owner; a separate restricted runtime role is not provided.

## First Deployment on an Existing Installation

Databases created before migrations existed were initialized from a schema file and changed by hand. The baseline migration contains that schema with idempotent statements, so `migrate` adopts a matching database without changing it. A table that differs would be skipped silently, so verify equality once before the first migrate:

1. Dump the production schema: `docker compose ... exec postgres pg_dump -U pumpbuddy --schema-only pumpbuddy > production.sql`.
2. Build a fresh database from the release with `run --rm migrate` against an empty PostgreSQL and dump it the same way.
3. Compare both dumps. Fix differences in the production database by hand so it matches, then run `migrate`.

Never edit the baseline migration afterwards.

## Development Start

Use the Mise tasks for local development:

```bash
mise run run-app
```

Builds local images from source, starts the stack, applies the migrations and seeds development data into an empty database.

```bash
mise run stop-app
```

Stops and removes the development stack containers.

```bash
mise run rebuild-app
```

Rebuilds and restarts the development stack from scratch and reseeds the database.
