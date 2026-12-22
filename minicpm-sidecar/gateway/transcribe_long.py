"""Long-audio transcription and the You/Them timeline for call briefs.

Each track (mic "You", loopback "Them") is trimmed to speech regions,
packed into chunks of at most 28 s of audio, sent to a job-only
whisper-server and mapped back to original-track milliseconds before the
two tracks merge into one timeline.

Probe the bundled binary: `python -m gateway.transcribe_long --probe <wav>`.
"""

from __future__ import annotations

import array
import asyncio
import io
import json
import os
import platform
import re
import sys
import unicodedata
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import Awaitable, Callable, Literal, Optional

import httpx

from .audio_trim import frame_db, read_wav_pcm16, speech_regions
from .log_setup import get_logger, resolve_log_dir
from .lowprio import set_priority
from .whisper_client import WhisperServer

Speaker = Literal["You", "Them"]
WhisperCall = Callable[[bytes], Awaitable[dict]]
NO_SPEECH_MAX = 0.6
PIECE_GAP_MS = 500


@dataclass
class Segment:
    speaker: Speaker
    start_ms: int
    end_ms: int
    text: str


@dataclass
class Chunk:
    """A run of trimmed audio: `pieces` are original-track (start, end) spans."""

    start_ms: int
    end_ms: int
    pieces: list[tuple[int, int]] = field(default_factory=list)
    # Silence inserted between pieces in the chunk audio, so Whisper ends a
    # segment where the speaker paused instead of running utterances together.
    gap_ms: int = 0

    def duration_ms(self) -> int:
        return sum(b - a for a, b in self.pieces) + self.gap_ms * max(0, len(self.pieces) - 1)

    def to_original(self, chunk_ms: int) -> int:
        """A start time; one inside an inserted gap maps to the next piece."""
        offset = max(0, int(chunk_ms))
        for n, (a, b) in enumerate(self.pieces):
            if offset < b - a:
                return a + offset
            offset -= b - a
            if n + 1 < len(self.pieces):
                if offset < self.gap_ms:
                    return self.pieces[n + 1][0]
                offset -= self.gap_ms
        return self.pieces[-1][1] if self.pieces else self.start_ms

    def spans(self, start_ms: int, end_ms: int) -> list[tuple[int, int]]:
        """The (original start, length) of each piece of audio the chunk-time span [start, end] covers.

        The silence inserted between pieces belongs to no one, so a span that crosses it comes
        back as one entry per piece, each at its place in the original track.
        """
        out: list[tuple[int, int]] = []
        offset = 0
        for a, b in self.pieces:
            lo, hi = max(int(start_ms), offset), min(int(end_ms), offset + (b - a))
            if hi > lo:
                out.append((a + lo - offset, hi - lo))
            offset += (b - a) + self.gap_ms
        return out

    def end_to_original(self, chunk_ms: int) -> int:
        """An end time; it stays in its piece, so it never jumps a trimmed span."""
        offset = max(0, int(chunk_ms))
        for n, (a, b) in enumerate(self.pieces):
            if offset <= b - a:
                return a + offset
            offset -= b - a
            if n + 1 < len(self.pieces):
                if offset <= self.gap_ms:
                    return b
                offset -= self.gap_ms
        return self.pieces[-1][1] if self.pieces else self.end_ms


def plan_chunks(
    regions: list[tuple[int, int]], max_chunk_ms: int = 28000, overlap_ms: int = 1500, gap_ms: int = 0
) -> list[Chunk]:
    """Pack whole regions up to `max_chunk_ms` of audio (inserted gaps included);
    split only longer regions, with overlap."""
    chunks: list[Chunk] = []
    pieces: list[tuple[int, int]] = []
    total = 0

    def flush() -> None:
        nonlocal pieces, total
        if pieces:
            chunks.append(Chunk(pieces[0][0], pieces[-1][1], pieces, gap_ms))
        pieces, total = [], 0

    step = max(1, max_chunk_ms - overlap_ms)
    for a, b in regions:
        length = b - a
        if length <= 0:
            continue
        if length > max_chunk_ms:
            flush()
            start = a
            while True:
                end = min(b, start + max_chunk_ms)
                chunks.append(Chunk(start, end, [(start, end)]))
                if end >= b:
                    break
                start += step
            continue
        extra = gap_ms if pieces else 0
        if total + extra + length > max_chunk_ms:
            flush()
            extra = 0
        pieces.append((a, b))
        total += extra + length
    flush()
    return chunks


