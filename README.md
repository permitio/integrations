# Permit.io integrations

Packages that add [Permit.io](https://www.permit.io) authorization to frameworks and platforms.
Each package lives in its own folder, with its own README, version, changelog and releases.

| Package | What it adds Permit.io to | Registry |
|---|---|---|
| [langchain-permit](langchain-permit) | [LangChain](https://www.langchain.com) agents and RAG: JWT validation and permission check tools, and a retriever that returns only permitted documents | [PyPI](https://pypi.org/project/langchain-permit/) |
| [n8n-nodes-permitio](n8n-nodes-permitio) | [n8n](https://n8n.io) workflows: permission checks, a user's permissions and the users who may approve a request | [npm](https://www.npmjs.com/package/@permitio/n8n-nodes-permitio) |
| [permit-fastmcp](permit-fastmcp) | [FastMCP](https://gofastmcp.com) servers: which tools, resources and prompts each user may use | [PyPI](https://pypi.org/project/permit-fastmcp/) |
| [permit-langflow](permit-langflow) | [Langflow](https://www.langflow.org) flows: JWT, permission and data-filter components | [PyPI](https://pypi.org/project/permit-langflow/) |
| [permit-prisma](permit-prisma) | [Prisma](https://www.prisma.io) ORM: permission checks, data filtering and field masking on Prisma Client queries | [npm](https://www.npmjs.com/package/@permitio/permit-prisma) |
| [permit-strapi](permit-strapi) | [Strapi](https://strapi.io) 5: what each signed-in user of the REST and GraphQL API may do with your content | [npm](https://www.npmjs.com/package/@permitio/permit-strapi) |

Looking for something else?

- Runnable sample apps: [permitio/examples](https://github.com/permitio/examples)
- SDKs for Node.js, Python, Go, Java, .NET and more:
  [Permit.io SDKs](https://docs.permit.io/sdk/sdks-overview)

## Development

Install [prek](https://prek.j178.dev) and run `prek install` once. The root
`.pre-commit-config.yaml` scans for secrets (gitleaks), checks spelling (typos, configured in
`.typos.toml`) and lints workflows (actionlint, zizmor) and shell scripts (shellcheck, shfmt). A
package's own `.pre-commit-config.yaml` adds its checks, which prek runs from inside its folder.

In CI, `.github/workflows/repository.yaml` runs on every pull request and every push to `main`: the
secret scan, the spelling check, the workflow checks, and osv-scanner on every lockfile. osv-scanner
also runs every Monday. To ignore an advisory that has no fix yet, add it to an `osv-scanner.toml`
next to the lockfile, with a reason and an end date. `.github/workflows/<folder>.yaml` runs one
package's checks when its folder or its workflow changes.

A failed Monday run is posted to Slack with
[slack-notify](https://github.com/permitio/actions/tree/main/slack-notify), in one message that lists
the findings of every lockfile. To change it, edit `config` in the `notify` job; the action's README
describes the options. With `dry-run: true` the action builds the message without posting it.

## Adding a package

1. Put it in a new top-level folder named after the package, without the npm scope, with a README, a
   CHANGELOG, a LICENSE and a `RELEASING.md`.
2. Add `.github/workflows/<folder>.yaml`, filtered to `<folder>/**` and the workflow file itself,
   with every action pinned to a commit SHA.
3. Add the folder's package ecosystem to `.github/dependabot.yml`, and list the package in this
   README.
4. Add `.github/workflows/<folder>-publish.yaml`, as described below.

## Releasing

Each package has its own publish workflow, `.github/workflows/<folder>-publish.yaml`, because npm
and PyPI trust one workflow file per package. It runs on tags named `<package>-v<version>`, which
`.github/scripts/check-release-tag.sh` checks. Publishing uses trusted publishing, so the repository
holds no registry token, and waits for approval in the `npm` or `pypi` environment. Only repository
admins can create tags. The steps are in each folder's `RELEASING.md`.

API keys never go in the repository. gitleaks, with a rule for Permit API keys (`permit_key_…`) in
`.gitleaks.toml`, checks every commit locally and in CI.

## License

MIT, except for [permit-fastmcp](permit-fastmcp), which is Apache-2.0. See [LICENSE](LICENSE) and
each folder's license file.
