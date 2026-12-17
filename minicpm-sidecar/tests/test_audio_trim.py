"""Stdlib silence trimming for call audio (plan C Task 3)."""

from __future__ import annotations

import array
import io
import math
import random
import struct
import wave

import pytest

from gateway.audio_trim import frame_db, read_wav_pcm16, speech_regions

RATE = 16000


def tone(ms: int, amp: float, freq: float = 440.0) -> list[int]:
    n = RATE * ms // 1000
    return [int(round(amp * 32767 * math.sin(2 * math.pi * freq * i / RATE))) for i in range(n)]


def tone_db(ms: int, dbfs: float) -> list[int]:
    # Peak amplitude of a sine whose RMS is `dbfs`.
    return tone(ms, min(1.0, 10 ** (dbfs / 20) * math.sqrt(2)))


def silence(ms: int) -> list[int]:
    return [0] * (RATE * ms // 1000)


def regions(samples: list[int]) -> list[tuple[int, int]]:
    return speech_regions(frame_db(array.array("h", samples), RATE))


def _wav(samples: list[int], *, rate: int = RATE, channels: int = 1, width: int = 2) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.setframerate(rate)
        if width == 2:
            w.writeframes(struct.pack(f"<{len(samples)}h", *samples))
        else:
            w.writeframes(bytes(128 for _ in samples))
    return buf.getvalue()


def test_read_wav_pcm16_round_trips():
    rate, pcm = read_wav_pcm16(_wav([0, 1, -1, 32767]))
    assert rate == RATE
    assert list(pcm) == [0, 1, -1, 32767]


@pytest.mark.parametrize("kwargs", [{"width": 1}, {"channels": 2}, {"rate": 44100}])
def test_read_wav_pcm16_rejects_other_formats(kwargs):
    with pytest.raises(ValueError, match="expected 16 kHz mono PCM16"):
        read_wav_pcm16(_wav([0] * 32, **kwargs))


def test_read_wav_pcm16_rejects_garbage():
    with pytest.raises(ValueError, match="expected 16 kHz mono PCM16"):
        read_wav_pcm16(b"not a wav")


def test_frame_db_floor_and_level():
    db = frame_db(array.array("h", silence(40) + tone_db(40, -20.0)), RATE)
    assert db[:2] == [-96.0, -96.0]
    assert all(abs(v + 20.0) < 0.5 for v in db[2:])


def test_two_tones_give_padded_regions_clipped_at_track_end():
    samples = silence(1000) + tone(2000, 0.3) + silence(3000) + tone(1000, 0.3)
    assert regions(samples) == [(850, 3150), (5850, 7000)]


def test_short_blip_is_not_speech():
    assert regions(silence(1000) + tone(200, 0.3) + silence(1000)) == []


def test_tones_400ms_apart_merge():
    got = regions(silence(1000) + tone(500, 0.3) + silence(400) + tone(500, 0.3) + silence(1000))
    assert got == [(850, 2550)]


def test_noise_bed_keeps_only_the_tone():
    rng = random.Random(7)
    sigma = 10 ** (-40 / 20) * 32767
    bed = [int(rng.gauss(0.0, sigma)) for _ in range(RATE * 6)]
    loud = tone_db(1000, -10.0)
    start = RATE * 2
    samples = bed[:start] + [b + t for b, t in zip(bed[start:start + len(loud)], loud)] + bed[start + len(loud):]
    assert regions(samples) == [(1850, 3150)]


def test_mostly_speech_track_keeps_its_speech():
    got = regions(silence(500) + tone_db(10000, -20.0))
    assert len(got) == 1
    assert got[0][0] == 350 and got[0][1] == 10500
