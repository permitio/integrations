#!/usr/bin/env bash
# Runs `npm audit` on the package-lock.json in the working directory and writes npm's
# JSON report to a file. It reads the lockfile only, so it needs no `npm ci`. A report
# that is not whole, or that read no package, is an error and not a clean result.
# dependency-audit.sh and security-scan.sh both use it.
#
# Usage: npm-audit.sh <report>
#
# Exit codes: npm's own, which is 0 without a finding and 1 with one; 2 the audit did
# not complete or read no package, or the arguments are wrong.
set -euo pipefail

if (($# != 1)); then
  echo "usage: npm-audit.sh <report>" >&2
  exit 2
fi
report=$1

did_not_complete() {
  echo "::error title=Dependency audit did not complete::$1"
  exit 2
}

# npm audit exits 1 both on findings and on errors, so the JSON decides which. With
# the level `info`, every finding makes it exit 1.
status=0
errors=$(npm audit --package-lock-only --audit-level=info --json 2>&1 >"${report}") || status=$?
if ! jq -e '.metadata.dependencies.total' "${report}" >/dev/null 2>&1; then
  did_not_complete "npm audit returned no report: $(jq -r '.error.summary // empty' \
    "${report}" 2>/dev/null) ${errors//$'\n'/ }"
fi
if (($(jq '.metadata.dependencies.total' "${report}") == 0)); then
  did_not_complete "npm audit read no package from package-lock.json."
fi
exit "${status}"
