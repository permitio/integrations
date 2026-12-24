#!/usr/bin/env bash
# Scans every lockfile of the repository with osv-scanner and writes its JSON report to <report>.
#
# The empty configuration takes the place of every osv-scanner.toml, so the report also has the
# advisories we accepted. The weekly message marks those (accepted-findings.py).
# osv-scanner passes over a file it doesn't know, so a lockfile in git without a package in the
# report is an error.
#
# Usage: .github/scripts/scan-lockfiles.sh <report>
#
# The step output `exit-code` is the one of osv-scanner: 0 without a finding, 1 with one.
# Exit codes: 0 every lockfile was read, with or without findings; 2 the scan did not complete.
set -euo pipefail

fail() {
	echo "::error title=Lockfile scan::The scan did not complete: $*"
	exit 2
}

[[ $# -eq 1 ]] || fail "usage: scan-lockfiles.sh <report>"
report=$1
mkdir -p "$(dirname "$report")"

code=0
osv-scanner scan source --recursive --config /dev/null --all-packages --format json . \
	>"$report" || code=$?
echo "exit-code=$code" >>"${GITHUB_OUTPUT:-/dev/null}"
[[ $code -le 1 ]] || fail "osv-scanner ended with $code."

names='[.-]lock(b|file)?(\.[a-z]+)?$|(^|/)(npm-shrinkwrap\.json|pylock[^/]*\.toml|go\.mod)$'
lockfiles=$(git ls-files | grep -E "$names") || fail "git has no lockfile."
read_files=$(jq -r --arg root "$PWD/" \
	'.results[] | select(.packages != []) | .source.path | ltrimstr($root)' "$report")
missed=$(grep -Fxv -f <(echo "$read_files") <<<"$lockfiles" || true)
[[ -z $missed ]] || fail "osv-scanner read no package of ${missed//$'\n'/, }."
echo "osv-scanner read all $(wc -l <<<"$lockfiles" | tr -d ' ') lockfiles."
