# Repository governance

The independently installed published CLI in `mise.toml` governs this
repository. Candidate binaries never govern their own validation. The baseline Rule Sets
and the independent Gemini Flash-Lite provider share one reviewed revision pinned in
`config.toml`. Local Rules contain PumpBuddy requirements only.

## Preparation and hooks

Run `mise trust` and `mise install` to prepare the project versions of Node,
Python, ShellCheck, actionlint and Gitleaks from `mise.toml`. CI reads the same
Node pin. Mise manages the pinned Rust toolchain with rustfmt, Clippy and LLVM tools; machine-level packages remain
host prerequisites.
LLVM tools are used by the Statistics workflow for backend coverage.
Git, Bash, a native compiler/linker and Docker with an accessible daemon
remain host prerequisites. The Argon2 CLI is needed for explicit development
access-key seeding. Host installations on Nix-managed machines remain under the
user's control; ask the user for any required Nix adjustment. Repository setup
does not invoke Homebrew or install global tools. Checks never install tools.

The backend Docker compiler version and digest stay pinned for reproducible
container builds and are updated by Renovate separately from the mise pin.
The toolchain pinning policy is in the README.

Run `mise run setup` explicitly to install
locked npm dependencies, prepare the
repository-local Python environment (`.venv`), fetch Cargo dependencies, cache the OpenAPI
generator and PostgreSQL test image, generate models and prepare browsers.
This downloads dependencies but does not install machine-wide tools. CI prepares
Chromium, Firefox and WebKit; local preparation uses Chromium. Repeat preparation
when dependency locks, toolchain pins or generator pins change.

Use `mise exec -- please sync --yes` for hook setup and `mise exec -- please run --at pre-push --checks-only`
for manual validation without shell activation. Run Git as
`mise exec -- git commit` and `mise exec -- git push` so hooks inherit the same
configured tools. Plain commands require mise shell activation or equivalent
PATH setup; `mise install` alone does not activate tools. The separately installed
published governor must remain on PATH, and credentials are supplied externally.

Run `please sync --yes` with the published governor on PATH. It synchronizes
external sources and managed Git wrappers. Custom hooks are preserved and require
explicit integration. Normal execution uses immutable
cached imports. Reports under `.please/reports/` remain ignored.

When using a repository-local governor, prepend `.tools/please/bin` to PATH in
the shell that invokes Git. Managed wrappers resolve `please` from that PATH;
the global installation is not replaced by this repository.

Git hooks are the final local validation gates. Do not manually repeat the full
gate before Git operations. Reproducing a failing check with its own command and explicit formatting
are permitted. Inspect failures with `please status --details`, fix their cause
and retry Git. Never bypass hooks.

## Local Rules

Pre-commit rules must stay fast (a total of about two seconds): slower rules run at pre-push and check only.

| Rule | Execution points |
| --- | --- |
| backend-tests | pre-push, check |
| no-unused-parameters | pre-push, check |
| renderer-architecture | pre-push, check |
| renderer-screen-state | pre-push, check |
| renderer-unit | pre-push, check |
| renderer-ui-smoke | pre-push, check |
| api-contract | pre-push, check |
| bootstrap-secret-handoff | pre-push, check |
| release-artifacts | pre-push, check |
| release-candidate-backend | release |
| release-candidate-renderer | release |

`check.command` in a rule's `rule.toml` is an argv without a shell, so `cd` and `VAR=value` are rejected; use `env -C <dir>` and `env VAR=value`.
Rust fixtures under `.please/checks` must not use the `.rs` extension, because the format rule rejects files that belong to no Cargo manifest; use `.rs.txt`.

The shared repository-conventions rule `workflow-syntax` checks GitHub Actions workflows.

The backend test rule runs the complete native suite, including Testcontainers
PostgreSQL integration tests. The renderer rules check
the editor-input architecture, run the unit tests with coverage and run the
browser smoke tests against a fresh build. The architecture check recognizes both
quote styles in imports and direct listener registrations.

The imported Rust ruleset checks the Cargo stack, Clippy lints, inline
suppressions, default rustfmt formatting and unused dependencies. It discovers
the backend crate from its tracked Cargo manifest.

