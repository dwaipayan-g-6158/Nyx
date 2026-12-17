"""D7 thresholds and the sample brief writer (plan C Tasks 10 and 11)."""

from __future__ import annotations

from pathlib import Path

from sample_briefs import sample_paths
from thresholds import LATENCY_MAX_S, RECALL_MIN, UNGROUNDED_MAX, WER_MAX, verdict


def report(recall=0.70, ungrounded=0, wer=0.15, total=600.0, capture=True):
    return {
        "capture": {"gaps": 0 if capture else 3, "teams_call_ok": capture},
        "wer": {"you": wer, "them": wer},
        "seeds": [{"seed": 1, "recall_commitments": recall, "ungrounded_shown": ungrounded, "distractors_shown": 0}],
        "latency": {"total_s": total},
    }


def test_constants():
    assert (RECALL_MIN, UNGROUNDED_MAX, WER_MAX, LATENCY_MAX_S) == (0.70, 0, 0.15, 600)


def test_all_pass_at_the_limits():
    assert verdict(report()) == {"capture": True, "transcription": True, "extraction": True, "latency": True}


def test_each_failure_flips_exactly_one_key():
    base = verdict(report())
    for kwargs, key in [({"recall": 0.69}, "extraction"), ({"ungrounded": 1}, "extraction"),
                        ({"wer": 0.16}, "transcription"), ({"total": 601}, "latency"),
                        ({"capture": False}, "capture")]:
        v = verdict(report(**kwargs))
        assert [k for k in v if v[k] != base[k]] == [key], kwargs


def test_missing_measurements_are_false():
    r = report()
    del r["latency"]
    assert verdict(r)["latency"] is False
    assert verdict({})["extraction"] is False


def test_sample_paths():
    assert [p.name for p in sample_paths(Path("o"))] == ["brief-1.md", "brief-2.md", "brief-3.md"]
    assert sample_paths(Path("o"), 4)[-1].name == "brief-4.md"
