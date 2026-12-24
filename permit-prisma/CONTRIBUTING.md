# Contributing

## Setup

You need Node.js 22.13 or later; `.nvmrc` names the version CI uses (`nvm use`). Then:

```sh
prek install   # from the repository root: runs its hooks and this folder's on every commit
cd permit-prisma
npm ci
```

`.npmrc` sets the install rules: no install scripts, exact versions for new dependencies, and no
version published less than 7 days ago (install a newer security fix with
`--min-release-age=0`).

## Checks before you commit

| Command                    | What it does                                                           |
| -------------------------- | ---------------------------------------------------------------------- |
| `npm run lint`             | oxlint, at zero warnings                                               |
| `npm run format:check`     | oxfmt (`npm run format` rewrites the files)                            |
| `npm run typecheck`        | TypeScript, strict                                                     |
| `npm test`                 | the unit tests (vitest); `npx vitest run --coverage` gates coverage    |
| `npm run test:integration` | the built package against PostgreSQL (see below)                       |
| `npm run build`            | compiles `src/` to `dist/`                                             |
| `prek run --all-files`     | every hook; from the repository root also gitleaks, typos and the like |

Run them in this folder. CI (`.github/workflows/permit-prisma.yaml`) runs all of them on every pull
request that changes the folder, with the tests on Node.js 22.13.0, 24 and 26 and on the lowest
supported Prisma (6.0.0). It also checks the packed package as a user would install it
(`scripts/check-package.sh`) and audits the lockfile (`scripts/dependency-audit.sh`). Once a week,
`.github/workflows/security.yaml` audits both lockfiles and what an install of the published package
resolves to that day (`scripts/security-scan.sh <new-folder>`).

Source files import each other through `#src/` (package.json `imports`), never by relative path.
Unit tests sit next to the code they test, as `*.test.ts`.

## Integration tests

`test/integration/` runs the built package against PostgreSQL, with a stub PDP.
`npm run test:integration` generates the Prisma Client, pushes the schema to `DATABASE_URL`,
builds, type-checks the tests and runs them. Locally, with a throwaway PostgreSQL container (remove
it with Docker when you are done):

```sh
docker run -d --name permit-prisma-it-postgres -e POSTGRES_PASSWORD=postgres -p 55432:5432 postgres:18
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55432/postgres npm run test:integration
```

CI's Integration job runs them too.

## Examples

`example/` is a separate npm project (Prisma 7, PostgreSQL) with runnable examples; its
README.md says how to run them against a Permit environment. The package's linters and formatter
cover it, and CI's Examples job type-checks it against the built package.

## Releasing

See [RELEASING.md](RELEASING.md).
