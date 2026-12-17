"""The brief pipeline: rule candidates, 1B yes/no check, grounded items, template email."""

from __future__ import annotations

import pytest

from gateway.brief import CLASSIFY_PROMPT, SUBJECT_SCHEMA, Brief, build_brief, render_markdown
from gateway.brief_core import Item, Window, compute_metrics, verify_quote
from gateway.brief_llm import Preempted
from gateway.brief_rules import DEFAULT_SUBJECT
from gateway.chat_gate import ChatGate
from gateway.transcribe_long import Segment

DECK = "I'll send the pricing deck by Friday."
PRICE = "Honestly the price feels high compared with what Acme quoted."
THEIRS = "We will send you our usage numbers next week."
SMALL = "I'm going to grab a coffee after this."


def transcript(extra_commitments: int = 0) -> list[Segment]:
    lines = [("You", f"Thanks for joining. {DECK}"), ("Them", f"Okay. {PRICE}"), ("You", SMALL),
             ("Them", THEIRS)]
    for n in range(extra_commitments):
        lines.append(("You", f"I'll email you checklist number {n} tomorrow."))
    for n in range(20):
        lines.append(("You" if n % 2 else "Them", f"Some ordinary words about the weather and the team {n}."))
    return [Segment(s, i * 6000, i * 6000 + 5000, t) for i, (s, t) in enumerate(lines)]


class FakeLlm:
    def __init__(self, script=None, subject: str = "Pricing deck by Friday"):
        self.script = script or {}
        self.calls: list[dict] = []
        self.subject = subject
        self.text_calls = 0

    async def tokens(self, text: str) -> int:
        return len(text.split())

    async def complete_json(self, messages, schema, max_tokens, gate, name="brief_items"):
        self.calls.append({"messages": messages, "schema": schema, "max_tokens": max_tokens, "name": name})
        if name == "brief_subject":
            assert schema is SUBJECT_SCHEMA
            return {"subject": self.subject}
        n = len([c for c in self.calls if c["name"] == "brief_classify"]) - 1
        action = self.script.get(n)
        if isinstance(action, Exception):
            raise action
        count = schema["properties"]["answers"]["maxItems"]
        return {"answers": action if action is not None else ["yes"] * count}

    async def complete_text(self, messages, max_tokens, gate):
        self.text_calls += 1
        return "invented email"


def classify_calls(llm: FakeLlm) -> list[dict]:
    return [c for c in llm.calls if c["name"] == "brief_classify"]


@pytest.mark.asyncio
async def test_items_come_from_rules_and_every_quote_is_grounded():
    llm = FakeLlm()
    segs = transcript()
    brief = await build_brief(segs, llm, ChatGate(), 4096, classify=True)
    assert isinstance(brief, Brief)
    kinds = [(i.kind, i.quote) for i in brief.items]
    assert ("commitment", DECK) in kinds and ("commitment", THEIRS) in kinds and ("objection", PRICE) in kinds
    assert all(q != SMALL for _, q in kinds)
    whole = Window(0, 0, segs[-1].end_ms, segs, "")
    for item in brief.items:
        assert verify_quote(item.quote, whole) is not None
    deck = next(i for i in brief.items if i.quote == DECK)
    assert (deck.owner, deck.due, deck.text) == ("You", "by Friday", "Send the pricing deck by Friday")
    assert next(i for i in brief.items if i.quote == THEIRS).owner == "Them"
    assert next(i for i in brief.items if i.quote == PRICE).text == "Price"
    first = classify_calls(llm)[0]
    assert first["messages"][0]["content"] == CLASSIFY_PROMPT
    assert "1. [You] " + DECK in first["messages"][1]["content"]
    assert PRICE not in first["messages"][1]["content"]


@pytest.mark.asyncio
async def test_model_no_removes_a_commitment_and_rules_only_skips_the_model():
    llm = FakeLlm({0: ["no", "yes"]})
    brief = await build_brief(transcript(), llm, ChatGate(), 4096, classify=True)
    assert [i.quote for i in brief.items if i.kind == "commitment"] == [THEIRS]
    rules = FakeLlm()
    brief = await build_brief(transcript(), rules, ChatGate(), 4096)  # rules only by default
    assert classify_calls(rules) == []
    assert {DECK, THEIRS} <= {i.quote for i in brief.items}


