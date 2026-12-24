#!/usr/bin/env bash
# Writes the reports of the weekly scan (.github/workflows/security.yaml) into the folder OUT:
#
#   pnpm-audit.json  the advisories for every package in pnpm-lock.yaml, dev tools included
#   n8n-scan.json    whether the version that npm serves today passes n8n's package scanner. CI runs
#                    the scanner on the source and the build. Only this one checks npm's copy: its
#                    provenance, the source that names, and the archive.
#
# There is no scan of a fresh install, because it brings only the node. n8n provides n8n-workflow,
# and the scanner refuses a version with runtime dependencies.
#
# Run it from the package's folder: scripts/security-scan.sh OUT
#
# Exit codes: 0 both scans completed, with or without findings; 2 one of them did not.
set -euo pipefail

if (($# != 1)); then
  echo "usage: security-scan.sh OUT" >&2
  exit 2
fi
out=$1
name=@permitio/n8n-nodes-permitio
status=0

# did_not_complete TEXT REPORT: the report says why, unless the scanner wrote none.
did_not_complete() {
  local why
  why=$(jq -r '.error.message // .reason // "" | gsub("\\s+"; " ")' "$2" 2>/dev/null) || why=
  echo "::error title=The security scan did not complete::$1 $why"
  status=2
}

mkdir -p "$out"
raw=$(mktemp)
trap 'rm -f "$raw"' EXIT

# Without pnpm-workspace.yaml, so that an advisory it ignores for CI stays in this report. pnpm ends
# with 1 for a finding and for an error, so the report has to agree with the exit code.
report=$out/pnpm-audit.json
code=0
pnpm audit --json --audit-level=info --ignore-workspace >"$report" || code=$?
if packages=$(jq -e --argjson code "$code" '
  select((.advisories | type == "object") and $code == (if .advisories == {} then 0 else 1 end)) |
  select(([.metadata.vulnerabilities[]] | add > 0) == (.advisories != {})) |
  .metadata.totalDependencies | select(. > 0)
' "$report"); then
  echo "pnpm audit read $packages packages."
else
  did_not_complete "pnpm audit ended with $code without a full report." "$report"
fi

# The scanner ends with 0 when the version passed, 2 when it did not and 1 when it could not tell.
# The message reads the result, the reason and the lines, which its report does not have.
report=$out/n8n-scan.json
code=0
{
  pnpm install --frozen-lockfile --ignore-scripts &&
    pnpm exec scan-community-package "$name" --output "$raw" >/dev/null
} || code=$?
jq --arg name "$name" --argjson code "$code" '
  . + if .package != $name or .skippedChecks != [] then
    {result: "error", reason: "It is not a full scan of the version on npm."}
  elif .status == "passed" and $code == 0 then
    {result: "passed"}
  elif .status == "failed" and $code == 2 then
    {result: "found", lines: (
      if .findings == [] then [.message]
      else [.findings[] | "`\(.origin)/\(.file):\(.line)` \(.message)"] end
    )}
  else
    {result: "error", reason: (.message // "")}
  end
' "$raw" >"$report" || true
if version=$(jq -er 'select(.result != "error") | .version' "$report"); then
  echo "n8n's scanner read $name $version."
else
  did_not_complete "n8n's scanner ended with $code without a full report." "$report"
fi

exit "$status"
