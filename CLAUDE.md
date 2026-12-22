# CLAUDE.md

Rules for anyone, human or agent, opening a pull request in this repo.

## Pull requests

- Every pull request names its Linear issue (an ID such as `PER-12345`) in its description, in a
  `## Linear issue` section at the top.
- CI checks this: the "Linear issue" job (`.github/workflows/linear-issue.yaml`) fails unless the
  title or description holds a Linear issue ID.
- Dependabot pull requests are exempt.

## Packages

- One package per folder and one package per pull request, unless a shared file changes.
- A change that users of a package can notice goes into its `CHANGELOG.md`.
- Merging never publishes. A release is a tag, described in the package's `RELEASING.md`.
- Dependencies are locked, and a new version is taken once it is 7 days old, except security fixes.
