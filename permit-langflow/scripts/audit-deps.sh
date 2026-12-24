#!/usr/bin/env bash
# Audits a dependency tree with pip-audit from the `audit` group. Run it from the package's folder.
# Usage: audit-deps.sh [--report FILE] TREE
#   --all-groups             every package uv.lock pins: the runtime dependencies and the dev tools
#   --no-default-groups      the runtime dependencies uv.lock pins
#   --floor PYTHON_VERSION   the runtime dependencies at the lowest versions pyproject.toml allows
#                            (--resolution lowest-direct) on that Python, resolved as a consumer's
#                            installer does: without the settings in [tool.uv], such as the
#                            publish-age cooldown. Dependabot never raises a floor, so only this
#                            tree sees an advisory against one; fix it by raising the floor in
#                            pyproject.toml.
#   --latest PYTHON_VERSION  the same at the highest versions: what `pip install permit-langflow`
#                            gets today, which can be newer than uv.lock
# Without --report it is a gate, by hash: any advisory fails it but the ones ignored below.
# With --report it writes every advisory to FILE, as pip-audit's JSON, and ignores none. It then
# fails only when the audit did not complete.
set -euo pipefail

usage="Usage: $0 [--report FILE] --all-groups | --no-default-groups | --floor PYTHON_VERSION |
  --latest PYTHON_VERSION"

report=""
# pip-audit leaves out the packages of a requirements file that are for another Python or platform
# than the one it runs on, and reads every package of a pylock.toml.
format=requirements.txt
if [[ "${1:-}" == --report && $# -gt 1 ]]; then
  report="$2"
  format=pylock.toml
  shift 2
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tree="$work/$format"

case "${1:-}" in
--all-groups | --no-default-groups)
  if [[ $# -ne 1 ]]; then
    echo "$usage" >&2
    exit 2
  fi
  # Installs only pip-audit, before anything it audits is installed.
  uv sync --locked --only-group audit
  uv export --quiet --locked "$1" --format "$format" --no-emit-project --output-file "$tree"
  ;;
--floor | --latest)
  if [[ $# -ne 2 ]]; then
    echo "$usage" >&2
    exit 2
  fi
  resolution=highest
  if [[ "$1" == --floor ]]; then
    resolution=lowest-direct
  fi
  uv sync --locked --only-group audit
  uv pip compile --quiet --no-config --no-sources --resolution "$resolution" \
    --python-version "$2" --generate-hashes --format "$format" pyproject.toml \
    --output-file "$tree"
  if [[ -z "$report" ]]; then
    echo "Direct dependencies of $1 $2:"
    grep -E '^(lfx|permit|pyjwt)==' "$tree"
  fi
  ;;
*)
  echo "$usage" >&2
  exit 2
  ;;
esac

if [[ -n "$report" ]]; then
  code=0
  uv run --locked --no-sync pip-audit --locked "$work" --progress-spinner off \
    --format json --output "$report" || code=$?
  # pip-audit ends with 1 when it found something and also when it broke, so the report has to
  # agree: it has packages, none was skipped, and there is a finding only if the code is 1.
  jq --exit-status --argjson code "$code" '
    .dependencies
    | length > 0 and all(has("vulns")) and $code == (if any(.vulns != []) then 1 else 0 end)
  ' "$report" >/dev/null
  exit 0
fi

# The four orjson advisories have no fixed release: 3.13.0, the latest orjson, is affected, and
# lfx requires orjson, so it cannot be left out. Remove the --ignore-vuln lines once an orjson
# release fixes them.
# CVE-2026-137940 (Pillow) has no fixed release either: 13.0.0, the latest, is affected, and lfx
# requires Pillow. The crash is in ImageMath, which this package does not use. Remove its line
# once a Pillow release fixes it.
# osv-scanner.toml ignores the same advisories: change both together.
uv run --locked --no-sync pip-audit --strict --disable-pip --require-hashes \
  --progress-spinner off --requirement "$tree" \
  --ignore-vuln PYSEC-2026-4403 \
  --ignore-vuln PYSEC-2026-4404 \
  --ignore-vuln PYSEC-2026-4405 \
  --ignore-vuln PYSEC-2026-4406 \
  --ignore-vuln CVE-2026-137940
