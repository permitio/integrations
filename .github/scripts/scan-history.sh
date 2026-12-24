#!/usr/bin/env bash
# Scans the commits of every branch and tag with gitleaks and writes its SARIF report to <sarif>,
# with the secrets redacted. A finding doesn't fail it: a secret stays in the history after it was
# revoked, so the findings go to code scanning, where they can be closed. Nothing here prints them.
#
# gitleaks ends with 0 when git fails under it, so this compares the number of commits it scanned
# with the number of commits that add text.
#
# Usage: .github/scripts/scan-history.sh <sarif>
#
# The step output `count` is the number of findings.
# Exit codes: 0 the history was scanned, with or without findings; 2 it was not.
set -euo pipefail

fail() {
	echo "::error title=Secret scan::The history was not scanned: $*"
	exit 2
}

[[ $# -eq 1 ]] || fail "usage: scan-history.sh <sarif>"
sarif=$1
mkdir -p "$(dirname "$sarif")"
[[ $(git rev-parse --is-shallow-repository) == false ]] || fail "the clone is shallow."
log=$(mktemp)
trap 'rm -f "$log"' EXIT

gitleaks git --no-banner --no-color --redact --exit-code 0 --report-format sarif \
	--report-path "$sarif" --log-opts="--pretty=medium --full-history --all" . 2>"$log" ||
	fail "gitleaks ended with $?."
if grep -Eq ' (ERR|FTL) ' "$log"; then
	fail "gitleaks logged an error. Run it in a clone to see it."
fi
scanned=$(sed -nE 's/.* ([0-9]+) commits scanned\..*/\1/p' "$log")
commits=$(git log --all --full-history --no-merges --format='commit %h' --numstat |
	awk '/^commit / {new = 1} /^[1-9]/ && new {n++; new = 0} END {print n + 0}') ||
	fail "git can't read it."
[[ ${scanned:-0} -gt 0 && $scanned -ge $commits ]] ||
	fail "gitleaks scanned ${scanned:-0} of $commits commits."

jq -e '[.runs[].results[].locations[].physicalLocation.region.snippet.text]
	| all(. == "REDACTED")' "$sarif" >/dev/null || fail "the report is not redacted."
count=$(jq '[.runs[].results[]] | length' "$sarif")
echo "count=$count" >>"${GITHUB_OUTPUT:-/dev/null}"
echo "gitleaks scanned $scanned commits. Findings: $count."
