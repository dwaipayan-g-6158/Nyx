"""Write the sample briefs for the owner's review (plan C Task 11).

The briefs are produced by run_eval.py, which saves each call's result; this
module turns three saved results into readable markdown files:

  sample_briefs.py --out docs/superpowers/specs/call-brief-samples \
      --call v3-final-c/c-s05-15m --call v3-final-c/c-s06-20m-noisy --call audio-b101/audio
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
EVAL_ROOT = HERE.parents[2] / ".nyx-dev" / "spike" / "eval"


def sample_paths(out: Path, count: int = 3) -> list[Path]:
    return [Path(out) / f"brief-{n}.md" for n in range(1, count + 1)]


def _found(planted: dict, items: list[dict]) -> bool:
    words = planted["quote"].lower().replace(".", " ").replace(",", " ").split()
    for i in items:
        if i["kind"] != planted["kind"]:
            continue
        have = set(i["quote"].lower().replace(".", " ").replace(",", " ").split())
        if sum(w in have for w in words) / max(1, len(words)) >= 0.6:
            return True
    return False


def render_sample(n: int, ref: str, data: dict) -> str:
    result = data["result"]
    entry = data.get("entry") or {}
    planted = data.get("planted") or []
    score = entry or data.get("score") or {}
    lines = [f"# Sample brief {n}: {ref}", ""]
    if "audio_minutes" in data:
        lines += [f"Kokoro-synthesised two-track call ({data['audio_minutes']} min of audio), transcribed by the bundled "
                  f"whisper-server (base, English) and briefed by the pipeline. WER You {data['wer']['you']:.1%}, "
                  f"Them {data['wer']['them']:.1%}. Whisper {data['transcribe_s']} s, brief {data['extract_s']} s.", ""]
    else:
        noisy = " with ASR noise and split sentences" if entry.get("noisy") else ""
        lines += [f"Synthetic transcript, phrasing set {entry.get('phrasing', '?').upper()}, seed {entry.get('seed')}, "
                  f"{entry.get('minutes')} minutes{noisy}. Brief in {result['timings'].get('total_s')} s.", ""]
    lines += [f"Score: commitment recall {score.get('recall_commitments', 0):.0%}, objection recall "
              f"{score.get('recall_objections', 0):.0%}, commitments shown {score.get('shown_commitments')}, "
              f"false {score.get('false_commitments')}, distractors shown {score.get('distractors_shown')}, "
              f"ungrounded quotes {score.get('ungrounded_shown')}, unsupported model text {score.get('ungrounded_text')}.", ""]
    if planted:
        lines += ["Planted items (what a perfect brief contains):", "", "| Kind | Planted sentence | Found |", "|---|---|---|"]
        for p in planted:
            hit = "n/a (should not appear as a commitment)" if p["kind"] == "distractor" else ("yes" if _found(p, result["items"]) else "**missed**")
            lines.append(f"| {p['kind']} | {p['quote']} | {hit} |")
        lines.append("")
    lines += ["---", "", result["markdown"].replace("# Call brief", "## The brief as Nyx would show it", 1).replace("\n## ", "\n### ")]
    return "\n".join(lines).rstrip() + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--call", action="append", required=True, help="<variant>/<label> under .nyx-dev/spike/eval")
    a = ap.parse_args(argv)
    a.out.mkdir(parents=True, exist_ok=True)
    for n, (ref, path) in enumerate(zip(a.call, sample_paths(a.out, len(a.call))), start=1):
        data = json.loads((EVAL_ROOT / f"{ref}.json").read_text())
        path.write_text(render_sample(n, ref, data), encoding="utf-8")
        print(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
