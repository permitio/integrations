# Working on the Permit n8n node

Use Node.js from `.nvmrc` and the pnpm version in `package.json`. Start with `pnpm audit`
and `pnpm install --frozen-lockfile --ignore-scripts`. See [Contributing](CONTRIBUTING.md)
for hook setup and [Releasing](RELEASING.md) for the release process.

- Keep saved workflow IDs, credential names and `package.json` entry points compatible. The
  n8n host provides `n8n-workflow` at runtime.
- Keep credentials in the n8n credential system. Do not log authorization headers, webhook
  bodies or raw upstream errors. Use synthetic data and local fakes for tests.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck` and `pnpm test`. Then run
  `pnpm build`, `pnpm scan` and `pnpm test:consumer` to verify the package.
- Run `prek run --all-files` from the repository root after workflow changes, and
  `pnpm test:scripts` after changes in `scripts/`. Pin external actions by commit with version
  comments and use the minimum permissions each job needs.
- `scripts/security-scan.sh OUT` is the weekly scan of the lockfile and of the version on npm. It
  fails only when a scan did not complete.
- Keep generated output and archives out of commits. Never publish while testing a change.
