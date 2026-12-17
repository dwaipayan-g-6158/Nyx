"""Chat gate and constrained extraction calls (plan C Task 6)."""

from __future__ import annotations

import asyncio
import json
import time

import httpx
import pytest

from gateway.brief_core import KINDS
from gateway.brief_llm import ITEM_GRAMMAR, ITEM_SCHEMA, LlmClient, Preempted
from gateway.chat_gate import GATED_PATHS, ChatGate


def _sse(*deltas: str) -> bytes:
    out = b""
    for d in deltas:
        chunk = {"choices": [{"delta": {"content": d}}]}
        out += b"data: " + json.dumps(chunk).encode() + b"\n\n"
    return out + b"data: [DONE]\n\n"


class Recorder:
    def __init__(self, body: bytes = b"", stream=None):
        self.requests: list[dict] = []
        self.body = body
        self.stream = stream

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append({"url": str(request.url), "json": json.loads(request.content or b"{}")})
        if request.url.path == "/tokenize":
            return httpx.Response(200, json={"tokens": [1, 2, 3]})
        if self.stream is not None:
            return httpx.Response(200, stream=self.stream, headers={"content-type": "text/event-stream"})
        return httpx.Response(200, content=self.body, headers={"content-type": "text/event-stream"})


def client(rec: Recorder, mode: str = "json_schema") -> LlmClient:
    return LlmClient("http://llama", mode=mode, transport=httpx.MockTransport(rec.handler))


MSGS = [{"role": "user", "content": "extract"}]


def test_schema_shape():
    item = ITEM_SCHEMA["properties"]["items"]
    assert item["maxItems"] == 6
    props = item["items"]["properties"]
    assert props["kind"]["enum"] == list(KINDS)
    assert props["quote"]["minLength"] == 12 and props["quote"]["maxLength"] == 160
    assert props["text"]["maxLength"] == 120 and props["due"]["maxLength"] == 24
    assert props["owner"]["enum"] == ["You", "Them", "unknown"]
    assert sorted(item["items"]["required"]) == sorted(props)
    assert "commitment" in ITEM_GRAMMAR and ITEM_GRAMMAR.startswith("root ::=")


@pytest.mark.asyncio
async def test_complete_json_payload_and_parse():
    rec = Recorder(_sse('{"items": ', '[]}'))
    out = await client(rec).complete_json(MSGS, ITEM_SCHEMA, 800, ChatGate())
    assert out == {"items": []}
    body = rec.requests[0]["json"]
    assert rec.requests[0]["url"].endswith("/v1/chat/completions")
    assert body["stream"] is True
    assert body["lora"] == []
    assert body["chat_template_kwargs"] == {"enable_thinking": False}
    assert body["temperature"] == 0
    assert body["max_tokens"] == 800
    assert body["messages"] == MSGS
    assert body["response_format"] == {"type": "json_schema", "json_schema": {"name": "brief_items", "schema": ITEM_SCHEMA}}
    assert "grammar" not in body


@pytest.mark.asyncio
async def test_grammar_mode_sends_grammar():
    rec = Recorder(_sse('{"items": []}'))
    await client(rec, "grammar").complete_json(MSGS, ITEM_SCHEMA, 800, ChatGate())
    body = rec.requests[0]["json"]
    assert isinstance(body["grammar"], str) and body["grammar"]
    assert "response_format" not in body


@pytest.mark.asyncio
async def test_invalid_json_raises_value_error():
    with pytest.raises(ValueError):
        await client(Recorder(_sse('{"items": [', 'oops'))).complete_json(MSGS, ITEM_SCHEMA, 800, ChatGate())


@pytest.mark.asyncio
async def test_complete_text_joins_deltas():
    rec = Recorder(_sse("Hi ", "there."))
    assert await client(rec).complete_text(MSGS, 200, ChatGate()) == "Hi there."
    body = rec.requests[0]["json"]
    assert "response_format" not in body and "grammar" not in body
    assert body["max_tokens"] == 200 and body["lora"] == []


@pytest.mark.asyncio
async def test_tokens_counts_tokenize_reply():
    rec = Recorder()
    assert await client(rec).tokens("a b") == 3
    assert rec.requests[0]["url"].endswith("/tokenize")
    assert rec.requests[0]["json"]["content"] == "a b"


class SlowStream(httpx.AsyncByteStream):
    def __init__(self):
        self.closed = False

    async def __aiter__(self):
        for _ in range(100):
            await asyncio.sleep(0.1)
            yield b'data: {"choices": [{"delta": {"content": " "}}]}\n\n'

    async def aclose(self):
        self.closed = True


@pytest.mark.asyncio
async def test_chat_preempts_inflight_window():
    stream = SlowStream()
    gate = ChatGate()
    llm = client(Recorder(stream=stream))

    async def chat_arrives():
        await asyncio.sleep(0.2)
        gate.enter()

    asyncio.ensure_future(chat_arrives())
    t0 = time.monotonic()
    with pytest.raises(Preempted):
        await llm.complete_json(MSGS, ITEM_SCHEMA, 800, gate)
    assert time.monotonic() - t0 < 0.2 + 0.5
    assert stream.closed


@pytest.mark.asyncio
async def test_busy_gate_preempts_before_sending():
    gate = ChatGate()
    gate.enter()
    rec = Recorder(_sse("{}"))
    with pytest.raises(Preempted):
        await client(rec).complete_json(MSGS, ITEM_SCHEMA, 800, gate)
    assert rec.requests == []


@pytest.mark.asyncio
async def test_wait_idle_waits_for_quiet_after_last_exit():
    gate = ChatGate()
    t0 = time.monotonic()
    await gate.wait_idle(quiet_s=0.2)
    assert time.monotonic() - t0 < 0.1  # never used: idle at once
    gate.enter()
    gate.enter()  # overlapping chat + warmup
    assert gate.busy and gate.generation == 2
    gate.exit()
    assert gate.busy

    async def leave():
        await asyncio.sleep(0.1)
        gate.exit()

    asyncio.ensure_future(leave())
    t0 = time.monotonic()
    await gate.wait_idle(quiet_s=0.2)
    elapsed = time.monotonic() - t0
    assert not gate.busy
    assert 0.28 <= elapsed < 0.6


@pytest.mark.asyncio
async def test_wait_busy_sees_a_short_chat():
    gate = ChatGate()

    async def blip():
        await asyncio.sleep(0.05)
        gate.enter()
        gate.exit()

    asyncio.ensure_future(blip())
    await asyncio.wait_for(gate.wait_busy(), 1.0)


def test_gated_paths():
    assert GATED_PATHS == frozenset({"/api/chat", "/api/warmup", "/api/benchmark", "/api/transcribe", "/api/stt/prepare"})
