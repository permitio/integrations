# Releasing @permitio/n8n-nodes-permitio

Pushing a tag named `n8n-nodes-permitio-v<version>` runs
`.github/workflows/n8n-nodes-permitio-publish.yaml`. It checks the tag, runs the checks and tests of
`n8n-nodes-permitio.yaml`, and publishes the archive they built to
[npm](https://www.npmjs.com/package/@permitio/n8n-nodes-permitio) with a provenance statement. Then
it attests the archive and its dependency inventory, compares npm's copy with the tested archive, and
creates a GitHub release.

## Release a version

1. In a pull request, set `version` in `package.json`. In [CHANGELOG.md](CHANGELOG.md), rename
   "Unreleased" to the version and give it the release date. A version ending in `-alpha.N`,
   `-beta.N` or `-rc.N` goes to that npm dist-tag instead of `latest`.
2. CI runs n8n's package scanner on the build. n8n verifies a version only if it passes the current
   scanner, so also run the newest one:

   ```sh
   cd n8n-nodes-permitio
   pnpm build
   npx @n8n/scan-community-package .
   ```

3. Merge the pull request once its checks pass.
4. As a repository admin, tag the merged commit on `main`, from the repository root. The script is
   the workflow's own check, so a wrong tag stops here. For version 0.3.0:

   ```sh
   git switch main
   git pull --ff-only
   .github/scripts/check-release-tag.sh n8n-nodes-permitio n8n-nodes-permitio-v0.3.0
   git tag n8n-nodes-permitio-v0.3.0
   git push origin n8n-nodes-permitio-v0.3.0
   ```

5. In the workflow run, check that its commit is the one you tagged and is on
   [`main`](https://github.com/permitio/integrations/commits/main), then approve the `npm` deployment.
6. Scan the published version too. The scanner downloads this repository at the commit in the
   provenance statement, finds this folder by its package name, and lints it and the npm archive:

   ```sh
   npx @n8n/scan-community-package @permitio/n8n-nodes-permitio
   ```

7. n8n lists this package as a verified node, and pins the versions it reviewed. Submit the new
   version in the [n8n Creator Portal](https://creators.n8n.io/nodes).

If a job fails for a temporary reason, re-run the failed jobs. If npm accepted the archive but the
publish job still failed, re-run all jobs: the workflow finds the same archive on npm and skips the
upload. npm never accepts the same version twice, so a fix to the code needs a new version and a new
tag.

## One-time setup

All three are needed before the first tag. The workflow that runs is the one in the tagged commit, so
its own checks can't stop someone who edits it: the environment and the tag rule do. Add the trusted
publisher last, when the release is ready to tag: npm expires a new one if nothing is published with
it [within 2 days](https://docs.npmjs.com/trusted-publishers).

1. **GitHub environment.** `npm`, in the
   [environment settings](https://github.com/permitio/integrations/settings/environments), with
   required reviewers, deployments from release tags only, and no secrets.
2. **Tag rule.** The "Release tags" ruleset, in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules), lets only repository
   admins create release tags.
3. **npm trusted publisher.** As an owner of the package, open its
   [access settings](https://www.npmjs.com/package/@permitio/n8n-nodes-permitio/access) and add a
   GitHub Actions trusted publisher:

   | Field                | Value                             |
   | -------------------- | --------------------------------- |
   | Organization or user | `permitio`                        |
   | Repository           | `integrations`                    |
   | Workflow filename    | `n8n-nodes-permitio-publish.yaml` |
   | Environment name     | `npm`                             |
   | Allowed actions      | `npm publish`                     |

   Before the first tag, remove every other trusted publisher of the package and revoke any npm token
   that can publish it, so that this workflow is the only way to publish.
