"""Build a grounded call brief from a You/Them transcript.

Recall is done in code (gateway.brief_rules): commitment, objection and
signal candidates are whole transcript sentences. The resident 1B model only
answers yes/no on short batches of commitment candidates, after chat has been
quiet, and proposes an email subject that code checks against the quotes.
Every shown quote passes verify_quote; item text, due, summary and email are
derived from the quotes by code, so nothing shown can be invented.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Literal, TypeVar

from .brief_core import Item, Window, coalesce_turns, compute_metrics, merge_items, verify_quote
from .brief_llm import Preempted
from .brief_rules import (
    DEFAULT_SUBJECT,
    build_email,
    commitment_candidates,
    objection_candidates,
    safe_subject,
    signal_candidates,
)
from .chat_gate import ChatGate
from .transcribe_long import Segment

T = TypeVar("T")

CLASSIFY_PROMPT = (
    "You check sentences from a sales call. For each numbered sentence answer yes if the "
    "speaker (or their team) clearly promises to do a specific task, and no if it is a "
    "question, a maybe or a condition, something already done, a refusal, a feature "
    "description, or small talk. Answer in the same order."
)
SUBJECT_PROMPT = (
    "Write a short email subject (at most 8 words) for a follow-up email about these "
    "agreed actions. Use only words from the actions; do not add names, numbers or dates."
)
SUBJECT_SCHEMA: dict = {
    "type": "object",
    "properties": {"subject": {"type": "string", "maxLength": 80}},
    "required": ["subject"],
    "additionalProperties": False,
}
BATCH = 8
MAX_PREEMPTIONS_PER_CALL = 20


def _answers_schema(n: int) -> dict:
    return {
        "type": "object",
        "properties": {
            "answers": {"type": "array", "minItems": n, "maxItems": n, "items": {"type": "string", "enum": ["yes", "no"]}}
        },
        "required": ["answers"],
        "additionalProperties": False,
    }


@dataclass
class Brief:
    items: list[Item]
    metrics: dict
    summary: list[str]
    email: str
    transcript: list[Segment]
    dropped: int
    failed_windows: int  # candidate batches the model could not check (kept unchecked)
    timings: dict[str, float] = field(default_factory=dict)
    scope: str = "full"  # "actions" builds and renders commitments only


def _summary(items: list[Item], scope: str = "full") -> list[str]:
    lines = []
    for owner, who in (("You", "you"), ("Them", "them")):
        first = next((i for i in items if i.kind == "commitment" and i.owner == owner), None)
        if first:
            lines.append(f"Next step for {who}: {first.text.rstrip('.')}.")
    if scope == "actions":
        return lines
    topics: list[str] = []
    for i in items:
        if i.kind == "objection" and i.text.lower() not in topics:
            topics.append(i.text.lower())
    if topics:
        lines.append(f"Objections raised: {', '.join(topics)}.")
    elif items:
        lines.append("No objections were found.")
    return lines


async def build_brief(
    segments: list[Segment],
    llm,
    gate: ChatGate,
    ctx_size: int,
    set_low_priority: Callable[[bool], None] = lambda low: None,
    on_progress: Callable[[str, float], None] = lambda stage, p: None,
    max_output: int = 800,
    classify: bool = False,
    scope: Literal["actions", "full"] = "full",
) -> Brief:
    """Rules pick candidate sentences; every shown quote passes verify_quote.

    classify=True also asks the model yes/no on commitment candidates. It is off
    by default: on the dev set the 1B veto removed 9 of 78 true commitments and
    no false one (G6 note, change log). ctx_size and max_output are kept for
    the job API; the calls made here are far below them.

    scope="actions" (the product default) finds commitments only: no objection
    or signal candidates, no objection summary line, no such sections in the
    markdown. "full" adds objections and signals, which the viewer labels
    "possible" (objection precision on the dev set was 50 to 78 percent)."""
    preemptions = 0

    async def run(call: Callable[[], Awaitable[T]]) -> T:
        """One model call that yields to chat: wait for quiet, retry on preemption."""
        nonlocal preemptions
        tries = 0
        while True:
            await gate.wait_idle(quiet_s=60.0 if tries >= MAX_PREEMPTIONS_PER_CALL else 2.0)
            set_low_priority(True)
            try:
                return await call()
            except Preempted:
                preemptions += 1
                tries += 1
            finally:
                set_low_priority(False)

    t0 = time.monotonic()
    turns = coalesce_turns(segments)
    whole = Window(0, 0, turns[-1].end_ms if turns else 0, turns, "")
    commits = commitment_candidates(turns)
    full = scope == "full"
    objections = objection_candidates(turns) if full else []
    signals = signal_candidates(turns, {c.quote for c in commits + objections}) if full else []

    keep = [True] * len(commits)
    failed = 0
    batches = [list(range(k, min(k + BATCH, len(commits)))) for k in range(0, len(commits), BATCH)] if classify else []
    for n, idx in enumerate(batches):
        listing = "\n".join(f"{j + 1}. [{commits[i].speaker}] {commits[i].quote}" for j, i in enumerate(idx))
        messages = [{"role": "system", "content": CLASSIFY_PROMPT}, {"role": "user", "content": listing}]
        schema = _answers_schema(len(idx))
        try:
            out = await run(lambda: llm.complete_json(messages, schema, 12 + 6 * len(idx), gate, name="brief_classify"))
            answers = out.get("answers")
            if not isinstance(answers, list) or len(answers) != len(idx):
                raise ValueError("wrong number of answers")
            for i, a in zip(idx, answers):
                keep[i] = str(a).strip().lower() == "yes"
        except ValueError:
            failed += 1  # fail open: the rule candidates stay, unchecked
        on_progress("extracting", (n + 1) / len(batches))
    if not batches:
        on_progress("extracting", 1.0)

    items: list[Item] = []
    dropped = 0
    for c in [c for c, k in zip(commits, keep) if k] + objections + signals:
        line = verify_quote(c.quote, whole)
        if line is None:  # the hard grounding gate
            dropped += 1
            continue
        items.append(Item(c.kind, c.text, c.quote, line.speaker, c.due, line.speaker, line.start_ms, 0))
    items = merge_items([items])
    metrics = compute_metrics(segments)
    t1 = time.monotonic()

    on_progress("writing", 0.0)
    commitments = [i for i in items if i.kind == "commitment"]
    email = ""
    if commitments:
        sources = [i.quote for i in commitments]
        subject = DEFAULT_SUBJECT
        messages = [
            {"role": "system", "content": SUBJECT_PROMPT},
            {"role": "user", "content": "\n".join(f"- {i.text}" for i in commitments)},
        ]
        try:
            out = await run(lambda: llm.complete_json(messages, SUBJECT_SCHEMA, 40, gate, name="brief_subject"))
            subject = safe_subject(str(out.get("subject", "")), sources)
        except ValueError:
            pass
        email = build_email(subject, [(i.text, i.owner) for i in commitments])
    on_progress("writing", 1.0)
    t2 = time.monotonic()

    return Brief(
        items=items,
        metrics=metrics,
        summary=_summary(items, scope),
        email=email,
        transcript=list(segments),
        dropped=dropped,
        failed_windows=failed,
        timings={"extract_s": round(t1 - t0, 3), "write_s": round(t2 - t1, 3), "preemptions": preemptions},
        scope=scope,
    )


_SIGNAL_LABELS = {
    "pain": "Pain",
    "budget": "Budget",
    "timeline": "Timeline",
    "decision_maker": "Decision maker",
    "competitor": "Competitor",
}


def _stamp(ms: int) -> str:
    total = max(0, int(ms)) // 1000
    return f"{total // 60:02d}:{total % 60:02d}"


def _item_block(item: Item, label: str = "") -> list[str]:
    meta = []
    if item.kind == "commitment":
        meta.append(f"owner: {item.owner}")
        if item.due:
            meta.append(f"due: {item.due}")
    body = f"**{item.text}**" if item.text else ""
    head = "- " + ": ".join(p for p in (label, body) if p) + (f" ({', '.join(meta)})" if meta else "")
    return [head, f"  > [{_stamp(item.start_ms)}] {item.speaker}: {item.quote}"]


def render_markdown(brief: Brief) -> str:
    out = ["# Call brief", ""]
    if brief.summary:
        out += ["## Summary", ""] + [f"- {line}" for line in brief.summary] + [""]
    sections = [("Commitments", [i for i in brief.items if i.kind == "commitment"], False)]
    if brief.scope != "actions":
        sections += [
            ("Objections", [i for i in brief.items if i.kind == "objection"], False),
            ("Signals", [i for i in brief.items if i.kind in _SIGNAL_LABELS], True),
        ]
    for title, items, labelled in sections:
        out += [f"## {title}", ""]
        if not items:
            out += ["- None found.", ""]
            continue
        for item in items:
            out += _item_block(item, _SIGNAL_LABELS.get(item.kind, "") if labelled else "")
        out.append("")
    m = brief.metrics or {}
    talk = m.get("talk_ms", {})
    longest = m.get("longest_monologue") or {}
    out += [
        "## Metrics",
        "",
        f"- Talk ratio (you): {round(100 * m.get('talk_ratio_you', 0.0))}%",
        f"- Talk time: You {_stamp(talk.get('You', 0))}, Them {_stamp(talk.get('Them', 0))}",
        f"- Questions: You {m.get('questions', {}).get('You', 0)}, Them {m.get('questions', {}).get('Them', 0)}",
    ]
    if longest.get("ms"):
        out.append(f"- Longest monologue: {longest['speaker']}, {_stamp(longest['ms'])} from [{_stamp(longest['start_ms'])}]")
    out.append(f"- Silences over 5 s: {len(m.get('silences', []))}")
    out.append("")
    if brief.email:
        out += ["## Follow-up email", "", brief.email, ""]
    out += [f"_Dropped {brief.dropped} ungrounded item(s); {brief.failed_windows} window(s) failed._", ""]
    return "\n".join(out)
