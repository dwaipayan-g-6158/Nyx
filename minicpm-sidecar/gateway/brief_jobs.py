"""Brief jobs: transcribe two call tracks, then build a grounded brief.

One job runs at a time on a single asyncio worker that starts with the
first job (nothing resident before that). The job whisper-server lives only
for the transcription step; llama-server drops below normal priority only
while a window runs. Results stay in memory. The input WAVs are deleted
when the job is done (a failed job keeps them for a retry).

Routes: POST /api/brief, POST /api/brief/transcript, GET /api/brief/{id},
DELETE /api/brief/{id}. DELETE cancels a queued or running job, and forgets a
finished one (done, error or cancelled), which drops its result and transcript
from memory.
"""

from __future__ import annotations

import asyncio
import inspect
import os
import time
import uuid
from contextlib import asynccontextmanager, suppress
from dataclasses import asdict
from pathlib import Path
from typing import Any, Callable, Literal, Optional, Union

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import lowprio
from .audio_trim import read_wav_pcm16
from .brief import build_brief, render_markdown
from .brief_claude import claude_brief
from .brief_llm import LlmClient, probe_mode
from .chat_gate import ChatGate
from .cloud import CloudUnavailable, token_ok
from .log_setup import get_logger
from .transcribe_long import JobWhisperServer, Segment, make_whisper_call, merge_tracks, transcribe_track

# Program decision: English, Whisper base only (no small-model download).
ALLOWED_WHISPER_MODELS = ("ggml-base-q5_1.bin",)
_ACTIVE = ("transcribing", "extracting", "writing")
_FINISHED = ("done", "error", "cancelled")
Scope = Literal["actions", "full"]


def default_calls_dir() -> Path:
    env = os.environ.get("NYX_CALLS_DIR")
    return Path(env) if env else Path.home() / ".minicpm" / "calls"


async def _maybe_await(value):
    return await value if inspect.isawaitable(value) else value


