"""Stdlib silence trimming for call audio.

Call tracks are 16 kHz mono PCM16 WAVs. `frame_db` measures each 20 ms
frame's RMS level and `speech_regions` keeps the spans that rise above an
adaptive threshold, in original-track milliseconds, so the transcriber only
sends speech to whisper-server. Pure Python (no numpy): a 30-minute track
is 90,000 frames.
"""

from __future__ import annotations

import array
import io
import math
import operator
import sys
import wave

SILENCE_FLOOR_DB = -96.0
_FORMAT_ERROR = "expected 16 kHz mono PCM16"


def read_wav_pcm16(data: bytes) -> tuple[int, array.array]:
    """Return (rate, samples) for a 16 kHz mono PCM16 WAV; ValueError otherwise."""
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            if (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getcomptype()) != (1, 2, 16000, "NONE"):
                raise ValueError(_FORMAT_ERROR)
            rate = w.getframerate()
            raw = w.readframes(w.getnframes())
    except (wave.Error, EOFError) as exc:
        raise ValueError(_FORMAT_ERROR) from exc
    samples = array.array("h")
    samples.frombytes(raw[: len(raw) - (len(raw) % 2)])
    if sys.byteorder == "big":
        samples.byteswap()
    return rate, samples


def frame_db(samples: array.array, rate: int, frame_ms: int = 20) -> list[float]:
    """RMS level of each frame in dBFS, floored at -96 (digital silence)."""
    size = max(1, rate * frame_ms // 1000)
    full_scale = 32768.0 * 32768.0
    out: list[float] = []
    for start in range(0, len(samples), size):
        frame = samples[start:start + size]
        power = sum(map(operator.mul, frame, frame)) / len(frame) / full_scale
        out.append(max(SILENCE_FLOOR_DB, 10.0 * math.log10(power)) if power > 0 else SILENCE_FLOOR_DB)
    return out


FLOOR_DB = -50.0
QUIET_FLOOR_DB = -70.0
QUIET_TRACK_DB = -45.0


def _threshold(db: list[float]) -> float:
    ordered = sorted(db)
    p10 = ordered[int(0.1 * (len(ordered) - 1))]
    loud = ordered[int(0.99 * (len(ordered) - 1))]
    # A track whose loud frames (the 99th percentile, so a pop does not set it) sit under -45 dBFS is a
    # low-gain microphone or a low-volume loopback: its speech runs at -50 to -65 dBFS and Whisper reads it
    # cleanly, so it is read down to -70 dBFS, where recording noise starts. Any other track keeps -50: a lower
    # floor there merges faint noise bursts into the speech and Whisper then returns nothing for the chunk.
    floor = QUIET_FLOOR_DB if loud < QUIET_TRACK_DB else FLOOR_DB
    # Above the noise floor, but never stricter than -35 dBFS, so a track
    # that is mostly speech keeps its speech.
    return max(floor, min(p10 + 12.0, -35.0))


def speech_regions(
    db: list[float],
    frame_ms: int = 20,
    min_speech_ms: int = 250,
    min_silence_ms: int = 600,
    pad_ms: int = 150,
) -> list[tuple[int, int]]:
    """Speech spans [(start_ms, end_ms)] in original-track milliseconds."""
    if not db:
        return []
    threshold = _threshold(db)
    runs: list[list[int]] = []
    for i, level in enumerate(db):
        if level <= threshold:
            continue
        start, end = i * frame_ms, (i + 1) * frame_ms
        if runs and start - runs[-1][1] < min_silence_ms:
            runs[-1][1] = end
        else:
            runs.append([start, end])
    track_end = len(db) * frame_ms
    out: list[tuple[int, int]] = []
    for start, end in runs:
        if end - start < min_speech_ms:
            continue
        start, end = max(0, start - pad_ms), min(track_end, end + pad_ms)
        if out and start <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], end))
        else:
            out.append((start, end))
    return out
