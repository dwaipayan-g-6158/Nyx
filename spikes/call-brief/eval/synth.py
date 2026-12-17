"""Deterministic synthetic sales calls with planted commitments, objections and distractors.

Two phrasing sets: "a" (dev set, used while improving the extractor) and "b"
(held-out set written independently, used only for the final score). Each
call draws 8 commitments, 6 objections and 4 distractors (fewer for calls
under 12 minutes) from the set's pools and embeds them in filler turns.
Only random.Random(seed) is used, so a seed always gives the same call.

CLI: python synth.py --script <seed> --out <dir> [--minutes 30] [--phrasing a]
writes script.md (a reading script) and script.json ({segments, planted}).
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path
from typing import Literal

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / "minicpm-sidecar"))

from gateway.transcribe_long import Segment  # noqa: E402

# Misheard or inserted words, applied only to filler sentences.
CONFUSIONS = ("uh", "um", "the", "a", "there", "their", "to", "too", "and", "an", "in", "on",
              "it's", "its", "sort", "you know", "like", "four", "for", "then", "than")


@dataclass(frozen=True)
class Planted:
    kind: Literal["commitment", "objection", "distractor"]
    owner: str
    due: str
    quote: str


@lru_cache(maxsize=None)
def _load(name: str) -> str:
    return (HERE / f"phrasing_{name}.json").read_text(encoding="utf-8")


def load_phrasing(name: str = "a") -> dict:
    return json.loads(_load(name))


def _counts(minutes: int) -> tuple[int, int, int]:
    return (8, 6, 4) if minutes >= 12 else (5, 4, 3)


def _noisy(sentence: str, rng: random.Random, rate: float) -> str:
    if rate <= 0:
        return sentence
    words = sentence.split()
    out = [rng.choice(CONFUSIONS) if rng.random() < rate else w for w in words]
    return " ".join(out)


def generate_call(
    seed: int,
    minutes: int = 30,
    asr_noise: float = 0.0,
    split_quotes: bool = False,
    phrasing: str = "a",
) -> tuple[list[Segment], list[Planted]]:
    data = load_phrasing(phrasing)
    rng = random.Random(f"{phrasing}:{seed}")
    noise_rng = random.Random(f"noise:{phrasing}:{seed}")
    n_c, n_o, n_d = _counts(minutes)
    picks = (
        [Planted("commitment", c["speaker"], c.get("due", ""), c["quote"]) for c in rng.sample(data["commitments"], n_c)]
        + [Planted("objection", "Them", "", o["quote"]) for o in rng.sample(data["objections"], n_o)]
        + [Planted("distractor", d["speaker"], "", d["quote"]) for d in rng.sample(data["distractors"], n_d)]
    )
    target_ms = minutes * 60_000
    # Each planted sentence gets a target time; it goes into the first turn of
    # its speaker at or after that time.
    pending = sorted(((rng.uniform(0.03, 0.95) * target_ms, i) for i in range(len(picks))))
    pending_items = [(t, picks[i]) for t, i in pending]

    filler = {"You": list(data["filler_you"]), "Them": list(data["filler_them"])}
    segments: list[Segment] = []
    t = rng.randint(500, 2000)
    speaker = rng.choice(("You", "Them"))

    def emit_turn(who: str, sentences: list[tuple[str, bool]]) -> None:
        nonlocal t
        for text, planted in sentences:
            ms_per_word = rng.uniform(330, 420)
            words = text.split()
            if planted and split_quotes and len(words) >= 4:
                cut = len(words) // 2
                for part in (words[:cut], words[cut:]):
                    dur = int(len(part) * ms_per_word)
                    segments.append(Segment(who, t, t + dur, " ".join(part)))
                    t += dur + 300
            else:
                dur = int(len(words) * ms_per_word)
                segments.append(Segment(who, t, t + dur, text))
                t += dur + rng.randint(80, 250)
        t += rng.randint(250, 1200)

    while t < target_ms * 0.985 or pending_items:
        due_here = [k for k, (when, p) in enumerate(pending_items) if p.owner == speaker and when <= t]
        if t >= target_ms * 0.985:
            # Out of time: flush what is left, each in its speaker's turn.
            due_here = [k for k, (_, p) in enumerate(pending_items) if p.owner == speaker][:1]
        n = rng.randint(1, 3) if speaker == "You" else rng.randint(1, 4)
        sentences = [(_noisy(rng.choice(filler[speaker]), noise_rng, asr_noise), False) for _ in range(n)]
        if due_here:
            _, p = pending_items.pop(due_here[0])
            sentences.insert(rng.randint(0, len(sentences)), (p.quote, True))
        emit_turn(speaker, sentences)
        speaker = "Them" if speaker == "You" else "You"
    return segments, picks


def _stamp(ms: int) -> str:
    s = ms // 1000
    return f"{s // 60:02d}:{s % 60:02d}"


def write_script(seed: int, out: Path, minutes: int = 30, phrasing: str = "a") -> None:
    segs, planted = generate_call(seed, minutes=minutes, phrasing=phrasing)
    out.mkdir(parents=True, exist_ok=True)
    (out / "script.json").write_text(json.dumps({
        "seed": seed, "minutes": minutes, "phrasing": phrasing,
        "segments": [asdict(s) for s in segs], "planted": [asdict(p) for p in planted],
    }, indent=1), encoding="utf-8")
    lines = [f"# Test call script (seed {seed}, phrasing {phrasing}, about {minutes} minutes)", ""]
    for s in segs:
        lines.append(f"- [{_stamp(s.start_ms)}] **{s.speaker}**: {s.text}")
    (out / "script.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", type=int, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--minutes", type=int, default=30)
    ap.add_argument("--phrasing", default="a")
    a = ap.parse_args(argv)
    write_script(a.script, a.out, a.minutes, a.phrasing)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
