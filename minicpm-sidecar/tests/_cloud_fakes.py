"""Real Anthropic SDK exceptions for tests, built without any network.

Each helper runs an actual `AsyncAnthropic` call against a mock transport and
returns the exception the SDK raised, so `classify` is tested against the
SDK's own classes. The SDK talks HTTP through `httpx2` (not `httpx`), so the
mock transport has to come from `httpx2` too.

The helpers are plain functions: the coroutine runs on a worker thread with
its own event loop, so they work from sync tests and from inside a running loop.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor

import anthropic
import httpx2

# Text the mock API puts in its error body. A test that sees it (or the dummy
# key) in a classified failure has found a leak.
SDK_DETAIL = "upstream detail that must never be echoed"
DUMMY_KEY = "sk-ant-api03-dummy-key-for-tests"


def _raised(handler: Callable[[httpx2.Request], httpx2.Response]) -> anthropic.APIError:
    async def call() -> anthropic.APIError:
        http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(handler))
        async with anthropic.AsyncAnthropic(api_key=DUMMY_KEY, max_retries=0, http_client=http_client) as client:
            try:
                await client.messages.create(
                    model="claude-sonnet-5-5",
                    max_tokens=1,
                    messages=[{"role": "user", "content": "hi"}],
                )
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
