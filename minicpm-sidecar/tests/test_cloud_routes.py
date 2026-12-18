"""The gateway's Claude routes: config, status, test, proof, the token check and the health block."""

from __future__ import annotations

import hashlib
import hmac
import logging
import re
import traceback
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import anthropic
import httpcore2
import httpx2
import pytest
from _cloud_fakes import (
    DUMMY_KEY,
    SDK_DETAIL,
    Factory,
    FakeBridge,
    FakeClient,
    FakeLlama,
    sdk_connection_error,
    sdk_error,
    sdk_timeout_error,
)
from fastapi.testclient import TestClient

from gateway import server as server_mod
from gateway.cloud import CloudEngine
from gateway.log_setup import get_logger

TOKEN = "gateway-token-for-tests"
KEY = "sk-ant-api03-route-test-key"
SONNET = "claude-sonnet-5-5"
OPUS = "claude-opus-5-5"


class RecordingEngine(CloudEngine):
    """A real engine that also remembers what `configure` was given."""

    def __init__(self, **kwargs):
        super().__init__(**kwargs)
        self.configured: list[dict] = []

    def configure(self, **config):
        self.configured.append(config)
        super().configure(**config)


@pytest.fixture
def make_client(tmp_path, monkeypatch):
    """Build the gateway app with a stubbed llama-server and return a TestClient for it.

    No lifespan runs (the client is not used as a context manager), so no llama-server or pet bridge starts.
    """
    monkeypatch.delenv("NYX_GATEWAY_TOKEN", raising=False)
    model_path = tmp_path / "model.gguf"
    model_path.write_bytes(b"x")

    def make(**kwargs):
        with patch.object(server_mod, "LlamaServer") as llama:
            llama.return_value = MagicMock(
                health=AsyncMock(return_value={"ok": True}),
                model_path=model_path,
                port=12345,
                alive=True,
                adapter_paths=[],
                last_stderr=[],
            )
            return TestClient(server_mod.build_app(initial_model=model_path, **kwargs))

    return make


@pytest.fixture
def engine():
    return RecordingEngine(client_factory=Factory(FakeClient()))


@pytest.fixture
def client(make_client, engine):
    return make_client(cloud=engine, gateway_token=TOKEN)


AUTH = {"X-Nyx-Token": TOKEN}


def config(**overrides):
    body = {"enabled": True, "api_key": KEY, "model": SONNET, "proxy": None}
    body.update(overrides)
    return body


def configure(client, **overrides):
    response = client.post("/api/cloud/config", json=config(**overrides), headers=AUTH)
    assert response.status_code == 200, response.text
    return response


# --- config and status ---------------------------------------------------


def test_config_then_status_is_ready_and_the_key_is_never_returned(client):
    config_response = configure(client, model=OPUS)
    status_response = client.get("/api/cloud/status")  # no token needed
    health_response = client.get("/api/health")

    assert status_response.status_code == 200
    expected = {
        "enabled": True,
        "configured": True,
        "model": OPUS,
        "state": "ready",
        "reason": None,
        "retry_in_s": 0,
    }
    assert config_response.json() == {"ok": True, "status": expected}
    assert status_response.json() == expected
    assert health_response.json()["cloud"] == expected
    for response in (config_response, status_response, health_response):
        assert KEY not in response.text


def test_disabled_config_is_off(client):
    configure(client, enabled=False)
    assert client.get("/api/cloud/status").json()["state"] == "off"


def test_config_replaces_everything_and_strips_the_key(client, engine):
    configure(client, api_key=f"  {KEY}\n", model=OPUS, proxy="http://proxy.invalid:8080")
    assert engine.configured[-1] == {
        "enabled": True,
        "api_key": KEY,
        "model": OPUS,
        "proxy": "http://proxy.invalid:8080",
    }

    # A second push without a key forgets the first one.
    configure(client, api_key=None)
    assert engine.configured[-1]["api_key"] is None
    assert client.get("/api/cloud/status").json()["state"] == "unconfigured"
    configure(client, api_key="   ")
    assert engine.configured[-1]["api_key"] is None


