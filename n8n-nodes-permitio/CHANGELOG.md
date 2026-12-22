# Changelog

Versions up to 0.2.3 were released from
[permitio/n8n-nodes-permitio](https://github.com/permitio/n8n-nodes-permitio/releases). Later
versions are released from [permitio/integrations](https://github.com/permitio/integrations/releases).

## Unreleased

- Requires Node.js 24.11 or later in the 24.x line, or Node.js 26 or later. Earlier versions
  required Node.js 20.15.
- The PDP URL must be an HTTP or HTTPS address without credentials, a query string or a fragment.
  Requests to the PDP no longer follow redirects.
- A failed PDP request returns a fixed message instead of the upstream error.
- When the PDP returns an array of objects, the node outputs one item per object.
- The credential's API key and PDP URL are required, and **Resource Types** is optional.
- The source code moved to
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
