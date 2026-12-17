"""CloudEngine: config, health state, streaming and model listing, against a scripted fake client."""

from __future__ import annotations

import asyncio
import json
import logging
import math
import sys
import traceback
from types import SimpleNamespace

import anthropic
import httpx2
import pytest
from _cloud_fakes import DUMMY_KEY, SDK_DETAIL, sdk_connection_error, sdk_error, sdk_stream_error

from gateway import cloud
from gateway.cloud import (
    CLOUD_MAX_TOKENS,
    CLOUD_MAX_TOKENS_THINKING,
    COOLDOWN_S,
    MODEL_LABELS,
    CloudEngine,
    CloudUnavailable,
    classify,
)

KEY = "sk-ant-secret"
SONNET = "claude-sonnet-5-5"
HAIKU = "claude-haiku-5-5"
OPUS = "claude-opus-5-5"
USER_TURNS = [{"role": "user", "content": "hi"}]

# --- scripted events: what the SDK yields from `async for event in stream` ---


def _event(kind: str, **fields) -> SimpleNamespace:
    return SimpleNamespace(type=kind, **fields)


def _delta(delta_type: str, **fields) -> SimpleNamespace:
    return _event("content_block_delta", index=0, delta=SimpleNamespace(type=delta_type, **fields))


START = _event("message_start", message=SimpleNamespace())
SIGNATURE = _delta("signature_delta", signature="sig")


def text(piece: str) -> SimpleNamespace:
    return _delta("text_delta", text=piece)


def thought(piece: str) -> SimpleNamespace:
    return _delta("thinking_delta", thinking=piece)


def derived_text(piece: str) -> SimpleNamespace:
    # The SDK also yields its own accumulated "text" event after every text_delta.
    return _event("text", text=piece, snapshot=piece)


class FakeStream:
    """The object `client.messages.stream(...)` returns: an async context manager over scripted events."""

    def __init__(self, script, stop_reason, enter_error):
        self.script, self.stop_reason, self.enter_error = script, stop_reason, enter_error
        self.closed = False

    async def __aenter__(self):
        if self.enter_error is not None:
            raise self.enter_error
        return self

    async def __aexit__(self, *exc_info):
        self.closed = True
        return False

    def __aiter__(self):
        return self._events()

    async def _events(self):
        for item in self.script:
            if isinstance(item, BaseException):
                raise item
            yield item

    async def get_final_message(self):
        return SimpleNamespace(stop_reason=self.stop_reason)


class FakeModels:
    def __init__(self, models, error):
        self.models, self.error = models, error
        self.requests = []

    def list(self, **kwargs):
        self.requests.append(kwargs)
        return self._items()

    async def _items(self):
        if self.error is not None:
            raise self.error
        for model in self.models:
            yield model


class FakeClient:
    def __init__(self, script=(), *, stop_reason="end_turn", enter_error=None, models=(), models_error=None):
        self.script, self.stop_reason, self.enter_error = list(script), stop_reason, enter_error
        self.requests: list[dict] = []
        self.streams: list[FakeStream] = []
        self.messages = SimpleNamespace(stream=self._stream)
        self.models = FakeModels(models, models_error)
        self.closed = False

    def _stream(self, **kwargs):
        self.requests.append(kwargs)
        stream = FakeStream(self.script, self.stop_reason, self.enter_error)
        self.streams.append(stream)
        return stream

    async def close(self):
        self.closed = True


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class Factory:
    """A client_factory that hands out the given clients in order and records what it was asked for."""

    def __init__(self, *clients):
        self.clients, self.calls = list(clients), []

    def __call__(self, api_key, proxy):
        self.calls.append((api_key, proxy))
        return self.clients.pop(0)


def make_engine(client, *, model=SONNET, enabled=True, api_key=KEY, proxy=None, clock=None):
    engine = CloudEngine(clock=clock or Clock(), client_factory=Factory(client))
    engine.configure(enabled=enabled, api_key=api_key, model=model, proxy=proxy)
    return engine


def chat(engine, *, system="S", messages=USER_TURNS, thinking=False):
    return engine.stream_chat(system=system, messages=messages, thinking=thinking)


async def drain(stream):
    """Everything the stream yielded, and the CloudUnavailable that ended it (or None)."""
    items = []
    try:
        async for item in stream:
            items.append(item)
    except CloudUnavailable as failure:
        return items, failure
    return items, None


