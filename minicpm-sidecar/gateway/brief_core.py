"""Brief windowing, quote grounding, item merging and call metrics (pure).

The 1B model reads the call in token-budgeted windows. Every item it
returns must carry a verbatim quote of at least four words that sits inside
one transcript turn; anything else is dropped before the owner sees it.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, replace
from typing import Callable, Literal

from .transcribe_long import Segment

KINDS = ("commitment", "objection", "pain", "budget", "timeline", "decision_maker", "competitor")
OWNERS = ("You", "Them", "unknown")


@dataclass
class Item:
    kind: str
    text: str
    quote: str
    owner: Literal["You", "Them", "unknown"] = "unknown"
    due: str = ""
    speaker: str = ""
    start_ms: int = 0
    window: int = 0


@dataclass
class Window:
    index: int
    start_ms: int
    end_ms: int
    lines: list[Segment]
    text: str


def coalesce_turns(segments: list[Segment], gap_ms: int = 1500) -> list[Segment]:
    """Join consecutive same-speaker segments (Whisper splits sentences)."""
    out: list[Segment] = []
    for seg in segments:
        if out and out[-1].speaker == seg.speaker and seg.start_ms - out[-1].end_ms <= gap_ms:
            last = out[-1]
            out[-1] = Segment(last.speaker, last.start_ms, max(last.end_ms, seg.end_ms),
                              f"{last.text} {seg.text}".strip())
        else:
            out.append(Segment(seg.speaker, seg.start_ms, seg.end_ms, seg.text))
    return out


def _stamp(ms: int) -> str:
    total = max(0, int(ms)) // 1000
    return f"{total // 60:02d}:{total % 60:02d}"


def format_line(seg: Segment) -> str:
    return f"[{_stamp(seg.start_ms)}] {seg.speaker}: {seg.text}"


def window_budget(ctx_size: int, prompt_tokens: int, max_output: int, cap: int = 3000) -> int:
    budget = min(cap, ctx_size - prompt_tokens - max_output - 64)
    if budget < 512:
        raise ValueError(f"context too small for a transcript window ({budget} tokens)")
    return budget


def _split_line(seg: Segment, count_tokens: Callable[[str], int], budget: int) -> list[Segment]:
    if count_tokens(format_line(seg)) <= budget:
        return [seg]
    pieces: list[Segment] = []
    current: list[str] = []
    for word in seg.text.split():
        trial = current + [word]
        if current and count_tokens(format_line(replace(seg, text=" ".join(trial)))) > budget:
            pieces.append(replace(seg, text=" ".join(current)))
            current = [word]
        else:
            current = trial
    if current:
        pieces.append(replace(seg, text=" ".join(current)))
    return pieces


def build_windows(
    segments: list[Segment],
    count_tokens: Callable[[str], int],
    budget: int,
    overlap_lines: int = 2,
) -> list[Window]:
    lines: list[Segment] = []
    for seg in segments:
        lines.extend(_split_line(seg, count_tokens, budget))
    cost = [count_tokens(format_line(l)) for l in lines]

    windows: list[Window] = []
    i = 0
    while i < len(lines):
        start = i
        if windows:
            # Repeat the tail of the previous window, as far as it still
            # leaves room for at least one new line.
            for k in range(min(overlap_lines, i), 0, -1):
                if sum(cost[i - k:i + 1]) <= budget:
                    start = i - k
                    break
        used = sum(cost[start:i])
        j = i
        while j < len(lines) and (j == i or used + cost[j] <= budget):
            used += cost[j]
            j += 1
        chosen = lines[start:j]
        windows.append(Window(len(windows), chosen[0].start_ms, max(l.end_ms for l in chosen), chosen,
                              "\n".join(format_line(l) for l in chosen)))
        i = j
    return windows


_QUOTES = str.maketrans({
    "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u201b": "'", "\u2032": "'",
    "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u2033": '"',
    "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2015": "-", "\u2212": "-",
})
_NON_WORD = re.compile(r"[^\w\s']")
_LOOSE_APOSTROPHE = re.compile(r"(?<!\w)'|'(?!\w)")


def normalize(s: str) -> str:
    text = unicodedata.normalize("NFKC", str(s or "")).casefold().translate(_QUOTES)
    text = _NON_WORD.sub(" ", text)
    text = _LOOSE_APOSTROPHE.sub(" ", text)
    return " ".join(text.split())


def _contains(haystack: str, needle: str) -> bool:
    return bool(needle) and f" {needle} " in f" {haystack} "


def verify_quote(quote: str, window: Window, min_words: int = 4) -> Segment | None:
    """The one transcript line that contains the quote word for word, else None."""
    needle = normalize(quote)
    if len(needle.split()) < min_words:
        return None
    for line in window.lines:
        if _contains(normalize(line.text), needle):
            return line
    return None


def ground_items(raw: list[dict], window: Window) -> list[Item]:
    items: list[Item] = []
    for entry in raw or []:
        if not isinstance(entry, dict):
            continue
        kind = str(entry.get("kind", ""))
        quote = str(entry.get("quote", "")).strip()
        if kind not in KINDS:
            continue
        line = verify_quote(quote, window)
        if line is None:
            continue
        owner = str(entry.get("owner", "unknown"))
        if owner not in ("You", "Them"):
            owner = line.speaker
        due = str(entry.get("due", "") or "").strip()
        if due and not _contains(normalize(line.text), normalize(due)):
            due = ""
        text = str(entry.get("text", "") or "").strip() or quote
        items.append(Item(kind, text, quote, owner, due, line.speaker, line.start_ms, window.index))
    return items


def merge_items(per_window: list[list[Item]]) -> list[Item]:
    kept: list[Item] = []
    for item in (i for group in per_window for i in group):
        q = normalize(item.quote)
        for n, other in enumerate(kept):
            oq = normalize(other.quote)
            if other.kind == item.kind and (q == oq or _contains(q, oq) or _contains(oq, q)):
                if (item.start_ms, -len(q)) < (other.start_ms, -len(oq)):
                    kept[n] = item
                break
        else:
            kept.append(item)
    return sorted(kept, key=lambda i: i.start_ms)


def compute_metrics(segments: list[Segment], silence_ms: int = 5000, turn_gap_ms: int = 1500) -> dict:
    ordered = sorted(segments, key=lambda s: s.start_ms)
    talk = {"You": 0, "Them": 0}
    questions = {"You": 0, "Them": 0}
    for s in ordered:
        if s.speaker in talk:
            talk[s.speaker] += max(0, s.end_ms - s.start_ms)
            questions[s.speaker] += len(re.findall(r"\?+", s.text))
    total = talk["You"] + talk["Them"]
    longest = {"speaker": "", "ms": 0, "start_ms": 0}
    for turn in coalesce_turns(ordered, turn_gap_ms):
        if turn.end_ms - turn.start_ms > longest["ms"]:
            longest = {"speaker": turn.speaker, "ms": turn.end_ms - turn.start_ms, "start_ms": turn.start_ms}
    silences: list[dict] = []
    reached = None
    for s in ordered:
        if reached is not None and s.start_ms - reached >= silence_ms:
            silences.append({"start_ms": reached, "ms": s.start_ms - reached})
        reached = s.end_ms if reached is None else max(reached, s.end_ms)
    return {
        "talk_ms": talk,
        "talk_ratio_you": round(talk["You"] / total, 2) if total else 0.0,
        "questions": questions,
        "longest_monologue": longest,
        "silences": silences,
    }