def test_config_defaults_to_the_default_model(client, engine):
    response = client.post("/api/cloud/config", json={"enabled": True, "api_key": KEY}, headers=AUTH)
    assert response.status_code == 200
    assert engine.configured[-1]["model"] == SONNET
    assert engine.configured[-1]["proxy"] is None


@pytest.mark.parametrize(
    "overrides",
    [
        {"model": "gpt-4"},
        {"model": "claude-"},
        {"model": "Claude-Sonnet"},
        {"model": "claude-sonnet 5"},
        {"model": "claude-sonnet\n"},
        {"model": "claude-" + "a" * 61},
        {"model": 5},
        {"proxy": "ftp://proxy.invalid"},
        {"proxy": "socks5://proxy.invalid:1080"},
        {"proxy": "proxy.invalid:8080"},
        {"proxy": ""},
        {"enabled": "maybe"},
    ],
    ids=repr,
)
def test_invalid_config_is_422_and_changes_nothing(client, engine, overrides):
    configure(client, model=OPUS)
    before = client.get("/api/cloud/status").json()
    configured = len(engine.configured)

    response = client.post("/api/cloud/config", json=config(**overrides), headers=AUTH)

    assert response.status_code == 422
    assert len(engine.configured) == configured
    assert client.get("/api/cloud/status").json() == before


def test_the_model_pattern_accepts_the_longest_name(client):
    configure(client, model="claude-" + "a" * 60)
    assert client.get("/api/cloud/status").json()["model"] == "claude-" + "a" * 60


# --- 422 bodies never echo the key -----------------------------------------


# Bodies that fail validation while carrying the key somewhere pydantic would echo as `input`.
BAD_PROXY = "ftp://user:hunter2@proxy.invalid"
KEY_ECHO_BODIES = {
    "bad proxy": {"enabled": True, "api_key": KEY, "model": SONNET, "proxy": BAD_PROXY},
    "bad model": {"enabled": True, "api_key": KEY, "model": "gpt-4"},
    "missing enabled": {"api_key": KEY, "model": SONNET},
    "key is a list": {"enabled": True, "api_key": [KEY]},
    "key is an object": {"enabled": True, "api_key": {"key": KEY}},
    "body is a list": [KEY],
    "body is a string": KEY,
}
TEST_ROUTE_ECHO_BODIES = {
    "bad proxy": {"api_key": KEY, "proxy": BAD_PROXY},
    "key is a list": {"api_key": [KEY]},
    "key is an object": {"api_key": {"key": KEY}},
    "body is a list": [KEY],
    "body is a string": KEY,
}
TRUNCATED = '{"enabled": true, "api_key": "' + KEY + '", '


def assert_422_without_secrets(response):
    assert response.status_code == 422
    assert KEY not in response.text
    assert "hunter2" not in response.text


@pytest.mark.parametrize("body", KEY_ECHO_BODIES.values(), ids=KEY_ECHO_BODIES.keys())
def test_config_validation_errors_do_not_echo_the_key(client, body):
    assert_422_without_secrets(client.post("/api/cloud/config", json=body, headers=AUTH))


@pytest.mark.parametrize("body", TEST_ROUTE_ECHO_BODIES.values(), ids=TEST_ROUTE_ECHO_BODIES.keys())
def test_test_route_validation_errors_do_not_echo_the_key(client, body):
    assert_422_without_secrets(client.post("/api/cloud/test", json=body, headers=AUTH))


@pytest.mark.parametrize("route", ["/api/cloud/config", "/api/cloud/test"])
def test_a_body_that_is_not_json_is_422_without_the_key(client, route):
    headers = {**AUTH, "Content-Type": "application/json"}
    assert_422_without_secrets(client.post(route, content=TRUNCATED, headers=headers))
    assert_422_without_secrets(client.post(route, content=b"\xff\xfe" + KEY.encode(), headers=headers))


# --- the token -------------------------------------------------------------

