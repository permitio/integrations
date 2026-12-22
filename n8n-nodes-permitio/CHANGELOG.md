# Changelog

Versions up to 0.2.3 were released from
[permitio/n8n-nodes-permitio](https://github.com/permitio/n8n-nodes-permitio/releases). Later
versions are released from [permitio/integrations](https://github.com/permitio/integrations/releases).

## 0.3.0 (2026-12-22)

Saved workflows and credentials from 0.2.3 keep working. The operations, fields, credential and PDP
requests are the same. Before you update, check these points:

- **Failed checks.** With **On Error** set to **Continue**, a failed **Check** now returns
  `allow: false` next to `error`. In 0.2.3 it returned only `error`, and an **If** condition that
  compares with `false` sent that item down the "allowed" path. In n8n 1.123 and 3.6, these
  conditions did so, with strict and loose type validation:
  - With the true output as the "allowed" path: `{{ $json.allow }}` **is not equal to** `false`, as a
    Boolean or as text, and `{{ $json.allow !== false }}` **is true**.
  - With the false output as the "allowed" path: `{{ $json.allow }}` **is equal to** `false`, as a
    Boolean or as text, and `{{ $json.allow === false }}` **is true**.
  - The same Boolean comparisons in version 1 of the **If** node.

  If a workflow uses one of them, change it to `{{ $json.allow === true }}`. If it finds failed
  checks by a missing `allow`, look for `error` instead. **Continue (using error output)** still gives
  only `error`, and so do the two lookups, which have no `allow` field.
- **Check answers.** A **Check** response whose `allow` isn't `true` or `false` is now a failed
  check. In 0.2.3 the node passed it on unchanged. A Permit PDP always sends one of the two.
- **Error text.** With **On Error** set to continue, a failed item used to carry the upstream error
  in its `error` field, such as `Authorization failed`. It is now a message with only the HTTP
  status, such as `Permit PDP request failed with status 401.`, so that request details can't reach
  later nodes. If a workflow compares the text, check whether `error` exists instead.
- **PDP URL.** The credential's URL must be an HTTP or HTTPS address without a username, password,
  query string or fragment, and the node no longer follows redirects. If your URL redirects, for
  example from HTTP to HTTPS, enter the final URL.
- **Response format.** If a lookup gets an array, from a PDP or a proxy in front of it, the node
  outputs one item per object, and none for an empty array. Before, it returned the whole array as
  one item. A response that isn't an object or an array of objects is now an error. The Permit PDP
  answers all three operations with a single object, so its output doesn't change.
- **Resource Attributes (JSON)** must be a JSON object. Other JSON values are now an error.
- **n8n and Node.js.** The node needs n8n 1.85 or later. The minimum Node.js version rose from 20.15
  to 20.19. CI runs the package with fake PDP answers in the official images of n8n 1.85, 1.123, 2.50
  and 3.6. Workflows saved with 0.2.3 were run by hand in the same images, before and after the
  update.

Also in this version:

- An n8n AI Agent can use the node as a tool. See the [README](README.md#use-it-as-an-ai-agent-tool).
- The credential has an icon. Its **API Key** and **PDP URL** are marked as required, and **Resource
  Types** no longer is.
- If a field's expression fails, the error names the field, without n8n's text, which can quote data
  from the item.
- The package is published from GitHub Actions with a provenance statement, and its source moved to
  [permitio/integrations](https://github.com/permitio/integrations/tree/main/n8n-nodes-permitio).

## [0.2.3](https://github.com/permitio/n8n-nodes-permitio/releases/tag/0.2.3)

Updated the installation guide, credential setup and expense approval example.

## [0.2.2](https://github.com/permitio/n8n-nodes-permitio/releases/tag/0.2.2)

Added resource attributes for attribute-based checks and a resource key for checks on
specific resource instances.

## [0.2.1](https://github.com/permitio/n8n-nodes-permitio/releases/tag/0.2.1)

Switched PDP requests to n8n's authenticated HTTP helper.

## [0.2.0](https://github.com/permitio/n8n-nodes-permitio/releases/tag/0.2.0)

Updated package metadata and the dependency lockfile.

## [0.1.0](https://github.com/permitio/n8n-nodes-permitio/releases/tag/0.1.0)

Introduced the Permit community node and credential.
