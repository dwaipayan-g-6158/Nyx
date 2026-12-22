"""Long-audio transcription and the You/Them timeline (plan C Task 4)."""

from __future__ import annotations

import array
import io
import math
import wave
from pathlib import Path
from unittest.mock import patch

import pytest

from gateway import lowprio, transcribe_long
from gateway.transcribe_long import (
    Chunk,
    JobWhisperServer,
    Segment,
    dedupe_overlap,
    merge_tracks,
    resentence,
    plan_chunks,
    segments_from_verbose,
    transcribe_track,
    wer,
)

RATE = 16000


def test_chunk_time_map_restores_original_offsets():
    chunks = plan_chunks([(1000, 4000), (20000, 22000)])
    assert len(chunks) == 1
    c = chunks[0]
    assert (c.start_ms, c.end_ms) == (1000, 22000)
    assert c.to_original(0) == 1000
    assert c.to_original(2999) == 3999
    assert c.to_original(3000) == 20000
    assert c.to_original(4999) == 21999


def test_inserted_gaps_map_to_piece_edges():
    chunks = plan_chunks([(1000, 4000), (20000, 22000)], gap_ms=500)
    c = chunks[0]
    assert c.duration_ms() == 5500
    assert c.to_original(2999) == 3999
    assert c.to_original(3000) == 20000  # inside the gap: next piece starts
    assert c.to_original(3499) == 20000
    assert c.to_original(3500) == 20000
    assert c.to_original(4000) == 20500
    assert c.end_to_original(3000) == 4000
    assert c.end_to_original(3400) == 4000  # an end inside the gap stays in its piece
    assert c.end_to_original(4000) == 20500
    assert c.end_to_original(5500) == 22000


def test_gaps_count_toward_the_chunk_limit():
    chunks = plan_chunks([(0, 14000), (20000, 34000)], gap_ms=500)
    assert len(chunks) == 2
    assert len(plan_chunks([(0, 14000), (20000, 34000)])) == 1


def test_long_region_splits_with_overlap():
    chunks = plan_chunks([(0, 70000)])
    assert len(chunks) == 3
    assert all(c.end_ms - c.start_ms <= 28000 for c in chunks)
    for a, b in zip(chunks, chunks[1:]):
        assert a.end_ms - b.start_ms == 1500
    assert chunks[0].start_ms == 0 and chunks[-1].end_ms == 70000


def test_regions_pack_up_to_the_chunk_limit():
    chunks = plan_chunks([(0, 10000), (12000, 22000), (30000, 40000)])
    assert [c.pieces for c in chunks] == [[(0, 10000), (12000, 22000)], [(30000, 40000)]]


def test_segments_from_verbose_maps_time_and_drops_no_speech():
    chunk = Chunk(1000, 4000, [(1000, 4000)])
    body = {"segments": [
        {"start": 0.5, "end": 2.0, "text": " Hi there", "no_speech_prob": 0.1},
        {"start": 2.0, "end": 3.0, "text": " Thanks for watching!", "no_speech_prob": 0.9},
    ]}
    assert segments_from_verbose(body, chunk, "Them") == [Segment("Them", 1500, 3000, "Hi there")]


def test_segment_end_on_a_piece_boundary_stays_in_that_piece():
    chunk = Chunk(1000, 22000, [(1000, 4000), (20000, 22000)])
    body = {"segments": [{"start": 2.0, "end": 3.0, "text": "end of piece"}]}
    assert segments_from_verbose(body, chunk, "You") == [Segment("You", 3000, 4000, "end of piece")]


def test_segments_from_verbose_without_start_spans_the_chunk():
    chunk = Chunk(1000, 4000, [(1000, 4000)])
    assert segments_from_verbose({"text": " hello  world "}, chunk, "You") == [
        Segment("You", 1000, 4000, "hello world")
    ]
    assert segments_from_verbose({"text": "  "}, chunk, "You") == []