# --- streaming ------------------------------------------------------------


@pytest.mark.asyncio
async def test_start_marker_then_text():
    client = FakeClient([START, text("Hel"), derived_text("Hel"), text("lo"), derived_text("lo")])
    items, failure = await drain(chat(make_engine(client)))
    assert failure is None
    assert items == [("start", ""), ("content", "Hel"), ("content", "lo")]
    (request,) = client.requests
    assert request["model"] == SONNET
    assert request["max_tokens"] == CLOUD_MAX_TOKENS == 4096
    assert request["system"] == "S" and request["messages"] == USER_TURNS
    assert request["output_config"] == {"effort": "low"}
    for absent in ("thinking", "temperature", "top_p", "top_k"):
        assert absent not in request
    assert client.streams[0].closed


@pytest.mark.asyncio
async def test_thinking_mode():
    client = FakeClient([START, thought("Let me"), SIGNATURE, text("Hi")])
    items, failure = await drain(chat(make_engine(client), thinking=True))
    assert failure is None
    assert items == [("start", ""), ("reasoning", "Let me"), ("content", "Hi")]
    (request,) = client.requests
    assert request["max_tokens"] == CLOUD_MAX_TOKENS_THINKING == 8192
    assert request["output_config"] == {"effort": "high"}
    assert request["thinking"] == {"type": "adaptive", "display": "summarized"}
    for absent in ("temperature", "top_p", "top_k"):
        assert absent not in request


@pytest.mark.asyncio
async def test_unknown_model_omits_effort():
    client = FakeClient([START, text("Hi")])
    items, failure = await drain(chat(make_engine(client, model="claude-opus-4-1"), thinking=True))
    assert failure is None and items[-1] == ("content", "Hi")
    (request,) = client.requests
    assert request["model"] == "claude-opus-4-1"
    assert request["max_tokens"] == CLOUD_MAX_TOKENS_THINKING
    assert "output_config" not in request and "thinking" not in request


@pytest.mark.asyncio
async def test_empty_pieces_are_not_yielded():
    # An empty text piece must not count as "the first text" for the caller.
    client = FakeClient([START, thought(""), text(""), text("Hi")])
    items, _ = await drain(chat(make_engine(client), thinking=True))
    assert items == [("start", ""), ("content", "Hi")]


@pytest.mark.asyncio
async def test_payload_is_shaped_for_anthropic():
    client = FakeClient([START, text("Hi")])
    messages = [
        {"role": "assistant", "content": "earlier"},
        {"role": "user", "content": "a"},
        {"role": "user", "content": "b"},
        {"role": "system", "content": "extra"},
    ]
    await drain(chat(make_engine(client), system="", messages=messages))
    (request,) = client.requests
    assert request["system"] == "extra"
    assert request["messages"] == [{"role": "user", "content": "a\n\nb"}]
    assert request["messages"] is not messages

    # No system text at all: the parameter is left out, not sent empty.
    client = FakeClient([START, text("Hi")])
    await drain(chat(make_engine(client), system="", messages=USER_TURNS))
    assert "system" not in client.requests[0]


@pytest.mark.asyncio
async def test_history_without_a_user_turn_is_a_request_failure():
    client = FakeClient([START, text("Hi")])
    items, failure = await drain(chat(make_engine(client), messages=[{"role": "assistant", "content": "hi"}]))
    assert items == [] and failure.reason == "request"
    assert client.requests == []


@pytest.mark.asyncio
async def test_refusal_before_text_raises_refused():
    client = FakeClient([START], stop_reason="refusal")
    items, failure = await drain(chat(make_engine(client)))
    assert items == [("start", "")]
    assert failure is not None and failure.reason == "refused"
    assert (failure.sticky, failure.cooldown) == (False, False)


@pytest.mark.asyncio
async def test_refusal_after_reasoning_only_is_still_refused():
    client = FakeClient([START, thought("hmm")], stop_reason="refusal")
    items, failure = await drain(chat(make_engine(client), thinking=True))
    assert items == [("start", ""), ("reasoning", "hmm")]
    assert failure is not None and failure.reason == "refused"


@pytest.mark.asyncio
async def test_refusal_after_text_ends_the_stream_normally():
    client = FakeClient([START, text("Partial")], stop_reason="refusal")
    items, failure = await drain(chat(make_engine(client)))
    assert failure is None
    assert items == [("start", ""), ("content", "Partial")]


