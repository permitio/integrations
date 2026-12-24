#!/usr/bin/env bash
# Scans the commits of every branch and tag with TruffleHog for secrets that still work, and writes
# where they are to <places>. TruffleHog tries each candidate at the service it is for.
#
# The log and the outputs of a public repository are public, so they get only the number of
# secrets. <places> has the detector, file, line and commit of each one as JSON lines, and never the
# secret. It must not leave the runner either: only the message to the security channel shows it.
#
# Usage: .github/scripts/scan-verified-secrets.sh <places>
#
# The step output `verified` is the number of secrets that still work.
# Exit codes: 0 there is none; 1 there is one or more; 2 the scan did not complete.
set -euo pipefail

fail() {
	echo "::error title=Verified secrets::The scan did not complete: $*"
	exit 2
}

[[ $# -eq 1 ]] || fail "usage: scan-verified-secrets.sh <places>"
places=$1
[[ $(git rev-parse --is-shallow-repository) == false ]] || fail "the clone is shallow."
log=$(mktemp)
trap 'rm -f "$log"' EXIT

code=0
trufflehog git "file://$PWD" --results=verified --json --no-update --fail --fail-on-scan-errors \
	2>"$log" |
	jq -c '(.SourceMetadata.Data.Git | {file, line, commit}) as $git
		| {DetectorName, Verified, SourceMetadata: {Data: {Git: $git}}}' \
		>"$places" 2>/dev/null || code=$?
# 183 is a verified secret. Its place is posted also when the scan stopped after it.
verified=$(jq -s length "$places")
if [[ $verified -gt 0 ]]; then
	echo "verified=$verified" >>"${GITHUB_OUTPUT:-/dev/null}"
	echo "::error title=Verified secrets::Secrets in the history that still work: $verified. The" \
		"message to the security channel has their places. Revoke each one where it was issued."
	exit 1
fi
[[ $code -eq 0 ]] || fail "TruffleHog ended with $code. Run it in a clone to see why."
chunks=$(jq -rR 'fromjson? | select(.msg == "finished scanning") | .chunks' "$log")
[[ ${chunks:-0} -gt 0 ]] || fail "TruffleHog read nothing."
echo "verified=0" >>"${GITHUB_OUTPUT:-/dev/null}"
echo "TruffleHog read $chunks chunks of the history and verified no secret."
