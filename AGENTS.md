# AGENTS.md

- The OpenAPI contract is `why/contracts/http/openapi.yaml`; the database schema is the migrations in `backend/migrations`.
- Once the owner approves a dependency, add it with the native tool (`npm install`, `cargo add`).
- Tool and toolchain pins follow the rule in the README.

## Database migrations

- Change the schema only with a new SQL file `backend/migrations/<UTC YYYYMMDDHHMMSS>_<description>.sql`. Migrations only go forward; write no down migration.
- Never edit a migration that has been applied anywhere, the baseline included; sqlx rejects a changed checksum.
- Starting the backend never migrates; only `pumpbuddy-backend migrate` does.
- Expand before contract: the first step is purely additive and compatible with the release before it; remove or tighten only after no running release needs the old shape. Never revert the schema to roll back.
- Hold no long exclusive lock: create indexes with `CREATE INDEX CONCURRENTLY` in a file whose first line is `-- no-transaction`, and backfill in batches.
- Extend the `TRUNCATE` list in `reset_test_database` for every new table.
- Deliver a schema change in stages: commit and push the expand stage, stop, and tell the owner to release, deploy and run the migration. Continue with the code that uses it only after the owner says so.