def test_dedupe_overlap_removes_repeated_words():
    prev = Segment("Them", 0, 5000, "we will send the")
    nxt = Segment("Them", 4000, 7000, "Send the deck Friday.")
    out = dedupe_overlap(prev, nxt)
    assert out.text == "deck Friday."
    assert f"{prev.text} {out.text}" .lower().rstrip(".") == "we will send the deck friday"
    assert dedupe_overlap(prev, Segment("Them", 4000, 7000, "totally new")).text == "totally new"


def test_merge_tracks_orders_and_drops_echo():
    you = [
        Segment("You", 1000, 2000, "Hello, can you hear me?"),
        Segment("You", 5000, 6000, "the budget is forty"),  # echo of Them
        Segment("You", 9000, 9500, "Sounds good."),
    ]
    them = [
        Segment("Them", 1000, 2000, "Yes, loud and clear."),
        Segment("Them", 4900, 6200, "So the budget is forty thousand."),
    ]
    out = merge_tracks(you, them)
    assert [(s.speaker, s.start_ms) for s in out] == [
        ("Them", 1000), ("You", 1000), ("Them", 4900), ("You", 9000)
    ]


def test_merge_tracks_keeps_same_words_when_not_overlapping_in_time():
    you = [Segment("You", 20000, 21000, "the budget is forty")]
    them = [Segment("Them", 4900, 6200, "So the budget is forty thousand.")]
    assert len(merge_tracks(you, them)) == 2


def test_wer():
    assert wer("the cat sat", "the cat sat") == 0.0
    assert wer("the cat sat on the mat", "the cat sit on mat") == pytest.approx(2 / 6)
    assert wer("The cat, sat.", "the CAT sat") == 0.0


