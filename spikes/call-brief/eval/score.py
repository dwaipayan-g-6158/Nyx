"""Score a brief against the planted items of a synthetic call.

A planted item is recovered when a shown item of the same kind has a quote
holding at least 60 percent of the planted sentence's normalised words.
ungrounded_shown re-runs verify_quote on every shown quote against the
coalesced transcript (a regression guard). ungrounded_text checks every
model-authored string that is shown (item text, due, summary lines, email):
each "fact token" in it (a number, date word, weekday, month or capitalised
name) must occur in the grounded quotes it is based on.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from gateway.brief_core import Window, coalesce_turns, normalize, verify_quote

NUMBER_WORDS = {
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
    "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty",
    "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred", "thousand", "million", "billion",
    "half", "dozen", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth",
    "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth",
    "eighteenth", "nineteenth", "twentieth", "thirtieth",
}
DATE_WORDS = {
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
    "november", "december", "today", "tomorrow", "tonight", "yesterday", "weekend", "week", "month",
    "quarter", "year", "christmas", "eod", "eow", "q1", "q2", "q3", "q4",
}
# Capitalised words that are not names.
NOT_NAMES = {"i", "i'll", "i'm", "i've", "i'd", "you", "your", "we", "our", "my", "us", "them", "they", "their",
             "hi", "thanks", "thank", "ok", "okay"}
_SENTENCE_START = re.compile(r"(^|[.!?:;\n]\s*|(?:^|\n)\s*[-*]\s*)$")


def fact_tokens(text: str) -> set[str]:
    """Numbers, date words and capitalised names in text, normalised."""
    raw = str(text or "")
    out: set[str] = set()
    for m in re.finditer(r"[A-Za-z0-9][\w'$%.,-]*", raw):
        word = m.group(0).rstrip(".,")
        norm = normalize(word)
        for tok in norm.split():
            if any(ch.isdigit() for ch in tok) or tok in NUMBER_WORDS or tok in DATE_WORDS:
                out.add(tok)
        if word[:1].isupper() and not _SENTENCE_START.search(raw[: m.start()]):
            first = norm.split()[0] if norm else ""
            if first and first not in NOT_NAMES:
                out.add(first)
    return out


def unsupported(text: str, sources: list[str]) -> set[str]:
    have = set(" ".join(normalize(s) for s in sources).split())
    return {t for t in fact_tokens(text) if t not in have}


# Words a subject may add to the quotes (the fixed fallback "Follow-up and next steps" uses only these).
SUBJECT_FRAME = {"follow", "up", "followup", "and", "the", "a", "an", "of", "for", "to", "on", "from", "with", "next",
                 "steps", "step", "recap", "re", "our", "your", "call", "actions", "action", "items", "agreed"}


def _subject_grounded(subject: str, quotes: list[str]) -> bool:
    """Every word of a (possibly model-written) subject occurs in the quotes or the frame."""
    have = set(" ".join(normalize(q) for q in quotes).split())
    return all(w in have or w in SUBJECT_FRAME for w in normalize(subject).replace("-", " ").split())


@dataclass
class Score:
    recall_commitments: float
    recall_objections: float
    ungrounded_shown: int
    distractors_shown: int
    precision_commitments: float
    ungrounded_text: int = 0
    shown_commitments: int = 0
    false_commitments: int = 0
    due_correct: int = 0
    due_planted: int = 0
    shown_objections: int = 0
    false_objections: int = 0


def _overlap(planted_quote: str, shown_quote: str) -> float:
    p = normalize(planted_quote).split()
    s = set(normalize(shown_quote).split())
    return sum(1 for w in p if w in s) / max(1, len(p))


def _match(item: dict, planted) -> bool:
    return _overlap(planted.quote, str(item.get("quote", ""))) >= 0.6


def score_brief(result: dict, planted: list, segments: list) -> Score:
    items = [i for i in (result.get("items") or []) if isinstance(i, dict)]
    turns = coalesce_turns(segments)
    whole = Window(0, 0, turns[-1].end_ms if turns else 0, turns, "")

    def recall(kind: str) -> float:
        targets = [p for p in planted if p.kind == kind]
        if not targets:
            return 1.0
        found = sum(1 for p in targets if any(i.get("kind") == kind and _match(i, p) for i in items))
        return found / len(targets)

    ungrounded = sum(1 for i in items if verify_quote(str(i.get("quote", "")), whole) is None)
    # Distractors are fake promises: wrong when shown as a commitment. A negated
    # "until the board has met" shown as a decision-maker signal is not wrong.
    distractors = sum(1 for i in items if i.get("kind") == "commitment"
                      and any(_match(i, p) for p in planted if p.kind == "distractor"))
    commitments = [i for i in items if i.get("kind") == "commitment"]
    real = [p for p in planted if p.kind == "commitment"]
    tp = sum(1 for i in commitments if any(_match(i, p) for p in real))
    precision = tp / len(commitments) if commitments else 1.0
    objections = [i for i in items if i.get("kind") == "objection"]

    bad_text = 0
    for i in items:
        if unsupported(f"{i.get('text', '')} {i.get('due', '')}", [str(i.get("quote", ""))]):
            bad_text += 1
    quotes = [str(i.get("quote", "")) for i in items]
    for line in result.get("summary") or []:
        if unsupported(line, quotes):
            bad_text += 1
    email = str(result.get("email") or "")
    if email:
        bad_text += len(unsupported(email, quotes))
        first = email.splitlines()[0]
        if first.startswith("Subject:") and not _subject_grounded(first[len("Subject:"):], quotes):
            bad_text += 1

    due_planted = [p for p in real if p.due]
    due_ok = 0
    for p in due_planted:
        hit = next((i for i in commitments if _match(i, p)), None)
        if hit and normalize(str(hit.get("due", ""))) and normalize(str(hit.get("due", ""))) in normalize(p.due + " " + p.quote) \
                and set(normalize(p.due).split()) & set(normalize(str(hit.get("due", ""))).split()):
            due_ok += 1

    return Score(
        recall_commitments=recall("commitment"),
        recall_objections=recall("objection"),
        ungrounded_shown=ungrounded,
        distractors_shown=distractors,
        precision_commitments=precision,
        ungrounded_text=bad_text,
        shown_commitments=len(commitments),
        false_commitments=len(commitments) - tp,
        due_correct=due_ok,
        due_planted=len(due_planted),
        shown_objections=len(objections),
        false_objections=sum(1 for i in objections if not any(_match(i, p) for p in planted if p.kind == "objection")),
    )
