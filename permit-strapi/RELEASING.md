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

5. Check that the commit of the workflow run is the one you tagged on
   [`main`](https://github.com/permitio/integrations/commits/main), then approve the `npm`
   deployment. The summary of the run shows the SHA-256 of the archive.

Push the next tag when this run has finished. Only one run can wait for another, so a third tag
cancels the run that is waiting.

The Strapi Marketplace shows the newest version on npm by itself.

## When a job fails

If the reason is temporary, select "Re-run failed jobs". That uses the same archive, and uploads
nothing when npm already has it. npm never accepts the same version twice, so a fix to the code needs
a new version and a new tag.

Don't select "Re-run all jobs" once the archive is on npm. It builds a new archive, and the check
against npm then stops the run if that one "differs from the build".

The job that creates the GitHub release can be re-run too. It publishes the release only after both
files are uploaded. If it was interrupted, also delete the draft that it left. If it says that a
release with the same tag name already exists, the release is complete.

To compare npm with the archive again later, run
[permit-strapi verify npm](https://github.com/permitio/integrations/actions/workflows/permit-strapi-verify-npm.yaml)
from `main` with the ID of the completed release run. It uploads nothing. The archive is kept for 30
days.

## One-time setup

The workflow that runs is the one in the tagged commit, so its own checks can't stop someone who
edits it: the environment and the tag rule do. Both already exist and are shared by the packages in
this repository. The trusted publisher is added right before the first tag.

1. **GitHub environment** `npm`, in the
   [environment settings](https://github.com/permitio/integrations/settings/environments):
   - Required reviewers: the people who may approve a release.
   - Deployment branches and tags: a rule of type **tag** per npm package, here `permit-strapi-v*`,
     and no branch rule.
   - No secrets.
2. **Tag rule** `Release tags`, in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules): only the Repository
   admin role can create, update or delete a tag.
3. **npm trusted publisher.** Add it only when the first release is ready to tag: a new
   publisher [expires][expiry] without a successful publish within 2 days, approval included. Then it
   has to be deleted and added again. As an owner of the package, open its
   [settings](https://www.npmjs.com/package/@permitio/permit-strapi/access), remove any other
   publisher first, and add a GitHub Actions publisher:

   | Field                | Value                        |
   | -------------------- | ---------------------------- |
   | Organization or user | `permitio`                   |
   | Repository           | `integrations`               |
   | Workflow filename    | `permit-strapi-publish.yaml` |
   | Environment name     | `npm`                        |
   | Allowed actions      | select `npm publish`         |

   The workflow runs `npm publish`. Without that selection, a new publisher allows only
   `npm stage publish`, and the upload fails. `npm dist-tag` is not needed. npm doesn't check the
   values when you save them, so compare them with this table.

After the first release from this repository has worked, select "Require two-factor
authentication and disallow tokens" under "Publishing access".

[expiry]: https://docs.npmjs.com/trusted-publishers#trusted-publisher-configuration-expiry