@pytest.mark.asyncio
async def test_max_tokens_stop_ends_the_stream_normally():
    client = FakeClient([START, text("Cut off")], stop_reason="max_tokens")
    items, failure = await drain(chat(make_engine(client)))
    assert failure is None
    assert items == [("start", ""), ("content", "Cut off")]


@pytest.mark.asyncio
async def test_running_stream_keeps_its_config():
    first, second = FakeClient([START, text("a"), text("b")]), FakeClient([START, text("c")])
    factory = Factory(first, second)
    engine = CloudEngine(clock=Clock(), client_factory=factory)
    engine.configure(enabled=True, api_key=KEY, model=HAIKU, proxy=None)

    running = chat(engine, thinking=True)
    assert await running.__anext__() == ("start", "")
    engine.configure(enabled=True, api_key="sk-ant-other", model=OPUS, proxy="http://proxy.invalid:8080")
    assert [item async for item in running] == [("content", "a"), ("content", "b")]
    assert factory.calls == [(KEY, None)]
    assert first.requests[0]["model"] == HAIKU and first.requests[0]["max_tokens"] == CLOUD_MAX_TOKENS_THINKING
    assert second.requests == []

    # The next request picks up the new config.
    assert [item async for item in chat(engine)] == [("start", ""), ("content", "c")]
    assert factory.calls == [(KEY, None), ("sk-ant-other", "http://proxy.invalid:8080")]
    assert second.requests[0]["model"] == OPUS


@pytest.mark.asyncio
async def test_client_is_built_once_per_config():
    client = FakeClient([START, text("a")])
    factory = Factory(client)
    engine = CloudEngine(clock=Clock(), client_factory=factory)
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    await drain(chat(engine))
    await drain(chat(engine))
    assert factory.calls == [(KEY, None)] and len(client.requests) == 2


@pytest.mark.asyncio
async def test_abandoned_stream_is_closed():
    client = FakeClient([START, text("a"), text("b")])
    running = chat(make_engine(client))
    assert await running.__anext__() == ("start", "")
    await running.aclose()
    assert client.streams[0].closed


# --- failures raised from the stream --------------------------------------

FAILURES = [
    ("midstream-429", lambda: FakeClient([START, text("x"), sdk_error(429)]), "rate_limit", [("start", ""), ("content", "x")]),
    ("open-401", lambda: FakeClient(enter_error=sdk_error(401)), "auth", []),
    ("open-connection", lambda: FakeClient(enter_error=sdk_connection_error()), "network", []),
    ("stream-error-event", lambda: FakeClient([START, sdk_stream_error("overloaded_error")]), "overloaded", [("start", "")]),
    ("builtin-timeout", lambda: FakeClient([START, TimeoutError()]), "timeout", [("start", "")]),
    ("asyncio-timeout", lambda: FakeClient([START, asyncio.TimeoutError()]), "timeout", [("start", "")]),
    ("unknown", lambda: FakeClient([START, RuntimeError(f"boom {KEY}")]), "request", [("start", "")]),
]


@pytest.mark.asyncio
@pytest.mark.parametrize("make_client, reason, yielded", [case[1:] for case in FAILURES], ids=[case[0] for case in FAILURES])
async def test_stream_errors_are_classified(make_client, reason, yielded):
    client = make_client()
    items, failure = await drain(chat(make_engine(client)))
    assert items == yielded
    assert isinstance(failure, CloudUnavailable) and failure.reason == reason
    assert failure.args == (CloudUnavailable(reason).args[0],)
    # The SDK exception carries the request headers (the key) and API text: it must not travel with the failure.
    assert failure.__cause__ is None and failure.__context__ is None
    rendered = "".join(traceback.format_exception(failure))
    for secret in (KEY, DUMMY_KEY, SDK_DETAIL):
        assert secret not in rendered and secret not in str(failure)


@pytest.mark.asyncio
async def test_cancellation_is_not_a_failure():
    client = FakeClient([START, asyncio.CancelledError()])
    with pytest.raises(asyncio.CancelledError):
        await drain(chat(make_engine(client)))