The imported shell ruleset checks the POSIX shell stack, lint, inline suppressions
and format of tracked scripts. ShellCheck reads `.shellcheckrc`, and shfmt reads
the POSIX dialect and simplification settings from `.editorconfig`.
The imported Python ruleset uses Ruff for lint and formatting and basedpyright
for type checks. It also checks that Python dependencies are declared in
`pyproject.toml` and locked in `uv.lock`. The imported TypeScript ruleset
checks the npm stack, lint, format, inline suppressions and compiler settings.
It installs Biome through mise and discovers the renderer's tracked
`tsconfig.json` without configuration in the ruleset import.

API generation is a prerequisite of backend, renderer and Docker builds.
Preparation generates the models before quality checks. Backend and Docker
build checks share the build resource; the renderer check runs alongside them. Actions packages only after a
successful candidate build and verifies archives before transfer and publication. Backend and renderer
checks expect dependencies and generated models prepared beforehand.

Cargo tests run offline with the lockfile. Clippy uses the lockfile. npm fallback execution is
offline. PostgreSQL runs locally with synthetic credentials; browser APIs are
mocked. Preparation caches test dependencies. Docker release builds may download
build dependencies. Dependency vulnerabilities are not checked in CI: the daily
`dependency-audit.yml` workflow audits the npm, Cargo and uv lockfiles and fails
from the severity in its `AUDIT_FAIL_ON` variable (initially `medium`).
Releases neither wait for nor are blocked by it; the shared Security Rule Set only verifies that the workflow exists.
Release helper tests also build a tiny scratch image without network access and
verify its Docker save/load identity. Tests never call a real model or paid service.

## Shared rules

External security and repository conventions run at check and pre-push.
Check reads the worktree; pre-push reads HEAD. Readiness explicitly selects HEAD
for security/license checks and requires successful push CI for the exact source
SHA, trusted repository, main branch, workflow and `Check` job. Retained successful
jobs from partial reruns within the same CI run are accepted.

The production template is `runtime/compose/.env.example`, which developers copy
to ignored `.env.prod`. The renderer keeps its production version default (`dev`)
in Vite configuration; Docker's VITE_APP_VERSION still overrides it.
No environment filename exceptions are added to shared security rules.

The license check matches the external PolyForm Noncommercial 1.0.0 reference
byte-for-byte. Existing copyright attribution is preserved in `NOTICE`.

The external repository-conventions set limits AGENTS.md to 1500 approximate tokens at
pre-commit and check. Commit-msg uses its Conventional Commits Check and advisory
header-only wording Review. `commit-scopes.txt` supplies project scopes.
No local header constraints, commit-range or PR-title checks remain.
The independent provider package supplies the adapter. Export GEMINI_API_KEY
in the process invoking Git; unavailable credentials and Review FAIL/ERROR remain
visible without blocking commits. No adapter or credentials are copied here.

## CI and badges

CI has `check` / `Check`, runs on main pushes and pull requests including
Renovate, and executes deterministic Please Behave checks. Framework checks
are part of that job. Ordinary dependency merge policy remains unchanged; the governor follows the shared update policy below.
CI and Candidate use the published Action with install false, sync true
and summaries. Mise owns the governor and exact Python pin; there is
no version extraction or duplicate installation. Readiness verifies
exact-source CI through the shared release workflow of the governance repository. The only project
custom point is release. Plan and Publish never install or invoke governance or
Git hooks. Release policies live under .github.

Mise installs the pinned Rust toolchain with rustfmt, Clippy and LLVM tools; CI jobs, including
Statistics, install it through mise as well. Docker base-image versions remain independent.
`prepare` retains dependency and browser preparation. The focused
setup:candidate task installs the locked renderer dependencies, caches the API
generator and regenerates model inputs for both builds.
Model generation is explicit preparation, without a setup-only governance Rule.
Refresh preparation after API contract or dependency changes. Docker image build
validation remains a meaningful Check; packaging and integrity run directly in Actions.

Statistics is independent. Its collect jobs calculate backend and renderer coverage again and
count production lines of code with scc and tests per component. Its `publish` job sends the
metrics to badges-and-stuff, which renders the badges and owns GitHub Pages; only `publish`
receives the `STATISTICS_TOKEN` secret. Backend coverage keeps its informational
n/a fallback, line-coverage fallback on the pinned toolchain and default zero threshold.
Renderer coverage thresholds remain unchanged.

