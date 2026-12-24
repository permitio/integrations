#!/usr/bin/env bash
# The weekly security scan (.github/workflows/security.yaml): `npm audit` of three sets
# of packages, each with its own report.
#
#   package.json  what package-lock.json pins, dev tools included
#   example.json  what example/package-lock.json pins
#   latest.json   what `npm install` of the published package gives a new project today
#
# The Slack action has no format for `npm audit`, so the reports are in its `findings`
# format: https://github.com/permitio/actions/blob/main/slack-notify/docs/reports.md
# Findings do not fail the scan; the message shows them. Run it from the package
# folder. It needs no `npm ci`. Its work folder is left in RUNNER_TEMP (or TMPDIR),
# which the runner discards.
#
# Usage: security-scan.sh <new-folder>
#
# Exit codes: 0 every scan completed, with or without findings; 1 a scan did not
# complete and has no report, or the folder exists already; 2 the arguments are wrong.
set -euo pipefail

if (($# != 1)); then
  echo "usage: security-scan.sh <new-folder>" >&2
  exit 2
fi
# Not `mkdir -p`: a report of an earlier scan must not pass for one of this scan.
mkdir "$1"
out=$(realpath "$1")
scripts=$(dirname "$(realpath "$0")")
package=$(jq -er .name package.json)
work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/permit-prisma-scan.XXXXXX")

# An object for each package with an advisory: {"<name>": [<every version of it>]}.
published_versions() {
  local names name
  names=$(jq -r '.vulnerabilities[] | select(any(.via[]; type == "object")) | .name' "$1") || return 1
  for name in ${names}; do
    npm view "${name}" versions --json | jq --arg name "${name}" '{($name): ([.] | flatten)}' ||
      return 1
  done
}

# npm lists the same advisory once for each of its ranges, and does not say which of the
# installed versions it is about or, for every advisory, which version fixes it. So the
# versions come from the lockfile, and the fix is the lowest published release above
# them that the advisory does not cover.
# shellcheck disable=SC2016 # The variables are jq's.
to_findings='
  # A version as a value that jq sorts as semver does.
  def version:
    capture("^v?(?<release>[0-9.]+)(-(?<pre>[^+]+))?")
    | [ (.release | split(".") | map(tonumber) + [0, 0, 0] | .[:3]),
        .pre == null,
        (.pre // "" | split(".") | map(tonumber? // .)) ];

  # Whether a version is in a range such as ">=1.0.0 <1.2.3 || <0.2.1".
  def is_in($range):
    version as $version
    | any($range | split("||")[];
        all(scan("(<=|>=|<|>|=)? *v?([0-9][^ ,]*)");
          (.[1] | version) as $bound
          | if .[0] == "<" then $version < $bound
            elif .[0] == "<=" then $version <= $bound
            elif .[0] == ">" then $version > $bound
            elif .[0] == ">=" then $version >= $bound
            else $version == $bound end));

  $audit[0] as $audit
  | ($versions | add) as $versions
  | {critical: "CRITICAL", high: "HIGH", moderate: "MEDIUM", low: "LOW", info: "LOW"} as $severities
  | [ $audit.vulnerabilities[]
      | .name as $package
      | (.nodes | map($lock[0].packages[.].version) | unique_by(version)) as $installed
      | .via | map(objects) | group_by(.url)[]
      | (map(.range) | join(" || ")) as $range
      | ($installed | map(select(is_in($range)))) as $affected
      | .[0]
      | if $affected == [] then error("\(.url) covers no installed version") else . end
      | { severity: ($severities[.severity] // "UNKNOWN"),
          ids: [.url | split("/") | last],
          url, title,
          package: $package,
          installed: $affected,
          fix: ($affected
            | map(version as $from
              | $versions[$package]
              | map(select((contains("-") | not) and version > $from and (is_in($range) | not)))
              | min_by(version) | values)
            | if . == [] then null else unique_by(version) | join(", ") end),
          where: [$where] }
        + if (.cvss.score // 0) > 0 then {score: .cvss.score} else {} end ]
  | if $status != (if . == [] then 0 else 1 end) then
      error("npm audit exited \($status) and reported \(length) advisories")
    else . end
  | {scanned: "\($audit.metadata.dependencies.total) packages", incomplete: [], findings: .}
'

# Audits the package-lock.json in <folder> and writes <name>.json. <where> tells the
# reader of the message where the packages are.
scan() {
  local name=$1 folder=$2 where=$3 status=0
  local audit=${work}/${name}-audit.json versions=${work}/${name}-versions.json
  local report=${work}/${name}.json
  (cd "${folder}" && "${scripts}/npm-audit.sh" "${audit}") || status=$?
  if ((status == 2)); then
    return 1
  fi
  published_versions "${audit}" >"${versions}" || return 1
  jq -n --slurpfile audit "${audit}" --slurpfile lock "${folder}/package-lock.json" \
    --slurpfile versions "${versions}" --argjson status "${status}" --arg where "${where}" \
    "${to_findings}" >"${report}" || return 1
  mv "${report}" "${out}/" || return 1
  jq -r --arg name "${name}" '"\($name): \(.scanned), \(.findings | length) findings."' \
    "${out}/${name}.json"
}

# Outside this folder, so that the cooldown in .npmrc and the overrides in package.json
# do not apply, as they do not for a user.
scan_latest() {
  mkdir "${work}/install" || return 1
  echo '{"private": true}' >"${work}/install/package.json"
  (cd "${work}/install" && npm install --package-lock-only --no-audit --no-fund "${package}") ||
    return 1
  scan latest "${work}/install" "npm install ${package}"
}

failed=()
scan package . permit-prisma/package-lock.json || failed+=(package)
scan example example permit-prisma/example/package-lock.json || failed+=(example)
scan_latest || failed+=(latest)
if ((${#failed[@]} > 0)); then
  echo "::error title=Security scan did not complete::No report for: ${failed[*]}."
  exit 1
fi