@pytest.mark.asyncio
async def test_client_construction_failure_is_sdk_unavailable():
    # E.g. the default factory's lazy "import anthropic" in a build that left the SDK out.
    def factory(api_key, proxy):
        raise ImportError("No module named 'anthropic'")

    engine = CloudEngine(clock=Clock(), client_factory=factory)
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    items, failure = await drain(chat(engine))
    assert items == [] and failure.reason == "sdk"
    assert failure.__cause__ is None and failure.__context__ is None
    with pytest.raises(CloudUnavailable) as listing:
        await engine.list_models(api_key=KEY, proxy=None)
    assert listing.value.reason == "sdk"


@pytest.mark.asyncio
async def test_default_factory_without_the_sdk_is_sdk_unavailable(monkeypatch):
    monkeypatch.setitem(sys.modules, "anthropic", None)  # makes "import anthropic" raise ImportError
    engine = CloudEngine(clock=Clock())
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    items, failure = await drain(chat(engine))
    assert items == [] and failure.reason == "sdk"
    with pytest.raises(CloudUnavailable) as listing:
        await engine.list_models(api_key=KEY, proxy=None)
    assert listing.value.reason == "sdk"


def test_classify_maps_timeouts_to_timeout():
    for exc in (TimeoutError(), asyncio.TimeoutError()):
        got = classify(exc)
        assert (got.reason, got.sticky, got.cooldown) == ("timeout", False, True)


# --- health state ---------------------------------------------------------


def test_failure_states():
    clock = Clock()
    engine = make_engine(FakeClient(), clock=clock)
    assert engine.status()["state"] == "ready" and engine.ready()

    engine.note_failure(CloudUnavailable("network"))
    status = engine.status()
    assert (status["state"], status["reason"], status["retry_in_s"]) == ("cooldown", "network", math.ceil(COOLDOWN_S))
    assert not engine.ready()

    clock.now += COOLDOWN_S - 10
    assert engine.status()["state"] == "cooldown" and engine.status()["retry_in_s"] == 10
    clock.now += 10  # exactly COOLDOWN_S after the failure
    assert engine.ready()
    assert (engine.status()["state"], engine.status()["reason"], engine.status()["retry_in_s"]) == ("ready", None, 0)

    engine.note_failure(CloudUnavailable("auth"))
    clock.now += 1000
    assert (engine.status()["state"], engine.status()["reason"]) == ("invalid_key", "auth")
    assert not engine.ready()

    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    assert engine.ready()
    engine.note_failure(CloudUnavailable("timeout"))
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    assert engine.ready()


@pytest.mark.parametrize(
    "reason, state",
    [("auth", "invalid_key"), ("billing", "billing"), ("model", "bad_model"), ("sdk", "unavailable")],
)
def test_sticky_failures_map_to_states_and_outlast_a_cooldown_failure(reason, state):
    clock = Clock()
    engine = make_engine(FakeClient(), clock=clock)
    engine.note_failure(CloudUnavailable(reason))
    engine.note_failure(CloudUnavailable("network"))  # a later, milder failure does not replace it
    clock.now += 10_000
    assert (engine.status()["state"], engine.status()["reason"], engine.status()["retry_in_s"]) == (state, reason, 0)


@pytest.mark.parametrize("reason", ["refused", "request"])
def test_refused_and_request_failures_change_nothing(reason):
    engine = make_engine(FakeClient())
    before = engine.status()
    engine.note_failure(CloudUnavailable(reason))
    assert engine.status() == before and engine.ready()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "late_failure",
    [lambda: sdk_error(401), lambda: sdk_connection_error()],
    ids=["auth", "network"],
)
async def test_failure_from_a_replaced_config_is_ignored(late_failure):
    # The owner swaps the key while a reply is streaming; that reply then fails with the OLD key's error.
    client = FakeClient([START, text("a"), late_failure()])
    engine = make_engine(client, api_key="sk-ant-old")

    running = chat(engine)
    assert await running.__anext__() == ("start", "")
    engine.configure(enabled=True, api_key="sk-ant-new", model=SONNET, proxy=None)
    items, failure = await drain(running)
    assert items == [("content", "a")] and failure is not None

    engine.note_failure(failure)
    assert engine.status()["state"] == "ready" and engine.ready()

    # A failure nobody stamped (built by the caller) still applies, as before.
    engine.note_failure(CloudUnavailable("network"))
    assert engine.status()["state"] == "cooldown"


@pytest.mark.asyncio
async def test_failure_from_the_current_config_applies():
    engine = make_engine(FakeClient([START, sdk_error(401)]))
    items, failure = await drain(chat(engine))
    assert items == [("start", "")] and failure.generation is not None
    engine.note_failure(failure)
    assert (engine.status()["state"], engine.status()["reason"]) == ("invalid_key", "auth")


