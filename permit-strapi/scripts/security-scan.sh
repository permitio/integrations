#!/usr/bin/env bash
set -euo pipefail

# Writes the reports of the weekly scan into a folder: "locked" is the lockfile, and "latest" is
# what an install of the plugin resolves to today, without this repository's waiting time for new
# versions. The Slack message lists the findings, so they are no failure. A scan that did not
# complete is one, after the other scan ran.
#
# Usage: security-scan.sh <folder>
out="${1:?Name the folder for the reports}"
mkdir -p "$out"
RUNNER_TEMP=$(mktemp -d "${RUNNER_TEMP:?Set RUNNER_TEMP to a temporary directory}/scan.XXXXXXXX")
export RUNNER_TEMP

# audit.sh exits 1 on findings, which only a complete scan can have.
status=0
bash scripts/audit.sh || (($? == 1)) || status=2
pnpm_config_minimum_release_age=0 bash scripts/audit.sh package.json || (($? == 1)) || status=2
for scanner in pnpm-audit trivy; do
  cp "$RUNNER_TEMP/$scanner.json" "$out/$scanner-locked.json" || status=2
  cp "$RUNNER_TEMP/consumer/$scanner.json" "$out/$scanner-latest.json" || status=2
done
exit "$status"
