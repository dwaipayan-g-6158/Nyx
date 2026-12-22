"""Doubles for the Claude engine and the chat route, built without any network.

SDK errors: each helper runs an actual `AsyncAnthropic` call against a mock transport and
returns the exception the SDK raised, so `classify` is tested against the
SDK's own classes. The SDK talks HTTP through `httpx2` (not `httpx`), so the
mock transport has to come from `httpx2` too.

The helpers are plain functions: the coroutine runs on a worker thread with
its own event loop, so they work from sync tests and from inside a running loop.

Scripted streams: `FakeClient` plays a list of SDK events (or exceptions, pauses and callbacks) through a real
`CloudEngine`. `FakeLlama` and `FakeBridge` stand in for llama-server and the pet bridge in the chat route.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import AsyncMock

import anthropic
import httpx2

# Text the mock API puts in its error body. A test that sees it (or the dummy
# key) in a classified failure has found a leak.
SDK_DETAIL = "upstream detail that must never be echoed"
DUMMY_KEY = "sk-ant-api03-dummy-key-for-tests"


def _raised(handler: Callable[[httpx2.Request], httpx2.Response], *, stream: bool = False) -> anthropic.APIError:
    async def call() -> anthropic.APIError:
        http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
        async with anthropic.AsyncAnthropic(api_key=DUMMY_KEY, max_retries=0, http_client=http_client) as client:
            request = {"model": "claude-sonnet-5-5", "max_tokens": 1, "messages": [{"role": "user", "content": "hi"}]}
            try:
                if stream:
                    async with client.messages.stream(**request) as events:
                        async for _ in events:
                            pass
                else:
                    await client.messages.create(**request)
            except anthropic.APIError as exc:
                return exc
        raise AssertionError("the mock transport did not make the SDK raise")

    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, call()).result()


def sdk_error(status: int) -> anthropic.APIStatusError:
    """The SDK's own error for an API answer with this HTTP status."""

    def handler(request: httpx2.Request) -> httpx2.Response:
        body = {"type": "error", "error": {"type": "api_error", "message": SDK_DETAIL}}
        return httpx2.Response(status, json=body, request=request)

    exc = _raised(handler)
    assert isinstance(exc, anthropic.APIStatusError) and exc.status_code == status
    return exc


_MESSAGE_START = (
    "event: message_start\n"
    'data: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant",'
    '"model":"claude-sonnet-5-5","content":[],"stop_reason":null,"stop_sequence":null,'
    '"usage":{"input_tokens":1,"output_tokens":1}}}\n\n'
)


def sdk_stream_error(error_type: str | None) -> anthropic.APIStatusError:
    """The SDK's error for an `error` event inside a 200 stream, after the message started.

    The API reports mid-stream failures this way. The exception carries the HTTP status of
    the stream (200) and the API's error type as `.type`. `None` sends non-JSON error data.
    """
    data = json.dumps({"type": "error", "error": {"type": error_type, "message": SDK_DETAIL}}) if error_type else "not json"
    body = _MESSAGE_START + f"event: error\ndata: {data}\n\n"

    def handler(request: httpx2.Request) -> httpx2.Response:
        headers = {"content-type": "text/event-stream"}
        return httpx2.Response(200, headers=headers, content=body.encode(), request=request)

    exc = _raised(handler, stream=True)
    assert isinstance(exc, anthropic.APIStatusError) and exc.status_code == 200 and exc.type == error_type
    return exc


def sdk_connection_error() -> anthropic.APIConnectionError:
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("connection refused", request=request)

    exc = _raised(handler)
    assert type(exc) is anthropic.APIConnectionError
    return exc


def sdk_timeout_error() -> anthropic.APITimeoutError:
    def handler(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("timed out", request=request)

    exc = _raised(handler)
    assert type(exc) is anthropic.APITimeoutError
    return exc


def _sse(name: str, data: dict) -> str:
    return f"event: {name}\ndata: {json.dumps({'type': name, **data})}\n\n"


# What the real API sends for a thinking reply: "hmm", then the text "Hello" in two pieces.
REAL_STREAM = (
    _sse(
        "message_start",
        {
            "message": {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "model": "claude-sonnet-5-5",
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


class Sleep:
    """A script item that pauses the stream, as a slow or black-holed server does."""

    def __init__(self, seconds: float) -> None:
        self.seconds = seconds


HANG = Sleep(3600)  # never ends inside a test: the caller times out or cancels


class FakeStream:
    """The object `client.messages.stream(...)` returns: an async context manager over scripted events."""

    def __init__(self, script, stop_reason, enter_error, content=()):
        self.script, self.stop_reason, self.enter_error = script, stop_reason, enter_error
        self.content = list(content)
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
            if isinstance(item, Sleep):
                await asyncio.sleep(item.seconds)
            elif callable(item):
                item()  # e.g. reconfigure the engine at this point in the stream
            else:
                yield item

    async def get_final_message(self):
        return SimpleNamespace(stop_reason=self.stop_reason, content=self.content)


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
    def __init__(self, script=(), *, stop_reason="end_turn", enter_error=None, models=(), models_error=None, content=()):
        self.script, self.stop_reason, self.enter_error = list(script), stop_reason, enter_error
        self.content = list(content)
        self.requests: list[dict] = []
        self.streams: list[FakeStream] = []
        self.messages = SimpleNamespace(stream=self._stream)
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self._stream))
        self.models = FakeModels(models, models_error)
        self.closed = False

    def _stream(self, **kwargs):
        self.requests.append(kwargs)
        stream = FakeStream(self.script, self.stop_reason, self.enter_error, self.content)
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


# --- the chat route's other collaborators ---------------------------------------


class FakeLlama:
    """Stands in for `LlamaServer`: scripted pieces, and a record of every `stream_chat` call."""

    def __init__(self, pieces=(("content", "local reply"),), *, alive: bool = True, model_path=None) -> None:
        self.pieces, self.alive, self.model_path = list(pieces), alive, model_path
        self.calls: list[dict] = []
        self.port, self.adapter_paths, self.last_stderr = 12345, [], []
        self.start, self.stop, self.complete_once = AsyncMock(), AsyncMock(), AsyncMock()
        self.health = AsyncMock(return_value={"ok": True})

    def adapter_id_for(self, path):
        return None

    async def stream_chat(self, **kwargs):
        self.calls.append(kwargs)
        for piece in self.pieces:
            yield piece


class FakeBridge:
    """Stands in for `ClawdBridge`, so a test never posts to a pet that happens to be running."""

    def __init__(self) -> None:
        self.states: list[str] = []

    def new_session(self) -> None:
        pass

    def post(self, state: str, **kwargs) -> None:
        self.states.append(state)

    def close(self) -> None:
        pass