REFUSED_HEADERS = {
    "no token": {},
    "wrong token": {"X-Nyx-Token": "not-the-token"},
    "empty token": {"X-Nyx-Token": ""},
    "token with a suffix": {"X-Nyx-Token": TOKEN + "x"},
    "origin null and no token": {"Origin": "null"},
    "a web origin and no token": {"Origin": "http://127.0.0.1:18765"},
}


@pytest.mark.parametrize("headers", REFUSED_HEADERS.values(), ids=REFUSED_HEADERS.keys())
def test_config_and_test_need_the_token(client, engine, headers):
    configure(client, model=OPUS)
    before = client.get("/api/cloud/status").json()
    configured = len(engine.configured)

    for route, body in (
        ("/api/cloud/config", config(enabled=False, api_key=None, model=SONNET)),
        ("/api/cloud/test", {"api_key": KEY, "proxy": None}),
    ):
        response = client.post(route, json=body, headers=headers)
        assert response.status_code == 403
        assert response.json() == {"error": "token required"}

    assert len(engine.configured) == configured
    assert client.get("/api/cloud/status").json() == before


@pytest.mark.parametrize("route", ["/api/cloud/config", "/api/cloud/test"])
def test_the_token_is_checked_before_the_body(client, route):
    response = client.post(route, content="{not json", headers={"Content-Type": "application/json"})
    assert response.status_code == 403
    response = client.post(route, json={"model": 5})
    assert response.status_code == 403


def test_a_gateway_built_without_a_token_refuses_every_config(make_client, engine):
    client = make_client(cloud=engine, gateway_token=None)
    for headers in ({}, {"X-Nyx-Token": ""}, {"X-Nyx-Token": "None"}, AUTH):
        response = client.post("/api/cloud/config", json=config(), headers=headers)
        assert response.status_code == 403
        response = client.post("/api/cloud/test", json={"api_key": KEY}, headers=headers)
        assert response.status_code == 403
    assert engine.configured == []


def test_the_token_defaults_to_the_environment(make_client, engine, monkeypatch):
    monkeypatch.setenv("NYX_GATEWAY_TOKEN", "token-from-the-host")
    client = make_client(cloud=engine)
    assert client.post("/api/cloud/config", json=config(), headers=AUTH).status_code == 403
    response = client.post("/api/cloud/config", json=config(), headers={"X-Nyx-Token": "token-from-the-host"})
    assert response.status_code == 200


def test_the_engine_defaults_to_a_fresh_one(make_client):
    client = make_client(gateway_token=TOKEN)
    assert client.get("/api/cloud/status").json()["state"] == "off"
    assert client.get("/api/health").json()["cloud"]["state"] == "off"


# --- test ------------------------------------------------------------------


def test_the_test_route_returns_the_filtered_models(make_client):
    models = [
        SimpleNamespace(id=OPUS, display_name="Claude Opus 5.5"),
        SimpleNamespace(id="not-a-claude-model", display_name="Other"),
        SimpleNamespace(id="claude-haiku-5-5", display_name=None),
    ]
    factory = Factory(FakeClient(models=models))
    client = make_client(cloud=CloudEngine(client_factory=factory), gateway_token=TOKEN)

    response = client.post(
        "/api/cloud/test", json={"api_key": f" {KEY} ", "proxy": "http://proxy.invalid:8080"}, headers=AUTH
    )

    assert response.status_code == 200
    assert response.json() == {
        "ok": True,
        "models": [
            {"id": OPUS, "display_name": "Claude Opus 5.5"},
            {"id": "claude-haiku-5-5", "display_name": "claude-haiku-5-5"},
        ],
    }
    assert factory.calls == [(KEY, "http://proxy.invalid:8080")]
    assert KEY not in response.text


