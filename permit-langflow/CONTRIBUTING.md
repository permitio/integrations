# Contributing

## Development

Needs [uv](https://docs.astral.sh/uv/). The dev tools, prek among them, are exact pins in the
`dev` dependency group, so `uv sync` installs the versions CI runs. From this folder:

```bash
uv sync                      # .venv with the package and the dev tools, as uv.lock locks them
uv run prek run --all-files  # every hook of this folder on every file, as CI's prek job runs them
```

To run the hooks on every commit, run `prek install` once in the repository root. It runs this
folder's hooks and the root ones: gitleaks, typos, actionlint, zizmor, shellcheck and shfmt.

This folder's hooks run ruff (lint and format), ty, `uv lock --check`, file checks, shellcheck and
shfmt. The ruff and ty hooks run through `uv run --locked`, so they use the versions in `uv.lock`.
Each tool on its own:

```bash
uv run ruff check            # lint: select = ["ALL"] minus the ignores in pyproject.toml
uv run ruff format           # format
uv run ty check              # types, warnings included (error-on-warning)
uv run pytest                # tests
uv run coverage run -m pytest && uv run coverage combine && uv run coverage report
```

Run the uv version pinned in the `dev` group (`uv==...`), so `uv.lock` comes out the same as
in CI. `uv lock` takes only releases at least 7 days old (`exclude-newer` in `[tool.uv]`).

## CI

`.github/workflows/permit-langflow.yaml` runs on every pull request and push to `main` that changes
this folder, and inside the release:

- **Locked dependency audit**: pip-audit on every package `uv.lock` pins, by hash
  (`scripts/audit-deps.sh`, which holds the advisories it ignores).
- **Floor dependency audit**: the same on the runtime dependencies at the lowest versions
  `pyproject.toml` allows (`--resolution lowest-direct`), on Python 3.11.5 and 3.14: what a
  consumer who already has the floors keeps. Dependabot never raises a floor, so when this
  fails, raise the floor in `pyproject.toml`.
- **prek**: every hook of this folder on every file.
- **Tests**: the locked dependencies on Python 3.11 to 3.14, under coverage.
- **Compatibility**: the ranges in `pyproject.toml` on Python 3.11 to 3.14, once at the lowest
  versions they allow (`--resolution lowest-direct`) and once at the latest.
- **Build**: the wheel and sdist contents, and the wheel installed in a clean venv.
- **Dependency review** (pull requests only).

Once a week, `.github/workflows/security.yaml` runs `scripts/security-scan.sh`: the same audit of the
locked, the latest and the lowest versions, with nothing ignored. It reports to Slack and blocks
nothing.

The **Coverage report** job writes the combined line coverage to the job summary and blocks
nothing. The secret scan, the spelling check and the workflow checks run for the whole repository in
`.github/workflows/repository.yaml`.

## Releasing

See [RELEASING.md](RELEASING.md).
