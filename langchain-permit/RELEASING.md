# Releasing langchain-permit

Pushing a tag named `langchain-permit-v<version>` runs
`.github/workflows/langchain-permit-publish.yaml`. It checks the tag, runs the tests, builds the
package once, publishes it to [PyPI](https://pypi.org/project/langchain-permit/) and creates a GitHub
release.

## Release a version

1. In a pull request, set the version and commit `pyproject.toml` and `uv.lock`. In
   [CHANGELOG.md](CHANGELOG.md), describe the version and give it the release date.

   ```bash
   cd langchain-permit
   uv version 0.3.1
   ```

2. Merge the pull request once its checks pass.
3. As a repository admin, tag the merged commit on `main`, from the repository root. The script is
   the workflow's own check, so a wrong tag stops here.

   ```bash
   git switch main
   git pull --ff-only
   .github/scripts/check-release-tag.sh langchain-permit langchain-permit-v0.3.1
   git tag langchain-permit-v0.3.1
   git push origin langchain-permit-v0.3.1
   ```

4. Approve the `pypi` deployment in the workflow run.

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
     `langchain-permit-v*`, and no branch rule.
   - No secrets.
2. **Tag rule** `Release tags`, in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules): only the Repository
   admin role can create, update or delete a tag.
3. **PyPI trusted publisher.** As an owner of the project, open its
   [publishing settings](https://pypi.org/manage/project/langchain-permit/settings/publishing/) and
   add a GitHub publisher:

   | Field            | Value                           |
   | ---------------- | ------------------------------- |
   | Owner            | `permitio`                      |
   | Repository name  | `integrations`                  |
   | Workflow name    | `langchain-permit-publish.yaml` |
   | Environment name | `pypi`                          |

   Then remove the publisher for `permitio/langchain-permit`, and revoke any API token that can
   upload this project.