@pytest.mark.parametrize(
    ("error", "code", "message"),
    [
        (sdk_error(401), "auth", "Anthropic rejected the API key."),
        (sdk_error(402), "billing", "The Anthropic account has a billing problem."),
        (sdk_connection_error(), "network", "Could not reach Anthropic."),
    ],
    ids=["auth", "billing", "network"],
)
def test_the_test_route_reports_a_failure_with_a_fixed_sentence(make_client, error, code, message):
    engine = RecordingEngine(client_factory=Factory(FakeClient(models_error=error)))
    client = make_client(cloud=engine, gateway_token=TOKEN)
    configure(client)
    before = client.get("/api/cloud/status").json()

    response = client.post("/api/cloud/test", json={"api_key": KEY}, headers=AUTH)

    assert response.status_code == 200
    assert response.json() == {"ok": False, "code": code, "message": message}
    assert KEY not in response.text
    assert DUMMY_KEY not in response.text  # the key the SDK exception itself carries
    assert SDK_DETAIL not in response.text
    # A candidate key that fails must not change the saved config's state.
    assert client.get("/api/cloud/status").json() == before


@pytest.mark.parametrize("body", [{}, {"api_key": ""}, {"api_key": "   "}, {"api_key": KEY, "proxy": "ftp://x"}])
def test_the_test_route_validates_its_body(client, body):
    response = client.post("/api/cloud/test", json=body, headers=AUTH)
    assert response.status_code == 422
    assert KEY not in response.text


# --- the key's shape ---------------------------------------------------------

# Each is wrong for one reason only; the length is in range unless the case is about length.
MISPASTED = {
    "a password": "hunter2",
    "19 characters": "sk-ant-" + "a" * 12,
    "301 characters": "sk-ant-" + "a" * 294,
    "a space inside": "sk-ant-api03-AAAAAAAAAA BBBBBBBBBB",
    "a newline inside": "sk-ant-api03-AAAAAAAAAA\nBBBBBBBBBB",
    "a tab inside": "sk-ant-api03-AAAAAAAAAA\tBBBBBBBBBB",
    "a non-ASCII letter": "sk-ant-api03-\u00e9AAAAAAAAAABBBBBBBBBB",
    "an upper-case prefix": "SK-ANT-api03-AAAAAAAAAABBBBBBBBBB",
    "another token": "ghp_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
}
ACCEPTED = {
    "the shortest": "sk-ant-" + "a" * 13,
    "the longest": "sk-ant-api03-FAKE-" + "b" * 282,
    "punctuation": "sk-ant-api03-FAKE-~!#%^&*()_+=[]{}|;:,.<>?/",
}


def assert_no_part_of(response, value):
    for part in value.split():
        assert part not in response.text


@pytest.mark.parametrize("value", MISPASTED.values(), ids=MISPASTED.keys())
def test_config_refuses_a_mis_pasted_secret_without_echoing_it(client, engine, value):
    configure(client, model=OPUS)
    before = client.get("/api/cloud/status").json()
    configured = len(engine.configured)

    response = client.post("/api/cloud/config", json=config(api_key=f" {value}\n"), headers=AUTH)

    assert response.status_code == 422
    assert_no_part_of(response, value)
    assert len(engine.configured) == configured
    assert client.get("/api/cloud/status").json() == before


@pytest.mark.parametrize("value", MISPASTED.values(), ids=MISPASTED.keys())
def test_the_test_route_refuses_a_mis_pasted_secret_without_echoing_it(make_client, value):
    factory = Factory(FakeClient())
    client = make_client(cloud=CloudEngine(client_factory=factory), gateway_token=TOKEN)

    response = client.post("/api/cloud/test", json={"api_key": f" {value}\n"}, headers=AUTH)

    assert response.status_code == 422
    assert_no_part_of(response, value)
    assert factory.calls == []  # no client was built, so nothing could reach Anthropic


@pytest.mark.parametrize("value", ACCEPTED.values(), ids=ACCEPTED.keys())
def test_config_and_the_test_route_accept_the_shape_of_a_key(make_client, value):
    factory = Factory(FakeClient())
    engine = RecordingEngine(client_factory=factory)
    client = make_client(cloud=engine, gateway_token=TOKEN)

    assert client.post("/api/cloud/config", json=config(api_key=f" {value}\n"), headers=AUTH).status_code == 200
    assert engine.configured[-1]["api_key"] == value
    assert client.post("/api/cloud/test", json={"api_key": value}, headers=AUTH).status_code == 200
    assert [key for key, _ in factory.calls] == [value]


