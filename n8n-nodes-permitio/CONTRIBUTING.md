# Contributing to Permit.io for n8n

Start a branch from `main` and read the repository's [pull request rules](../CLAUDE.md). Please use
the [private reporting process](../SECURITY.md) for suspected vulnerabilities.

## Set up a checkout

Use Node.js 24.24.0 and pnpm 12.29.0 as pinned in `.nvmrc` and `package.json`, and install
[prek](https://prek.j178.dev). Run these commands from this folder.

```sh
pnpm audit --audit-level=moderate
pnpm install --frozen-lockfile --ignore-scripts
prek install
prek run --all-files
```

The hooks of this folder check the lockfile, code style, types and the release script. Run from the
repository root, `prek run --all-files` also checks workflows, shell scripts, spelling and secrets.
Keep installation scripts disabled and commit `pnpm-lock.yaml` with dependency changes. The
workspace delays new dependency versions for seven days.

## Change and test the node

- `credentials/PermitApi.credentials.ts` defines the credential and its connection check.
- `nodes/Permit/Permit.node.ts` defines the fields, runs each operation and pairs outputs with
  input items. Keep saved operation and parameter IDs stable.
- `nodes/Permit/utils/` maps fields to PDP requests and validates responses. Cover allowed and
  denied decisions, invalid input, empty results and request failures with synthetic fixtures.
- n8n provides its own `n8n-workflow` package at runtime. Keep the development host, overrides
  and any test-only patches out of the published package.

Use `pnpm dev` for a watch build or `pnpm format` to apply formatting. Before opening a
pull request, run the same checks as CI.

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
pnpm scan
pnpm test:consumer
pnpm test:scripts
```

`pnpm scan` runs n8n's own package scanner, which ignores inline lint exceptions. Its warnings about
optional fields are expected: moving a field into a collection would break saved workflows. The
consumer test loads the packaged node and credential. Check both entry points when changing the
build. No real API key is needed.

Once a week, `scripts/security-scan.sh` audits the lockfile again and runs n8n's scanner on the
version that npm serves.

Explain the workflow behavior your pull request changes, how you tested it and any compatibility
impact. Update the [README](README.md) examples alongside changes to node fields or results.

## Release

Merging a pull request does not publish to npm. See [Releasing](RELEASING.md).
