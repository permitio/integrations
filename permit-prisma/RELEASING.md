# Releasing @permitio/permit-prisma

Pushing a tag named `permit-prisma-v<version>` runs
`.github/workflows/permit-prisma-publish.yaml`. It checks the tag, runs every check of
`permit-prisma.yaml` except the ones for pull requests, builds the package once, checks it as a user
would install it, publishes that file to
[npm](https://www.npmjs.com/package/@permitio/permit-prisma) with provenance and creates a GitHub
release.

## Release a version

1. In a pull request, set the version and commit `package.json` and `package-lock.json`. In
   [CHANGELOG.md](CHANGELOG.md), describe the version and give it the release date.

   ```bash
   cd permit-prisma
   npm version 0.1.1 --no-git-tag-version
   ```

   A version with a prerelease part (`0.2.0-rc.1`) is published under the npm dist-tag `next`, and
   any other version under `latest`.

2. Merge the pull request once its checks pass. Before the first release from this repository, set up
   the npm trusted publisher now (see [One-time setup](#one-time-setup)).
3. As a repository admin, tag the merged commit on `main`, from the repository root. The script is
   the workflow's own check, so a wrong tag stops here.

   ```bash
   git switch main
   git pull --ff-only
   .github/scripts/check-release-tag.sh permit-prisma permit-prisma-v0.1.1
   git tag permit-prisma-v0.1.1
   git push origin permit-prisma-v0.1.1
   ```

4. Open the workflow run and compare its commit with the
   [commits on `main`](https://github.com/permitio/integrations/commits/main): it must be the merged
   commit you tagged. The run's own checks don't prove that, because they come from the tagged commit.
   Then approve the `npm` deployment.

If a job fails for a temporary reason, re-run the failed jobs. npm never accepts the same version
twice, so a fix to the code needs a new version and a new tag.

## One-time setup

All three are needed before the first tag, the third one just before it. The workflow that runs is
the one in the tagged commit, so its own checks can't stop someone who edits it: the environment and
the tag rule do.

1. **GitHub environment** `npm`, in the
   [environment settings](https://github.com/permitio/integrations/settings/environments): it has a
   required reviewer, no secrets, and accepts only the packages' release tags, `permit-prisma-v*`
   among them.
2. **Tag rule** "Release tags", in
   [Rules > Rulesets](https://github.com/permitio/integrations/settings/rules): only repository admins
   can create, move or delete a tag.
3. **npm trusted publisher.** Add it only when the first release is ready to tag: npm expires a new
   publisher unless a publish through it succeeds within 2 days, and the `npm` approval counts in that
   time. If it expires, delete it and add it again. As an owner of the package, open its
   [access settings](https://www.npmjs.com/package/@permitio/permit-prisma/access) and add a GitHub
   Actions publisher:

   | Field                | Value                        |
   | -------------------- | ---------------------------- |
   | Organization or user | `permitio`                   |
   | Repository           | `integrations`               |
   | Workflow filename    | `permit-prisma-publish.yaml` |
   | Environment name     | `npm`                        |
   | Allowed actions      | `npm publish`                |

   Select `npm publish` yourself: a new publisher allows only `npm stage publish` by default, and the
   workflow runs `npm publish`. It doesn't need `npm dist-tag`, because `npm publish --tag` sets the
   dist-tag. npm doesn't check the values when you save them, and they can't be edited later, only
   deleted and added again.

   Before the first tag, also delete every other trusted publisher of the package, such as the one for
   the old `permitio/permit-prisma` repository, and under "Publishing access" choose "Require
   two-factor authentication and disallow tokens". Then only this workflow can publish without a
   maintainer's two-factor sign-in.

   The rules are in npm's [trusted publishing guide](https://docs.npmjs.com/trusted-publishers).