def test_config_still_takes_no_key_and_a_blank_key_as_none(client, engine):
    configure(client, api_key=None)
    configure(client, api_key="  \n")
    assert [c["api_key"] for c in engine.configured] == [None, None]


# --- proof -----------------------------------------------------------------

NONCE = "ab" * 16
NONCE_ERROR = {"error": "nonce must be 16 to 64 hex characters"}


def expected_proof(nonce: str, token: str = TOKEN) -> str:
    """The documented proof, computed here and not by the gateway's own helper."""
    return hmac.new(token.encode(), b"nyx-gateway-proof-v1:" + nonce.encode(), hashlib.sha256).hexdigest()


def test_the_proof_is_the_documented_hmac_and_never_the_token(client):
    response = client.get("/api/cloud/proof", params={"nonce": NONCE})

    assert response.status_code == 200
    assert response.json() == {"proof": expected_proof(NONCE)}
    assert TOKEN not in response.text
    assert NONCE not in response.text


def test_different_nonces_give_different_proofs(client):
    other = "cd" * 16
    first = client.get("/api/cloud/proof", params={"nonce": NONCE}).json()["proof"]
    second = client.get("/api/cloud/proof", params={"nonce": other}).json()["proof"]
    assert first != second
    assert second == expected_proof(other)


@pytest.mark.parametrize("nonce", ["a" * 16, "f" * 64, "0123456789abcdef"], ids=["16", "64", "all digits"])
def test_the_proof_accepts_the_shortest_and_longest_nonce(client, nonce):
    response = client.get("/api/cloud/proof", params={"nonce": nonce})
    assert response.status_code == 200
    assert response.json() == {"proof": expected_proof(nonce)}


@pytest.mark.parametrize("token", [None, ""], ids=["no token", "empty token"])
def test_a_gateway_without_a_token_has_no_proof(make_client, engine, token):
    client = make_client(cloud=engine, gateway_token=token)
    response = client.get("/api/cloud/proof", params={"nonce": NONCE})

    assert response.status_code == 503
    assert response.json() == {"error": "no gateway token"}
    assert "proof" not in response.text
    assert NONCE not in response.text


BAD_NONCES = {
    "empty": "",
    "not hex": "zz" * 16,
    "15 characters": "a" * 15,
    "65 characters": "a" * 65,
    "upper case": "AB" * 16,
    "trailing newline": NONCE + "\n",
    "inner space": "ab" * 8 + " " + "ab" * 8,
    "non-ascii digits": "\u0660" * 16,
}


@pytest.mark.parametrize("nonce", BAD_NONCES.values(), ids=BAD_NONCES.keys())
def test_the_proof_refuses_a_malformed_nonce_without_echoing_it(client, nonce):
    response = client.get("/api/cloud/proof", params={"nonce": nonce})

    assert response.status_code == 400
    assert response.json() == NONCE_ERROR
    assert "proof" not in response.text
    assert TOKEN not in response.text


def test_the_proof_refuses_a_missing_nonce(client):
    response = client.get("/api/cloud/proof")
    assert response.status_code == 400
    assert response.json() == NONCE_ERROR


@pytest.mark.parametrize(
    "headers",
    [{}, {"Origin": "null"}, {"Origin": "http://evil.example"}, {"X-Nyx-Token": "not-the-token"}],
    ids=["no header", "origin null", "hostile origin", "wrong token"],
)
def test_the_proof_needs_no_token_and_ignores_the_origin(client, headers):
    response = client.get("/api/cloud/proof", params={"nonce": NONCE}, headers=headers)
    assert response.status_code == 200
    assert response.json() == {"proof": expected_proof(NONCE)}


def test_the_proof_leaves_the_engine_alone(client, engine):
    configure(client, model=OPUS)
    before = client.get("/api/cloud/status").json()
    configured = len(engine.configured)

    assert client.get("/api/cloud/proof", params={"nonce": NONCE}).status_code == 200
    assert client.get("/api/cloud/proof", params={"nonce": "zz"}).status_code == 400

    assert len(engine.configured) == configured
    assert client.get("/api/cloud/status").json() == before