class BriefJobs:
    def __init__(
        self,
        *,
        llm_factory: Callable[[], Any],
        whisper_factory: Callable[[Optional[str]], Any],
        gate: ChatGate,
        ctx_size: Union[int, Callable[[], int]],
        calls_dir: Path,
        make_call: Callable[[Any], Any] = make_whisper_call,
        set_low_priority: Callable[[bool], None] = lambda low: None,
        cloud: Any = None,
        gateway_token: Optional[str] = None,
    ) -> None:
        self.llm_factory = llm_factory
        self.cloud = cloud  # CloudEngine: writes the brief when a job asks for Claude and it is ready
        self.gateway_token = gateway_token
        self.whisper_factory = whisper_factory
        self.gate = gate
        self.ctx_size = ctx_size
        self.calls_dir = Path(calls_dir).expanduser().resolve()
        self.make_call = make_call
        self.set_low_priority = set_low_priority
        self._jobs: dict[str, dict] = {}
        self._queue: Optional[asyncio.Queue] = None
        self._worker: Optional[asyncio.Task] = None
        self._running: Optional[asyncio.Task] = None
        self._whisper: Any = None

    # -- public API ---------------------------------------------------------

    def resolve_call_file(self, raw: str) -> Path:
        """A WAV path inside calls_dir. PermissionError outside, FileNotFoundError when absent."""
        path = Path(raw).expanduser().resolve()
        if not path.is_relative_to(self.calls_dir):
            raise PermissionError(f"{raw} is outside the calls folder")
        if not path.is_file():
            raise FileNotFoundError(f"{raw} does not exist")
        return path

    def submit_audio(self, you: Path, them: Path, whisper_model: Optional[str] = None, scope: Scope = "actions", claude: bool = False) -> str:
        return self._submit(
            {"kind": "audio", "you": Path(you), "them": Path(them), "whisper_model": whisper_model, "scope": scope, "claude": claude}
        )

    def submit_transcript(self, segments: list[Segment], scope: Scope = "actions", claude: bool = False) -> str:
        return self._submit({"kind": "transcript", "segments": list(segments), "scope": scope, "claude": claude})

    def claude_allowed(self, token: Optional[str]) -> bool:
        """A job may ask for Claude only with the gateway token, like chat."""
        return token_ok(token, self.gateway_token)

    def get(self, job_id: str) -> dict:
        job = self._jobs[job_id]
        status = job["status"]
        if status in ("extracting", "writing") and self.gate.busy:
            status = "waiting_for_chat"
        out = {"status": status, "progress": round(job["progress"], 3)}
        if job.get("result") is not None:
            out["result"] = job["result"]
        if job.get("error"):
            out["error"] = job["error"]
        return out

    def cancel(self, job_id: str) -> bool:
        job = self._jobs[job_id]
        if job["status"] == "queued":
            job["status"] = "cancelled"
            return True
        if job["status"] in _ACTIVE and self._running is not None and not self._running.done():
            job["cancel"] = True
            self._running.cancel()
            return True
        return False

    def forget(self, job_id: str) -> bool:
        """Drop a finished job (and its result) from memory. Queued and running jobs stay."""
        job = self._jobs.get(job_id)
        if job is None or job["status"] not in _FINISHED:
            return False
        del self._jobs[job_id]
        return True

    async def aclose(self) -> None:
        for task in (self._running, self._worker):
            if task is not None and not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError, Exception):
                    await task
        await self._stop_whisper()

    # -- worker -------------------------------------------------------------

    def _submit(self, spec: dict) -> str:
        job_id = uuid.uuid4().hex[:12]
        self._jobs[job_id] = {"status": "queued", "progress": 0.0, "spec": spec, "result": None, "error": None}
        if self._queue is None:
            self._queue = asyncio.Queue()
        if self._worker is None or self._worker.done():
            self._worker = asyncio.get_running_loop().create_task(self._work())
        self._queue.put_nowait(job_id)
        return job_id

    async def _work(self) -> None:
        assert self._queue is not None
        while True:
            job_id = await self._queue.get()
            job = self._jobs.get(job_id)
            if job is None or job["status"] != "queued":
                continue  # cancelled (and possibly forgotten) while it waited
            self._running = asyncio.ensure_future(self._run(job))
            try:
                await self._running
            except asyncio.CancelledError:
                if not job.get("cancel"):
                    raise
                job["status"] = "cancelled"
            finally:
                self._running = None
                self.set_low_priority(False)
                job.pop("spec", None)

    async def _stop_whisper(self) -> None:
        ws, self._whisper = self._whisper, None
        if ws is not None:
            await ws.stop()

    async def _run(self, job: dict) -> None:
        spec = job["spec"]
        t0 = time.monotonic()
        timings: dict[str, float] = {}
        audio = spec["kind"] == "audio"
        span = (0.5, 0.4) if audio else (0.0, 0.9)
        try:
            if audio:
                job["status"] = "transcribing"
                segments = await self._transcribe(job, spec)
                timings["transcribe_s"] = round(time.monotonic() - t0, 3)
            else:
                segments = spec["segments"]
            job["status"] = "extracting"
            job["progress"] = span[0]

            def on_progress(stage: str, p: float) -> None:
                if stage == "writing":
                    job["status"] = "writing"
                    job["progress"] = span[0] + span[1] + 0.1 * p
                else:
                    job["progress"] = span[0] + span[1] * p

            brief = None
            engine = "local"
            fallback = ""
            if spec.get("claude") and self.cloud is not None:
                if not self.cloud.ready():
                    fallback = "claude not ready"
                else:
                    try:
                        brief = await claude_brief(segments, self.cloud, spec["scope"])
                        engine = "claude"
                    except CloudUnavailable as failure:
                        self.cloud.note_failure(failure)
                        fallback = failure.reason
                    except (ValueError, KeyError, TypeError) as exc:
                        fallback = f"bad answer ({type(exc).__name__})"
            if brief is None:
                llm = await _maybe_await(self.llm_factory())
                ctx = self.ctx_size() if callable(self.ctx_size) else self.ctx_size
                brief = await build_brief(
                    segments, llm, self.gate, int(ctx),
                    set_low_priority=self.set_low_priority, on_progress=on_progress,
                    scope=spec["scope"],
                )
            get_logger().info("brief written by %s%s", engine, f" (fallback: {fallback})" if fallback else "")
            timings.update({k: v for k, v in brief.timings.items()})
            timings["total_s"] = round(time.monotonic() - t0, 3)
            brief.timings = timings
            job["result"] = {
                "items": [asdict(i) for i in brief.items],
                "metrics": brief.metrics,
                "summary": brief.summary,
                "email": brief.email,
                "transcript": [asdict(s) for s in brief.transcript],
                "dropped": brief.dropped,
                "failed_windows": brief.failed_windows,
                "timings": timings,
                "markdown": render_markdown(brief),
                "engine": engine,
            }
            job["progress"] = 1.0
            job["status"] = "done"
            if audio:
                # Call audio is not kept once the brief (with its transcript)
                # exists; a failed job keeps it so it can be retried.
                for path in (spec["you"], spec["them"]):
                    with suppress(OSError):
                        path.unlink()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            get_logger().exception("brief job failed: %s", exc)
            job["status"] = "error"
            job["error"] = str(exc) or type(exc).__name__

    async def _transcribe(self, job: dict, spec: dict) -> list[Segment]:
        you_rate, you_pcm = read_wav_pcm16(await asyncio.to_thread(spec["you"].read_bytes))
        them_rate, them_pcm = read_wav_pcm16(await asyncio.to_thread(spec["them"].read_bytes))
        self._whisper = self.whisper_factory(spec.get("whisper_model"))
        try:
            call = self.make_call(self._whisper)

            def progress(base: float):
                return lambda p: job.__setitem__("progress", base + 0.25 * p)

            you = await transcribe_track(you_pcm, you_rate, "You", call, progress(0.0))
            them = await transcribe_track(them_pcm, them_rate, "Them", call, progress(0.25))
        finally:
            await self._stop_whisper()
        if not you and not them:
            get_logger().warning(
                "brief job: no speech was transcribed from either track (you %.1f s, them %.1f s); the transcript is empty",
                len(you_pcm) / you_rate, len(them_pcm) / them_rate,
            )
        return merge_tracks(you, them)


