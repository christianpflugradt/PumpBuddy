#!/usr/bin/env sh
# @verifies REQ-1141
set -eu

ROOT_DIR="$(cd "$(dirname "$0")/../../../.." && pwd)"
cd "$ROOT_DIR"

rule_dir=".please/rules/checks/no-unused-parameters"
scan() {
  ast-grep scan --rule "${rule_dir}/parameter.yml" --error "$@"
}

fixture_dir="$(mktemp -d)"
trap 'rm -rf "${fixture_dir}"' EXIT
cp "${rule_dir}/fixtures/pass.rs.txt" "${fixture_dir}/pass.rs"
cp "${rule_dir}/fixtures/fail.rs.txt" "${fixture_dir}/fail.rs"

if ! scan "${fixture_dir}/pass.rs" >/dev/null 2>&1; then
  echo "FAIL ${rule_dir}/fixtures/pass.rs.txt must pass the rule." >&2
  exit 1
fi
if scan "${fixture_dir}/fail.rs" >/dev/null 2>&1; then
  echo "FAIL ${rule_dir}/fixtures/fail.rs.txt must fail the rule." >&2
  exit 1
fi

scan --globs '!**/tests.rs' --globs '!**/test_support.rs' --globs '!**/test_support/**' \
  --globs '!**/test_runtime.rs' backend/src