# --- third-party loggers ------------------------------------------------------

# Every name the installed packages pass to `logging.getLogger` (the module name for `__name__`), read from their
# source so an SDK upgrade that adds a logger fails here instead of going unpinned, plus the parents and the older
# packages installed beside them.
GETLOGGER = re.compile(r"""getLogger\(\s*(?:__name__|["']([^"']+)["'])\s*\)""")
THIRD_PARTY_ROOTS = ("anthropic", "httpx", "httpcore", "httpx2", "httpcore2")


def created_logger_names() -> set[str]:
    names, calls, read = set(), 0, 0
    for package in (anthropic, httpx2, httpcore2):
        root = Path(package.__file__).parent
        for path in root.rglob("*.py"):
            text = path.read_text(encoding="utf-8", errors="replace")
            calls += text.count("getLogger(")
            for match in GETLOGGER.finditer(text):
                read += 1
                parts = list(path.relative_to(root.parent).with_suffix("").parts)
                if parts[-1] == "__init__":
                    parts.pop()
                names.add(match.group(1) or ".".join(parts))
    assert read == calls, "a getLogger call in the installed packages has a form this scan cannot read"
    return names


@pytest.fixture(scope="module")
def pinned_loggers():
    """The names that must be pinned. Scanned here and not at import, so a scan that breaks fails the logger tests only."""
    return tuple(sorted(created_logger_names() | {"httpx", "httpcore", "httpcore2"}))


@pytest.fixture
def unpinned_loggers(pinned_loggers):
    """The pinned loggers with no level of their own, as in a process nobody has configured."""
    saved = {name: logging.getLogger(name).level for name in pinned_loggers}
    for name in pinned_loggers:
        logging.getLogger(name).setLevel(logging.NOTSET)
    yield
    for name, level in saved.items():
        logging.getLogger(name).setLevel(level)


def test_the_scan_finds_the_loggers_that_matter(pinned_loggers):
    for name in ("anthropic", "anthropic._base_client", "httpx2", "httpcore2.http11", "httpcore2.connection"):
        assert name in pinned_loggers


def test_build_app_pins_every_third_party_logger_to_warning(make_client, pinned_loggers, unpinned_loggers):
    make_client()
    assert {name: logging.getLogger(name).level for name in pinned_loggers} == dict.fromkeys(pinned_loggers, logging.WARNING)


def test_every_logger_the_installed_packages_create_ends_up_quiet(make_client, unpinned_loggers, caplog):
    caplog.set_level(logging.DEBUG)  # the root level the loggers inherit when nothing pins them
    make_client()
    created = [
        name
        for name in list(logging.root.manager.loggerDict)
        if name.split(".")[0] in THIRD_PARTY_ROOTS and isinstance(logging.root.manager.loggerDict[name], logging.Logger)
    ]
    assert "anthropic._base_client" in created and "httpcore2.http11" in created  # the packages are loaded
    assert [name for name in created if logging.getLogger(name).getEffectiveLevel() < logging.WARNING] == []


def test_pinning_the_loggers_twice_changes_nothing(pinned_loggers, unpinned_loggers):
    from gateway import log_setup

    log_setup.pin_third_party_loggers()
    log_setup.pin_third_party_loggers()
    assert {name: logging.getLogger(name).level for name in pinned_loggers} == dict.fromkeys(pinned_loggers, logging.WARNING)


def test_httpx2_and_httpcore2_do_not_emit_below_warning_after_build_app(make_client, unpinned_loggers, caplog):
    caplog.set_level(logging.DEBUG)  # as a gateway started with a debug root logger would be
    make_client()
    logging.getLogger("httpx2").info("probe-info")
    logging.getLogger("httpcore2.http11").debug("probe-debug")
    logging.getLogger("anthropic._base_client").debug("probe-debug")
    assert [r.getMessage() for r in caplog.records if r.name.split(".")[0] in ("httpx2", "httpcore2", "anthropic")] == []
    logging.getLogger("httpx2").warning("probe-warning")  # a warning still gets through
    assert [r.getMessage() for r in caplog.records if r.name == "httpx2"] == ["probe-warning"]


