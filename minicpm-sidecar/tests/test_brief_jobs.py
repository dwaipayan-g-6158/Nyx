"""Brief jobs and the /api/brief endpoints (plan C Task 8)."""

from __future__ import annotations

import array
import asyncio
import math
import struct
import threading
import time
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from gateway import brief_jobs as brief_jobs_mod
from gateway import server as server_mod
from gateway.brief_jobs import BriefJobs, add_brief_routes
from gateway.chat_gate import ChatGate, ChatGateMiddleware

RATE = 16000
DECK = "I'll send the pricing deck by Friday."


def _wav(samples: list[int]) -> bytes:
    data = struct.pack(f"<{len(samples)}h", *samples)
    header = b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVE"
    fmt = b"fmt " + struct.pack("<IHHIIHH", 16, 1, 1, RATE, RATE * 2, 2, 16)
    return header + fmt + b"data" + struct.pack("<I", len(data)) + data


def _speech_wav(ms: int = 3000) -> bytes:
    lead = [0] * (RATE // 2)
    tone = [int(9000 * math.sin(2 * math.pi * 440 * i / RATE)) for i in range(RATE * ms // 1000)]
    return _wav(lead + tone + [0] * (RATE // 2))


class FakeLlm:
    def __init__(self, release: threading.Event | None = None):
        self.release = release
        self.calls = 0

    async def tokens(self, text: str) -> int:
        return len(text.split())

    async def complete_json(self, messages, schema, max_tokens, gate, name="brief_items"):
        self.calls += 1
        while self.release is not None and not self.release.is_set():
            await asyncio.sleep(0.02)
        if name == "brief_classify":
            return {"answers": ["yes"] * schema["properties"]["answers"]["maxItems"]}
        return {"subject": "Pricing deck"}

    async def complete_text(self, messages, max_tokens, gate):
        return "Hi, the deck is coming. Thanks"


class FakeWhisper:
    def __init__(self, model_file):
        self.model_file = model_file
        self.stop = AsyncMock()


SEGMENTS = [
    {"speaker": "You", "start_ms": 0, "end_ms": 3000, "text": DECK},
    {"speaker": "Them", "start_ms": 3500, "end_ms": 6000, "text": "Great, our budget is about forty thousand."},
]


@pytest.fixture
def env(tmp_path):
    calls = tmp_path / "calls"
    calls.mkdir()
    state = {"llm": FakeLlm(), "whispers": [], "lows": []}

    def whisper_factory(model_file):
        ws = FakeWhisper(model_file)
        state["whispers"].append(ws)
        return ws

    def make_call(ws):
        async def call(wav: bytes) -> dict:
            speaker_text = DECK if not state.get("them_turn") else "Sounds good to us."
            return {"segments": [{"start": 0.0, "end": 2.0, "text": speaker_text, "no_speech_prob": 0.0}]}
        return call

    gate = ChatGate()
    jobs = BriefJobs(
        llm_factory=lambda: state["llm"],
        whisper_factory=whisper_factory,
        gate=gate,
        ctx_size=4096,
        calls_dir=calls,
        make_call=make_call,
        set_low_priority=state["lows"].append,
    )
    app = FastAPI()
    add_brief_routes(app, jobs)
    state.update(app=app, jobs=jobs, gate=gate, calls=calls)
    return state


def wait_status(client, job_id, want, timeout=10.0):
    deadline = time.monotonic() + timeout
    body = None
    while time.monotonic() < deadline:
        body = client.get(f"/api/brief/{job_id}").json()
        if body["status"] in want:
            return body
        time.sleep(0.02)
    raise AssertionError(f"job {job_id} stuck at {body}")


def test_transcript_job_reaches_done(env):
    with TestClient(env["app"]) as client:
        r = client.post("/api/brief/transcript", json={"segments": SEGMENTS})
        assert r.status_code == 202
        body = wait_status(client, r.json()["job_id"], {"done", "error"})
    assert body["status"] == "done", body
    assert body["progress"] == 1.0
    result = body["result"]
    assert result["items"][0]["quote"] == DECK
    assert result["transcript"][0]["text"] == DECK
    assert result["summary"][0] == "Next step for you: Send the pricing deck by Friday."
    assert result["email"].startswith("Subject: Pricing deck")
    assert "## Commitments" in result["markdown"]
    assert {"extract_s", "write_s", "total_s"} <= set(result["timings"])
    assert env["lows"] and env["lows"][-1] is False


def test_transcript_rejects_bad_speaker(env):
    with TestClient(env["app"]) as client:
        r = client.post("/api/brief/transcript", json={"segments": [dict(SEGMENTS[0], speaker="Bob")]})
    assert r.status_code == 422


def test_jobs_run_one_at_a_time_and_queued_job_cancels(env):
    release = threading.Event()
    env["llm"] = FakeLlm(release)
    with TestClient(env["app"]) as client:
        first = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        second = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        third = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        wait_status(client, first, {"writing"})  # blocked in the model's subject call
        time.sleep(0.2)
        assert client.get(f"/api/brief/{second}").json()["status"] == "queued"
        r = client.delete(f"/api/brief/{third}")
        assert r.status_code == 200 and r.json() == {"cancelled": True, "forgotten": False}
        assert client.get(f"/api/brief/{third}").json()["status"] == "cancelled"
        release.set()
        assert wait_status(client, first, {"done"})["status"] == "done"
        assert wait_status(client, second, {"done"})["status"] == "done"
        assert client.get(f"/api/brief/{third}").json()["status"] == "cancelled"
        assert client.delete(f"/api/brief/{first}").json() == {"cancelled": False, "forgotten": True}


def test_running_job_can_be_cancelled(env):
    env["llm"] = FakeLlm(threading.Event())  # never released
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        wait_status(client, job, {"writing"})  # blocked in the model's subject call
        assert client.delete(f"/api/brief/{job}").json() == {"cancelled": True, "forgotten": False}
        assert wait_status(client, job, {"cancelled"})["status"] == "cancelled"
    assert env["lows"][-1] is False


def test_scope_reaches_build_brief_and_delete_forgets_finished_jobs(env, monkeypatch):
    seen = []
    real = brief_jobs_mod.build_brief

    async def spy(*a, **kw):
        seen.append(kw.get("scope"))
        return await real(*a, **kw)

    monkeypatch.setattr(brief_jobs_mod, "build_brief", spy)
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        wait_status(client, job, {"done"})
        full = client.post("/api/brief/transcript", json={"segments": SEGMENTS, "scope": "full"}).json()["job_id"]
        wait_status(client, full, {"done"})
        assert client.delete(f"/api/brief/{job}").json() == {"cancelled": False, "forgotten": True}
        assert client.get(f"/api/brief/{job}").status_code == 404
        assert client.post("/api/brief/transcript", json={"segments": SEGMENTS, "scope": "everything"}).status_code == 422
    assert seen == ["actions", "full"]


def test_a_forgotten_queued_job_does_not_stop_the_worker(env):
    release = threading.Event()
    env["llm"] = FakeLlm(release)
    with TestClient(env["app"]) as client:
        first = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        second = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        third = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        wait_status(client, first, {"writing"})
        assert client.delete(f"/api/brief/{second}").json() == {"cancelled": True, "forgotten": False}
        assert client.delete(f"/api/brief/{second}").json() == {"cancelled": False, "forgotten": True}
        assert client.get(f"/api/brief/{second}").status_code == 404
        release.set()
        assert wait_status(client, first, {"done"})["status"] == "done"
        assert wait_status(client, third, {"done"})["status"] == "done"


def test_audio_request_scope_defaults_to_actions(env):
    you, them = env["calls"] / "you.wav", env["calls"] / "them.wav"
    you.write_bytes(_speech_wav())
    them.write_bytes(_speech_wav())
    seen = []
    real = brief_jobs_mod.build_brief

    async def spy(*a, **kw):
        seen.append(kw.get("scope"))
        return await real(*a, **kw)

    with patch.object(brief_jobs_mod, "build_brief", spy), TestClient(env["app"]) as client:
        job = client.post("/api/brief", json={"you": str(you), "them": str(them)}).json()["job_id"]
        assert wait_status(client, job, {"done", "error"})["status"] == "done"
        assert client.post("/api/brief", json={"you": str(you), "them": str(them), "scope": "x"}).status_code == 422
    assert seen == ["actions"]


def test_unknown_job_is_404(env):
    with TestClient(env["app"]) as client:
        assert client.get("/api/brief/nope").status_code == 404
        assert client.delete("/api/brief/nope").status_code == 404


def test_status_is_waiting_for_chat_while_gate_busy(env):
    env["gate"].enter()
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief/transcript", json={"segments": SEGMENTS}).json()["job_id"]
        assert wait_status(client, job, {"waiting_for_chat"})["status"] == "waiting_for_chat"
        assert env["llm"].calls == 0
        env["gate"].exit()
        assert wait_status(client, job, {"done"}, timeout=15)["status"] == "done"


def test_path_outside_calls_dir_is_403(env, tmp_path):
    outside = tmp_path / "secret.wav"
    outside.write_bytes(_speech_wav())
    inside = env["calls"] / "them.wav"
    inside.write_bytes(_speech_wav())
    with TestClient(env["app"]) as client:
        r = client.post("/api/brief", json={"you": str(outside), "them": str(inside)})
        assert r.status_code == 403
        r = client.post("/api/brief", json={"you": str(env["calls"] / ".." / "secret.wav"), "them": str(inside)})
        assert r.status_code == 403
        r = client.post("/api/brief", json={"you": str(env["calls"] / "missing.wav"), "them": str(inside)})
        assert r.status_code == 404
    assert outside.exists()


def test_only_the_base_whisper_model_is_accepted(env):
    you, them = env["calls"] / "you.wav", env["calls"] / "them.wav"
    you.write_bytes(_speech_wav())
    them.write_bytes(_speech_wav())
    with TestClient(env["app"]) as client:
        r = client.post("/api/brief", json={"you": str(you), "them": str(them), "whisper_model": "ggml-small-q5_1.bin"})
    assert r.status_code == 400
    assert env["whispers"] == []


def test_audio_job_transcribes_stops_whisper_and_deletes_wavs(env):
    you, them = env["calls"] / "you.wav", env["calls"] / "them.wav"
    you.write_bytes(_speech_wav())
    them.write_bytes(_speech_wav())
    with TestClient(env["app"]) as client:
        r = client.post("/api/brief", json={"you": str(you), "them": str(them), "whisper_model": "ggml-base-q5_1.bin"})
        assert r.status_code == 202
        body = wait_status(client, r.json()["job_id"], {"done", "error"})
    assert body["status"] == "done", body
    assert len(env["whispers"]) == 1
    ws = env["whispers"][0]
    assert ws.model_file == "ggml-base-q5_1.bin"
    ws.stop.assert_awaited_once()
    timings = body["result"]["timings"]
    assert {"transcribe_s", "extract_s", "write_s", "total_s"} <= set(timings)
    speakers = [s["speaker"] for s in body["result"]["transcript"]]
    assert speakers == ["Them"]  # the You copy of the same words is speaker echo
    assert not you.exists() and not them.exists()


def test_late_failure_keeps_the_wavs(env):
    you, them = env["calls"] / "you.wav", env["calls"] / "them.wav"
    you.write_bytes(_speech_wav())
    them.write_bytes(_speech_wav())

    def broken():
        raise RuntimeError("the chat model is not running")

    env["jobs"].llm_factory = broken
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief", json={"you": str(you), "them": str(them)}).json()["job_id"]
        body = wait_status(client, job, {"done", "error"})
    assert body["status"] == "error"
    assert "not running" in body["error"]
    env["whispers"][0].stop.assert_awaited_once()
    assert you.exists() and them.exists()


def test_audio_job_error_still_stops_whisper_and_keeps_wavs(env):
    you, them = env["calls"] / "you.wav", env["calls"] / "them.wav"
    you.write_bytes(_speech_wav())
    them.write_bytes(b"RIFF not really")
    with TestClient(env["app"]) as client:
        job = client.post("/api/brief", json={"you": str(you), "them": str(them)}).json()["job_id"]
        body = wait_status(client, job, {"done", "error"})
    assert body["status"] == "error"
    assert "16 kHz" in body["error"]
    assert you.exists()


# -- the gate middleware -------------------------------------------------------


@pytest.mark.asyncio
async def test_gate_releases_on_client_disconnect():
    gate = ChatGate()
    seen_busy: list[bool] = []

    async def streaming_app(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        seen_busy.append(gate.busy)
        await send({"type": "http.response.body", "body": b"data: 1\n\n", "more_body": True})
        message = await receive()
        if message["type"] == "http.disconnect":
            return
        await send({"type": "http.response.body", "body": b"", "more_body": False})

    async def receive():
        return {"type": "http.disconnect"}

    async def send(message):
        pass

    mw = ChatGateMiddleware(streaming_app, gate=gate, paths=frozenset({"/api/chat"}))
    await mw({"type": "http", "path": "/api/chat"}, receive, send)
    assert seen_busy == [True]
    assert gate.busy is False

    async def failing_app(scope, receive, send):
        raise RuntimeError("500")

    mw = ChatGateMiddleware(failing_app, gate=gate, paths=frozenset({"/api/chat"}))
    with pytest.raises(RuntimeError):
        await mw({"type": "http", "path": "/api/chat"}, receive, send)
    assert gate.busy is False


@pytest.mark.asyncio
async def test_gate_ignores_other_paths_and_lifespan():
    gate = ChatGate()
    seen: list[bool] = []

    async def app(scope, receive, send):
        seen.append(gate.busy)

    mw = ChatGateMiddleware(app, gate=gate, paths=frozenset({"/api/chat"}))
    await mw({"type": "http", "path": "/api/health"}, None, None)
    await mw({"type": "lifespan"}, None, None)
    assert seen == [False, False] and gate.generation == 0


# -- wiring in build_app -------------------------------------------------------


@pytest.fixture
def stubbed(tmp_path, monkeypatch):
    model = tmp_path / "model.gguf"
    model.write_bytes(b"x")
    monkeypatch.setenv("MINICPM_ADAPTER_DIR", str(tmp_path / "adapters"))
    monkeypatch.setenv("NYX_CALLS_DIR", str(tmp_path / "calls"))
    with patch.object(server_mod, "LlamaServer") as MockLlama, \
         patch.object(server_mod, "WhisperServer") as MockWhisper:
        llama = MockLlama.return_value
        llama.start = AsyncMock()
        llama.stop = AsyncMock()
        llama.model_path = model
        llama.alive = True
        llama.ctx_size = 4096
        whisper = MockWhisper.return_value
        whisper.stop = AsyncMock()
        yield server_mod.build_app(initial_model=model), tmp_path


def test_build_app_wires_the_gate_and_brief_routes(stubbed):
    app, tmp_path = stubbed
    jobs = app.state.brief_jobs
    gates = [m.kwargs.get("gate") for m in app.user_middleware if m.cls is ChatGateMiddleware]
    assert gates == [jobs.gate]
    assert jobs.calls_dir == (tmp_path / "calls").resolve()
    outside = tmp_path / "x.wav"
    outside.write_bytes(_speech_wav())
    with TestClient(app) as client:
        r = client.post("/api/brief", json={"you": str(outside), "them": str(outside)})
        assert r.status_code == 403
        # identity replies come from the gateway itself; the gate is released after
        r = client.post("/api/chat", json={"messages": [{"role": "user", "content": "who are you"}]})
        assert r.status_code == 200
        assert jobs.gate.generation == 1 and not jobs.gate.busy


def test_register_brief_reads_calls_dir_default(tmp_path, monkeypatch):
    monkeypatch.delenv("NYX_CALLS_DIR", raising=False)
    assert brief_jobs_mod.default_calls_dir() == Path.home() / ".minicpm" / "calls"
    monkeypatch.setenv("NYX_CALLS_DIR", str(tmp_path))
    assert brief_jobs_mod.default_calls_dir() == tmp_path


def test_an_audio_job_with_no_speech_in_either_track_finishes_empty_and_says_so(env):
    you, them = env["calls"] / "you.wav", env["calls"] / "them.wav"
    you.write_bytes(_wav([0] * RATE * 3))
    them.write_bytes(_wav([0] * RATE * 3))
    with patch("gateway.brief_jobs.get_logger") as get_logger:
        with TestClient(env["app"]) as client:
            job = client.post("/api/brief", json={"you": str(you), "them": str(them)}).json()["job_id"]
            body = wait_status(client, job, {"done", "error"})
    assert body["status"] == "done", body
    assert body["result"]["transcript"] == []
    warned = [c.args[0] % c.args[1:] for c in get_logger.return_value.warning.call_args_list]
    assert any("no speech" in w for w in warned), warned