@pytest.mark.asyncio
async def test_list_models_failure_carries_the_generation():
    engine = CloudEngine(clock=Clock(), client_factory=Factory(FakeClient(models_error=sdk_error(401))))
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    with pytest.raises(CloudUnavailable) as raised:
        await engine.list_models(api_key="sk-ant-candidate", proxy=None)
    failure = raised.value
    assert failure.generation is not None

    engine.note_failure(failure)  # same generation: applies
    assert engine.status()["state"] == "invalid_key"
    engine.configure(enabled=True, api_key=KEY, model=SONNET, proxy=None)
    engine.note_failure(failure)  # an older generation now: ignored
    assert engine.ready()


def test_status_without_a_working_config():
    engine = CloudEngine(clock=Clock(), client_factory=Factory())
    assert engine.status() == {
        "enabled": False,
        "configured": False,
        "model": SONNET,
        "state": "off",
        "reason": None,
        "retry_in_s": 0,
    }
    engine.configure(enabled=True, api_key=None, model=HAIKU, proxy=None)
    assert (engine.status()["state"], engine.status()["configured"], engine.status()["model"]) == ("unconfigured", False, HAIKU)
    assert not engine.ready()
    engine.configure(enabled=True, api_key="", model=HAIKU, proxy=None)
    assert engine.status()["state"] == "unconfigured"
    engine.configure(enabled=False, api_key=KEY, model=HAIKU, proxy=None)
    assert (engine.status()["state"], engine.status()["configured"]) == ("off", True)
    assert not engine.ready()


def test_label():
    engine = make_engine(FakeClient())
    assert MODEL_LABELS == {
        HAIKU: "Claude Haiku 5.5",
        SONNET: "Claude Sonnet 5.5",
        OPUS: "Claude Opus 5.5",
        "claude-fable-5-2": "Claude Fable 5.2",
    }
    assert engine.label() == "Claude Sonnet 5.5"
    engine.configure(enabled=True, api_key=KEY, model="claude-future-9", proxy=None)
    assert engine.label() == "claude-future-9"


def test_status_never_contains_key():
    engine = make_engine(FakeClient(), api_key=KEY, proxy=f"http://user:{KEY}@proxy.invalid:8080")
    engine.note_failure(CloudUnavailable("network"))
    assert KEY not in json.dumps(engine.status())


# --- model list -----------------------------------------------------------


@pytest.mark.asyncio
async def test_list_models_filters():
    models = [
        SimpleNamespace(id="claude-opus-5-5", display_name="Claude Opus 5.5"),
        SimpleNamespace(id="gpt-like-model", display_name="Not Claude"),
        SimpleNamespace(id="claude-haiku-5-5", display_name=None),
    ]
    client = FakeClient(models=models)
    factory = Factory(client)
    engine = CloudEngine(clock=Clock(), client_factory=factory)
    got = await engine.list_models(api_key="sk-ant-candidate", proxy="http://proxy.invalid:8080")
    assert got == [
        {"id": "claude-opus-5-5", "display_name": "Claude Opus 5.5"},
        {"id": "claude-haiku-5-5", "display_name": "claude-haiku-5-5"},
    ]
    assert factory.calls == [("sk-ant-candidate", "http://proxy.invalid:8080")]
    assert client.closed  # a throwaway client for a key that may not be saved yet


@pytest.mark.asyncio
async def test_list_models_errors_are_classified():
    client = FakeClient(models_error=sdk_error(401))
    engine = CloudEngine(clock=Clock(), client_factory=Factory(client))
    with pytest.raises(CloudUnavailable) as raised:
        await engine.list_models(api_key=KEY, proxy=None)
    failure = raised.value
    assert failure.reason == "auth" and failure.__cause__ is None and failure.__context__ is None
    assert SDK_DETAIL not in "".join(traceback.format_exception(failure))
    assert client.closed


# --- logging --------------------------------------------------------------


