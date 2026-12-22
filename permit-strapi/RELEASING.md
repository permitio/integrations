# Releasing @permitio/permit-strapi

Pushing a tag named `permit-strapi-v<version>` runs
`.github/workflows/permit-strapi-publish.yaml`. It

1. checks the tag, audits the dependencies, runs the tests, builds the package once and keeps that
   archive with its software bill of materials (SBOM),
2. compares the version with [npm](https://www.npmjs.com/package/@permitio/permit-strapi), and stops
   if it is older than the latest one or already there with other content,
3. waits for approval, and publishes the archive with provenance,
4. downloads the package from npm and compares it byte for byte with the archive,
5. attests the SBOM and creates a GitHub release.

Only stable versions can be released.

## Release a version

1. In a pull request, set the version and commit `package.json`. In [CHANGELOG.md](CHANGELOG.md),
   describe the version and give it the release date.

   ```bash
   cd permit-strapi
   npm version 2.0.1 --no-git-tag-version
   ```

2. Run `pnpm e2e`, described in [CONTRIBUTING.md](CONTRIBUTING.md). CI does not run it.
3. Merge the pull request once its checks pass.
4. As a repository admin, tag the merged commit on `main`, from the repository root. The script is
   the workflow's own check, so a wrong tag stops here.

   ```bash
   git switch main
   git pull --ff-only
   .github/scripts/check-release-tag.sh permit-strapi permit-strapi-v2.0.1
   git tag permit-strapi-v2.0.1
   git push origin permit-strapi-v2.0.1
   ```

5. Approve the `npm` deployment in the workflow run. The summary of the run shows the SHA-256 of the
   archive.

The Strapi Marketplace shows the newest version on npm by itself.

## When a job fails

If the reason is temporary, re-run the failed jobs. A re-run uses the same archive, and uploads
nothing when npm already has it. npm never accepts the same version twice, so a fix to the code needs
a new version and a new tag.

To compare npm with the archive again later, run
[permit-strapi verify npm](https://github.com/permitio/integrations/actions/workflows/permit-strapi-verify-npm.yaml)
from `main` with the ID of the completed release run. It uploads nothing. The archive is kept for 30
days.

## One-time setup

All three are needed before the first tag. The workflow that runs is the one in the tagged commit, so
its own checks can't stop someone who edits it: the environment and the tag rule do. Both already
exist and are shared by the packages in this repository.

1. **GitHub environment** `npm`, in the
   [environment settings](https://github.com/permitio/integrations/settings/environments):
   - Required reviewers: the people who may approve a release.
   - Deployment branches and tags: a rule of type **tag** per npm package, here `permit-strapi-v*`,
     and no branch rule.
   - No secrets.
2. **Tag rule** `Release tags`, in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules): only the Repository
   admin role can create, update or delete a tag.
3. **npm trusted publisher.** As an owner of the package, open its
   [settings](https://www.npmjs.com/package/@permitio/permit-strapi/access) and add a GitHub Actions
   publisher:

   | Field                | Value                        |
   | -------------------- | ---------------------------- |
   | Organization or user | `permitio`                   |
   | Repository           | `integrations`               |
   | Workflow filename    | `permit-strapi-publish.yaml` |
   | Environment name     | `npm`                        |
   | Allowed actions      | `npm publish`                |

   Then remove the publisher for `permitio/permit-strapi`, and under "Publishing access" require
   two-factor authentication and disallow tokens.
