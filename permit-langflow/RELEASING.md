# Releasing permit-langflow

Pushing a tag named `permit-langflow-v<version>` runs
`.github/workflows/permit-langflow-publish.yaml`. It checks the tag, runs every check of
`permit-langflow.yaml` on the tagged commit, builds the package once, checks that it holds only
`permit_langflow`, audits the runtime dependencies, publishes to
[PyPI](https://pypi.org/project/permit-langflow/) and creates a GitHub release. The files it
publishes must have the checksums the build recorded.

## Release a version

1. In a pull request, set the version and commit `pyproject.toml` and `uv.lock`. In
   [CHANGELOG.md](CHANGELOG.md), describe the version and give it the release date.

   ```bash
   cd permit-langflow
   uv version --no-sync 0.2.2
   ```

2. Merge the pull request once its checks pass.
3. As a repository admin, tag the merged commit on `main`, from the repository root. The script is
   the workflow's own check, so a wrong tag stops here.

   ```bash
   git switch main
   git pull --ff-only
   .github/scripts/check-release-tag.sh permit-langflow permit-langflow-v0.2.2
   git tag permit-langflow-v0.2.2
   git push origin permit-langflow-v0.2.2
   ```

4. Compare the commit that the workflow run shows with
   [`main`](https://github.com/permitio/integrations/commits/main). It must be the commit on `main`
   that you tagged: a run uses the workflow of its own commit, which can lack these checks. Only
   then approve the `pypi` deployment.

If a job fails for a temporary reason, re-run the failed jobs. PyPI never accepts the same version
twice, so a fix to the code needs a new version and a new tag.

The publish workflow pins uv by version and checksum, because that uv builds the published files.
Bump both by hand, together with the `uv` pin in `pyproject.toml`. The `uv_build` bound in
`[build-system]` must allow the version.

## Verify a release

PyPI holds a [PEP 740](https://peps.python.org/pep-0740/) attestation for the wheel and the sdist,
which names the repository and the workflow that published them:

```bash
uvx pypi-attestations verify pypi --repository https://github.com/permitio/integrations \
  pypi:permit_langflow-0.2.2-py3-none-any.whl
```

Versions 0.2.0 and 0.2.1 were published from
`https://github.com/permitio/permit-langflow-framework`.

## One-time setup

All of this is needed before the first tag. PyPI doesn't check which branch or tag a job ran from,
and the workflow that runs is the one in the tagged commit, so its own checks can't stop someone who
edits it: the environment and the tag rule do. These two already exist and are shared by the
packages in this repository.

1. **GitHub environment** `pypi`, in the
   [environment settings](https://github.com/permitio/integrations/settings/environments):
   - Required reviewers: the people who may approve a release. Admins can't bypass the rules.
   - Deployment branches and tags: a rule of type **tag** per PyPI package, here
     `permit-langflow-v*`, and no branch rule.
   - No secrets.
2. **Tag rule** `Release tags`, in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules): only the Repository
   admin role can create, update or delete a tag.
3. **PyPI trusted publisher.** As an owner of the project, open its
   [publishing settings](https://pypi.org/manage/project/permit-langflow/settings/publishing/) and
   add a GitHub publisher:

   | Field            | Value                          |
   | ---------------- | ------------------------------ |
   | Owner            | `permitio`                     |
   | Repository name  | `integrations`                 |
   | Workflow name    | `permit-langflow-publish.yaml` |
   | Environment name | `pypi`                         |

   Then, still before the first tag, remove the publisher for
   `permitio/permit-langflow-framework` and revoke any API token that can upload this project. Each
   of them can publish a version without this repository's checks.