@pytest.mark.asyncio
async def test_key_not_logged():
    records: list[logging.LogRecord] = []

    class Collect(logging.Handler):
        def emit(self, record):
            records.append(record)

    handler = Collect(logging.DEBUG)
    previous_level = cloud.log.level
    cloud.log.addHandler(handler)
    cloud.log.setLevel(logging.DEBUG)
    try:
        client = FakeClient([START, text("Hi"), RuntimeError(f"upstream echoed {KEY}")])
        engine = make_engine(client)
        await drain(chat(engine))
        engine.note_failure(CloudUnavailable("network"))
        listing = make_engine(FakeClient(models_error=sdk_error(401)))
        with pytest.raises(CloudUnavailable):
            await listing.list_models(api_key=KEY, proxy=None)
    finally:
        cloud.log.removeHandler(handler)
        cloud.log.setLevel(previous_level)

    assert records, "the failure should have been logged, otherwise this test checks nothing"
    for record in records:
        assert KEY not in record.getMessage() and DUMMY_KEY not in record.getMessage()
        assert SDK_DETAIL not in record.getMessage()
        assert record.exc_info is None and record.exc_text is None


# --- the real SDK ---------------------------------------------------------


def _sse(name: str, data: dict) -> str:
    return f"event: {name}\ndata: {json.dumps({'type': name, **data})}\n\n"


REAL_STREAM = (
    _sse(
        "message_start",
        {
            "message": {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": SONNET,
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {"input_tokens": 1, "output_tokens": 1},
            }
        },
    )
    + _sse("content_block_start", {"index": 0, "content_block": {"type": "thinking", "thinking": "", "signature": ""}})
    + _sse("content_block_delta", {"index": 0, "delta": {"type": "thinking_delta", "thinking": "hmm"}})
    + _sse("content_block_delta", {"index": 0, "delta": {"type": "signature_delta", "signature": "sig"}})
    + _sse("content_block_stop", {"index": 0})
    + _sse("content_block_start", {"index": 1, "content_block": {"type": "text", "text": ""}})
    + _sse("content_block_delta", {"index": 1, "delta": {"type": "text_delta", "text": "Hel"}})
    + _sse("content_block_delta", {"index": 1, "delta": {"type": "text_delta", "text": "lo"}})
    + _sse("content_block_stop", {"index": 1})
    + _sse("message_delta", {"delta": {"stop_reason": "end_turn", "stop_sequence": None}, "usage": {"output_tokens": 5}})
    + _sse("message_stop", {})
)


@pytest.mark.asyncio
async def test_real_sdk_events_and_request_body():
    sent = {}

    def handler(request: httpx2.Request) -> httpx2.Response:
        sent["body"] = json.loads(request.content)
        headers = {"content-type": "text/event-stream"}
        return httpx2.Response(200, headers=headers, content=REAL_STREAM.encode(), request=request)

    def factory(api_key, proxy):
        http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
        return anthropic.AsyncAnthropic(api_key=DUMMY_KEY, max_retries=0, http_client=http_client)

    engine = CloudEngine(clock=Clock(), client_factory=factory)
    engine.configure(enabled=True, api_key=DUMMY_KEY, model=SONNET, proxy=None)
    items, failure = await drain(chat(engine, thinking=True))
    assert failure is None
    assert items == [("start", ""), ("reasoning", "hmm"), ("content", "Hel"), ("content", "lo")]
    assert sent["body"] == {
        "model": SONNET,
        "max_tokens": CLOUD_MAX_TOKENS_THINKING,
        "system": "S",
        "messages": USER_TURNS,
        "output_config": {"effort": "high"},
        "thinking": {"type": "adaptive", "display": "summarized"},
        "stream": True,
    }


def test_default_factory_builds_the_documented_client(monkeypatch):
    built = []

    class Recorder:
        def __init__(self, **kwargs):
            built.append(kwargs)

    monkeypatch.setattr(anthropic, "AsyncAnthropic", Recorder)
    cloud._default_client(KEY, None)
    cloud._default_client(KEY, "http://proxy.invalid:8080")
    plain, proxied = built
    assert "http_client" not in plain
    assert plain["api_key"] == KEY and plain["max_retries"] == 0
    assert plain["timeout"] == anthropic.Timeout(60.0, connect=3.0)
    assert isinstance(proxied["http_client"], anthropic.DefaultAsyncHttpxClient)
    assert {k: v for k, v in proxied.items() if k != "http_client"} == plain


def test_default_factory_proxy_reaches_the_http_client():
    client = cloud._default_client(KEY, "http://proxy.invalid:8080")
    assert client.max_retries == 0
    assert client._client._mounts  # the proxy transport is mounted; a plain client has none
    assert not cloud._default_client(KEY, None)._client._mounts
