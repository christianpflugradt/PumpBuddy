# AGENTS.md

- Why lives in `why/`; read `why/README.md` first. Requirements, decisions, components and contracts carry behavior and rationale; change them in the same commit as the behavior. Tests cite requirements with `@verifies`. The OpenAPI contract is `why/contracts/http/openapi.yaml`; the database schema is the migrations in `backend/migrations`.
- Repository tooling lives in `tools/`.
- Each Please Behave rule in `.please/rules/checks/<rule>/rule.toml` runs one tool; reproduce a failing check with that command. Mise tasks are for development only. Dependency management may use native tools (`npm install`, `cargo add`).
- Paths in tracked artifacts are repo-relative and stay within the repository.
- Pin tool and toolchain versions exactly. Do not switch a pin to a moving channel (`stable`, `latest`, floating tags) without a strong documented reason; see README.

## Database migrations

- Change the schema only with a new SQL file `backend/migrations/<UTC YYYYMMDDHHMMSS>_<description>.sql`. Migrations only go forward; write no down migration.
- Never edit a migration that has been applied anywhere, the baseline included; sqlx rejects a changed checksum.
- Starting the backend never migrates; only `pumpbuddy-backend migrate` does.
- Expand before contract: the first step is purely additive and compatible with the release before it; remove or tighten only after no running release needs the old shape. Never revert the schema to roll back.
- Hold no long exclusive lock: create indexes with `CREATE INDEX CONCURRENTLY` in a file whose first line is `-- no-transaction`, and backfill in batches.
- Extend the `TRUNCATE` list in `reset_test_database` for every new table.
- Deliver a schema change in stages: commit and push the expand stage, stop, and tell the owner to release, deploy and run the migration. Continue with the code that uses it only after the owner says so. Only the completing commit carries `Closes #N`.