# --- the key never leaves through a response, a log record or the console -----

CANARY = "sk-ant-api03-FAKE-CANARY-0123456789"
NEEDLES = (CANARY, "FAKE-CANARY", "-0123456789")  # the whole key, and each of its two halves


def api_answer(status):
    def handler(request: httpx2.Request) -> httpx2.Response:
        body = {"type": "error", "error": {"type": "api_error", "message": SDK_DETAIL}}
        return httpx2.Response(status, json=body, request=request)

    return handler


def api_unreachable(error):
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise error("transport failure", request=request)

    return handler


# What Anthropic (or the network) can do to a call. The real SDK runs over a mock transport and is
# given the key the gateway holds, so the exceptions it raises carry the canary in their request.
SDK_FAILURES = {
    "401": api_answer(401),
    "402": api_answer(402),
    "404": api_answer(404),
    "429": api_answer(429),
    "500": api_answer(500),
    "connection refused": api_unreachable(httpx2.ConnectError),
    "timeout": api_unreachable(httpx2.ReadTimeout),
}


def real_sdk_factory(handler):
    def factory(api_key, proxy):
        http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
        return anthropic.AsyncAnthropic(api_key=api_key, max_retries=0, http_client=http_client)

    return factory


# The doubles of _cloud_fakes, whose exceptions the SDK built for another key.
DOUBLE_FAILURES = {
    "double 401": lambda: FakeClient(models_error=sdk_error(401), enter_error=sdk_error(401)),
    "double 402": lambda: FakeClient(models_error=sdk_error(402), enter_error=sdk_error(402)),
    "double 404": lambda: FakeClient(models_error=sdk_error(404), enter_error=sdk_error(404)),
    "double 429": lambda: FakeClient(models_error=sdk_error(429), enter_error=sdk_error(429)),
    "double 500": lambda: FakeClient(models_error=sdk_error(500), enter_error=sdk_error(500)),
    "double connection": lambda: FakeClient(models_error=sdk_connection_error(), enter_error=sdk_connection_error()),
    "double timeout": lambda: FakeClient(models_error=sdk_timeout_error(), enter_error=sdk_timeout_error()),
}


@pytest.fixture
def leak_watch(caplog):
    """Every log record from anywhere in the process: the root logger and the gateway's own (it does not propagate)."""
    caplog.set_level(logging.DEBUG)
    records: list[logging.LogRecord] = []

    class Collect(logging.Handler):
        def emit(self, record):
            records.append(record)

    get_logger()  # its first call sets the level to INFO, so make that call now and not when the test builds the app
    gateway_logger = logging.getLogger("minicpm.gateway")
    saved_level = gateway_logger.level
    gateway_logger.setLevel(logging.DEBUG)  # or a leak logged at debug would never reach the handler
    handler = Collect(logging.DEBUG)
    gateway_logger.addHandler(handler)
    yield lambda: records + caplog.records
    gateway_logger.removeHandler(handler)
    gateway_logger.setLevel(saved_level)


def record_texts(record: logging.LogRecord) -> list[str]:
    texts = [record.getMessage(), str(record.msg), repr(record.args), repr(vars(record)), record.exc_text or "", record.stack_info or ""]
    if record.exc_info:
        texts.append("".join(traceback.format_exception(*record.exc_info)))
    return texts


def assert_no_canary(responses, records, capsys, *, where, needles=NEEDLES):
    texts = []
    for response in responses:
        texts += [response.text, repr(dict(response.headers)), repr(dict(response.cookies))]
    for record in records:
        texts += record_texts(record)
    out, err = capsys.readouterr()
    texts += [out, err]
    for needle in needles:
        assert not [text for text in texts if needle in text], f"{needle!r} leaked ({where})"


