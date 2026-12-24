# Working on Permit.io for Strapi

- Use the Node.js version in `.nvmrc`, pnpm pinned by `package.json` and the committed lockfile.
  Start with `pnpm install --frozen-lockfile --ignore-scripts` here and `prek install` in the
  repository root.
- Keep Strapi admin UI in `admin/src` and server-side enforcement in `server/src`. Check
  `server/src/gate/`, which `server/src/register.ts` installs, when changing how policies are
  applied. Include behavioral tests for allow, deny and failure paths.
- Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build`,
  `pnpm pack --ignore-scripts --out plugin.tgz`, `pnpm run verify plugin.tgz` and, from the
  repository root, `prek run --all-files`. Use `pnpm format` to apply fixes.
- After a change to authorization or synchronization, also run `pnpm e2e`, and check that `README.md`
  still says what the plugin does. npm and the Strapi Marketplace show it, so use absolute links.
- The workflows are `../.github/workflows/permit-strapi*.yaml`. After editing one, or a script in
  `scripts/`, run `node --test scripts/*.test.mjs`. Pin actions by full SHA and disable persisted
  checkout credentials. CI and the weekly scan, `scripts/security-scan.sh`, share
  `scripts/audit.sh`.
- Keep API keys, JWTs, webhooks and other credentials out of code, logs and test fixtures.
  Never use production data for development. [Report security issues privately](../SECURITY.md).
- Keep version changes and publishing separate from routine development. See
  [CONTRIBUTING.md](CONTRIBUTING.md) for setup and [RELEASING.md](RELEASING.md) for releases.