## Release

Manual `release.yml` remains the target of accepted finalize-plan automation.
`mise release` waits for idle `ci.yml` on main before dispatching it; `--follow`
watches the run.
Jobs are Plan, Release Readiness, Release Candidate and Publish. Readiness and
Candidate depend only on Plan and run in parallel. Publish requires both
successfully. Nothing publishes when Plan finds no releasable changes.

Plan performs a Semantic Release dry run bound to the dispatched SHA.
The stable 4.x series is retained: feat is minor; fix, perf, chore, refactor,
build and effective revert are patch; ci, config, docs, style and test do not
release unless breaking. Breaking changes are major. Historical build(release)
version commits are ignored. Scoped reverts cancel unreleased originals in
version calculation and notes. No generated version commit is created.

Candidate builds the versioned Docker images. Source checks and backend/renderer tests are reused from CI. Release Candidate is a matrix of the targets linux-amd64 and linux-arm64, each on a native runner, and it is the only place that builds the images as release archives, with provenance and SBOM; the backend and renderer builds are separate Rules of up to an hour each, and publication assembles the platforms into one image index.
Pre-push and CI keep building the images natively for the host platform with `release-artifacts`, so they stay fast.
Backend APP_VERSION, BUILD_COMMIT and BUILD_TIMESTAMP and renderer APP_VERSION
are retained; both runtime images also record source/version labels.
Caddy configuration is still validated by the renderer build.

Only Candidate builds release images. It exports Docker archives and records
archive SHA-256, image configuration digests, version, source SHA and workflow
run/attempt. Candidate and Publish verify the exact file/image set, safe archive
paths, configuration digests, platform and source/version labels. Publish loads
archives and binds Docker's loaded identity to the archived configuration. This
supports both classic config IDs and containerd OCI manifest IDs. Publish tags
and pushes those verified loaded IDs; registry manifests must reference the same
configuration digests. Publish never builds; the published governor verifies common release evidence.

Archives remain internal workflow artifacts retained for seven days. Existing
GitHub release notes, version tag and GitHub plugin comments/labels are preserved.
GHCR names remain `ghcr.io/christianpflugradt/pumpbuddy-{backend,renderer}`
with the exact `v<version>` tag; no latest tag or architecture is added.
Production Compose continues consuming those names and tags.

Only current-run/current-attempt candidates can publish. Partial Release reruns
without current-attempt candidates fail and require rerunning all jobs.
Before tagging, Semantic Release rechecks planned version, dispatched source and
remote main. Main is checked again before image pushes. Serialization prevents
competing Release runs, but cannot atomically lock main pushes, two registry
uploads and GitHub publication. Service failures may leave partial publication
and must be reported rather than treated as success.

Only Plan and Publish request repository writes. Publish additionally retains
package, issue and pull-request writes for existing GHCR/GitHub plugin behavior.
Readiness has actions:read for CI evidence. GITHUB_TOKEN supplies permissions;
no new repository secret is required. GEMINI_API_KEY is used only by the normal
local advisory commit hook, not offline tests or Release.

## Shared release evidence

Workflow-owned CI and artifact policies live in .github/release-ci.json and
.github/release-artifacts.json. Direct scripts record and verify manifests bound
to repository, workflow, source, version, current run/attempt and artifact hashes.
Missing or modified evidence prevents publication. Local source guards verify the
planned version, checked-out source and current remote main before tagging and
before image pushes, without requiring cached imported modules or hook setup.

## Published governor updates

`mise.toml` records the exact latest stable published governor. The shared
`renovate-governor` preset in the external ruleset repository tracks GitHub
Releases and auto-merges newer stable versions, including major updates, after
checks pass. Governor updates have no dependency cooldown; ordinary dependency
policies remain unchanged. CI installs the proposed pin before running checks.
Renovate runs determine update timing. Local governor preparation uses the same
pin; candidate binaries never become the governor.

## Governor version source

The exact published governor version is the `github:please-behave/cli` tool entry
in `mise.toml`. `mise install` installs the released executable through the GitHub
backend with checksum and available artifact-attestation verification. Run
`mise exec -- please --version` to inspect it. CI installs it through mise; the published Action reuses the
installed executable with install false and sync true. Candidate binaries never become the governor.
