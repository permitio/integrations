# Changelog

## Unreleased

- `permitio` 3.1.0 or later is now required. It was 3.0.0 or later.

## 0.1.1 (2026-12-22)

- The source moved to [permitio/integrations](https://github.com/permitio/integrations/tree/main/permit-prisma).
  The package's links point there.
- The `LICENSE` file is now the MIT license, as `package.json` already said. It was Apache-2.0.
- The code is the same as in 0.1.0.

## 0.1.0 (2026-12-16)

This version fixes security problems in the permission checks of 0.0.1 and 0.0.2, where a user could
get access that your policy doesn't give. Upgrade if you use `enableAutomaticChecks`, and follow
[Migrating from 0.0.x to 0.1.0](https://github.com/permitio/integrations/blob/main/permit-prisma/README.md#migrating-from-00x-to-010).

### Fixed

- Requests shared one user. `prisma.$permit.setUser()` kept one user for the whole Prisma client, so
  requests that ran at the same time could be checked as each other's user. `setUser()` is removed:
  each request sets its own user with `prisma.$forUser()` or `prisma.$permit.withUser()`.
- A query with no user ran without a check. It now throws `PermitError` when `enableAutomaticChecks`
  is on.
- An `upsert` was checked as an update only. It now needs the `create` permission too.
- Automatic checks and `filterQueryResults()` always ran in the tenant `default`. They now run in
  `defaultTenant`.
- With ABAC or ReBAC, an update was checked with the new values only. It is now checked with the
  record's values before the write and after it.
- With ABAC or ReBAC, a `Decimal`, a string in a number field or a filter could meet a numeric
  condition that the real value doesn't meet. Decimals and these strings now reach the PDP as
  numbers, and filters aren't sent.
- With ReBAC, a query without an `id` could be checked as if it were about another record. The
  record's key is now `where.id` only.
- With ReBAC, data filtering could return the wrong record for a resource instance whose key contains
  a colon. Such an instance is now left out.
- `enableDataFiltering` works on models with an `Int` or `BigInt` id, and a checked query can have
  `BigInt` values.

### Added

- Field masking (`fieldMasking`) hides the fields a user may not read and returns the rest of the
  record.
- `createPermitClientExtension` is also a named export.

### Changed

- `enableAutoSync` is replaced by `enableResourceSync` and `enableAttributeSync`.
- `accessControlModel` and the `AccessControlModel` export are removed.
- `enableDataFiltering` filters with every policy model and counts only permissions on single records.
- With resource sync on, a `create`, `update` or `delete` is checked only before it runs.
- A check with a number that is NaN or infinite throws `PermitError`.
- `filterQueryResults()` returns the records you pass it, not `{ type, id, attributes }` objects.
- `createPermitClientExtension()` throws `TypeError` for an empty or malformed token, PDP URL or API
  URL.
- The package is an ES module, and only its root can be imported.
- It needs Node.js 22.13 or later, Prisma 6 or 7, `permitio` 3 and, in a TypeScript project,
  TypeScript 5.3 or later.

## 0.0.2 (2025-05-18)

- With `accessControlModel` set to ReBAC, a query is checked before it runs. In 0.0.1 it wasn't.

## 0.0.1 (2025-05-09)

- First release.
