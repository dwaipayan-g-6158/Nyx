"""D7 thresholds for the G6 decision (spec section 13, D7)."""

from __future__ import annotations

RECALL_MIN = 0.70
UNGROUNDED_MAX = 0
WER_MAX = 0.15
LATENCY_MAX_S = 600


def verdict(report: dict) -> dict[str, bool]:
    """Pass or fail per gate; a missing measurement fails its gate."""
    cap = report.get("capture") or {}
    capture = cap.get("gaps") == 0 and cap.get("teams_call_ok") is True
    wer = report.get("wer") or {}
    transcription = bool(wer) and all(isinstance(wer.get(k), (int, float)) and wer[k] <= WER_MAX for k in ("you", "them"))
    seeds = report.get("seeds") or []
    extraction = bool(seeds) and all(
        s.get("recall_commitments", 0) >= RECALL_MIN
        and s.get("ungrounded_shown", 1) + s.get("ungrounded_text", 0) <= UNGROUNDED_MAX
        for s in seeds
    )
    lat = (report.get("latency") or {}).get("total_s")
    latency = isinstance(lat, (int, float)) and lat <= LATENCY_MAX_S
    return {"capture": capture, "transcription": transcription, "extraction": extraction, "latency": latency}
