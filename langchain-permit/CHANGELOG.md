# Changelog

## Unreleased

The package now lives in
[permitio/integrations](https://github.com/permitio/integrations/tree/main/langchain-permit). Its
API, supported versions and files are unchanged.

## 0.3.0 (2026-12-13)

langchain-permit runs on LangChain 1.x, which has security fixes that the 0.3 line never got.
[Upgrading from 0.2.x](https://github.com/permitio/integrations/tree/main/langchain-permit#upgrading-from-02x)
says what to change.

### Breaking changes

- LangChain 1.x is required: `langchain-core` 1.2.22 or later and `langchain-text-splitters` 1.1.2 or
  later. Projects on LangChain 0.3 must upgrade, or stay on 0.2.0.
- `langchain` is no longer a dependency. The retriever imports from `langchain-classic`, where
  LangChain 1.0 moved `SelfQueryRetriever` and the query constructor.
- `get_relevant_documents` is gone, because LangChain 1.x removed it. Use
  `await retriever.ainvoke(query)`.

### Changed

- Added the dependency `langchain-classic`.
- `langchain-community` is held at 0.4.1. 0.4.2 removed `DatabricksVectorSearch`, which
  `langchain-classic` still imports, so no vector store could build a retriever.

### Security

- These advisories no longer apply with current dependencies: PYSEC-2026-2193 and PYSEC-2026-2562
  (`langchain-core`), PYSEC-2026-77 (`langchain-text-splitters`) and PYSEC-2026-2192 (`langchain`).

## 0.2.0 (2026-12-11)

`PermitSelfQueryRetriever` restricts every search to the documents the user may access, on every
query, and refuses vector store setups that could drop that restriction. The JWT and permission check
tools fail closed. See the security advisory
[GHSA-j83h-rr3q-35x6](https://github.com/permitio/langchain-permit/security/advisories/GHSA-j83h-rr3q-35x6).
[Upgrading from 0.1.x](https://github.com/permitio/integrations/tree/main/langchain-permit#upgrading-from-01x)
says what to change.

### Breaking changes

- Python 3.11 to 3.13 and the Permit SDK 3.x are required.
- `langchain-openai`, `langchain-chroma`, `chromadb`, `openai`, `tiktoken`, `unstructured`,
  `libmagic`, `python-dotenv`, `jwcrypto` and `langchain-tests` are no longer dependencies.
- `PermitSelfQueryRetriever` is async-only: `invoke`, `batch` and `stream` raise
  `NotImplementedError`.
- A `structured_query_translator` must subclass LangChain's `Visitor`, and the translators of 12
  stores are refused.
- `search_kwargs` may not set a key that would replace or drop the permission filter.
- A returned document without a permitted `id_field` value makes the query raise `RuntimeError`.
- `from_permit_client` takes only `permit_client` positionally, and doesn't call Permit.
- A retriever without a Permit client raises `RuntimeError` on every query.
- `enable_limit=True` takes effect.
- `PermitSelfQueryRetriever.api_key` is a pydantic `SecretStr`.
- `PermitEnsembleRetriever`, which could not be constructed, is removed.
- JWT validation requires an `exp` claim.
- `jwks_url` must use https, or plain http to a loopback address without a proxy.
- Each JWT tool caches the JWKS for 5 minutes and starts at most one fetch every 30 seconds.
- `LangchainPermissionsCheckTool` requires a Permit client.
- A failed permission check returns `{"allowed": False, "error": "<exception class name>"}` instead of
  raising.

### Changed

- Added the dependencies `lark`, `requests` and the `crypto` extra of `pyjwt`.
- The demo scripts are no longer in the wheel.

### Security

- The lowest accepted versions of `langchain-core`, `langchain`, `langchain-community`,
  `langchain-text-splitters`, `pyjwt`, `requests` and `dnspython` are past their published CVEs.

## 0.1.4 (2025-03-24)

- Refactored the JWT validation tool.
- Updated `PermitSelfQueryRetriever`.

## 0.1.2 (2025-02-18)

- Cleaned up the tools and removed unused notebooks.

## 0.1.1 (2025-02-16)

Not published on PyPI.

## 0.1.0 (2025-02-16)

First release, with JWT validation against public JWKs.
