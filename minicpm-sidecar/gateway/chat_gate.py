"""Let chat preempt brief extraction.

`ChatGateMiddleware` marks the gate busy for the whole life of every chat
-like request (streaming bodies and client disconnects included), and
brief jobs wait for the gate to go quiet before each window and abandon
an in-flight window as soon as chat arrives. The gate polls instead of
using asyncio events, so it works whichever loop or thread enters it.
"""

from __future__ import annotations

import asyncio
import threading
import time

GATED_PATHS = frozenset({"/api/chat", "/api/warmup", "/api/benchmark", "/api/transcribe", "/api/stt/prepare"})
_POLL_S = 0.05


class ChatGate:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._active = 0
        self._last_exit = float("-inf")
        self.generation = 0

    @property
    def busy(self) -> bool:
        return self._active > 0

    def enter(self) -> None:
        with self._lock:
            self._active += 1
            self.generation += 1

    def exit(self) -> None:
        with self._lock:
            self._active = max(0, self._active - 1)
            self._last_exit = time.monotonic()

    async def wait_idle(self, quiet_s: float = 2.0) -> None:
        """Return once no gated request has run for `quiet_s` seconds."""
        while True:
            if not self.busy:
                remaining = self._last_exit + quiet_s - time.monotonic()
                if remaining <= 0:
                    return
                await asyncio.sleep(min(_POLL_S, remaining))
            else:
                await asyncio.sleep(_POLL_S)

    async def wait_busy(self) -> None:
        """Return as soon as a gated request starts (even a short one)."""
        seen = self.generation
        while not self.busy and self.generation == seen:
            await asyncio.sleep(_POLL_S)


class ChatGateMiddleware:
    """Pure ASGI: holds the gate from request start until the app returns."""

    def __init__(self, app, gate: ChatGate, paths: frozenset[str] = GATED_PATHS) -> None:
        self.app = app
        self.gate = gate
        self.paths = paths

    async def __call__(self, scope, receive, send) -> None:
        if scope.get("type") != "http" or scope.get("path") not in self.paths:
            await self.app(scope, receive, send)
            return
        self.gate.enter()
        try:
            await self.app(scope, receive, send)
        finally:
            self.gate.exit()
