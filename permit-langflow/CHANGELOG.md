# Changelog

## Unreleased

The package now lives in
[permitio/integrations](https://github.com/permitio/integrations/tree/main/permit-langflow). The
components are unchanged.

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
