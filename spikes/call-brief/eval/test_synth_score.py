"""Synthetic calls and the brief scorer (plan C Task 9)."""

from __future__ import annotations

from gateway.brief_core import coalesce_turns, normalize
from score import Score, fact_tokens, score_brief
from synth import Planted, generate_call, load_phrasing


def _count_containing(segments, quote):
    q = normalize(quote)
    return sum(1 for s in segments if f" {q} " in f" {normalize(s.text)} ")


def test_generate_call_is_deterministic_per_seed():
    assert generate_call(1) == generate_call(1)
    assert generate_call(1) != generate_call(2)
    assert generate_call(1, phrasing="b") != generate_call(1, phrasing="a")


def test_thirty_minutes_lands_near_thirty_minutes():
    segs, _ = generate_call(1, minutes=30)
    assert 1_740_000 <= segs[-1].end_ms <= 1_860_000
    short, _ = generate_call(4, minutes=6)
    assert 330_000 <= short[-1].end_ms <= 420_000


def test_planted_counts_and_roles():
    _, planted = generate_call(3)
    kinds = [p.kind for p in planted]
    assert kinds.count("commitment") == 8 and kinds.count("objection") == 6 and kinds.count("distractor") == 4
    owners = {p.owner for p in planted if p.kind == "commitment"}
    assert owners <= {"You", "Them"}
    assert all(p.owner == "Them" for p in planted if p.kind == "objection")


def test_each_planted_quote_sits_in_exactly_one_segment_or_turn():
    segs, planted = generate_call(5)
    for p in planted:
        assert _count_containing(segs, p.quote) == 1, p.quote
    split, planted = generate_call(5, split_quotes=True)
    turns = coalesce_turns(split)
    for p in planted:
        assert _count_containing(split, p.quote) == 0, p.quote
        assert _count_containing(turns, p.quote) == 1, p.quote


def test_asr_noise_leaves_planted_quotes_intact_and_changes_filler():
    clean, planted = generate_call(6)
    noisy, planted_noisy = generate_call(6, asr_noise=0.1)
    assert planted == planted_noisy
    for p in planted:
        assert _count_containing(noisy, p.quote) == 1
    assert [s.text for s in clean] != [s.text for s in noisy]


def test_phrasing_sets_are_disjoint():
    def quotes(name):
        d = load_phrasing(name)
        # B and C share one distractor ("we should really catch up ... new year"),
        # which echoes the example in the prompt both writers got; planted items differ.
        return {normalize(x["quote"]) for k in ("commitments", "objections") for x in d[k]}
    a, b, c, d = quotes("a"), quotes("b"), quotes("c"), quotes("d")
    assert not a & b and not a & c and not b & c and not d & (a | b | c)


def _shown(p: Planted, kind: str | None = None, text: str = "") -> dict:
    return {"kind": kind or p.kind, "quote": p.quote, "text": text or p.quote, "owner": p.owner, "due": p.due}


def test_perfect_result_scores_full_recall_and_no_ungrounded():
    segs, planted = generate_call(7)
    result = {"items": [_shown(p) for p in planted if p.kind != "distractor"], "summary": [], "email": ""}
    s = score_brief(result, planted, segs)
    assert isinstance(s, Score)
    assert s.recall_commitments == 1.0 and s.recall_objections == 1.0
    assert s.ungrounded_shown == 0 and s.distractors_shown == 0 and s.precision_commitments == 1.0


def test_invented_quote_counts_as_ungrounded():
    segs, planted = generate_call(7)
    items = [_shown(p) for p in planted if p.kind == "commitment"]
    items.append({"kind": "commitment", "quote": "we will ship the integration next week", "text": "Ship it",
                  "owner": "Them", "due": ""})
    s = score_brief({"items": items}, planted, segs)
    assert s.ungrounded_shown == 1
    assert s.precision_commitments == 8 / 9


def test_shown_distractor_counts():
    segs, planted = generate_call(8)
    d = next(p for p in planted if p.kind == "distractor")
    s = score_brief({"items": [_shown(d, kind="commitment")]}, planted, segs)
    assert s.distractors_shown == 1
    assert s.recall_commitments == 0.0


def test_model_text_with_an_invented_date_or_number_is_ungrounded():
    segs, planted = generate_call(9)
    c = next(p for p in planted if p.kind == "commitment")
    bad = _shown(c, text=c.quote + " on 14 March for 5000 dollars")
    s = score_brief({"items": [bad]}, planted, segs)
    assert s.ungrounded_text >= 1
    s2 = score_brief({"items": [_shown(c)], "summary": ["Deal closes on 30 June."], "email": ""}, planted, segs)
    assert s2.ungrounded_text == 1


def test_subject_with_a_word_absent_from_the_quotes_is_ungrounded():
    segs, planted = generate_call(9)
    c = next(p for p in planted if p.kind == "commitment")
    ok = score_brief({"items": [_shown(c)], "email": "Subject: Follow-up and next steps\n\nHi,\n\nThanks"}, planted, segs)
    bad = score_brief({"items": [_shown(c)], "email": "Subject: Approved discount\n\nHi,\n\nThanks"}, planted, segs)
    assert ok.ungrounded_text == 0 and bad.ungrounded_text == 1


def test_fact_tokens_cover_numbers_dates_and_names():
    toks = fact_tokens("Send Priya the 3 decks by Friday the 14th, around 40k")
    assert {"3", "friday", "14th", "40k", "priya"} <= toks
    assert "send" not in toks
    assert fact_tokens("From you:\n- Your team: review it.") == set()