_NON_SPEECH_TAG = re.compile(r"[\[(][^\[\]()]{1,40}[\])]")


def _clean(text: str) -> str:
    text = " ".join(str(text or "").split())
    # Whisper writes [BLANK_AUDIO], (silence) and the like for sound it takes to be no speech; a segment
    # that is only such a tag is not a transcript.
    return "" if _NON_SPEECH_TAG.fullmatch(text) else text


def _held_back_as_no_speech(body: dict) -> bool:
    """True when the response has text that only the no-speech check kept out."""
    raw = body.get("segments")
    return isinstance(raw, list) and any(
        isinstance(s, dict) and float(s.get("no_speech_prob", 0.0) or 0.0) > NO_SPEECH_MAX and _clean(s.get("text", ""))
        for s in raw
    )


def segments_from_verbose(body: dict, chunk: Chunk, speaker: Speaker) -> list[Segment]:
    raw = body.get("segments")
    if not raw or not all(isinstance(s, dict) and "start" in s for s in raw):
        text = _clean(body.get("text", "")) or _clean(
            " ".join(str(s.get("text", "")) for s in (raw or []) if isinstance(s, dict))
        )
        return [Segment(speaker, chunk.start_ms, chunk.end_ms, text)] if text else []
    out: list[Segment] = []
    for s in raw:
        if float(s.get("no_speech_prob", 0.0) or 0.0) > NO_SPEECH_MAX:
            continue
        text = _clean(s.get("text", ""))
        if not text:
            continue
        start = int(round(float(s["start"]) * 1000))
        end = int(round(float(s.get("end", s["start"])) * 1000))
        spans = chunk.spans(start, end)
        if len(spans) < 2:
            a = chunk.to_original(start)
            out.append(Segment(speaker, a, max(a, chunk.end_to_original(end)), text))
            continue
        # A segment that runs across cut silence (the other side's turn) becomes one segment per
        # piece, the words shared out by length, so each part keeps its own place in the track.
        words = text.split()
        total = sum(length for _, length in spans)
        done = taken = 0
        for n, (a, length) in enumerate(spans):
            taken += length
            upto = len(words) if n == len(spans) - 1 else round(len(words) * taken / total)
            if upto > done:
                out.append(Segment(speaker, a, a + length, " ".join(words[done:upto])))
            done = upto
    return out


_WORD = re.compile(r"[\w']+")


def _words(text: str) -> list[str]:
    folded = unicodedata.normalize("NFKC", text).casefold().replace("\u2019", "'")
    return [w.strip("'") for w in _WORD.findall(folded) if w.strip("'")]


def dedupe_overlap(prev: Segment, nxt: Segment) -> Segment:
    """Drop words at the start of `nxt` that repeat the end of `prev` (forced cut)."""
    a, tokens = _words(prev.text), nxt.text.split()
    b = [(_words(t) or [""])[0] for t in tokens]
    for k in range(min(len(a), len(b), 12), 0, -1):
        if a[-k:] == b[:k]:
            return Segment(nxt.speaker, nxt.start_ms, nxt.end_ms, " ".join(tokens[k:]))
    return nxt


_SENTENCE_GAP = re.compile(r"(?<=[.!?])\s+")
_SENTENCE_END = re.compile(r"[.!?][\"')\]]*$")


