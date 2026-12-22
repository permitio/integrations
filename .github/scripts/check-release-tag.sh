#!/usr/bin/env bash
# Checks that the current commit may be released under a tag named <package>-v<version>: the tag
# matches the name (without the npm scope) and version in the folder's package.json or
# pyproject.toml, and the commit is on origin/main.
#
# Usage: .github/scripts/check-release-tag.sh <package folder> <tag>
set -euo pipefail

if [[ $# -ne 2 ]]; then
	echo "Usage: $0 <package folder> <tag>" >&2
	exit 2
fi
folder=$1
tag=$2

if [[ -f $folder/package.json ]]; then
	manifest=$folder/package.json
	expected=$(jq -er '"\(.name | sub("^@[^/]+/"; ""))-v\(.version)"' "$manifest")
elif [[ -f $folder/pyproject.toml ]]; then
	manifest=$folder/pyproject.toml
	project=$(uv version --project "$folder" --output-format json)
	expected=$(jq -er '"\(.package_name)-v\(.version)"' <<<"$project")
else
	echo "$folder has no package.json or pyproject.toml." >&2
	exit 1
fi
if [[ $tag != "$expected" ]]; then
	echo "Tag '$tag' doesn't match $manifest, which needs '$expected'." >&2
	exit 1
fi

commit=$(git rev-parse HEAD)
if ! git merge-base --is-ancestor "$commit" origin/main; then
	echo "Commit $commit isn't on main. Merge it first, then tag the commit on main." >&2
	exit 1
fi

echo "$tag matches $manifest, and commit $commit is on main."
