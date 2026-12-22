# Permit.io for n8n

Use Permit in an n8n workflow to check a permission, look up a user's permissions or find
people who can approve a request. The node sends each input item to your Permit
[Policy Decision Point (PDP)][pdp] and returns its decision or lookup results.

[Install the package][npm] · [Permit quickstart][quickstart] · [Example workflow][workflow] ·
[Contribute][contributing] · [Security][security]

## Install and connect

The node needs n8n 1.85 or later on Node.js 20.19 or later. If you update from 0.2.3, read the
[changelog][changelog] first.

1. In an n8n instance that allows community packages, install
   `@permitio/n8n-nodes-permitio`. Use [n8n's installation guide][install] for your deployment.
2. Add a **Permit** node to a workflow and create a **Permit API** credential.
3. Paste the API key for your [Permit environment][dashboard] into **API Key**. Enter just
   the key. The credential adds the bearer prefix.
4. Set **PDP URL** to `https://cloudpdp.api.permit.io` or the base URL of your own PDP.
   Save the credential and select it in the node.

Use the final URL of a trusted PDP. The node sends your credential to this address, so keep the
URL out of incoming workflow data. Use HTTPS across networks. Omit embedded credentials, query
strings, fragments and endpoint names such as `/allowed`. The node disables redirects.

For a self-hosted PDP, check that the n8n worker can reach it. In separate containers,
`localhost` refers to the worker's own container. Use a private service address on a shared
network. You can keep the PDP off the public internet.

## Check an expense submission

Suppose your Permit environment has an `expense` resource and a `submit` action. Configure a
test user who can submit expenses and a second user who cannot. Add a **Manual Trigger**,
connect **Permit**, then add an **If** node.

| Permit field | Example | Meaning |
| --- | --- | --- |
| Operation | `Check` | Evaluate one decision |
| User | `employee-42` | The user's key in Permit |
| Action | `submit` | The action to attempt |
| Resource | `expense` | The resource type |
| Tenant | `default` | The tenant that owns the expense |
| Resource Key | `expense-184` | Optional instance key for a particular expense |

Run the workflow once for each user. An allowed decision can look like this.

```json
{ "allow": true }
```

In the **If** node, use the Boolean expression `{{ $json.allow === true }}`. Connect only
the true branch to the protected action. A denied decision has `allow: false`. If the PDP
cannot be reached, the workflow should stop or take a separate error path. Never treat an
error or missing decision as permission.

### Add attributes or relationships

For attribute-based access control (ABAC), turn on **Enable ABAC** in **Check**. The node
reads the current input item's `body` and sends its fields as resource attributes. Here is an
example item from a trusted step that has verified the employee and the expense.

```json
{
  "employeeKey": "employee-42",
  "body": { "expense_amount": 1500, "category": "travel" }
}
```

Set **User** to `{{ $json.employeeKey }}`. Use the attribute names and types defined by your
policy. Build `body` from validated fields before running the node. A raw webhook payload can
contain sensitive fields or let a caller claim a different identity or amount.

For relationship-based access control (ReBAC), set **Resource Key** to the identifier of the
specific instance whose relationships Permit should evaluate. Keep the type in **Resource**.

## Look up permissions or approvers

| Operation | Example inputs | PDP endpoint |
| --- | --- | --- |
| **Check** | `employee-42`, `submit`, `expense` | `POST /allowed` |
| **Get User Permissions** | `employee-42`, `expense,document` | `POST /user-permissions` |
| **Get Authorized Users** | `approve`, `expense`, `default` | `POST /authorized_users` |

- **Get User Permissions** takes a user key. **Resource Types** accepts a comma-separated
  filter. Leave it empty to omit the filter.
- **Get Authorized Users** takes an action, resource type and tenant. **Resource Attributes
  (JSON)** accepts an object like `{"expense_amount": 1500}`. Use `{}` for no attributes.
- Both lookups have an **Enable ABAC** switch to request attribute-aware results from the PDP.
  The authorized-users lookup reads attributes from its JSON field, independently of `body`.

The node keeps the PDP's object fields intact. In a lookup, a top-level array of objects produces
one n8n item per object, each linked to its original input, and an empty array produces none. Nested
results, such as a map of users, stay together. Inspect that map before routing an approval.

By default an item error stops execution. If you enable continuation on error, a failed
request produces an item with an `error` field, and a failed **Check** also has `allow: false`.
Route those items before processing results.
Check the selected credential, network route and input types if a request fails. The message holds
the HTTP status if there was one, and no other details from the response:

| Message | Likely cause |
| --- | --- |
| `failed with status 401` or `403` | The API key is wrong or belongs to another environment |
| `failed with status 404`, or a 3xx status | The PDP URL is wrong or redirects |
| `failed without an HTTP status` | The n8n worker can't reach the PDP |
| `returned an unexpected response` | The PDP URL isn't a Permit PDP. A **Check** answer must have `allow` as `true` or `false` |

To tell a failed check from a denied one, look for `error`, or set **On Error** to **Continue (using
error output)** to send failed items to their own branch. Items on that branch have no `allow` field.
Always compare `allow` with `true`. A condition such as `allow` **is not equal to** `false` also
accepts an item without the field.

The two lookups never return `allow`. A failed lookup returns one item with only `error`, and a lookup
that finds nobody or no permissions can still return an item, for example with an empty `users` map.
So an item that arrives, or a missing `error`, doesn't mean access. Look for the exact user or
permission in the result, and treat a missing one as no. To decide on access, use **Check**.

### Use it as an AI Agent tool

You can connect the node to the **Tool** input of an n8n **AI Agent**, for example so that the agent
can look up who may approve a request. This needs no extra n8n setting: n8n 1.85, 1.123, 2.50 and
3.6 all offer the node as a tool without `N8N_COMMUNITY_PACKAGES_ALLOW_TOOL_USAGE`.

The model gets control of a field only if you use `$fromAI()` in it, which n8n's button for letting
the model define a field also does. That works for every field except **Operation**. Your API key
covers the whole Permit environment, so the PDP doesn't limit whom or what the model asks about.
Decide it field by field:

| Operation | Set these yourself | The model may fill in |
| --- | --- | --- |
| **Check** | User, Tenant, Action, Resource | Resource Key |
| **Get User Permissions** | User | Resource Types |
| **Get Authorized Users** | Tenant, Action, Resource Type | Resource Attributes (JSON) |

If the model chooses **User**, a prompt can make it read another person's permissions. If it chooses
the action and resource type, it can list the users behind any permission. A blank **Tenant** means
the `default` tenant, so make sure that an expression there always has a value.

- Enter a fixed value, or an expression that names an earlier node, such as
  `{{ $('Verify user').first().json.employeeKey }}`. Don't use `$json` in the fields you set
  yourself. In a tool, it can hold arguments that the model wrote.
- Run the agent for one user per execution. In a tool, n8n resolves an expression for the first item
  only, so a check for a second item would use the first item's user.
- Leave **Enable ABAC** off in **Check**. A tool has no verified item to read attributes from, so the
  node refuses the request.
- Set **On Error** to **Continue**. Otherwise, depending on the version of the **AI Agent** node, a
  failed request can stop the workflow or reach the model without a reason.

A tool result is only information for the model. To protect an action, check the permission with a
**Permit** node and an **If** node in front of it, outside the agent.

## Run the project locally

The host n8n installation provides `n8n-workflow`. For development, use Node.js from `.nvmrc`
and pnpm from `package.json`. Clone [permitio/integrations][repository] and run these commands.

```sh
cd n8n-nodes-permitio
pnpm audit --audit-level=moderate
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
pnpm build
pnpm test:consumer
```

The tests use synthetic data and require no Permit credential. See [Contributing][contributing]
for development checks and [Releasing][releasing] for the release process.

Each [release from this repository][releases] attaches the npm archive as `node.tgz`. To check where
it was built, pass its local path to the GitHub CLI.

```sh
gh attestation verify ./node.tgz --repo permitio/integrations
```

## Resources

[Permission checks][check] · [User permissions][permissions] · [Authorized users][users] ·
[Report a bug][issues] · [MIT license][license]

[npm]: https://www.npmjs.com/package/@permitio/n8n-nodes-permitio
[install]: https://docs.n8n.io/integrations/community-nodes/installation/
[dashboard]: https://app.permit.io
[quickstart]: https://docs.permit.io/quickstart/
[pdp]: https://docs.permit.io/concepts/pdp/overview/
[check]: https://docs.permit.io/how-to/enforce-permissions/check/
[permissions]: https://docs.permit.io/how-to/enforce-permissions/user-permissions/
[users]: https://docs.permit.io/how-to/enforce-permissions/authorized-users/
[workflow]: https://github.com/permitio/integrations/blob/main/n8n-nodes-permitio/assets/permit-n8n-workflow.png
[issues]: https://github.com/permitio/integrations/issues
[repository]: https://github.com/permitio/integrations
[releases]: https://github.com/permitio/integrations/releases
[contributing]: https://github.com/permitio/integrations/blob/main/n8n-nodes-permitio/CONTRIBUTING.md
[releasing]: https://github.com/permitio/integrations/blob/main/n8n-nodes-permitio/RELEASING.md
[changelog]: https://github.com/permitio/integrations/blob/main/n8n-nodes-permitio/CHANGELOG.md
[license]: https://github.com/permitio/integrations/blob/main/n8n-nodes-permitio/LICENSE.md
[security]: https://github.com/permitio/integrations/blob/main/SECURITY.md