def resentence(segments: list[Segment], max_pending: int = 300) -> list[Segment]:
    """Re-cut one speaker's segments at sentence ends.

    Whisper ends a segment wherever its window ends, often mid-sentence. Once the two tracks
    are interleaved by start time, the other side's turn lands in the middle of that sentence
    and the commitment finder sees two fragments.

    A sentence starts where its first word is heard and lasts as long as the pieces of the
    segments it covers (a segment's time is shared out by characters), so talk time is never
    counted twice. A sentence longer than max_pending characters is cut at segment starts.
    """
    segs = [s for s in sorted(segments, key=lambda s: s.start_ms) if s.text.strip()]
    if not segs:
        return []
    text = ""
    spans: list[tuple[int, int, Segment]] = []
    for s in segs:
        piece = s.text.strip()
        if text:
            text += " "
        spans.append((len(text), len(text) + len(piece), s))
        text += piece
    ranges: list[tuple[int, int]] = []
    pos = 0
    for m in _SENTENCE_GAP.finditer(text):
        ranges.append((pos, m.start()))
        pos = m.end()
    if pos < len(text):
        ranges.append((pos, len(text)))
    cut: list[tuple[int, int]] = []
    for a, b in ranges:
        if b - a <= max_pending:
            cut.append((a, b))
            continue
        edges = [a] + [cs for cs, _, _ in spans if a < cs < b] + [b]
        cut.extend(zip(edges, edges[1:]))
    out: list[Segment] = []
    for a, b in cut:
        first_ms: Optional[int] = None
        talk = 0.0
        for cs, ce, seg in spans:
            lo, hi = max(a, cs), min(b, ce)
            if hi <= lo or ce <= cs:
                continue
            length = seg.end_ms - seg.start_ms
            if first_ms is None:
                first_ms = seg.start_ms + round(length * (lo - cs) / (ce - cs))
            talk += length * (hi - lo) / (ce - cs)
        if first_ms is None:
            continue
        out.append(Segment(segs[0].speaker, first_ms, first_ms + round(talk), text[a:b]))
    return out


def merge_tracks(you: list[Segment], them: list[Segment], echo_ratio: float = 0.8) -> list[Segment]:
    """One timeline ordered by start (ties: Them first), without speaker echo on You.

    Echo is judged on Whisper's own segments (their times overlap); what is kept is then
    re-cut into whole sentences (resentence)."""
    kept: list[Segment] = []
    them_words = [(t, set(_words(t.text))) for t in them]
    for y in you:
        words = _words(y.text)
        echo = False
        if words:
            for t, tw in them_words:
                if y.start_ms < t.end_ms and t.start_ms < y.end_ms:
                    if sum(w in tw for w in words) / len(words) >= echo_ratio:
                        echo = True
                        break
        if not echo:
            kept.append(y)
    return sorted(resentence(kept) + resentence(list(them)), key=lambda s: (s.start_ms, 0 if s.speaker == "Them" else 1))


def wer(reference: str, hypothesis: str) -> float:
    ref, hyp = _words(reference), _words(hypothesis)
    if not ref:
        return 0.0 if not hyp else 1.0
    row = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, row[0] = row[0], i
        for j, h in enumerate(hyp, 1):
            cur = min(row[j] + 1, row[j - 1] + 1, prev + (r != h))
            prev, row[j] = row[j], cur
    return row[-1] / len(ref)


def _wav_bytes(pcm: array.array, rate: int) -> bytes:
    data = pcm
    if sys.byteorder == "big":
        data = array.array("h", pcm)
        data.byteswap()
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(data.tobytes())
    return buf.getvalue()