@pytest.mark.asyncio
async def test_candidates_are_checked_in_batches_with_retry_and_fail_open():
    llm = FakeLlm({0: Preempted(), 2: ValueError("bad json")})
    lows: list[bool] = []
    stages: list[tuple[str, float]] = []
    brief = await build_brief(transcript(extra_commitments=14), llm, ChatGate(), 4096, classify=True,
                              set_low_priority=lows.append, on_progress=lambda s, p: stages.append((s, p)))
    calls = classify_calls(llm)
    assert len(calls) == 3  # 16 candidates in two batches of 8; the first retried, the second failed
    assert calls[0]["messages"] == calls[1]["messages"]
    assert brief.timings["preemptions"] == 1
    assert brief.failed_windows == 1
    assert len([i for i in brief.items if i.kind == "commitment"]) == 16
    assert lows == [True, False] * len(llm.calls)
    extracting = [p for s, p in stages if s == "extracting"]
    assert extracting and extracting[-1] == 1.0 and extracting == sorted(extracting)
    assert {"extract_s", "write_s", "preemptions"} <= set(brief.timings)


@pytest.mark.asyncio
async def test_email_is_a_template_of_grounded_commitments():
    llm = FakeLlm(subject="Pricing deck by Friday")
    brief = await build_brief(transcript(), llm, ChatGate(), 4096)
    assert llm.text_calls == 0
    assert brief.email.startswith("Subject: Pricing deck by Friday\n")
    assert "- Send the pricing deck by Friday." in brief.email
    assert "- Send us your usage numbers next week." in brief.email
    assert "Acme" not in brief.email
    subject_call = next(c for c in llm.calls if c["name"] == "brief_subject")
    assert PRICE not in subject_call["messages"][1]["content"]


@pytest.mark.asyncio
async def test_an_invented_date_in_the_subject_falls_back():
    llm = FakeLlm(subject="Pricing deck by 14 March")
    brief = await build_brief(transcript(), llm, ChatGate(), 4096)
    assert brief.email.startswith(f"Subject: {DEFAULT_SUBJECT}\n")


@pytest.mark.asyncio
async def test_summary_is_built_from_items():
    brief = await build_brief(transcript(), FakeLlm(), ChatGate(), 4096)
    assert brief.summary == [
        "Next step for you: Send the pricing deck by Friday.",
        "Next step for them: Send you our usage numbers next week.",
        "Objections raised: price.",
    ]


@pytest.mark.asyncio
async def test_no_commitments_skips_subject_and_email():
    segs = [Segment("Them", 0, 5000, PRICE)]
    llm = FakeLlm()
    brief = await build_brief(segs, llm, ChatGate(), 4096)
    assert llm.calls == [] and brief.email == ""
    assert [i.kind for i in brief.items] == ["objection"]


@pytest.mark.asyncio
async def test_empty_transcript_gives_an_empty_brief():
    llm = FakeLlm()
    brief = await build_brief([], llm, ChatGate(), 4096)
    assert brief.items == [] and brief.summary == [] and brief.email == ""
    assert llm.calls == []


def test_render_markdown():
    segs = [
        Segment("You", 0, 60000, "Thanks for the time. How big is the team?"),
        Segment("Them", 61000, 181000, "About forty people. We grew a lot this year."),
        Segment("You", 190000, 200000, "Great."),
    ]
    items = [
        Item("commitment", "Send the deck", "I'll send the pricing deck by Friday", "You", "Friday", "You", 65000, 0),
        Item("objection", "Price", "the price feels high compared with Acme", "Them", "", "Them", 5000, 0),
        Item("budget", "", "budget is about forty thousand", "Them", "", "Them", 7000, 0),
    ]
    brief = Brief(items, compute_metrics(segs), ["Line one."], "Hello there", segs, 2, 1,
                  {"extract_s": 1.0, "write_s": 0.5, "preemptions": 0})
    md = render_markdown(brief)
    assert "## Commitments" in md and "## Objections" in md and "## Signals" in md
    assert "> [01:05] You: I'll send the pricing deck by Friday" in md
    assert "> [00:05] Them: the price feels high compared with Acme" in md
    assert "- Budget\n" in md
    assert "Talk ratio (you): 37%" in md
    assert "Hello there" in md and "Line one." in md
    for item in items:
        assert any(line.lstrip().startswith("> [") and item.quote in line for line in md.splitlines())


@pytest.mark.asyncio
async def test_actions_scope_builds_no_objections_signals_or_objection_summary_line():
    full = await build_brief(transcript(), FakeLlm(), ChatGate(), 4096)
    assert any(i.kind == "objection" for i in full.items), "fixture must carry PRICE as an objection"
    brief = await build_brief(transcript(), FakeLlm(), ChatGate(), 4096, scope="actions")
    assert {i.kind for i in brief.items} == {"commitment"}
    assert not any("bjection" in line for line in brief.summary)
    assert "Objections" not in render_markdown(brief)
    assert "Signals" not in render_markdown(brief)
