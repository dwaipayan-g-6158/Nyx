"""Rule-based candidate selection for call briefs.

The resident 1B model misses commitments in long windows, labels small talk
as promises and invents follow-up content (measured, see the G6 note). So
recall lives here, in code: every sentence of every turn is tested against
plain English patterns for promises (a first-person or own-side subject with
a future or offer form and a work verb), objections (pushback words, Them
only) and a few signals. The model only answers yes or no on short
candidate sentences. Item text, due dates, the summary and the follow-up
email are derived from the quoted sentences by code, and anything a model
writes that is shown (the email subject) must not carry a number, date or
name that the grounded quotes do not.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Optional

from .transcribe_long import Segment

_APOS = str.maketrans({"\u2019": "'", "\u2018": "'", "\u02bc": "'"})


def _clean(s: str) -> str:
    return unicodedata.normalize("NFKC", str(s or "")).translate(_APOS)


_SENT = re.compile(r"(?<=[.!?])\s+(?=\S)")


def split_sentences(text: str) -> list[str]:
    """Sentences of a turn, each a verbatim slice of the turn text."""
    return [s.strip() for s in _SENT.split(str(text or "").strip()) if s.strip()]


# -- time references ----------------------------------------------------------

_DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday"
_MONTHS = "january|february|march|april|june|july|august|september|october|november|december"
_ORD = ("first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|"
        "fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty-\\w+|thirtieth|thirty-first")
_NUM = "a|an|one|two|three|four|five|six|seven|eight|nine|ten|a couple of|a few|\\d+"
_PART = r"(?:\s+(?:morning|afternoon|evening|night|lunchtime|close of business))?"
_CORE = "|".join([
    rf"(?:today|tonight|tomorrow){_PART}",
    rf"later\s+today",
    rf"(?:this|next|coming|the\s+following)\s+(?:week|month|quarter|year|weekend|morning|afternoon|evening|{_DAYS}|{_MONTHS}|may){_PART}",
    rf"(?:the\s+)?(?:start|beginning|middle|end)\s+of\s+(?:the\s+|this\s+|next\s+)?(?:day|week|month|quarter|year|business\s+day|{_MONTHS}|may)",
    rf"(?:{_DAYS})(?:'s)?{_PART}",
    rf"(?:early|mid|late)[-\s](?:{_MONTHS}|may|next\s+week|next\s+month)",
    rf"(?:{_MONTHS})(?:\s+\d{{1,2}}(?:st|nd|rd|th)?)?",
    rf"(?:in|by|before|until|during)\s+may",
    rf"(?:the\s+)?\d{{1,2}}(?:st|nd|rd|th)(?:\s+of\s+(?:{_MONTHS}|may))?",
    rf"the\s+(?:{_ORD})(?:\s+of\s+(?:{_MONTHS}|may))?",
    rf"(?:within|in)\s+(?:the\s+next\s+)?(?:{_NUM})\s+(?:working\s+|business\s+)?(?:hours?|days?|weeks?|months?)",
    rf"(?:after|before|ahead\s+of)\s+(?:this|the|our|your|next|their)\s+(?:[\w-]+\s+){{0,2}}(?:call|meeting|demo|session|holidays?|break|review|workshop|committee|sync|catch-up|board|visit|deadline|weekend)",
    r"(?:after|over)\s+the\s+(?:holidays|weekend|break)",
    r"(?:end\s+of\s+day|eod|eow|cob|asap|as\s+soon\s+as\s+possible)",
    r"q[1-4]",
    r"(?:christmas|new\s+year)",
])
_DUE = re.compile(
    rf"(?:\b(?:by|before|on|until|till|for|from|no\s+later\s+than|around|sometime)\s+)?(?:first\s+thing\s+)?\b(?:{_CORE})\b",
    re.IGNORECASE,
)


def find_due(sentence: str) -> str:
    """The longest time reference in the sentence, verbatim, or ""."""
    best = ""
    for m in _DUE.finditer(_clean(sentence)):
        if len(m.group(0)) > len(best):
            best = m.group(0)
    return best.strip()


# -- commitments --------------------------------------------------------------

_MODAL = r"(?:'ll|\s+will|\s+shall|'m\s+going\s+to|\s+am\s+going\s+to|'re\s+going\s+to|\s+are\s+going\s+to|\s+can|'m\s+gonna|\s+is\s+going\s+to)"
_PROMISE = [
    re.compile(rf"\b(?:i|we){_MODAL}\s+", re.IGNORECASE),
    re.compile(r"\b(?:let\s+me|let\s+us|leave\s+it\s+with\s+(?:me|us)[,;]?\s*(?:i'll|we'll)?)\s*", re.IGNORECASE),
    re.compile(r"\b(?:I'm|I\s+am|we're|we\s+are)\s+(?:happy|glad)\s+to\s+", re.IGNORECASE),
]
# Own-side third person: "Priya on my side will", "our IT person will", "my colleague Sam will".
_THIRD = [
    re.compile(r"\b[A-Z][a-z]+\s+(?:on|from|in)\s+(?:my|our)\s+(?:side|team|end)(?:'ll|\s+will|\s+is\s+going\s+to|\s+can)\s+"),
    re.compile(r"\b(?:my|our)\s+(?:[\w-]+\s+){0,3}?(?:will|is\s+going\s+to|are\s+going\s+to|can)\s+", re.IGNORECASE),
]
# "You'll have it from us by Thursday", "expect the SOW from us".
_RECEIVE = re.compile(r"\b(?:you(?:'ll|\s+will)\s+(?:have|get|receive|see)|expect)\b.*\bfrom\s+(?:me|us|our\s+side)\b", re.IGNORECASE)
# The same without "from us" counts only with a time reference: "You'll have the quote first thing tomorrow."
_RECEIVE_DUE = re.compile(r"\byou(?:'ll|\s+will)\s+(?:have|get|receive)\b", re.IGNORECASE)
# "Sanjay will check ...": a name opening the sentence (not a weekday or month).
_NAMED = re.compile(r"^\W*(?!(?:" + "monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|"
                    r"august|september|october|november|december|it|this|that|there|which|everything|nothing|someone|somebody)\b)"
                    r"[A-Z][a-z]+(?:'ll|\s+will|\s+is\s+going\s+to)\s+")
# Passive future with a time reference: "The licences will be switched on Monday morning."
_PASSIVE_DUE = re.compile(r"\b(?:will|'ll)\s+be\s+(?:\w+ed|sent|done|set\s+up|switched\s+on|written|built|taken\s+care\s+of)\b", re.IGNORECASE)

_ACTIONS = set("""
send share email e-mail forward get set schedule book check confirm put draft prepare review follow loop introduce
call ring arrange organise organize run update fix look circle come provide sort extend sign pilot talk speak raise
invite pull write create deliver ship test chase reach ping ask escalate approve finalise finalize turn walk demo
connect cover find dig map document build configure install enable add include move push submit file log bring give
hand double-check verify investigate clarify summarise summarize record compile gather collect assemble return respond
reply revert validate sync meet present propose quote invoice release patch migrate train onboard keep let make mail
post upload attach contact notify tell inform coordinate work start kick
""".split())
_ADVERBS = {"also", "just", "definitely", "personally", "quickly", "then", "both", "certainly", "absolutely", "make", "sure",
            "that", "to", "try", "and", "go", "ahead", "be", "able", "happily", "directly", "first", "now", "straight"}
_NEG = re.compile(r"\b(?:won't|wont|will\s+not|can't|cant|cannot|can\s+not|not\s+(?:going|be\s+able|able)|unable|never|no\s+way|"
                  r"don't\s+think|doubt|isn't|aren't|wouldn't|couldn't)\b", re.IGNORECASE)
_HEDGE = re.compile(r"\b(?:might|may|maybe|perhaps|possibly|probably|could|would|should|ought|wish|hope\s+to)\b", re.IGNORECASE)
_COND_START = re.compile(r"^\W*(?:if|unless|assuming|provided|in\s+case|whether|once|when)\b", re.IGNORECASE)
_IN_CALL = re.compile(r"\b(?:share|sharing)\s+(?:my|the|your)\s+screen\b|\bpull\s+(?:it|that|this|the\s+\w+(?:\s+\w+)?)\s+up\b|"
                      r"\bgo\s+back\s+to\b|\bnote\s+(?:that|it|this)\s+down\b|\b(?:mute|unmute)\b|\bpull\s+up\b|\bkeep\s+(?:that|it|this)\s+in\s+mind\b|"
                      r"\bshow\s+you\s+(?:the|this|how)\b|\bstop\s+sharing\b", re.IGNORECASE)


@dataclass
class Candidate:
    kind: str
    quote: str
    speaker: str
    start_ms: int
    due: str = ""
    text: str = ""


def _promise_match(sentence: str) -> Optional[re.Match]:
    s = _clean(sentence)
    found = [m for p in _PROMISE + _THIRD + [_NAMED] for m in [p.search(s)] if m]
    return min(found, key=lambda m: m.start()) if found else None


def _has_action(rest: str) -> bool:
    words = re.findall(r"[a-z][a-z'-]*", rest.lower())[:6]
    for w in words:
        if w in _ACTIONS:
            return True
        if w not in _ADVERBS:
            break
    # "We'll have the quote ready by Monday."
    return bool(words) and words[0] == "have" and bool(re.search(r"\b(?:ready|done|sorted|over|finished|signed|back)\b", rest, re.I))


def _scope(s: str, start: int) -> str:
    """The promise clause plus the six words before it. Negations, hedges and
    conditions are looked for here, so an unrelated run-on prefix (Whisper
    often drops a full stop) does not veto a promise."""
    head = s[:start].split()
    return " ".join(head[-6:] + [s[start:]])


def _excluded(scope: str) -> bool:
    return bool(_NEG.search(scope) or _HEDGE.search(scope) or _COND_START.search(scope) or _IN_CALL.search(scope))


def is_commitment(sentence: str) -> bool:
    s = _clean(sentence).strip()
    if not s or s.endswith("?"):
        return False
    for pat, needs_due in ((_RECEIVE, False), (_RECEIVE_DUE, True), (_PASSIVE_DUE, True)):
        hit = pat.search(s)
        if hit and not _excluded(_scope(s, hit.start())) and (not needs_due or find_due(s)):
            return True
    m = _promise_match(s)
    if not m or _excluded(_scope(s, m.start())) or not _has_action(s[m.end():]):
        return False
    # "We can configure it however you need" describes a capability; "can" is
    # a promise only with a time reference ("I can get you a reference by the 15th").
    if re.search(r"\bcan\s*$", m.group(0), re.IGNORECASE) and not find_due(s):
        return False
    return True


def commitment_candidates(turns: list[Segment]) -> list[Candidate]:
    out: list[Candidate] = []
    for t in turns:
        for sent in split_sentences(t.text):
            if is_commitment(sent):
                out.append(Candidate("commitment", sent, t.speaker, t.start_ms, find_due(sent), action_text(sent)))
    return out


def action_text(sentence: str) -> str:
    """The promised action without its subject and modal: "Send over the deck by Friday"."""
    s = _clean(sentence).strip().rstrip(".!")
    m = _promise_match(s)
    if not m or _RECEIVE.search(s) or _RECEIVE_DUE.search(s):
        return s
    rest = s[m.end():].strip()
    if not rest:
        return s
    rest = rest[0].upper() + rest[1:]
    if any(p.search(s) is not None and p.search(s).start() == m.start() for p in _THIRD + [_NAMED]) and not re.match(r"(?i)(?:i|we)\b", s[m.start():]):
        who = re.sub(r"(?:'ll|\s+will|\s+is\s+going\s+to|\s+are\s+going\s+to|\s+can)\s*$", "", s[m.start():m.end()].strip())
        return f"{who[0].upper() + who[1:]}: {rest[0].lower() + rest[1:]}"
    return rest


# -- objections and signals -----------------------------------------------------

_OBJECTION = re.compile("|".join([
    r"\btoo\s+(?:expensive|long|much|high|slow|complex|complicated|risky|big|early|late|soon|steep|pricey|many)\b",
    r"\b(?:expensive|pricey|overpriced|steep)\b",
    r"\b(?:price|pricing|cost|costs|fees?)\b.{0,40}\b(?:higher|high|more|double|lot|hard|difficult|justify|over|above)\b",
    r"\b(?:worried|worry|concerned|concerns?|nervous|wary|uneasy|hesitant|skeptical|sceptical|reluctant|doubtful)\b",
    r"\bnot\s+(?:sure|convinced|comfortable|keen|ready|happy|thrilled)\b",
    r"\b(?:big|huge|tough)\s+ask\b", r"\bnon[- ]starter\b", r"\bdeal[- ]?breaker\b", r"\bblockers?\b",
    r"\b(?:hard|difficult|tough|tricky)\s+to\s+(?:justify|approve|sell|get|see|swallow)\b",
    r"\b(?:can't|cannot|can\s+not)\s+(?:justify|see|afford|commit)\b", r"\bdon't\s+see\b",
    r"\b(?:doesn't|does\s+not|don't|do\s+not)\s+(?:work|fit|cover|support|do|have|integrate|handle|include|offer)\b",
    r"\b(?:missing|lacks?|lacking)\b", r"\bno\s+budget\b", r"\bbudget\s+is\s+(?:tight|limited|gone|frozen|spent|used)\b",
    r"\bcheaper\b", r"\bhalf\s+(?:of\s+)?(?:that|the\s+price|what)\b", r"\bbad\s+experience\b", r"\bburn(?:ed|t)\b",
    r"\bresist(?:ant|ance)\b", r"\bpush(?:ed|ing)?\s*back\b", r"\btricky\b", r"\boverwhelmed\b",
    r"\b(?:doesn't|does\s+not|don't)\s+make\s+sense\b", r"\b(?:not|isn't|wasn't)\s+(?:possible|realistic|feasible|workable)\b",
    r"\bimpossible\b", r"\bnobody\s+wants\b", r"\bfr(?:oze|ozen|eeze)\b", r"\bhurts?\s+us\b",
    r"\bwon't\s+(?:satisfy|approve|accept|work|fly|pass|allow)\b", r"\b(?:can't|cannot)\s+(?:have|ask|do|use|get|take|go)\b",
    r"\b(?:thinner|weaker|worse|slower|clunkier)\s+than\b", r"\b(?:more\s+than|over|above|beyond)\s+(?:we|our)\s+budget\w*\b",
    r"\bover\s+budget\b", r"\b(?:timing|time)\s+is\s+(?:bad|wrong|terrible|not\s+great|awful)\b", r"\bbad\s+timing\b", r"\b(?:problem|issue)s?\s+(?:with|for)\b", r"\brisk(?:y|s)?\b",
    r"\bawkward\b", r"\bdifficult\b", r"\blot\s+of\s+(?:work|effort|hassle|change)\b", r"\bstruggl\w*\b", r"\bpainful\b", r"\bheadache\b",
]), re.IGNORECASE)

_TOPICS = [
    ("price", r"\b(?:price|pricing|cost|costs|expensive|pricey|cheaper|afford|fees?|subscription|discount|quoted|half|per\s+(?:seat|site|user)|money|spend|budget|savings?)\b"),
    ("security and data", r"\b(?:security|secure|data|compliance|gdpr|hipaa|privacy|audit|encrypt\w*|breach|outside\s+the\s+\w+)\b"),
    ("contract terms", r"\b(?:contract|term|lock-?in|renew\w*|notice|commitment|year\s+deal|multi-?year)\b"),
    ("integration effort", r"\b(?:integrat\w*|api|erp|crm|migrat\w*|set\s*up|setup|implementation|it\s+team|technical)\b"),
    ("product fit", r"\b(?:missing|feature|lacks?|custom|doesn't\s+(?:do|support|have|handle)|functionality)\b"),
    ("reliability and support", r"\b(?:went\s+down|outage|downtime|support|reliab\w*|uptime|bad\s+experience|burn(?:ed|t))\b"),
    ("adoption", r"\b(?:use|adopt\w*|train\w*|retrain\w*|resist\w*|change|staff|users|people|managers|team)\b"),
    ("timing", r"\b(?:timing|time|season|busy|quarter|now|year|month|moment)\b"),
]


def objection_topic(sentence: str) -> str:
    s = _clean(sentence)
    for label, pat in _TOPICS:
        if re.search(pat, s, re.IGNORECASE):
            return label[0].upper() + label[1:]
    return "Concern"


def is_objection(sentence: str) -> bool:
    s = _clean(sentence)
    return bool(_OBJECTION.search(s)) and not is_commitment(s)


def objection_candidates(turns: list[Segment]) -> list[Candidate]:
    out: list[Candidate] = []
    for t in turns:
        if t.speaker != "Them":
            continue
        for sent in split_sentences(t.text):
            if is_objection(sent):
                out.append(Candidate("objection", sent, t.speaker, t.start_ms, "", objection_topic(sent)))
    return out


_SIGNALS = [
    ("budget", r"(?:[$\u00a3\u20ac]\s?\d|\b\d+\s?k\b|\bbudget\b.{0,40}\b(?:\d|thousand|million|hundred)|\b(?:thousand|million)\b.{0,30}\b(?:budget|a\s+year|per\s+year|annually|to\s+spend)\b)"),
    ("decision_maker", r"\b(?:sign[- ]?off|signs\s+off|final\s+say|approv\w+|decision[- ]maker|decides?|cfo|ceo|coo|cto|procurement|the\s+board|finance\s+director|managing\s+director|owner)\b"),
    ("competitor", r"\b(?:other\s+vendors?|competitors?|also\s+(?:looking\s+at|talking\s+to|evaluating)|current\s+(?:vendor|supplier|provider|system|tool)|another\s+(?:vendor|supplier|provider|company)|quoted\s+us)\b"),
    ("timeline", r"\b(?:go[- ]live|deadline|launch\w*|roll\s?out|start\s+date|live\s+by|in\s+place\s+by|up\s+and\s+running)\b"),
]
SIGNAL_CAP = 3


def signal_candidates(turns: list[Segment], taken: set[str]) -> list[Candidate]:
    out: list[Candidate] = []
    counts: dict[str, int] = {}
    for t in turns:
        if t.speaker != "Them":
            continue
        for sent in split_sentences(t.text):
            if sent in taken or sent.endswith("?") or len(sent.split()) < 4:
                continue
            for kind, pat in _SIGNALS:
                if counts.get(kind, 0) < SIGNAL_CAP and re.search(pat, _clean(sent), re.IGNORECASE):
                    counts[kind] = counts.get(kind, 0) + 1
                    out.append(Candidate(kind, sent, t.speaker, t.start_ms, "", ""))
                    break
    return out


# -- facts the model may not add ------------------------------------------------

_NUMBER_WORDS = set(("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
                     "seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million "
                     "billion half dozen " + _ORD.replace("|", " ").replace("twenty-\\w+", "")).split())
_DATE_WORDS = set((_DAYS + "|" + _MONTHS + "|may|today|tomorrow|tonight|yesterday|weekend|week|month|quarter|year|christmas|"
                   "eod|eow|q1|q2|q3|q4").split("|"))
_NOT_NAMES = {"i", "i'll", "i'm", "i've", "i'd", "you", "them", "hi", "hello", "thanks", "thank", "ok", "okay", "subject",
              "from", "to", "re"}


def _norm_words(s: str) -> list[str]:
    s = _clean(s).casefold()
    s = re.sub(r"[^\w\s'-]", " ", s)
    return [w.strip("'-") for w in s.split() if w.strip("'-")]


def fact_tokens(text: str) -> set[str]:
    raw = _clean(text)
    out: set[str] = set()
    for m in re.finditer(r"[A-Za-z0-9$\u00a3\u20ac][\w'$%-]*", raw):
        word = m.group(0)
        for tok in _norm_words(word):
            if any(ch.isdigit() for ch in tok) or tok in _NUMBER_WORDS or tok in _DATE_WORDS:
                out.add(tok)
        before = raw[: m.start()]
        at_start = not before.strip() or re.search(r"(?:[.!?:;\n]|^\s*[-*])\s*$", before) is not None
        if word[:1].isupper() and not at_start:
            first = (_norm_words(word) or [""])[0]
            if first and first not in _NOT_NAMES:
                out.add(first)
    return out


def unsupported_facts(text: str, sources: list[str]) -> set[str]:
    have = set(w for s in sources for w in _norm_words(s))
    return {t for t in fact_tokens(text) if t not in have}


DEFAULT_SUBJECT = "Follow-up and next steps"
# Words a subject may use beyond the quotes' own words.
SUBJECT_FRAME = {"follow-up", "follow", "up", "followup", "and", "the", "a", "an", "of", "for", "to", "on", "from", "with",
                 "next", "steps", "step", "recap", "re", "our", "your", "call", "today's", "actions", "action", "items", "agreed"}


def safe_subject(subject: str, sources: list[str]) -> str:
    """The model's subject only when every word in it comes from the quotes (or
    the fixed frame above) and it carries no number, date or name they lack;
    a subject like "Approved discount" over "let me confirm the discount" fails."""
    s = " ".join(str(subject or "").split()).strip(" \"'")
    if not s or len(s) > 70 or re.search(r"[,&:;/-]\s*$", s) or unsupported_facts(s, sources):
        return DEFAULT_SUBJECT
    have = {w for src in sources for w in _norm_words(src)}
    if any(w not in have and w not in SUBJECT_FRAME for w in _norm_words(s)):
        return DEFAULT_SUBJECT
    return s


_SWAP = {"you": "us", "your": "our", "yours": "ours", "our": "your", "ours": "yours", "my": "your", "mine": "yours",
         "us": "you", "me": "you", "we": "you"}


_YOU_SUBJECT = re.compile(r"(?:'ll|'re|'ve|\s+(?:can|could|will|are|have|need|should|get|want|were))\b", re.IGNORECASE)


def _flip(text: str) -> str:
    """Their sentence as we write it back to them: our -> your, you -> us (we as a subject)."""
    def repl(m: re.Match) -> str:
        w = m.group(0)
        out = _SWAP[w.lower()]
        if w.lower() == "you" and _YOU_SUBJECT.match(text, m.end()):
            out = "we"
        return out[0].upper() + out[1:] if w[0].isupper() else out
    return re.sub(r"\b(?:" + "|".join(_SWAP) + r")\b", repl, text, flags=re.IGNORECASE)


def build_email(subject: str, commitments: list[tuple[str, str]]) -> str:
    """A fixed-template follow-up from grounded commitments (text, owner); "" without any."""
    if not commitments:
        return ""
    ours = [t for t, owner in commitments if owner == "You"]
    theirs = [_flip(t) for t, owner in commitments if owner != "You"]
    lines = [f"Subject: {subject}", "", "Hi,", "", "Thanks for your time on the call. To recap what we agreed:", ""]
    if ours:
        lines += ["From us:"] + [f"- {t.rstrip('.')}." for t in ours] + [""]
    if theirs:
        lines += ["From you:"] + [f"- {t.rstrip('.')}." for t in theirs] + [""]
    lines += ["Thanks"]
    return "\n".join(lines)
