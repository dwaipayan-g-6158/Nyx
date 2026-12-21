"""POST /api/chat with Claude first: who may use it, what is sent, and every way it can fail.

The engine is a real `CloudEngine` over a scripted client, so cooldowns, config generations and the
request Claude would receive are the real ones. llama-server and the pet bridge are fakes.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import anthropic
import httpx2
import pytest
from _cloud_fakes import (
    DUMMY_KEY,
    HANG,
    REAL_STREAM,
    SDK_DETAIL,
    START,
    Clock,
    FakeBridge,
    FakeClient,
    FakeLlama,
    Sleep,
    sdk_connection_error,
    sdk_error,
    sdk_stream_error,
    text,
    thought,
)
from fastapi.testclient import TestClient

from gateway import cloud
from gateway import server as server_mod
from gateway.cloud import CLOUD_MAX_TOKENS, CLOUD_MAX_TOKENS_THINKING, COOLDOWN_S, CloudEngine

TOKEN = "gateway-token-for-tests"
KEY = "sk-ant-route-test-key"
SONNET = "claude-sonnet-5-5"
OPUS = "claude-opus-5-5"
SONNET_LABEL = "Claude Sonnet 5.5"
AUTH = {"X-Nyx-Token": TOKEN}
CLAUDE_START = {"event": "start", "engine": "claude", "model": SONNET}
LOCAL_START = {"event": "start", "engine": "local"}
LOCAL_REPLY = [{"event": "delta", "content": "local reply"}, {"event": "end"}]
BOTH_DOWN = "Claude is unavailable and the local model is not running"


@dataclass
class World:
    http: TestClient
    engine: CloudEngine
    client: FakeClient
    llama: FakeLlama
    bridge: FakeBridge
    clock: Clock

    def post(self, *, headers: dict[str, str] | None = AUTH, **fields: Any):
        body = {"messages": [{"role": "user", "content": "What is 2 + 2?"}], **fields}
        return self.http.post("/api/chat", json=body, headers=headers)

    def state(self) -> str:
        return self.engine.status()["state"]


@pytest.fixture
def make_world(tmp_path, monkeypatch):
    """Build the gateway around a scripted Claude client and a fake llama-server. No lifespan runs."""
    monkeypatch.delenv("NYX_GATEWAY_TOKEN", raising=False)
    model_path = tmp_path / "model.gguf"
    model_path.write_bytes(b"x")

    def make(client=None, *, llama_alive=True, enabled=True, api_key=KEY, token=TOKEN, client_factory=None):
        client = client or FakeClient([START, text("Four.")])
        llama, bridge, clock = FakeLlama(alive=llama_alive, model_path=model_path), FakeBridge(), Clock()
        monkeypatch.setattr(server_mod, "LlamaServer", lambda **kwargs: llama)
        monkeypatch.setattr(server_mod, "ClawdBridge", lambda **kwargs: bridge)
        engine = CloudEngine(clock=clock, client_factory=client_factory or (lambda key, proxy: client))
        engine.configure(enabled=enabled, api_key=api_key, model=SONNET, proxy=None)
        app = server_mod.build_app(initial_model=model_path, cloud=engine, gateway_token=token)
        return World(TestClient(app), engine, client, llama, bridge, clock)

    return make


@pytest.fixture
def world(make_world):
    return make_world()


@pytest.fixture
def gateway_logs():
    """Every record the gateway (and the cloud engine under it) logs while a test runs."""
    records: list[logging.LogRecord] = []

    class Collect(logging.Handler):
        def emit(self, record):
            records.append(record)

    logger = logging.getLogger("minicpm.gateway")
    handler = Collect(logging.DEBUG)
    logger.addHandler(handler)
    yield records
    logger.removeHandler(handler)


def events(response) -> list[dict]:
    assert response.status_code == 200, response.text
    return [json.loads(line[6:]) for line in response.text.splitlines() if line]


def assert_no_secrets(response, records) -> None:
    assert records, "the failure should have been logged, otherwise this checks nothing"
    texts = [response.text] + [record.getMessage() for record in records]
    for secret in (KEY, DUMMY_KEY, SDK_DETAIL):
        assert not any(secret in text_ for text_ in texts)
    assert all(record.exc_info is None and record.exc_text is None for record in records)


def local_system_prompt(world: World) -> str:
    (call,) = world.llama.calls
    return call["messages"][0]["content"]


# --- who gets Claude ---------------------------------------------------------


def test_claude_first(world):
    response = world.post(max_new_tokens=16, temperature=0.1, top_p=0.5, top_k=3, repetition_penalty=1.3, system="Be brief.")

    assert events(response) == [CLAUDE_START, {"event": "delta", "content": "Four."}, {"event": "end"}]
    assert world.llama.calls == []
    assert world.state() == "ready"
    assert world.bridge.states == ["thinking", "working", "attention"]

    (request,) = world.client.requests
    assert request["model"] == SONNET
    assert request["max_tokens"] == CLOUD_MAX_TOKENS == 4096  # not the request's 16, and not the local ceiling
    for absent in ("temperature", "top_p", "top_k", "repetition_penalty", "lora", "thinking"):
        assert absent not in request
    assert request["messages"] == [{"role": "user", "content": "What is 2 + 2?"}]
    system = request["system"]
    assert "Your name is Nyx" in system
    assert server_mod.IDENTITY_CLOUD.format(label=SONNET_LABEL) in system
    assert server_mod.IDENTITY not in system
    assert system.endswith("Be brief.")


def test_the_first_words_of_a_claude_reply_all_reach_the_stream(make_world):
    # The route consumes exactly one event to learn that Claude accepted the request (the start marker).
    # Every text piece after it, the very first included, must come out: a reply is not allowed to lose its opening words.
    world = make_world(FakeClient([START, text("Hel"), text("lo"), text(" there"), text(", friend.")]))

    assert events(world.post(thinking=False)) == [
        CLAUDE_START,
        {"event": "delta", "content": "Hel"},
        {"event": "delta", "content": "lo"},
        {"event": "delta", "content": " there"},
        {"event": "delta", "content": ", friend."},
        {"event": "end"},
    ]


def test_thinking_streams_reasoning_and_raises_the_ceiling(make_world):
    world = make_world(FakeClient([START, thought("Let me see."), text("Four.")]))
    response = world.post(thinking=True, max_new_tokens=16)

    assert events(response) == [
        CLAUDE_START,
        {"event": "think", "content": "Let me see."},
        {"event": "delta", "content": "Four."},
        {"event": "end"},
    ]
    (request,) = world.client.requests
    assert request["max_tokens"] == CLOUD_MAX_TOKENS_THINKING == 8192
    assert request["thinking"] == {"type": "adaptive", "display": "summarized"}


def test_the_real_sdk_streams_through_the_route(make_world):
    # No scripted client: the real SDK reads a real server-sent-events body from a mock transport, so
    # opening the stream in one task (the start-marker wait) and reading it in another is exercised.
    sent = {}

    def handler(request: httpx2.Request) -> httpx2.Response:
        sent["body"] = json.loads(request.content)
        headers = {"content-type": "text/event-stream"}
        return httpx2.Response(200, headers=headers, content=REAL_STREAM.encode(), request=request)

    def factory(api_key, proxy):
        http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
        return anthropic.AsyncAnthropic(api_key=DUMMY_KEY, max_retries=0, http_client=http_client)

    world = make_world(client_factory=factory)

    response = world.post(thinking=True)

    assert events(response) == [
        CLAUDE_START,
        {"event": "think", "content": "hmm"},
        {"event": "delta", "content": "Hel"},
        {"event": "delta", "content": "lo"},
        {"event": "end"},
    ]
    assert world.llama.calls == []
    assert world.state() == "ready"
    assert sent["body"]["model"] == SONNET and sent["body"]["max_tokens"] == CLOUD_MAX_TOKENS_THINKING


def test_history_is_shaped_for_anthropic(world):
    messages = [
        {"role": "assistant", "content": "Welcome back."},
        {"role": "user", "content": "first"},
        {"role": "user", "content": "second"},
        {"role": "assistant", "content": "   "},
        {"role": "user", "content": "third"},
        {"role": "assistant", "content": "a prefill"},
    ]
    assert events(world.post(messages=messages))[0] == CLAUDE_START
    (request,) = world.client.requests
    assert request["messages"] == [{"role": "user", "content": "first\n\nsecond\n\nthird"}]
    assert world.state() == "ready"


def test_history_with_no_user_turn_falls_back_without_cooldown(world):
    response = world.post(messages=[{"role": "assistant", "content": "Hello?"}])
    assert events(response) == [{**LOCAL_START, "fallback": "request"}, *LOCAL_REPLY]
    assert world.client.requests == []
    assert world.state() == "ready"


# --- a screen snip's image -------------------------------------------------------

PNG = "iVBORw0KGgo="


def snip_message(question: str = "What does this say?", *, media_type: str = "image/png", data: str = PNG) -> dict:
    return {"role": "user", "content": question, "images": [{"media_type": media_type, "data": data}]}


def test_a_snip_image_goes_to_claude_beside_the_text(world):
    response = world.post(messages=[snip_message()])

    assert events(response) == [CLAUDE_START, {"event": "delta", "content": "Four."}, {"event": "end"}]
    (request,) = world.client.requests
    assert request["messages"] == [
        {
            "role": "user",
            "content": [
                {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": PNG}},
                {"type": "text", "text": "What does this say?"},
            ],
        }
    ]


def test_a_snip_image_never_reaches_the_local_model(world):
    # No token, so Claude is not the route: the local model gets the text and nothing else.
    response = world.post(headers=None, messages=[snip_message()])

    assert events(response) == [LOCAL_START, *LOCAL_REPLY]
    assert world.client.requests == []
    (call,) = world.llama.calls
    assert all(set(m) == {"role", "content"} for m in call["messages"])
    assert PNG not in json.dumps(call["messages"])


def test_a_snip_falls_back_to_the_text_alone_when_claude_fails_first(make_world, monkeypatch):
    monkeypatch.setattr(cloud, "FIRST_EVENT_TIMEOUT_S", 0.05)
    world = make_world(FakeClient([HANG]))

    response = world.post(messages=[snip_message("What is the meeting room?")])

    assert events(response) == [{**LOCAL_START, "fallback": "timeout"}, *LOCAL_REPLY]
    (call,) = world.llama.calls
    assert call["messages"][-1] == {"role": "user", "content": "What is the meeting room?"}
    assert PNG not in json.dumps(call["messages"])


def test_the_image_is_not_logged(world, gateway_logs):
    events(world.post(messages=[snip_message()]))
    assert all(PNG not in record.getMessage() for record in gateway_logs)


BAD_IMAGE_BODIES = {
    "a gif": [snip_message(media_type="image/gif")],
    "not base64": [snip_message(data="not base64!")],
    "an empty image": [snip_message(data="")],
    "too large": [snip_message(data="A" * (server_mod.MAX_IMAGE_BASE64_CHARS + 4))],
    "on an assistant turn": [{"role": "assistant", "content": "hi", "images": snip_message()["images"]}, snip_message()],
    "two in one message": [{**snip_message(), "images": snip_message()["images"] * 2}],
    "too many in a request": [snip_message(), snip_message(), snip_message()],
}


@pytest.mark.parametrize("messages", BAD_IMAGE_BODIES.values(), ids=BAD_IMAGE_BODIES.keys())
def test_a_bad_image_is_refused_before_anything_is_sent(world, messages):
    response = world.post(messages=messages)

    assert response.status_code == 422
    assert world.client.requests == [] and world.llama.calls == []


REFUSED_HEADERS = {
    "no token": {},
    "wrong token": {"X-Nyx-Token": "not-the-token"},
    "empty token": {"X-Nyx-Token": ""},
    "token with a suffix": {"X-Nyx-Token": TOKEN + "x"},
    "origin null and no token": {"Origin": "null"},
    "a web origin and no token": {"Origin": "https://evil.example"},
    "a web origin and a wrong token": {"Origin": "https://evil.example", "X-Nyx-Token": "not-the-token"},
}


@pytest.mark.parametrize("headers", REFUSED_HEADERS.values(), ids=REFUSED_HEADERS.keys())
def test_no_token_or_wrong_token_stays_local(world, headers):
    response = world.post(headers=headers)
    assert events(response) == [LOCAL_START, *LOCAL_REPLY]  # no `fallback`: Claude was never tried
    assert world.client.requests == []
    assert "powered by Claude" not in local_system_prompt(world)
    assert world.state() == "ready"
    assert world.post(headers=headers, stream=False).json()["engine"] == "local"


@pytest.mark.parametrize("origin", ["null", "https://evil.example"])
def test_the_origin_is_irrelevant_to_a_request_with_the_token(world, origin):
    # The chat window is loaded from a file and sends `Origin: null`, as a sandboxed iframe does. Only the token counts.
    assert events(world.post(headers={**AUTH, "Origin": origin}))[0] == CLAUDE_START


@pytest.mark.parametrize("header", [{}, {"X-Nyx-Token": ""}, {"X-Nyx-Token": "None"}, AUTH])
def test_a_gateway_without_a_token_never_uses_claude(make_world, header):
    world = make_world(token=None)
    assert events(world.post(headers=header)) == [LOCAL_START, *LOCAL_REPLY]
    assert world.client.requests == []


def test_silent_with_the_token_uses_claude_and_never_moves_the_pet(world):
    # Narration and the persona classifier are silent: they use Claude like the chat, only the pet stays still.
    response = world.post(silent=True, system="Narrate.")
    assert events(response) == [CLAUDE_START, {"event": "delta", "content": "Four."}, {"event": "end"}]
    assert world.llama.calls == []
    assert world.bridge.states == []
    (request,) = world.client.requests
    assert request["system"] == "Narrate."  # no identity line for a silent helper


def test_silent_without_the_token_stays_local(world):
    response = world.post(headers=None, silent=True)
    assert events(response) == [LOCAL_START, *LOCAL_REPLY]
    assert world.client.requests == []
    assert "powered by Claude" not in local_system_prompt(world)
    assert world.bridge.states == []  # silent requests never move the pet
    assert world.post(headers=None, silent=True, stream=False).json() == {"content": "local reply", "thinking": None, "engine": "local"}


def test_every_reply_logs_the_engine_that_answered(make_world, gateway_logs):
    world = make_world()
    events(world.post())
    world.engine.configure(enabled=False, api_key=KEY, model=SONNET, proxy=None)
    events(world.post(silent=True))
    lines = [r.getMessage() for r in gateway_logs if r.getMessage().startswith("chat answered by")]
    assert lines == ["chat answered by claude (claude-sonnet-5-5)", "chat answered by local (silent)"]


@pytest.mark.parametrize("settings", [{"enabled": False}, {"api_key": None}], ids=["off", "no key"])
def test_cloud_off_is_unchanged(make_world, settings):
    world = make_world(**settings)
    response = world.post(max_new_tokens=16, temperature=0.2)
    assert events(response) == [LOCAL_START, *LOCAL_REPLY]
    assert world.client.requests == []
    (call,) = world.llama.calls
    assert call["max_tokens"] == 16 and call["temperature"] == 0.2
    assert call["messages"][0] == {
        "role": "system",
        "content": f"Your name is Nyx. When asked about your identity, answer exactly: {server_mod.IDENTITY}",
    }

    down = make_world(llama_alive=False, **settings)
    response = down.post()
    assert response.status_code == 503
    assert response.json() == {"error": "llama-server not running — open Onboarding to download the model"}
    assert down.client.requests == []


# --- falling back before Claude has said anything ----------------------------


FALLBACKS = {
    "network": ({"enter_error": sdk_connection_error()}, "network", "cooldown"),
    "timeout": ({"script": [HANG]}, "timeout", "cooldown"),
    "empty stream": ({"script": []}, "request", "ready"),
    "key rejected": ({"enter_error": sdk_error(401)}, "auth", "invalid_key"),
}


@pytest.mark.parametrize("client, reason, state", FALLBACKS.values(), ids=FALLBACKS.keys())
def test_fallback_before_first_event(make_world, monkeypatch, gateway_logs, client, reason, state):
    monkeypatch.setattr(cloud, "FIRST_EVENT_TIMEOUT_S", 0.05)
    world = make_world(FakeClient(**client))

    response = world.post(max_new_tokens=16, temperature=0.2)

    assert events(response) == [{**LOCAL_START, "fallback": reason}, *LOCAL_REPLY]
    assert world.state() == state
    (call,) = world.llama.calls
    assert call["max_tokens"] == 16 and call["temperature"] == 0.2
    system = call["messages"][0]["content"]
    assert server_mod.IDENTITY in system and "powered by Claude" not in system  # the local identity, not Claude's
    assert world.bridge.states == ["thinking", "working", "attention"]
    assert_no_secrets(response, gateway_logs)


def test_a_timeout_closes_the_claude_stream(make_world, monkeypatch):
    monkeypatch.setattr(cloud, "FIRST_EVENT_TIMEOUT_S", 0.05)
    world = make_world(FakeClient([HANG]))
    assert events(world.post())[0] == {**LOCAL_START, "fallback": "timeout"}
    (stream,) = world.client.streams
    assert stream.closed


def test_slow_first_text_is_not_a_failure(make_world, monkeypatch):
    monkeypatch.setattr(cloud, "FIRST_EVENT_TIMEOUT_S", 0.25)
    world = make_world(FakeClient([START, Sleep(0.6), text("Worth the wait.")]))

    response = world.post()

    assert events(response) == [CLAUDE_START, {"event": "delta", "content": "Worth the wait."}, {"event": "end"}]
    assert world.llama.calls == []
    assert world.state() == "ready"


def test_a_timeout_from_a_replaced_config_starts_no_cooldown(make_world, monkeypatch):
    # The owner saves new settings while the old request is still waiting for Anthropic.
    monkeypatch.setattr(cloud, "FIRST_EVENT_TIMEOUT_S", 0.05)

    def reconfigure():
        world.engine.configure(enabled=True, api_key="sk-ant-the-new-key", model=OPUS, proxy=None)

    world = make_world(FakeClient([reconfigure, HANG]))

    assert events(world.post())[0] == {**LOCAL_START, "fallback": "timeout"}
    assert world.state() == "ready"  # the new config is not punished for the old one's timeout


def test_failure_after_start_before_text(make_world):
    world = make_world(FakeClient([START, sdk_stream_error("overloaded_error")]))

    response = world.post()

    assert events(response) == [
        CLAUDE_START,
        {"event": "engine", "engine": "local", "fallback": "overloaded"},
        *LOCAL_REPLY,
    ]
    assert world.state() == "cooldown"
    assert world.engine.status()["reason"] == "overloaded"


def test_a_stream_that_ends_without_any_piece_falls_back_without_cooldown(make_world):
    # Thinking used up the token budget, or the stream was cut: nothing was delivered.
    world = make_world(FakeClient([START]))
    assert events(world.post()) == [
        CLAUDE_START,
        {"event": "engine", "engine": "local", "fallback": "request"},
        *LOCAL_REPLY,
    ]
    assert world.state() == "ready"


def test_refusal_falls_back_without_cooldown(make_world):
    world = make_world(FakeClient([START], stop_reason="refusal"))
    assert events(world.post()) == [
        CLAUDE_START,
        {"event": "engine", "engine": "local", "fallback": "refused"},
        *LOCAL_REPLY,
    ]
    assert world.state() == "ready"
    world.client.script, world.client.stop_reason = [START, text("Sure.")], "end_turn"
    assert events(world.post())[0] == CLAUDE_START  # the next message tries Claude again


def test_cooldown_skips_claude(make_world):
    world = make_world(FakeClient(enter_error=sdk_connection_error()))
    assert events(world.post())[0] == {**LOCAL_START, "fallback": "network"}
    assert len(world.client.requests) == 1

    world.client.enter_error, world.client.script = None, [START, text("Back online.")]
    world.clock.now += COOLDOWN_S - 1
    assert events(world.post()) == [LOCAL_START, *LOCAL_REPLY]  # Claude is not tried, so there is no `fallback`
    assert len(world.client.requests) == 1

    world.clock.now += 1
    assert events(world.post())[0] == CLAUDE_START
    assert world.state() == "ready"


# --- failing once the reply has begun ----------------------------------------


def test_midstream_failure(make_world, gateway_logs):
    world = make_world(FakeClient([START, text("Hel"), sdk_connection_error()]))

    response = world.post()

    assert events(response) == [
        CLAUDE_START,
        {"event": "delta", "content": "Hel"},
        {"event": "error", "message": "Could not reach Anthropic."},
    ]
    assert world.llama.calls == []
    assert world.state() == "ready"  # a failure mid-reply starts no cooldown, even for a network error
    assert world.bridge.states == ["thinking", "working", "error"]
    assert_no_secrets(response, gateway_logs)

    world.client.script = [START, text("Hello again.")]
    assert events(world.post()) == [CLAUDE_START, {"event": "delta", "content": "Hello again."}, {"event": "end"}]


def test_a_reasoning_piece_counts_as_the_reply_having_begun(make_world):
    world = make_world(FakeClient([START, thought("Hmm."), sdk_connection_error()]))
    assert events(world.post(thinking=True)) == [
        CLAUDE_START,
        {"event": "think", "content": "Hmm."},
        {"event": "error", "message": "Could not reach Anthropic."},
    ]
    assert world.llama.calls == [] and world.state() == "ready"


def test_a_running_reply_keeps_the_model_it_started_with(make_world):
    def switch_to_opus():
        world.engine.configure(enabled=True, api_key=KEY, model=OPUS, proxy=None)

    world = make_world(FakeClient([START, text("One, "), switch_to_opus, text("two.")]))

    assert events(world.post()) == [
        CLAUDE_START,
        {"event": "delta", "content": "One, "},
        {"event": "delta", "content": "two."},
        {"event": "end"},
    ]
    assert [request["model"] for request in world.client.requests] == [SONNET]

    world.client.script = [START, text("Next.")]
    assert events(world.post())[0] == {"event": "start", "engine": "claude", "model": OPUS}
    assert world.client.requests[1]["model"] == OPUS


# --- Claude and llama-server both unavailable --------------------------------


def test_claude_is_tried_even_when_the_local_model_is_down(make_world):
    world = make_world(llama_alive=False)
    assert events(world.post()) == [CLAUDE_START, {"event": "delta", "content": "Four."}, {"event": "end"}]


@pytest.mark.parametrize(
    "script, before",
    [
        ({"enter_error": sdk_connection_error()}, []),
        ({"script": [START, sdk_stream_error("overloaded_error")]}, [CLAUDE_START]),
    ],
    ids=["before the first event", "after start"],
)
def test_claude_down_and_local_down(make_world, script, before):
    world = make_world(FakeClient(**script), llama_alive=False)

    response = world.post()

    assert events(response) == [*before, {"event": "error", "message": BOTH_DOWN}]
    assert world.llama.calls == []
    assert world.bridge.states[-1] == "error"


def test_claude_down_and_local_down_while_blocking(make_world):
    world = make_world(FakeClient(enter_error=sdk_connection_error()), llama_alive=False)
    response = world.post(stream=False)
    assert response.status_code == 503
    assert response.json() == {"error": BOTH_DOWN}


# --- blocking mode ------------------------------------------------------------


def test_blocking_mode_reports_engine(world):
    response = world.post(stream=False)
    assert response.json() == {"content": "Four.", "thinking": None, "engine": "claude", "model": SONNET}


def test_blocking_mode_with_thinking(make_world):
    world = make_world(FakeClient([START, thought("Let me see."), text("Four.")]))
    body = world.post(stream=False, thinking=True).json()
    assert body == {"content": "Four.", "thinking": "Let me see.", "engine": "claude", "model": SONNET}


def test_blocking_mode_reports_the_fallback(make_world):
    world = make_world(FakeClient([START, sdk_stream_error("overloaded_error")]))
    body = world.post(stream=False).json()
    assert body == {"content": "local reply", "thinking": None, "engine": "local", "fallback": "overloaded"}


def test_blocking_mode_midstream_failure_is_a_gateway_error(make_world):
    world = make_world(FakeClient([START, text("Hel"), sdk_connection_error()]))
    response = world.post(stream=False)
    assert response.status_code == 502
    assert response.json() == {"error": "Could not reach Anthropic."}
    assert world.state() == "ready"


# --- the client going away mid-reply ------------------------------------------


def _quiet_engine(client):
    engine = CloudEngine(clock=Clock(), client_factory=lambda key, proxy: client)
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    route = server_mod._ClaudeRoute(model=SONNET, label=SONNET_LABEL, generation=engine.generation)
    return engine, route, server_mod.ChatRequest(messages=[{"role": "user", "content": "hi"}])


@pytest.mark.asyncio
async def test_closing_the_route_closes_claudes_stream():
    client = FakeClient([START, text("one"), text("two")])
    engine, route, req = _quiet_engine(client)
    routed = server_mod._route_chat(FakeLlama(), engine, req, claude=route, lora=None)

    assert await routed.__anext__() == ("engine", route.meta())
    assert await routed.__anext__() == ("content", "one")
    await routed.aclose()

    assert client.streams[0].closed  # closed by the route itself, not left to garbage collection


@pytest.mark.asyncio
async def test_closing_the_chunk_stream_closes_claudes_stream():
    # Starlette stops reading the response when the chat window disconnects.
    client = FakeClient([START, text("one"), text("two")])
    engine, route, req = _quiet_engine(client)
    chunks = server_mod._stream_chat(FakeLlama(), FakeBridge(), engine, req, claude=route)

    assert json.loads((await chunks.__anext__())[6:]) == CLAUDE_START
    assert json.loads((await chunks.__anext__())[6:]) == {"event": "delta", "content": "one"}
    await chunks.aclose()

    assert client.streams[0].closed
