#!/usr/bin/env bash
# Looks for known vulnerabilities in the dependencies, for the weekly scan
# (.github/workflows/security.yaml). Run it from the package's folder.
# Usage: security-scan.sh OUT
# Creates the folder OUT, with one JSON report of pip-audit for each set of versions:
#   locked.json  everything uv.lock pins, the dev tools included
#   latest.json  what `pip install langchain-permit` gets today: the newest allowed versions
#   lowest.json  the lowest versions pyproject.toml allows, on the oldest supported Python
# The last two are resolved as a user's installer does it, without the settings in [tool.uv].
# Exits with 0 when every scan completed, with or without findings. Nothing is ignored here.
set -euo pipefail

if [[ $# -ne 1 ]]; then
	echo "Usage: $0 OUT" >&2
	exit 2
fi
out=$1
# Fails when OUT exists, so a report of an earlier run is never taken for one of this run.
mkdir "$out"

requirements=$(mktemp)
trap 'rm -f "$requirements"' EXIT

# audit REPORT: scans $requirements. pip-audit ends with 1 when it found something, but also when it
# could not scan, so the report has to say the same as the exit code. It also has to have packages,
# and none that pip-audit skipped.
audit() {
	local code=0
	uv run --frozen --no-sync pip-audit --disable-pip --require-hashes --progress-spinner off \
		--requirement "$requirements" --format json --output "$1" || code=$?
	jq --exit-status --argjson code "$code" '
		(.dependencies | length > 0 and all(has("vulns")))
		and (if any(.dependencies[]; .vulns != []) then 1 else 0 end) == $code
	' "$1" >/dev/null
}

# scan NAME COMMAND...: scans the requirements that COMMAND prints. They don't go through uv's
# --output-file, because uv keeps the versions that such a file already has.
failed=0
scan() {
	local name=$1
	shift
	echo "Scanning the $name versions."
	if ! "$@" >"$requirements" || ! audit "$out/$name.json"; then
		echo "::error title=Scan did not complete::The $name versions of langchain-permit."
		failed=1
	fi
}

compile=(uv pip compile --quiet --no-config --no-sources --generate-hashes pyproject.toml)

# Installs only pip-audit, and nothing that it scans.
uv sync --frozen --only-group audit
scan locked uv export --quiet --frozen --all-groups --no-emit-project --format requirements-txt
scan latest "${compile[@]}" --resolution highest --python-version 3.13
scan lowest "${compile[@]}" --resolution lowest-direct --python-version 3.11
exit "$failed"
