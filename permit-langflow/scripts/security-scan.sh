#!/usr/bin/env bash
# Writes the reports of the weekly scan (.github/workflows/security.yaml): locked.json, latest.json
# and lowest.json, one for each dependency tree. Run it from the package's folder.
# Usage: security-scan.sh OUT
#   OUT  the folder to create for the reports. It must not exist, so that no report in it is old.
# Ends with 0 when every audit completed, with or without findings.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 OUT" >&2
  exit 2
fi
out="$1"
mkdir "$out"

failed=0
scan() {
  local name="$1"
  shift
  echo "Scanning the $name versions."
  if ! scripts/audit-deps.sh --report "$out/$name.json" "$@"; then
    echo "::error title=Scan did not complete::The $name versions of permit-langflow."
    failed=1
  fi
}

scan locked --all-groups
# The newest and the oldest supported Python. --floor lowers only the direct dependencies, so on
# the newest Python it resolves to versions that these two trees already have.
scan latest --latest 3.14
scan lowest --floor 3.11.5
exit "$failed"
