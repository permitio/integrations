# Releasing permit-fastmcp

Pushing a tag named `permit-fastmcp-v<version>` runs
`.github/workflows/permit-fastmcp-publish.yaml`. It checks the tag, runs the tests, builds the
package once, publishes it to [PyPI](https://pypi.org/project/permit-fastmcp/) and creates a GitHub
release.

## Release a version

1. In a pull request, set the version and commit `pyproject.toml` and `uv.lock`. In
   [CHANGELOG.md](CHANGELOG.md), describe the version and give it the release date.

   ```bash
   cd permit-fastmcp
   uv version 0.2.2
   ```

2. Merge the pull request once its checks pass.
3. As a repository admin, tag the merged commit on `main`, from the repository root. The script is
   the workflow's own check, so a wrong tag stops here.

   ```bash
   git switch main
   git pull --ff-only
   .github/scripts/check-release-tag.sh permit-fastmcp permit-fastmcp-v0.2.2
   git tag permit-fastmcp-v0.2.2
   git push origin permit-fastmcp-v0.2.2
   ```

4. Check that the commit of the workflow run is the one you tagged on
   [`main`](https://github.com/permitio/integrations/commits/main), then approve the `pypi`
   deployment.

If a job fails for a temporary reason, re-run the failed jobs. PyPI never accepts the same version
twice, so a fix to the code needs a new version and a new tag.

## One-time setup

All three are needed before the first tag. The workflow that runs is the one in the tagged commit, so
its own checks can't stop someone who edits it: the environment and the tag rule do. Both already
exist and are shared by the packages in this repository.

1. **GitHub environment** `pypi`, in the
   [environment settings](https://github.com/permitio/integrations/settings/environments):
   - Required reviewers: the people who may approve a release.
   - Deployment branches and tags: a rule of type **tag** per PyPI package, here
     `permit-fastmcp-v*`, and no branch rule.
   - No secrets.
2. **Tag rule** `Release tags`, in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules): only the Repository
   admin role can create, update or delete a tag.
3. **PyPI trusted publisher.** As an owner of the project, open its
   [publishing settings](https://pypi.org/manage/project/permit-fastmcp/settings/publishing/) and add
   a GitHub publisher:

   | Field            | Value                         |
   | ---------------- | ----------------------------- |
   | Owner            | `permitio`                    |
   | Repository name  | `integrations`                |
   | Workflow name    | `permit-fastmcp-publish.yaml` |
   | Environment name | `pypi`                        |

   Then remove the publishers for `permitio/examples` and `permitio/permit-fastmcp`, and revoke the
   API tokens that can upload this project.
