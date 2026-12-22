# Changelog

## 0.2.2 (2026-12-22)

### What changes for existing flows

A saved flow keeps the code of its components. Until you open it in Langflow and click **Update** on
its Permit components, it still runs the steps connected directly to **Allowed** for a denied user,
with an empty text.
[Upgrading from 0.2.1](https://github.com/permitio/integrations/tree/main/permit-langflow#upgrading-from-021)
says what to check.

- Permissions Check stops the branch of the output that does not apply. A component that only
  **Allowed** leads to no longer runs for a denied user, and one that only **Denied** leads to no
  longer runs for an allowed user. Before, both ran, one of them with an empty text.
- An If-Else that takes **Allowed** but not **Denied** no longer runs for a denied user, so the flow
  gives no answer. Connect **Denied** to its **Case False**. Flows wired as in the docs answer as
  before.
- Data Protection outputs `no allowed IDs` instead of an empty text when the PDP allows none, so
  that a filter further down does not let every record through.
- JWT Validator rejects a token whose `sub` claim is empty.

Not changed: Langflow answers a frozen Permissions Check, or a frozen component before it, from its
cache, so a denied user can get the last user's "allowed". Do not freeze them.

### Requirements

- Langflow (`lfx`) 1.13.4 or later. Older releases cap pypdf below its fixed version.

### Fixed

- A graph that runs again asks the PDP again, instead of reusing the answer of the last run.

### Other changes

- The package now lives in
  [permitio/integrations](https://github.com/permitio/integrations/tree/main/permit-langflow).

## 0.2.1 (2026-12-13)

Raises the minimums, so that no allowed install had a known vulnerability with a fix. The components
are unchanged.

- Langflow (`lfx`) 1.12.10 or later, except 1.13.0. Older releases cap pillow, filelock and
  setuptools below their fixed versions.
- Python 3.11.5 or later. The fixed soupsieve releases need it.

## 0.2.0 (2026-12-12)

The first release that holds the components: the 0.1.0 wheel had no modules.
[Upgrading from 0.1.0](https://github.com/permitio/integrations/tree/main/permit-langflow#upgrading-from-010)
says what changes for components copied from the source repository.

### Breaking changes

- Langflow 1.10.3 or later, Python 3.11 or later, and Permit SDK 3. The components import from
  `lfx`, not `langflow`.
- Permissions Check and Data Protection take the user in `user_key`, not `user_id`.
- The components' type names are `PermitJWTValidator`, `PermitPermissionsCheck` and
  `PermitDataProtection`.
- Data Protection outputs a comma-separated string instead of a list.
- JWT Validator raises `ValueError` for every token it rejects.
- PDP URL defaults to `PERMIT_PDP_URL` or `http://localhost:7766` instead of the Cloud PDP.

## 0.1.0 (2025-03-02)

First version on PyPI.
