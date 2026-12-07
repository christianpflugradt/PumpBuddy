# AGENTS.md

- Why lives in `why/`; read `why/README.md` first. Requirements, decisions, components and contracts carry behavior and rationale; change them in the same commit as the behavior. Tests cite requirements with `@verifies`. The OpenAPI contract is `why/contracts/http/openapi.yaml`; the database schema is `runtime/database/00-schema.sql`.
- Repository tooling lives in `tools/`.
- Each Please Behave rule in `.please/checks/<rule>/rule.toml` runs one tool; reproduce a failing check with that command. Mise tasks are for development only. Dependency management may use native tools (`npm install`, `cargo add`).
- Paths in tracked artifacts are repo-relative and stay within the repository.
- Pin tool and toolchain versions exactly. Do not switch a pin to a moving channel (`stable`, `latest`, floating tags) without a strong documented reason; see README.
