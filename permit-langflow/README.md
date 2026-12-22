# permit-langflow

[Permit.io](https://www.permit.io) access control components for [Langflow](https://www.langflow.org):

| Component         | What it does                                                                              | Permit call                                               |
| ----------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| JWT Validator     | Verifies an RS256 JWT against a JWKS endpoint and outputs its `sub` claim as the user key | none                                                      |
| Permissions Check | Asks the PDP whether the user may do an action on a resource; Allowed and Denied outputs  | `permit.check()`                                          |
| Data Protection   | Keeps the resource IDs the user may do an action on                                       | `permit.bulk_check()`, or `permit.get_user_permissions()` |

Docs: [Secure a Langflow app with Permit.io](https://docs.permit.io/ai-security/integrations/langflow).
For the flight-booking example, with flows, a policy and Docker Compose, that installs this
package, see
[permitio/examples/ai-langflow-tutorial](https://github.com/permitio/examples/tree/main/ai-langflow-tutorial).
For a RAG demo, see
[permitio/examples/ai-langflow-rag-demo](https://github.com/permitio/examples/tree/main/ai-langflow-rag-demo).

## Install

Install it into the Python environment Langflow runs in:

```
pip install permit-langflow
```

It needs Python 3.11.5 or later and Langflow 1.13.4 or later (it imports from `lfx`, Langflow's
component library).

## Load the components in Langflow

Langflow loads custom components from the folders on `LANGFLOW_COMPONENTS_PATH`.
`python -m permit_langflow` prints the package's folder:

```
LANGFLOW_COMPONENTS_PATH="$(python -m permit_langflow)" langflow run
```

Langflow then lists **JWT Validator**, **Permissions Check** and **Data Protection** under
**permit**. To keep other custom components, add the folder to the list (separated by `:` on
Linux and macOS).

To fill the API Key fields from the environment, set `PERMIT_API_KEY` and
`LANGFLOW_VARIABLES_TO_GET_FROM_ENVIRONMENT=PERMIT_API_KEY`: the API Key fields name the Langflow
global variable `PERMIT_API_KEY` by default. **PDP URL** defaults to `PERMIT_PDP_URL`, or
`http://localhost:7766`; **JWKS URL** defaults to `PERMIT_JWKS_URL`, or
`http://localhost:8080/jwks.json`.

The policies that use attribute-based (ABAC) rules need a local PDP; the Cloud PDP does not
evaluate them:

```
docker run -p 127.0.0.1:7766:7000 --env PDP_API_KEY=<your key> permitio/pdp-v2:0.9.16
```

The classes can also be imported to build flows in code:

```python
from permit_langflow import (
    DataProtectionComponent,
    JWTValidatorComponent,
    PermissionsCheckComponent,
)
```

## The components

### JWT Validator

| Input     | Display name | Description                                                                |
| --------- | ------------ | -------------------------------------------------------------------------- |
| jwt_token | JWT Token    | The JWT to verify. RS256 only; it needs a `kid` header and a `sub` claim.  |
| jwks_url  | JWKS URL     | The JWKS endpoint, for example `https://<your-idp>/.well-known/jwks.json`. |

Output **User ID** (`user_id`): the token's `sub` claim. It verifies the signature with the key
whose `kid` the token names, and the expiry when the token has one. A token that fails, or whose
`sub` is empty, raises a `ValueError` that names the reason, and the flow stops.

### Permissions Check

| Input    | Display name | Description                                                  |
| -------- | ------------ | ------------------------------------------------------------ |
| user_key | User ID      | The user key, usually from JWT Validator.                    |
| action   | Action       | The action, for example `search`.                            |
| resource | Resource     | A resource type (`flight`) or an instance (`flight:fl-100`). |
| tenant   | Tenant       | Optional tenant key. Empty: the default tenant.              |
| pdp_url  | PDP URL      | The PDP's URL.                                               |
| api_key  | API Key      | The environment API key the PDP is connected to.             |

It asks the PDP once per run (`permit.check()`) and has two outputs:

- **Allowed**: `Permission granted for <user> to <action> on <resource>`.
- **Denied**: `Permission denied for <user> to <action> on <resource>`.

Only the output that matches the PDP's answer goes on. Langflow does not run the components that
only the other output leads to. A PDP that cannot be reached raises an error, and the flow stops.

There are two ways to wire it. Connect **Denied** in both: a denied user gets no answer from a flow
that connects only **Allowed**.

- **Directly**: connect **Allowed** to what only an allowed user may start, such as an agent or an
  API Request, and **Denied** to the Chat Output that refuses.
- **Through an If-Else**, to send an allowed user's own message on: connect **Allowed** to its
  **Text Input**, the allowed answer to **Case True** and **Denied** to **Case False**. Set
  **Operator** to `contains` and **Match Text** to `Permission granted`: the outputs carry text, not
  a boolean. If-Else runs for every user and picks the answer. What feeds **Case True** without
  coming from **Allowed** runs for every user too, so put a step that only an allowed user may
  start behind the If-Else's **True** output.

A component connected to both **Allowed** and **Denied** runs for every user.

Do not freeze Permissions Check, or a component before it. Langflow answers a frozen component from
its cache: the PDP is not asked, the next user gets the last user's result, and no branch stops.

### Data Protection

| Input         | Display name  | Description                                        |
| ------------- | ------------- | -------------------------------------------------- |
| user_key      | User ID       | The user key, usually from JWT Validator.          |
| action        | Action        | The action, for example `read`.                    |
| resource_type | Resource Type | The resource type, for example `document`.         |
| filter_ids    | Filter IDs    | Resource keys to check, a list or comma-separated. |
| pdp_url       | PDP URL       | The PDP's URL.                                     |
| api_key       | API Key       | The environment API key the PDP is connected to.   |

Output **Allowed IDs** (`allowed_ids`): the keys the user may do the action on, comma-separated, or
`no allowed IDs` when there are none. It is never empty, because a filter can take an empty value
for "no filter". No Permit key has a space, so a filter that uses `equals`, `contains`, `starts with`
or `ends with` lets no record through on that text. One that uses `not equals` or `not contains` lets
every record through, so do not enforce the permission with those.

With Filter IDs it checks those keys in one `permit.bulk_check()`, which evaluates every kind of
rule. Without, it lists the instances from `permit.get_user_permissions()`, which only covers what
the user's roles reach (RBAC and ReBAC): an ABAC policy needs Filter IDs.

## Upgrading from 0.2.1

0.2.2 needs Langflow (`lfx`) 1.13.4 or later. Older releases cap pypdf below its fixed version.

A saved flow keeps the code of its components, so installing 0.2.2 does not change the flows you
have. A flow that you do not update still runs the steps connected directly to **Allowed** for a
denied user, with an empty text. Open each flow in Langflow and click **Update** on its Permit
components (or **Update All**), which keeps their values and connections. For a flow file that you
deploy, export the updated flow again.

Then check the flow:

- **A component connected to Allowed no longer runs for a denied user.** Before, it ran with an
  empty text. In the same way, a component connected to **Denied** no longer runs for an allowed
  user.
- **An If-Else that takes only Allowed no longer runs for a denied user**, so its **False** output
  gives no answer. Connect **Denied** to its **Case False**. A flow that already does, as in the
  docs and the example, answers as before.
- **Data Protection outputs `no allowed IDs`** instead of an empty text. Change a step that looks
  for an empty text.
- **JWT Validator rejects a token whose `sub` is empty.**

## Upgrading from 0.2.0

0.2.1 raises the minimums, so that no allowed install has a known vulnerability:

- Langflow (`lfx`) 1.12.10 or later, except 1.13.0. Older releases cap pillow, filelock and
  setuptools below their fixed versions.
- Python 3.11.5 or later. The fixed soupsieve releases need it.

The components themselves are unchanged.

## Upgrading from 0.1.0

The 0.1.0 wheel on PyPI held no modules, so nothing imported from it. If you copied the
components from the source repository instead, 0.2.0 changes:

- Langflow 1.10.3 or later, Python 3.11 or later, and Permit SDK 3. The components import from
  `lfx`, not `langflow`.
- Permissions Check and Data Protection take the user in `user_key` (display name still
  **User ID**). On a Langflow component, `self.user_id` is the signed-in Langflow user, so the
  old `user_id` input never reached the PDP.
- The components' type names are `PermitJWTValidator`, `PermitPermissionsCheck` and
  `PermitDataProtection`. Flows saved with 0.1.0 need the components put in again.
- Data Protection outputs a comma-separated string instead of a list.
- JWT Validator raises `ValueError` for every token it rejects.
- PDP URL defaults to `PERMIT_PDP_URL` or `http://localhost:7766` instead of the Cloud PDP.

## Security

- Permissions Check and Data Protection send the Permit API key to the PDP with every check.
  Keep the key in a Langflow global variable or the environment, not in a saved flow. The
  default PDP URL, `http://localhost:7766`, is plain HTTP: reach a PDP on another host over
  HTTPS.
- JWT Validator accepts only RS256 tokens that carry a `sub` claim, and fetches the signing keys
  from the JWKS URL. Serve the JWKS over HTTPS: whoever can change it can sign tokens the
  component accepts. The default, `http://localhost:8080/jwks.json`, is for local development.
- A flow is only as strict as its wiring: put every step that needs the permission behind
  Permissions Check's **Allowed** output or the If-Else's **True** output, and filter records with
  Data Protection's IDs before they reach the model. Do not freeze the Permit components.

Report a vulnerability as the
[security policy](https://github.com/permitio/integrations/blob/main/SECURITY.md) describes.

## Development

[CONTRIBUTING.md](https://github.com/permitio/integrations/blob/main/permit-langflow/CONTRIBUTING.md)
has the setup, linting and tests.

The tests run each component against a real JWKS server and real RS256 tokens, with the Permit
SDK mocked, run flows with Langflow's own graph engine, and load the components folder the way
Langflow does.

[CHANGELOG.md](https://github.com/permitio/integrations/blob/main/permit-langflow/CHANGELOG.md)
lists the changes in each version, and
[RELEASING.md](https://github.com/permitio/integrations/blob/main/permit-langflow/RELEASING.md)
describes how to publish one.

## License

MIT. See [LICENSE](https://github.com/permitio/integrations/blob/main/permit-langflow/LICENSE).
First published in
[permitio/permit-langflow-framework](https://github.com/permitio/permit-langflow-framework).
