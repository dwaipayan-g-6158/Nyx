"""Brief windows, quote check, merge and metrics (plan C Task 5)."""

from __future__ import annotations

import pytest

from gateway.brief_core import (
    KINDS,
    Item,
    Window,
    build_windows,
    coalesce_turns,
    compute_metrics,
    format_line,
    ground_items,
    merge_items,
    normalize,
    verify_quote,
    window_budget,
)
from gateway.transcribe_long import Segment


def words(s: str) -> int:
    return len(s.split())


def win(lines: list[Segment], index: int = 0) -> Window:
    text = "\n".join(format_line(s) for s in lines)
    return Window(index, lines[0].start_ms, lines[-1].end_ms, lines, text)


YOU = Segment("You", 0, 2400, "I'll send the pricing deck by Friday.")
THEM = Segment("Them", 3000, 5000, "Great, budget is about forty thousand.")


def test_window_budget():
    assert window_budget(4096, 400, 800) == 2832
    assert window_budget(2048, 400, 800) == 784
    assert window_budget(8192, 400, 800) == 3000
    with pytest.raises(ValueError):
        window_budget(1024, 400, 800)


def test_format_line():
    assert format_line(Segment("You", 65000, 70000, "hi")) == "[01:05] You: hi"
    assert format_line(Segment("Them", 3725000, 3726000, "late")) == "[62:05] Them: late"


def test_coalesce_turns_joins_same_speaker_not_across_them():
    a = Segment("You", 0, 1200, "I'll send the pricing")
    b = Segment("You", 1500, 2400, "deck by Friday.")
    joined = coalesce_turns([a, b])
    assert joined == [Segment("You", 0, 2400, "I'll send the pricing deck by Friday.")]
    assert verify_quote("send the pricing deck by Friday", win(joined)) == joined[0]
    split = coalesce_turns([a, Segment("Them", 1300, 1400, "mm"), b])
    assert len(split) == 3
    assert verify_quote("send the pricing deck by Friday", win(split)) is None
    far = coalesce_turns([a, Segment("You", 4000, 5000, "deck by Friday.")])
    assert len(far) == 2


def test_windows_split_long_turn_and_respect_budget():
    lines = [Segment("You" if i % 2 else "Them", i * 5000, i * 5000 + 4000,
                     " ".join(f"w{i}x{j}" for j in range(10))) for i in range(30)]
    ws = build_windows(lines, words, 100)
    assert len(ws) > 1
    assert all(words(w.text) <= 100 for w in ws)
    for a, b in zip(ws, ws[1:]):
        assert b.lines[:2] == a.lines[-2:]
    covered = {id(l) for w in ws for l in w.lines}
    assert covered == {id(l) for l in lines}
    assert [w.index for w in ws] == list(range(len(ws)))
    assert ws[0].start_ms == 0 and ws[-1].end_ms == lines[-1].end_ms

    long_turn = Segment("Them", 61000, 181000, " ".join(f"t{j}" for j in range(400)))
    ws = build_windows([long_turn], words, 100)
    pieces = [l for w in ws for l in w.lines]
    assert all(words(w.text) <= 100 for w in ws)
    assert all(p.speaker == "Them" and p.start_ms == 61000 for p in pieces)
    assert all(words(format_line(p)) <= 100 for p in pieces)
    # word-bounded pieces covering the turn in order (overlap lines repeat)
    seen: list[str] = []
    for p in pieces:
        for w in p.text.split():
            if not seen or int(w[1:]) > int(seen[-1][1:]):
                seen.append(w)
    assert seen == long_turn.text.split()


def test_normalize():
    assert normalize("  I’ll  SEND “the” deck—now!  ") == "i'll send the deck now"
    assert normalize("'quoted' rock'n'roll") == "quoted rock'n'roll"


def test_verify_quote_rejects_short_cross_turn_and_paraphrase():
    w = win([YOU, THEM])
    assert verify_quote("I’ll send the pricing deck", w) == YOU
    assert verify_quote("send it", w) is None
    assert verify_quote("by Friday great budget is", w) is None
    assert verify_quote("I will send the pricing deck", w) is None
    assert verify_quote("the pricing deck by Fri", w) is None  # partial word
    assert verify_quote("budget is about forty thousand", w) == THEM


def test_ground_items_drops_bad_items_and_checks_due():
    w = win([YOU, THEM], index=3)
    raw = [
        {"kind": "commitment", "text": "Send pricing deck", "quote": "I'll send the pricing deck by Friday",
         "owner": "unknown", "due": "next Tuesday"},
        {"kind": "commitment", "text": "Invented", "quote": "we will ship the integration next week",
         "owner": "You", "due": ""},
        {"kind": "mood", "text": "Happy", "quote": "Great, budget is about forty thousand", "owner": "Them", "due": ""},
        {"kind": "budget", "text": "About 40k", "quote": "budget is about forty thousand",
         "owner": "Them", "due": ""},
        {"kind": "commitment", "text": "Deck Friday", "quote": "send the pricing deck by Friday",
         "owner": "bogus", "due": "Friday"},
    ]
    items = ground_items(raw, w)
    assert [i.kind for i in items] == ["commitment", "budget", "commitment"]
    first = items[0]
    assert (first.owner, first.due, first.speaker, first.start_ms, first.window) == ("You", "", "You", 0, 3)
    assert items[1].owner == "Them" and items[1].start_ms == 3000
    assert items[2].owner == "You" and items[2].due == "Friday"


def test_merge_items_dedupes_and_sorts():
    a = Item("commitment", "Send deck", "send the pricing deck by Friday", "You", "", "You", 9000, 1)
    b = Item("commitment", "Send deck", "I'll send the pricing deck by Friday", "You", "", "You", 2000, 0)
    c = Item("objection", "Too pricey", "that is more than we planned", "Them", "", "Them", 5000, 0)
    d = Item("budget", "Send deck", "send the pricing deck by Friday", "You", "", "You", 9500, 1)
    merged = merge_items([[b, c], [a, d]])
    assert [(i.kind, i.start_ms) for i in merged] == [("commitment", 2000), ("objection", 5000), ("budget", 9500)]


def test_kinds():
    assert KINDS == ("commitment", "objection", "pain", "budget", "timeline", "decision_maker", "competitor")


def test_compute_metrics():
    segs = [
        Segment("You", 0, 60000, "Thanks for the time. How big is the team?"),
        Segment("Them", 61000, 181000, "About forty people. We grew a lot this year."),
        Segment("You", 190000, 200000, "Great."),
    ]
    m = compute_metrics(segs)
    assert m["talk_ms"] == {"You": 70000, "Them": 120000}
    assert m["talk_ratio_you"] == 0.37
    assert m["questions"] == {"You": 1, "Them": 0}
    assert m["longest_monologue"] == {"speaker": "Them", "ms": 120000, "start_ms": 61000}
    assert m["silences"] == [{"start_ms": 181000, "ms": 9000}]


def test_compute_metrics_empty():
    m = compute_metrics([])
    assert m["talk_ratio_you"] == 0.0
    assert m["silences"] == []
