# AGENTS.md

- Domain and persistence models live in `specs/`; read `specs/README.md` first. Consult them before changing the data model and update them in the same commit. The OpenAPI contract is `why/contracts/http/openapi.yaml`.
- Why lives in `why/`; read `why/README.md` first. Requirements, decisions, components and contracts replace `specs/` component by component; change them in the same commit as the behavior. Tests cite requirements with `@verifies`.
- Repository tooling lives in `tools/`.
- Use `make` targets as the only interface for quality and test commands (`make check`, `make check-renderer`, `make check-backend`), never tool-internal commands such as `npm test` or `cargo test`. Dependency management may use native tools (`npm install`, `cargo add`).
- Paths in tracked artifacts are repo-relative and stay within the repository.
- Pin tool and toolchain versions exactly. Do not switch a pin to a moving channel (`stable`, `latest`, floating tags) without a strong documented reason; see README.
