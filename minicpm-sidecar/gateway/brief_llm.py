"""Schema-constrained extraction calls to the resident llama-server.

Every brief call streams, sends `lora: []` (no persona adapter) and
`enable_thinking: false`, and races the stream against the chat gate:
when chat arrives the stream is closed (llama-server stops a streaming
task whose client disconnects) and `Preempted` is raised so the caller
retries the window later.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
from typing import Literal, Optional

import httpx

from .brief_core import KINDS
from .chat_gate import ChatGate

Mode = Literal["json_schema", "grammar"]

ITEM_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "items": {
            "type": "array",
            "maxItems": 6,
            "items": {
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": list(KINDS)},
                    "text": {"type": "string", "maxLength": 120},
                    "quote": {"type": "string", "minLength": 12, "maxLength": 160},
                    "owner": {"type": "string", "enum": ["You", "Them", "unknown"]},
                    "due": {"type": "string", "maxLength": 24},
                },
                "required": ["kind", "text", "quote", "owner", "due"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["items"],
    "additionalProperties": False,
}

# GBNF equivalent of ITEM_SCHEMA for builds without json_schema support.
ITEM_GRAMMAR = r'''root ::= "{" ws "\"items\"" ws ":" ws "[" ws ( item ( ws "," ws item ){0,5} )? ws "]" ws "}"
item ::= "{" ws "\"kind\"" ws ":" ws kind ws "," ws "\"text\"" ws ":" ws text ws "," ws "\"quote\"" ws ":" ws quote ws "," ws "\"owner\"" ws ":" ws owner ws "," ws "\"due\"" ws ":" ws due ws "}"
kind ::= "\"commitment\"" | "\"objection\"" | "\"pain\"" | "\"budget\"" | "\"timeline\"" | "\"decision_maker\"" | "\"competitor\""
owner ::= "\"You\"" | "\"Them\"" | "\"unknown\""
text ::= "\"" char{0,120} "\""
quote ::= "\"" char{12,160} "\""
due ::= "\"" char{0,24} "\""
char ::= [^"\\\x7F\x00-\x1F] | "\\" ( ["\\/bfnrt] | "u" [0-9a-fA-F]{4} )
ws ::= [ \t\n]{0,8}
'''


class Preempted(Exception):
    """Chat arrived while a brief call was in flight."""


class LlmClient:
    def __init__(self, base_url: str, mode: Mode = "json_schema", transport: Optional[httpx.AsyncBaseTransport] = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.mode = mode
        self._transport = transport

    def _client(self, timeout: float) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            base_url=self.base_url,
            transport=self._transport,
            timeout=httpx.Timeout(timeout, connect=5.0),
        )

    async def tokens(self, text: str) -> int:
        async with self._client(60.0) as client:
            r = await client.post("/tokenize", json={"content": text})
        r.raise_for_status()
        return len(r.json()["tokens"])

    def _payload(self, messages: list[dict], max_tokens: int) -> dict:
        return {
            "messages": messages,
            "stream": True,
            "temperature": 0,
            "max_tokens": int(max_tokens),
            "lora": [],
            "chat_template_kwargs": {"enable_thinking": False},
        }

    async def _stream(self, payload: dict) -> str:
        parts: list[str] = []
        async with self._client(600.0) as client:
            async with client.stream("POST", "/v1/chat/completions", json=payload) as r:
                if r.status_code >= 400:
                    await r.aread()
                    raise RuntimeError(f"llama-server {r.status_code}: {r.text[:300]}")
                async for line in r.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data)
                    except ValueError:
                        continue
                    for choice in chunk.get("choices") or []:
                        piece = (choice.get("delta") or {}).get("content")
                        if piece:
                            parts.append(piece)
        return "".join(parts)

    async def _preemptible(self, payload: dict, gate: ChatGate) -> str:
        if gate.busy:
            raise Preempted()
        work = asyncio.ensure_future(self._stream(payload))
        chat = asyncio.ensure_future(gate.wait_busy())
        try:
            await asyncio.wait({work, chat}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in (work, chat):
                if not task.done():
                    task.cancel()
            for task in (work, chat):
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await task
        if not work.cancelled() and work.exception() is None:
            return work.result()
        if chat.done() and not chat.cancelled():
            raise Preempted()
        return work.result()  # re-raises the stream's error

    async def complete_json(self, messages: list[dict], schema: dict, max_tokens: int, gate: ChatGate, name: str = "brief_items") -> dict:
        payload = self._payload(messages, max_tokens)
        if self.mode == "grammar":
            if schema is ITEM_SCHEMA:
                payload["grammar"] = ITEM_GRAMMAR
            else:
                payload["json_schema"] = schema
        else:
            payload["response_format"] = {"type": "json_schema", "json_schema": {"name": name, "schema": schema}}
        text = await self._preemptible(payload, gate)
        try:
            parsed = json.loads(text)
        except ValueError as exc:
            raise ValueError(f"model returned invalid JSON: {text[:200]!r}") from exc
        if not isinstance(parsed, dict):
            raise ValueError("model returned JSON that is not an object")
        return parsed

    async def complete_text(self, messages: list[dict], max_tokens: int, gate: ChatGate) -> str:
        return (await self._preemptible(self._payload(messages, max_tokens), gate)).strip()


async def probe_mode(base_url: str, transport: Optional[httpx.AsyncBaseTransport] = None) -> Mode:
    """json_schema when llama-server honours response_format, else grammar."""
    schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}, "required": ["ok"], "additionalProperties": False}
    payload = {
        "messages": [{"role": "user", "content": "Reply with ok true."}],
        "max_tokens": 16,
        "temperature": 0,
        "lora": [],
        "chat_template_kwargs": {"enable_thinking": False},
        "response_format": {"type": "json_schema", "json_schema": {"name": "probe", "schema": schema}},
    }
    try:
        async with httpx.AsyncClient(base_url=base_url.rstrip("/"), transport=transport, timeout=60.0) as client:
            r = await client.post("/v1/chat/completions", json=payload)
        if r.status_code == 200:
            content = r.json()["choices"][0]["message"]["content"]
            if isinstance(json.loads(content).get("ok"), bool):
                return "json_schema"
    except Exception:
        pass
    return "grammar"
