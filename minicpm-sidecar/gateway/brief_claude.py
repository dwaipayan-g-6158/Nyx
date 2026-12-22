"""A call brief written by Claude, for a call the owner recorded as Announced with Claude briefs on.

Claude reads the whole You/Them transcript and returns a summary, the items (commitments, and with the
"full" scope objections and signals) and a follow-up email. Each item must quote the transcript word for
word: an item whose quote verify_quote cannot find is dropped, as in the local brief, so a shown quote is
always real. The summary and the email are Claude's own words. Any failure raises (CloudUnavailable from
the engine, ValueError for an answer of the wrong shape) and the job falls back to the local brief.
"""

from __future__ import annotations

import time

from .brief import Brief
from .brief_core import KINDS, Item, Window, coalesce_turns, compute_metrics, merge_items, verify_quote
from .transcribe_long import Segment

MAX_TOKENS = 8000

SYSTEM = (
    "You write the brief of a sales or client call from its transcript, for the person labelled You. "
    "Return a short summary (2 to 6 sentences, each one line), the items, and a follow-up email from You "
    "to the other side.\n"
    "Items: every specific task someone agreed to do (kind commitment, owner You or Them, due as said or "
    "empty), plus objections the other side raised and signals about pain, budget, timeline, the decision "
    "maker or competitors. Give each item a short text in your words and a quote: the exact words from one "
    "transcript line, copied character for character, at least five words long. Leave out anything you "
    "cannot quote.\n"
    "Email: a plain, friendly follow-up that recaps what was agreed and the next steps, signed off without "
    "a name. Use only facts from the transcript; never invent names, prices or dates."
)

BRIEF_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "summary": {"type": "array", "items": {"type": "string"}},
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": list(KINDS)},
                    "text": {"type": "string"},
                    "quote": {"type": "string"},
                    "owner": {"type": "string", "enum": ["You", "Them", "unknown"]},
                    "due": {"type": "string"},
                },
                "required": ["kind", "text", "quote", "owner", "due"],
                "additionalProperties": False,
            },
        },
        "email": {
            "type": "object",
            "properties": {"subject": {"type": "string"}, "body": {"type": "string"}},
            "required": ["subject", "body"],
            "additionalProperties": False,
        },
    },
    "required": ["summary", "items", "email"],
    "additionalProperties": False,
}


def _stamp(ms: int) -> str:
    total = max(0, int(ms)) // 1000
    return f"{total // 60:02d}:{total % 60:02d}"


def transcript_text(segments: list[Segment]) -> str:
    return "\n".join(f"[{_stamp(t.start_ms)}] {t.speaker}: {t.text}" for t in coalesce_turns(segments))


def _strings(value, what: str) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise ValueError(f"{what} is not a list of strings")
    return [v.strip() for v in value if v.strip()]


async def claude_brief(segments: list[Segment], cloud, scope: str) -> Brief:
    t0 = time.monotonic()
    turns = coalesce_turns(segments)
    whole = Window(0, 0, turns[-1].end_ms if turns else 0, turns, "")
    out = await cloud.complete_json(system=SYSTEM, user=transcript_text(segments), schema=BRIEF_SCHEMA, max_tokens=MAX_TOKENS)
    if not isinstance(out, dict):
        raise ValueError("the answer is not an object")
    summary = _strings(out.get("summary"), "summary")[:6]
    raw_items = out.get("items")
    email = out.get("email")
    if not isinstance(raw_items, list) or not isinstance(email, dict):
        raise ValueError("items or email missing")
    items: list[Item] = []
    dropped = 0
    for raw in raw_items:
        if not isinstance(raw, dict) or raw.get("kind") not in KINDS:
            dropped += 1
            continue
        if scope == "actions" and raw["kind"] != "commitment":
            continue
        line = verify_quote(str(raw.get("quote", "")), whole)
        if line is None:  # the same grounding gate as the local brief
            dropped += 1
            continue
        owner = raw.get("owner") if raw.get("owner") in ("You", "Them") else line.speaker
        items.append(Item(raw["kind"], str(raw.get("text", "")).strip(), str(raw["quote"]).strip(), owner, str(raw.get("due", "")).strip(), line.speaker, line.start_ms, 0))
    items = merge_items([items])
    subject, body = str(email.get("subject", "")).strip(), str(email.get("body", "")).strip()
    text = f"Subject: {subject}\n\n{body}" if body else ""
    return Brief(
        items=items,
        metrics=compute_metrics(segments),
        summary=summary,
        email=text,
        transcript=list(segments),
        dropped=dropped,
        failed_windows=0,
        timings={"claude_s": round(time.monotonic() - t0, 3)},
        scope="actions" if scope == "actions" else "full",
    )