# -- routes -------------------------------------------------------------------


class BriefAudioRequest(BaseModel):
    you: str
    them: str
    whisper_model: Optional[str] = None
    scope: Scope = "actions"
    claude: bool = False  # honoured only with the X-Nyx-Token header


class SegmentIn(BaseModel):
    speaker: Literal["You", "Them"]
    start_ms: int = Field(ge=0)
    end_ms: int = Field(ge=0)
    text: str


class BriefTranscriptRequest(BaseModel):
    segments: list[SegmentIn]
    scope: Scope = "actions"
    claude: bool = False  # honoured only with the X-Nyx-Token header


def add_brief_routes(app: FastAPI, jobs: BriefJobs) -> None:
    @app.post("/api/brief")
    async def brief_audio(req: BriefAudioRequest, request: Request):
        if req.whisper_model is not None and req.whisper_model not in ALLOWED_WHISPER_MODELS:
            return JSONResponse({"error": f"whisper_model must be one of {list(ALLOWED_WHISPER_MODELS)}"}, status_code=400)
        try:
            you = jobs.resolve_call_file(req.you)
            them = jobs.resolve_call_file(req.them)
        except PermissionError as exc:
            return JSONResponse({"error": str(exc)}, status_code=403)
        except FileNotFoundError as exc:
            return JSONResponse({"error": str(exc)}, status_code=404)
        claude = req.claude and jobs.claude_allowed(request.headers.get("x-nyx-token"))
        return JSONResponse({"job_id": jobs.submit_audio(you, them, req.whisper_model, req.scope, claude)}, status_code=202)

    @app.post("/api/brief/transcript")
    async def brief_transcript(req: BriefTranscriptRequest, request: Request):
        segments = [Segment(s.speaker, s.start_ms, max(s.start_ms, s.end_ms), s.text) for s in req.segments]
        claude = req.claude and jobs.claude_allowed(request.headers.get("x-nyx-token"))
        return JSONResponse({"job_id": jobs.submit_transcript(segments, req.scope, claude)}, status_code=202)

    @app.get("/api/brief/{job_id}")
    async def brief_status(job_id: str):
        try:
            return jobs.get(job_id)
        except KeyError:
            return JSONResponse({"error": "unknown job"}, status_code=404)

    @app.delete("/api/brief/{job_id}")
    async def brief_cancel(job_id: str):
        try:
            cancelled = jobs.cancel(job_id)
        except KeyError:
            return JSONResponse({"error": "unknown job"}, status_code=404)
        return {"cancelled": cancelled, "forgotten": False if cancelled else jobs.forget(job_id)}


def register_brief(app: FastAPI, *, server, gate: ChatGate, model_root: Optional[Path], cloud: Any = None, gateway_token: Optional[str] = None) -> BriefJobs:
    """Wire brief jobs to the gateway's LlamaServer; values are read at job time."""
    modes: dict[str, str] = {}

    async def llm_factory() -> LlmClient:
        if not server.alive:
            raise RuntimeError("the chat model is not running")
        base = f"http://{server.host}:{server.port}"
        if base not in modes:
            modes[base] = await probe_mode(base)
        return LlmClient(base, mode=modes[base])

    def set_low_priority(low: bool) -> None:
        proc = getattr(server, "_proc", None)
        if proc is not None:
            lowprio.set_priority(proc.pid, low)

    jobs = BriefJobs(
        llm_factory=llm_factory,
        whisper_factory=lambda model_file: JobWhisperServer(model_root=model_root, model_file=model_file),
        gate=gate,
        ctx_size=lambda: server.ctx_size,
        calls_dir=default_calls_dir(),
        set_low_priority=set_low_priority,
        cloud=cloud,
        gateway_token=gateway_token,
    )
    add_brief_routes(app, jobs)
    app.state.brief_jobs = jobs

    # Stop the worker (and a job whisper-server) before the gateway's own
    # shutdown stops llama-server.
    inner = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(a):
        async with inner(a) as state:
            try:
                yield state
            finally:
                await jobs.aclose()

    app.router.lifespan_context = lifespan
    return jobs