def _tone(ms: int) -> list[int]:
    return [int(9000 * math.sin(2 * math.pi * 440 * i / RATE)) for i in range(RATE * ms // 1000)]


def _silence(ms: int) -> list[int]:
    return [0] * (RATE * ms // 1000)


@pytest.mark.asyncio
async def test_transcribe_track_calls_once_per_chunk_and_reports_progress():
    pcm = array.array("h", _silence(5000) + _tone(10000) + _silence(5000) + _tone(40000))
    sent: list[bytes] = []
    progress: list[float] = []

    async def call(wav: bytes) -> dict:
        sent.append(wav)
        return {"segments": [{"start": 0.0, "end": 1.0, "text": f"chunk {len(sent)}"}]}

    segs = await transcribe_track(pcm, RATE, "You", call, progress.append)
    assert len(sent) == 3
    assert progress[-1] == 1.0
    assert progress == sorted(progress)
    assert [s.text for s in segs] == ["chunk 1", "chunk 2", "chunk 3"]
    assert segs[0].start_ms == 4850
    with wave.open(io.BytesIO(sent[0]), "rb") as w:
        assert (w.getframerate(), w.getnchannels(), w.getsampwidth()) == (16000, 1, 2)
        assert w.getnframes() == RATE * 10300 // 1000


@pytest.mark.asyncio
async def test_transcribe_track_puts_silence_between_packed_pieces():
    pcm = array.array("h", _silence(1000) + _tone(2000) + _silence(3000) + _tone(2000) + _silence(1000))
    sent: list[bytes] = []

    async def call(wav: bytes) -> dict:
        sent.append(wav)
        return {"segments": [{"start": 0.1, "end": 2.4, "text": "first"},
                             {"start": 2.8, "end": 4.6, "text": "second"}]}

    segs = await transcribe_track(pcm, RATE, "You", call, lambda p: None)
    assert len(sent) == 1
    with wave.open(io.BytesIO(sent[0]), "rb") as w:
        frames = w.readframes(w.getnframes())
    samples = array.array("h", frames)
    assert len(samples) == RATE * (2300 + transcribe_long.PIECE_GAP_MS + 2300) // 1000
    gap = samples[RATE * 2300 // 1000:RATE * (2300 + transcribe_long.PIECE_GAP_MS) // 1000]
    assert max(abs(x) for x in gap) == 0
    assert [(s.start_ms, s.end_ms) for s in segs] == [(950, 3150), (5850, 7650)]


@pytest.mark.asyncio
async def test_transcribe_track_on_silence_reports_done():
    progress: list[float] = []

    async def call(wav: bytes) -> dict:
        raise AssertionError("no speech, no call")

    assert await transcribe_track(array.array("h", _silence(3000)), RATE, "Them", call, progress.append) == []
    assert progress == [1.0]


def test_job_whisper_argv_and_pid_file(tmp_path, monkeypatch):
    monkeypatch.setenv("MINICPM_LOG_DIR", str(tmp_path / "logs"))
    monkeypatch.delenv("MINICPM_WHISPER_MODEL", raising=False)
    ws = JobWhisperServer(model_root=tmp_path, model_file="ggml-base-q5_1.bin")
    argv = ws._argv(Path("w.exe"))
    assert "--no-timestamps" not in argv
    i = argv.index("--language")
    assert argv[i + 1] == "en"
    assert argv[argv.index("--threads") + 1] == "4"
    assert ws.model_path == tmp_path / "whisper" / "ggml-base-q5_1.bin"
    assert ws._pid_file.name == "whisper-job.pid"


def test_set_priority_is_false_off_windows():
    with patch.object(lowprio.platform, "system", return_value="Linux"):
        assert lowprio.set_priority(1, True) is False


@pytest.mark.skipif(transcribe_long.platform.system() != "Windows", reason="Windows only")
def test_set_priority_lowers_and_restores_a_child():
    import ctypes
    import subprocess
    import sys
    from ctypes import wintypes

    k32 = ctypes.WinDLL("kernel32")
    k32.OpenProcess.restype = wintypes.HANDLE
    k32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    k32.GetPriorityClass.argtypes = [wintypes.HANDLE]
    k32.CloseHandle.argtypes = [wintypes.HANDLE]

    def priority(pid: int) -> int:
        h = k32.OpenProcess(0x1000, False, pid)
        try:
            return k32.GetPriorityClass(h)
        finally:
            k32.CloseHandle(h)

    child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    try:
        assert lowprio.set_priority(child.pid, True) is True
        assert priority(child.pid) == lowprio.BELOW_NORMAL_PRIORITY_CLASS
        assert lowprio.set_priority(child.pid, False) is True
        assert priority(child.pid) == lowprio.NORMAL_PRIORITY_CLASS
    finally:
        child.kill()
        child.wait()


@pytest.mark.skipif(transcribe_long.platform.system() != "Windows", reason="Windows only")
def test_set_priority_on_a_missing_pid_is_false():
    assert lowprio.set_priority(0x7FFFFFF0, True) is False

def test_resentence_rejoins_a_sentence_cut_by_whisper_mid_way():
    segs = [
        Segment("You", 9000, 17000, "Great! I can send you the pricing sheet and a security"),
        Segment("You", 15000, 25000, "overview by Friday. I will ask our compliance"),
        Segment("You", 40000, 48000, "lead to share the SOC 2 report this week."),
    ]
    out = resentence(segs)
    assert [s.text for s in out] == [
        "Great!",
        "I can send you the pricing sheet and a security overview by Friday.",
        "I will ask our compliance lead to share the SOC 2 report this week.",
    ]
    # starts where "I will" is heard in the second segment; lasts as long as the two pieces it covers
    assert 15000 <= out[2].start_ms < 25000
    assert out[2].end_ms - out[2].start_ms < 18000


def test_resentence_does_not_split_numbers_and_cuts_a_run_without_punctuation():
    out = resentence([Segment("Them", 0, 5000, "The budget is $40,000 and the rate is 3.5 percent.")])
    assert len(out) == 1
    long_run = [Segment("Them", i * 1000, i * 1000 + 900, "word " * 20) for i in range(6)]
    cut = resentence(long_run, max_pending=100)
    assert len(cut) > 1 and all(len(s.text) <= 400 for s in cut)
    assert " ".join(s.text for s in cut).split() == " ".join(s.text for s in long_run).split()


def test_merge_tracks_keeps_the_other_sides_turn_out_of_a_sentence():
    you = [Segment("You", 9000, 17000, "I will ask our compliance"), Segment("You", 40000, 48000, "lead to share the SOC 2 report.")]
    them = [Segment("Them", 18000, 26000, "That would help. Our security team needs it.")]
    out = merge_tracks(you, them)
    texts = [s.text for s in out]
    assert "I will ask our compliance lead to share the SOC 2 report." in texts
    assert not any(t.endswith("compliance") for t in texts)

def test_resentence_shares_a_segments_time_between_its_sentences_and_never_counts_it_twice():
    segs = [
        Segment("Them", 0, 6000, "Thanks for joining. We are evaluating three vendors. Our budget is forty thousand."),
        Segment("Them", 20000, 26000, "That would help."),
    ]
    out = resentence(segs)
    assert [s.text for s in out] == ["Thanks for joining.", "We are evaluating three vendors.", "Our budget is forty thousand.", "That would help."]
    total = sum(s.end_ms - s.start_ms for s in out)
    assert 11500 <= total <= 12000, total  # the spaces between sentences carry no time, but nothing is counted twice
    assert [s.start_ms for s in out] == sorted(s.start_ms for s in out)
    assert out[0].start_ms == 0 and out[1].start_ms > out[0].start_ms

def test_a_segment_across_cut_silence_splits_per_piece_and_keeps_each_part_in_place():
    chunk = Chunk(1000, 12000, [(1000, 3000), (10000, 12000)], 500)  # chunk time: 0-2000, gap, 2500-4500
    assert chunk.spans(1500, 3500) == [(2500, 500), (10000, 1000)]
    assert chunk.spans(0, 4500) == [(1000, 2000), (10000, 2000)]
    assert chunk.spans(2100, 2400) == []  # entirely inside the inserted silence
    body = {"segments": [{"start": 1.5, "end": 3.5, "text": "First sentence here. Second sentence here too.", "no_speech_prob": 0.0}]}
    parts = segments_from_verbose(body, chunk, "You")
    assert [(s.start_ms, s.end_ms - s.start_ms) for s in parts] == [(2500, 500), (10000, 1000)]
    assert " ".join(s.text for s in parts) == "First sentence here. Second sentence here too."
    sentences = resentence(parts)
    assert [s.text for s in sentences] == ["First sentence here.", "Second sentence here too."]
    assert sentences[0].start_ms == 2500
    assert sentences[1].start_ms >= 10000  # the reply stays after the other side's turn it follows


def test_a_segment_inside_one_piece_is_unchanged():
    chunk = Chunk(1000, 12000, [(1000, 3000), (10000, 12000)], 500)
    body = {"segments": [{"start": 2.6, "end": 4.0, "text": "All in the second piece.", "no_speech_prob": 0.0}]}
    (seg,) = segments_from_verbose(body, chunk, "Them")
    assert (seg.start_ms, seg.end_ms) == (10100, 11500)


def _logged(logger) -> str:
    args = logger.info.call_args.args
    return args[0] % args[1:]


@pytest.mark.asyncio
async def test_transcribe_track_logs_what_the_track_held_and_never_the_words():
    pcm = array.array("h", _silence(1000) + _tone(2000) + _silence(1000))

    async def call(wav: bytes) -> dict:
        return {"segments": [{"start": 0.0, "end": 1.0, "text": "secret words"}]}

    with patch("gateway.transcribe_long.get_logger") as get_logger:
        await transcribe_track(pcm, RATE, "You", call, lambda p: None)
    line = _logged(get_logger.return_value)
    assert "You" in line and "4.0 s" in line and "1 speech span" in line
    assert "dBFS" in line
    assert "secret" not in line


@pytest.mark.asyncio
async def test_transcribe_track_logs_a_track_with_no_speech_and_an_empty_one():
    async def call(wav: bytes) -> dict:
        raise AssertionError("no speech, no call")

    with patch("gateway.transcribe_long.get_logger") as get_logger:
        await transcribe_track(array.array("h", _silence(3000)), RATE, "Them", call, lambda p: None)
        silent = _logged(get_logger.return_value)
        await transcribe_track(array.array("h"), RATE, "You", call, lambda p: None)
        empty = _logged(get_logger.return_value)
    assert "Them" in silent and "3.0 s" in silent and "0 speech span" in silent
    assert "You" in empty and "0.0 s" in empty and "0 speech span" in empty


def test_a_segment_that_is_only_a_whisper_non_speech_tag_is_dropped():
    chunk = Chunk(1000, 4000, [(1000, 4000)])
    body = {"segments": [
        {"start": 0.0, "end": 1.0, "text": " [BLANK_AUDIO]", "no_speech_prob": 0.0},
        {"start": 1.0, "end": 2.0, "text": " (silence)", "no_speech_prob": 0.0},
        {"start": 2.0, "end": 3.0, "text": " Okay [laughs] fine.", "no_speech_prob": 0.0},
    ]}
    assert [s.text for s in segments_from_verbose(body, chunk, "You")] == ["Okay [laughs] fine."]
    assert segments_from_verbose({"text": " [BLANK_AUDIO] "}, chunk, "You") == []


# whisper-server reports a stale no_speech_prob for the first request after one that held only noise: measured 0.80
# on a clear sentence, and 0.08 when the same request was asked again. Reading that value as "no speech" threw the
# sentence away.
def _voiced(prob: float, text: str = "I will send the deck.") -> dict:
    return {"segments": [{"start": 0.0, "end": 2.0, "text": text, "no_speech_prob": prob}]}


@pytest.mark.asyncio
async def test_a_chunk_held_back_as_no_speech_is_asked_again_once():
    pcm = array.array("h", _silence(1000) + _tone(2000) + _silence(1000))
    answers = [_voiced(0.8), _voiced(0.05)]
    sent: list[bytes] = []

    async def call(wav: bytes) -> dict:
        sent.append(wav)
        return answers[len(sent) - 1]

    segs = await transcribe_track(pcm, RATE, "You", call, lambda p: None)
    assert [s.text for s in segs] == ["I will send the deck."]
    assert len(sent) == 2 and sent[0] == sent[1]


@pytest.mark.asyncio
async def test_a_chunk_whisper_still_calls_no_speech_on_the_second_ask_stays_dropped():
    pcm = array.array("h", _silence(1000) + _tone(2000) + _silence(1000))
    sent: list[bytes] = []

    async def call(wav: bytes) -> dict:
        sent.append(wav)
        return _voiced(0.9, "Thanks for watching!")

    assert await transcribe_track(pcm, RATE, "You", call, lambda p: None) == []
    assert len(sent) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("body", [
    _voiced(0.05),
    {"segments": []},
    {"segments": [{"start": 0.0, "end": 1.0, "text": " [BLANK_AUDIO]", "no_speech_prob": 0.9}]},
    {"segments": [{"start": 0.0, "end": 1.0, "text": "   ", "no_speech_prob": 0.9}]},
])
async def test_a_chunk_is_not_asked_again_without_text_held_back_as_no_speech(body):
    pcm = array.array("h", _silence(1000) + _tone(2000) + _silence(1000))
    sent: list[bytes] = []

    async def call(wav: bytes) -> dict:
        sent.append(wav)
        return body

    await transcribe_track(pcm, RATE, "You", call, lambda p: None)
    assert len(sent) == 1