@pytest.fixture
def chat_client(tmp_path, monkeypatch):
    """The gateway with a fake llama-server and pet bridge, so /api/chat can fall back from a failing Claude."""
    monkeypatch.delenv("NYX_GATEWAY_TOKEN", raising=False)
    model_path = tmp_path / "model.gguf"
    model_path.write_bytes(b"x")

    def make(engine):
        monkeypatch.setattr(server_mod, "LlamaServer", lambda **kwargs: FakeLlama(model_path=model_path))
        monkeypatch.setattr(server_mod, "ClawdBridge", lambda **kwargs: FakeBridge())
        return TestClient(server_mod.build_app(initial_model=model_path, cloud=engine, gateway_token=TOKEN))

    return make


def drive_every_route(http, responses):
    """Config (valid, proxied, invalid), a key test, a chat with Claude first, and 422 bodies, all with the canary."""

    def post(route, *, headers=None, **kwargs):
        responses.append(http.post(route, headers={**AUTH, **(headers or {})}, **kwargs))

    post("/api/cloud/config", json=config(api_key=CANARY))
    post("/api/cloud/config", json=config(api_key=CANARY, proxy="http://proxy.invalid:8080"))
    post("/api/cloud/config", json=config(api_key=CANARY, proxy="ftp://user:hunter2@proxy.invalid"))  # 422
    post("/api/cloud/config", json=config(api_key=CANARY + " " + CANARY))  # 422: not a key
    post("/api/cloud/config", json=[CANARY])  # 422
    post("/api/cloud/config", content='{"enabled": true, "api_key": "' + CANARY + '", ', headers={"Content-Type": "application/json"})
    post("/api/chat", json={"messages": [{"role": "user", "content": "What is 2 + 2?"}]})  # Claude first, then the local model
    post("/api/cloud/test", json={"api_key": CANARY})
    post("/api/cloud/test", json={"api_key": CANARY, "proxy": "http://proxy.invalid:8080"})
    post("/api/cloud/test", json={"api_key": CANARY, "proxy": "ftp://x"})  # 422
    post("/api/cloud/test", json={"api_key": [CANARY]})  # 422
    responses.append(http.get("/api/cloud/status"))
    responses.append(http.get("/api/health"))


@pytest.mark.parametrize("handler", SDK_FAILURES.values(), ids=SDK_FAILURES.keys())
def test_no_failure_of_the_real_sdk_leaks_the_key(chat_client, handler, leak_watch, capsys):
    engine = RecordingEngine(client_factory=real_sdk_factory(handler))
    http = chat_client(engine)
    responses: list = []
    drive_every_route(http, responses)
    assert_no_canary(responses, leak_watch(), capsys, where="the real SDK")
    assert any(CANARY in str(c) for c in engine.configured), "the sweep never gave the engine the key"
    assert [r.status_code for r in responses].count(422) >= 5


@pytest.mark.parametrize("make_fake", DOUBLE_FAILURES.values(), ids=DOUBLE_FAILURES.keys())
def test_no_failure_of_the_sdk_doubles_leaks_the_key(chat_client, make_fake, leak_watch, capsys):
    engine = RecordingEngine(client_factory=lambda api_key, proxy: make_fake())
    http = chat_client(engine)
    responses: list = []
    drive_every_route(http, responses)
    # Their exceptions were built by the SDK for DUMMY_KEY, so that key is one more secret to look for.
    assert_no_canary(responses, leak_watch(), capsys, where="the SDK doubles", needles=NEEDLES + (DUMMY_KEY,))


def test_the_sweep_sees_what_the_failures_logged(chat_client, leak_watch, capsys):
    # A sweep over nothing proves nothing: a failing chat leaves a record, and the test route answers.
    engine = RecordingEngine(client_factory=real_sdk_factory(api_answer(401)))
    http = chat_client(engine)
    responses: list = []
    drive_every_route(http, responses)
    assert any(r.name.startswith("minicpm.gateway") for r in leak_watch())
    assert "local reply" in responses[6].text  # the chat went to Claude, failed, and the local model answered
    bodies = [r.json() for r in responses if r.headers["content-type"].startswith("application/json")]
    assert {"ok": False, "code": "auth", "message": "Anthropic rejected the API key."} in bodies
