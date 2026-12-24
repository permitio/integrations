# Security policy

## Reporting a vulnerability

Report vulnerabilities in this repository privately, through GitHub: open the repository's
**Security** tab and choose **Report a vulnerability**. Please don't open a public issue or pull
request for a security problem.

Include the package and its version, what an attacker could do, and the steps to reproduce it.

## Weekly scan

Every Monday `.github/workflows/security.yaml` looks for known vulnerabilities in every lockfile and
in what an install of each package brings, for unsafe workflows, and for secrets in the whole
history. It also reads the open code scanning and Dependabot alerts. Permit.io's security channel
gets one message about all of it.

An advisory that has no fix yet is accepted in an `osv-scanner.toml` next to its lockfile, with a
reason and an end date. The message says when that date comes near, and when it has passed.

A maintainer starts the whole scan with `gh workflow run security.yaml`. To scan one package, run
`scripts/security-scan.sh <new folder>` in the package's folder. To scan every lockfile, run
`osv-scanner scan source --recursive .` in the root.

## Scope

The published packages in this repository, their dependencies and the repository's CI and release
workflows are in scope. Security fixes go into a package's newest version.