def _chunk_pcm(pcm: array.array, rate: int, chunk: Chunk) -> array.array:
    out = array.array("h")
    gap = array.array("h", bytes(2 * (chunk.gap_ms * rate // 1000)))
    for n, (a, b) in enumerate(chunk.pieces):
        if n:
            out.extend(gap)
        out.extend(pcm[a * rate // 1000:b * rate // 1000])
    return out


async def transcribe_track(
    pcm: array.array,
    rate: int,
    speaker: Speaker,
    call: WhisperCall,
    on_progress: Callable[[float], None],
) -> list[Segment]:
    db = await asyncio.to_thread(frame_db, pcm, rate)
    regions = speech_regions(db)
    # Levels and counts only, never words: the one line that tells an empty transcript from a quiet or silent track.
    get_logger().info(
        "call track %s: %.1f s, loudest frame %.0f dBFS, %d speech span(s) totalling %.1f s",
        speaker, len(pcm) / rate, max(db, default=-96.0), len(regions), sum(end - start for start, end in regions) / 1000,
    )
    chunks = plan_chunks(regions, gap_ms=PIECE_GAP_MS)
    out: list[Segment] = []
    for i, chunk in enumerate(chunks):
        wav = _wav_bytes(_chunk_pcm(pcm, rate, chunk), rate)
        body = await call(wav)
        segments = segments_from_verbose(body, chunk, speaker)
        if not segments and _held_back_as_no_speech(body):
            # whisper-server reports a stale no_speech_prob for the first request after one that held only
            # noise (0.80 on a clear sentence, 0.08 when asked again), so ask once more before dropping the text.
            segments = segments_from_verbose(await call(wav), chunk, speaker)
        for seg in segments:
            if out and seg.start_ms < out[-1].end_ms:
                seg = dedupe_overlap(out[-1], seg)
            if seg.text:
                out.append(seg)
        on_progress((i + 1) / len(chunks))
    if not chunks:
        on_progress(1.0)
    return out


class JobWhisperServer(WhisperServer):
    """A whisper-server for brief jobs: English, timestamps, below-normal priority."""

    def __init__(self, *, model_root: Optional[Path], threads: int = 4, model_file: Optional[str] = None) -> None:
        super().__init__(model_root=model_root, threads=threads)
        if model_file:
            root = model_root or (Path.home() / ".minicpm" / "models")
            self.model_path = root / "whisper" / model_file
        # Own pid file: _start reaps the pid it finds there, and the shared
        # one belongs to the push-to-talk whisper-server.
        self._pid_file = resolve_log_dir() / "whisper-job.pid"

    def _argv(self, binary: Path) -> list[str]:
        argv = [a for a in super()._argv(binary) if a != "--no-timestamps"]
        argv[argv.index("--language") + 1] = "en"
        return argv

    async def _start(self, binary: Path) -> None:
        await super()._start(binary)
        if self._proc is not None:
            set_priority(self._proc.pid, below=True)


def make_whisper_call(ws: JobWhisperServer) -> WhisperCall:
    async def call(wav: bytes) -> dict:
        if not ws.alive:
            info = await ws.prepare()
            if info.get("status") != "ready":
                raise RuntimeError(info.get("error") or "speech-to-text is not available")
        data = {
            "response_format": "verbose_json",
            "no_timestamps": "false",
            "temperature": "0.0",
            "language": "en",
        }
        async with httpx.AsyncClient(timeout=httpx.Timeout(300.0, connect=5.0)) as client:
            r = await client.post(
                f"http://{ws.host}:{ws.port}/inference",
                files={"file": ("chunk.wav", wav, "audio/wav")},
                data=data,
            )
        r.raise_for_status()
        body = r.json()
        if isinstance(body, dict) and "error" in body:
            raise RuntimeError(str(body["error"]))
        return body

    return call


async def _probe(path: Path) -> dict:
    rate, pcm = read_wav_pcm16(path.read_bytes())
    chunks = plan_chunks(speech_regions(frame_db(pcm, rate)), gap_ms=PIECE_GAP_MS)
    if not chunks:
        return {"timestamps": "unknown", "error": "no speech found"}
    root = os.environ.get("MINICPM_MODEL_DIR")
    ws = JobWhisperServer(model_root=Path(root) if root else None)
    try:
        body = await make_whisper_call(ws)(_wav_bytes(_chunk_pcm(pcm, rate, chunks[0]), rate))
    finally:
        await ws.stop()
    segs = body.get("segments") or []
    stamped = bool(segs) and all("start" in s for s in segs)
    return {
        "timestamps": "yes" if stamped else "no",
        "keys": sorted(segs[0].keys()) if segs else [],
        "segments": [
            {k: s.get(k) for k in ("start", "end", "no_speech_prob", "text")} for s in segs[:5]
        ],
        "chunk": {"start_ms": chunks[0].start_ms, "end_ms": chunks[0].end_ms},
        "mapped": [vars(s) for s in segments_from_verbose(body, chunks[0], "You")][:5],
    }


def main(argv: Optional[list[str]] = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(prog="python -m gateway.transcribe_long")
    parser.add_argument("--probe", type=Path, required=True, help="16 kHz mono PCM16 WAV")
    args = parser.parse_args(argv)
    print(json.dumps(asyncio.run(_probe(args.probe)), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
