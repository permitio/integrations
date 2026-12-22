"""Runs each demo script with fakes in place of Permit, OpenAI and the identity provider."""

import json
import time
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm
from langchain_core.embeddings import DeterministicFakeEmbedding
from langchain_core.language_models.fake import FakeListLLM
from permit import Permit
from permit.exceptions import PermitConnectionError

import demo_jwt_validation
import demo_permissions_check
import demo_self_query


@pytest.mark.asyncio
async def test_jwt_demo_prints_the_claims_of_a_valid_token(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwks = {"keys": [{**json.loads(RSAAlgorithm.to_jwk(key.public_key())), "kid": "key-1"}]}
    claims = {"sub": "user-1", "exp": int(time.time()) + 300}
    token = jwt.encode(claims, key, algorithm="RS256", headers={"kid": "key-1"})
    monkeypatch.setattr(
        "langchain_permit.validator.JWTValidator._download_jwks", lambda self, url: jwks
    )
    monkeypatch.setattr(demo_jwt_validation, "JWKS_URL", "https://idp.example/jwks.json")
    monkeypatch.setattr(demo_jwt_validation, "TEST_JWT_TOKEN", token)

    await demo_jwt_validation.main()

    assert f"Decoded Claims: {claims}" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("answer", "printed"),
    [
        (True, "Allowed: user-123 may read Document doc123"),
        (False, "Denied: Permit does not let user-123 read Document doc123"),
        (PermitConnectionError("no PDP"), "the check failed (PermitConnectionError)"),
    ],
)
@pytest.mark.asyncio
async def test_permissions_demo_tells_a_denial_from_a_failed_check(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    answer: bool | Exception,
    printed: str,
) -> None:
    async def check(self: Permit, **query: Any) -> bool:
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(Permit, "check", check)
    monkeypatch.setattr(demo_permissions_check, "PERMIT_API_KEY", "fake-key")

    await demo_permissions_check.main()

    assert printed in capsys.readouterr().out


@pytest.mark.asyncio
async def test_self_query_demo_prints_only_the_permitted_documents(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    async def get_user_permissions(self: Permit, **query: Any) -> dict[str, Any]:
        return {
            f"my_resource:{key}": {"permissions": ["my_resource:view"]} for key in ("doc1", "doc3")
        }

    structured_query = json.dumps({"query": "cats", "filter": "NO_FILTER"})
    monkeypatch.setattr(Permit, "get_user_permissions", get_user_permissions)
    monkeypatch.setattr(
        demo_self_query, "ChatOpenAI", lambda **_: FakeListLLM(responses=[structured_query])
    )
    monkeypatch.setattr(
        demo_self_query, "OpenAIEmbeddings", lambda **_: DeterministicFakeEmbedding(size=8)
    )
    monkeypatch.setenv("PERMIT_API_KEY", "fake-key")

    await demo_self_query.main()

    printed = capsys.readouterr().out
    assert "doc1" in printed
    assert "doc3" in printed
    assert "doc2" not in printed
