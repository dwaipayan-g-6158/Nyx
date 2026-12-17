"""Spike evaluation runner: synthetic calls, Kokoro audio calls and the D7 verdict.

The brief pipeline runs in-process against a llama-server this script starts
itself (the bundled binary, the same flags as the gateway's Balanced profile:
--ctx-size 4096 --jinja --no-webui, threads auto) on a port that is checked
free. It does not start the gateway: the gateway's llama-server takes the
first free port from 18766 and its startup reaps leftovers by pid file.

  run_eval.py synth --set a --variant v1 [--configs all] [--llama-port 18850]
  run_eval.py audio --script <script.json> --variant v1 [--whisper-port 18861]
  run_eval.py report --variant v1

Per-call results land in .nyx-dev/spike/eval/<variant>/<label>.json and are
reused on a rerun (delete the file to measure again).
"""

from __future__ import annotations

import argparse
import array
import asyncio
import json
import os
import socket
import subprocess
import sys
import time
from dataclasses import asdict
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
SIDECAR = REPO / "minicpm-sidecar"
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(SIDECAR))

import httpx  # noqa: E402

from gateway import lowprio  # noqa: E402
from gateway.brief import build_brief, render_markdown  # noqa: E402
from gateway.brief_llm import LlmClient, probe_mode  # noqa: E402
from gateway.chat_gate import ChatGate  # noqa: E402
from gateway.transcribe_long import Segment, make_whisper_call, merge_tracks, transcribe_track, wer  # noqa: E402
from score import score_brief  # noqa: E402
from synth import Planted, generate_call  # noqa: E402
from thresholds import RECALL_MIN, verdict  # noqa: E402

BIN = SIDECAR / "bin" / "win-x64"
MODELS = REPO / ".nyx-dev" / "models"
OUT_ROOT = REPO / ".nyx-dev" / "spike" / "eval"
BELOW_NORMAL = 0x00004000
CTX = 4096

# 12 calls per phrasing set: 6 to 20 minutes, every third one with ASR noise
# and planted sentences split across two Whisper-style segments.
CONFIGS = [
    {"seed": s, "minutes": m, "noisy": s % 3 == 0}
    for s, m in zip(range(1, 13), (6, 8, 10, 12, 15, 20, 6, 8, 10, 12, 15, 20))
]


def port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def spawn(argv: list[str], log: Path, below: bool) -> subprocess.Popen:
    log.parent.mkdir(parents=True, exist_ok=True)
    flags = BELOW_NORMAL if below else 0
    return subprocess.Popen(argv, stdout=log.open("w"), stderr=subprocess.STDOUT, cwd=str(Path(argv[0]).parent),
                            creationflags=flags)


async def wait_ready(url: str, proc: subprocess.Popen, timeout: float = 180.0) -> None:
    t0 = time.monotonic()
    async with httpx.AsyncClient(timeout=5.0) as c:
        while time.monotonic() - t0 < timeout:
            if proc.poll() is not None:
                raise RuntimeError(f"{url} exited with {proc.returncode}")
            try:
                r = await c.get(url)
                if r.status_code == 200:
                    return
            except httpx.HTTPError:
                pass
            await asyncio.sleep(0.5)
    raise TimeoutError(url)


def start_llama(port: int, out: Path) -> subprocess.Popen:
    if not port_free(port):
        raise RuntimeError(f"port {port} is busy")
    model = next(MODELS.glob("MiniCPM5-1B*.gguf"))
    argv = [str(BIN / "llama-server.exe"), "--model", str(model), "--host", "127.0.0.1", "--port", str(port),
            "--ctx-size", str(CTX), "--jinja", "--no-webui"]
    return spawn(argv, out / f"llama-{port}.log", below=False)


def start_whisper(port: int, out: Path, threads: int = 4) -> subprocess.Popen:
    if not port_free(port):
        raise RuntimeError(f"port {port} is busy")
    argv = [str(BIN / "whisper" / "whisper-server.exe"), "--host", "127.0.0.1", "--port", str(port),
            "--model", str(MODELS / "whisper" / "ggml-base-q5_1.bin"), "--language", "en", "--threads", str(threads)]
    return spawn(argv, out / f"whisper-{port}.log", below=True)


def stop(proc: subprocess.Popen | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(10)


def result_dict(brief) -> dict:
    return {
        "items": [asdict(i) for i in brief.items],
        "metrics": brief.metrics,
        "summary": brief.summary,
        "email": brief.email,
        "dropped": brief.dropped,
        "failed_windows": brief.failed_windows,
        "timings": brief.timings,
        "markdown": render_markdown(brief),
    }


async def run_brief(segments: list[Segment], base: str, pid: int, **kw) -> dict:
    llm = LlmClient(base, mode=await probe_mode(base))
    t0 = time.monotonic()
    brief = await build_brief(segments, llm, ChatGate(), CTX,
                              set_low_priority=lambda low: lowprio.set_priority(pid, low), **kw)
    brief.timings["total_s"] = round(time.monotonic() - t0, 3)
    out = result_dict(brief)
    out["transcript"] = [asdict(s) for s in segments]
    return out


def label_for(phrasing: str, cfg: dict) -> str:
    return f"{phrasing}-s{cfg['seed']:02d}-{cfg['minutes']}m" + ("-noisy" if cfg.get("noisy") else "")


def score_entry(label: str, cfg: dict, phrasing: str, result: dict, segments, planted) -> dict:
    s = asdict(score_brief(result, planted, segments))
    return {"label": label, "phrasing": phrasing, **cfg, **s, "timings": result.get("timings", {})}


async def cmd_synth(a) -> int:
    out = OUT_ROOT / a.variant
    out.mkdir(parents=True, exist_ok=True)
    configs = CONFIGS if a.configs == "all" else [c for c in CONFIGS if str(c["seed"]) in a.configs.split(",")]
    if a.minutes30:
        configs = configs + [{"seed": 30, "minutes": 30, "noisy": False}]
    todo = [(c, out / f"{label_for(a.set, c)}.json") for c in configs]
    proc = None
    try:
        if any(not p.exists() for _, p in todo):
            proc = start_llama(a.llama_port, out)
            base = f"http://127.0.0.1:{a.llama_port}"
            await wait_ready(base + "/health", proc)
            props = httpx.get(base + "/props", timeout=10).json()
            (out / "props.json").write_text(json.dumps({k: props.get(k) for k in ("total_slots", "default_generation_settings", "build_info")}, indent=1, default=str))
        for cfg, path in todo:
            if path.exists():
                continue
            segs, planted = generate_call(cfg["seed"], minutes=cfg["minutes"], asr_noise=0.1 if cfg["noisy"] else 0.0,
                                          split_quotes=cfg["noisy"], phrasing=a.set)
            result = await run_brief(segs, base, proc.pid, classify=a.classify)
            entry = score_entry(label_for(a.set, cfg), cfg, a.set, result, segs, planted)
            path.write_text(json.dumps({"entry": entry, "result": result, "planted": [asdict(p) for p in planted]}, indent=1))
            print(json.dumps({k: entry[k] for k in ("label", "recall_commitments", "recall_objections", "precision_commitments",
                                                     "distractors_shown", "ungrounded_shown", "ungrounded_text")}
                             | {"total_s": entry["timings"].get("total_s")}), flush=True)
    finally:
        stop(proc)
    return summarize(a.variant)


def summarize(variant: str) -> int:
    out = OUT_ROOT / variant
    entries = [json.loads(p.read_text())["entry"] for p in sorted(out.glob("*.json")) if p.name not in ("props.json", "report.json")]
    report: dict = {"variant": variant, "sets": {}}
    for phrasing in sorted({e["phrasing"] for e in entries}):
        es = [e for e in entries if e["phrasing"] == phrasing and e["minutes"] != 30]
        if not es:
            continue
        planted_c = sum(8 if e["minutes"] >= 12 else 5 for e in es)
        found_c = sum(e["recall_commitments"] * (8 if e["minutes"] >= 12 else 5) for e in es)
        planted_o = sum(6 if e["minutes"] >= 12 else 4 for e in es)
        found_o = sum(e["recall_objections"] * (6 if e["minutes"] >= 12 else 4) for e in es)
        shown = sum(e["shown_commitments"] for e in es)
        report["sets"][phrasing] = {
            "calls": len(es),
            "recall_commitments_aggregate": round(found_c / planted_c, 3),
            "recall_commitments_min": min(e["recall_commitments"] for e in es),
            "calls_meeting_recall": sum(1 for e in es if e["recall_commitments"] >= RECALL_MIN),
            "recall_objections_aggregate": round(found_o / planted_o, 3),
            "precision_commitments_aggregate": round((shown - sum(e["false_commitments"] for e in es)) / shown, 3) if shown else None,
            "shown_commitments": shown,
            "false_commitments": sum(e["false_commitments"] for e in es),
            "distractors_shown": sum(e["distractors_shown"] for e in es),
            "shown_objections": sum(e.get("shown_objections", 0) for e in es),
            "false_objections": sum(e.get("false_objections", 0) for e in es),
            "ungrounded_shown": sum(e["ungrounded_shown"] for e in es),
            "ungrounded_text": sum(e["ungrounded_text"] for e in es),
            "due_correct": f"{sum(e['due_correct'] for e in es)}/{sum(e['due_planted'] for e in es)}",
            "extract_s_mean": round(sum(e["timings"].get("total_s", 0) for e in es) / len(es), 1),
        }
    long = [e for e in entries if e["minutes"] == 30]
    if long:
        report["thirty_minute"] = [{"label": e["label"], "total_s": e["timings"].get("total_s"),
                                    "recall_commitments": e["recall_commitments"]} for e in long]
    report["seeds"] = [{"seed": e["label"], "recall_commitments": e["recall_commitments"],
                        "ungrounded_shown": e["ungrounded_shown"], "ungrounded_text": e["ungrounded_text"],
                        "distractors_shown": e["distractors_shown"]} for e in entries]
    audio = out / "audio.json"
    if audio.exists():
        au = json.loads(audio.read_text())
        report["wer"] = au.get("wer")
        report["audio"] = {k: au.get(k) for k in ("label", "audio_minutes", "transcribe_s", "extract_s", "total_s",
                                                    "projected_30min_s", "score")}
        if au.get("projected_30min_s") is not None:
            report["latency"] = {"total_s": au["projected_30min_s"]}
    report["verdict"] = verdict(report)
    (out / "report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report["sets"], indent=1))
    print(json.dumps(report["verdict"]))
    return 0 if all(report["verdict"][k] for k in ("extraction",)) else 1


# -- audio: Kokoro-synthesised two-track call through the real whisper path ----

KOKORO_DIRS = sorted((REPO / ".nyx-dev" / "backups").glob("*/voices/kokoro"))


def _resample(samples, src: int, dst: int = 16000):
    import numpy as np

    n = int(len(samples) * dst / src)
    x = np.linspace(0, len(samples) - 1, n)
    return np.interp(x, np.arange(len(samples)), samples)


def synthesize_tracks(script: dict, out: Path) -> tuple[Path, Path, list[Segment]]:
    """Speak each script segment with Kokoro (You and Them voices) into two 16 kHz tracks.

    Returns the WAV paths and the reference segments re-timed to the audio.
    """
    import numpy as np
    import onnxruntime as ort
    from kokoro_onnx import Kokoro

    folder = KOKORO_DIRS[-1]
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 3
    session = ort.InferenceSession(str(folder / "kokoro-v1.0.int8.onnx"), opts, providers=["CPUExecutionProvider"])
    engine = Kokoro.from_session(session, str(folder / "voices-v1.0.bin"))
    voices = {"You": ("am_michael", "en-us"), "Them": ("bf_emma", "en-gb")}
    rate = 16000
    tracks = {"You": [], "Them": []}
    ref: list[Segment] = []
    t = 0
    prev_speaker = None
    for seg in script["segments"]:
        voice, lang = voices[seg["speaker"]]
        samples, src = engine.create(seg["text"][:600], voice=voice, speed=1.0, lang=lang)
        pcm = _resample(np.clip(samples, -1, 1), src, rate)
        gap = 0.25 if seg["speaker"] == prev_speaker else 0.6
        start = t + int(gap * rate)
        tracks[seg["speaker"]].append((start, pcm))
        ref.append(Segment(seg["speaker"], start * 1000 // rate, (start + len(pcm)) * 1000 // rate, seg["text"]))
        t = start + len(pcm)
        prev_speaker = seg["speaker"]
    paths = []
    for who in ("You", "Them"):
        full = np.zeros(t + rate, dtype=np.float32)
        for start, pcm in tracks[who]:
            full[start:start + len(pcm)] += pcm
        # A quiet noise floor so silence trimming sees a realistic track.
        full += np.random.default_rng(7).normal(0, 0.002, len(full)).astype(np.float32)
        ints = (np.clip(full, -1, 1) * 32767).astype("<i2")
        path = out / f"{who.lower()}.wav"
        import wave

        with wave.open(str(path), "wb") as w:
            w.setparams((1, 2, rate, 0, "NONE", ""))
            w.writeframes(ints.tobytes())
        paths.append(path)
    return paths[0], paths[1], ref


async def cmd_audio(a) -> int:
    from gateway.audio_trim import read_wav_pcm16

    out = OUT_ROOT / a.variant
    out.mkdir(parents=True, exist_ok=True)
    script = json.loads(Path(a.script).read_text(encoding="utf-8"))
    planted = [Planted(**p) for p in script["planted"]]
    wav_dir = out / "audio-tmp"
    wav_dir.mkdir(exist_ok=True)
    ref_path = wav_dir / "reference.json"
    whisper = llama = None
    done = False
    try:
        if ref_path.exists():
            you_wav, them_wav = wav_dir / "you.wav", wav_dir / "them.wav"
            meta = json.loads(ref_path.read_text())
            ref, synth_s = [Segment(**s) for s in meta["reference"]], meta["kokoro_s"]
        else:
            t0 = time.monotonic()
            you_wav, them_wav, ref = synthesize_tracks(script, wav_dir)
            synth_s = time.monotonic() - t0
            ref_path.write_text(json.dumps({"reference": [asdict(s) for s in ref], "kokoro_s": round(synth_s, 1)}))
        audio_ms = max(s.end_ms for s in ref)
        print(f"kokoro: {audio_ms / 60000:.1f} min of audio in {synth_s:.0f} s", flush=True)
        if a.synth_only:
            return 0

        whisper = start_whisper(a.whisper_port, out)
        await wait_ready(f"http://127.0.0.1:{a.whisper_port}/", whisper, timeout=60)
        ws = SimpleNamespace(alive=True, host="127.0.0.1", port=a.whisper_port)
        call = make_whisper_call(ws)
        t1 = time.monotonic()
        you_rate, you_pcm = read_wav_pcm16(you_wav.read_bytes())
        them_rate, them_pcm = read_wav_pcm16(them_wav.read_bytes())
        you = await transcribe_track(you_pcm, you_rate, "You", call, lambda p: None)
        them = await transcribe_track(them_pcm, them_rate, "Them", call, lambda p: None)
        segments = merge_tracks(you, them)
        transcribe_s = time.monotonic() - t1
        stop(whisper)
        whisper = None

        def track_text(segs, who):
            return " ".join(s.text for s in segs if s.speaker == who)

        w = {who.lower(): round(wer(track_text(ref, who), track_text(segments, who)), 4) for who in ("You", "Them")}
        print(f"whisper: {transcribe_s:.0f} s, WER {w}", flush=True)

        llama = start_llama(a.llama_port, out)
        base = f"http://127.0.0.1:{a.llama_port}"
        await wait_ready(base + "/health", llama)
        result = await run_brief(segments, base, llama.pid)
        extract_s = result["timings"]["total_s"]
        sc = asdict(score_brief(result, planted, segments))
        minutes = audio_ms / 60000
        report = {
            "label": f"audio-{script.get('phrasing')}-s{script.get('seed')}",
            "audio_minutes": round(minutes, 2),
            "kokoro_s": round(synth_s, 1),
            "transcribe_s": round(transcribe_s, 1),
            "extract_s": round(extract_s, 1),
            "total_s": round(transcribe_s + extract_s, 1),
            "projected_30min_s": round((transcribe_s + extract_s) * 30 / minutes, 1),
            "wer": w,
            "score": sc,
        }
        (out / "audio.json").write_text(json.dumps({**report, "result": result, "planted": script["planted"],
                                                    "reference": [asdict(s) for s in ref]}, indent=1))
        print(json.dumps(report, indent=1), flush=True)
        done = True
    finally:
        stop(whisper)
        stop(llama)
        if done and not a.keep_wavs:
            for p in list(wav_dir.glob("*.wav")) + [ref_path]:
                p.unlink(missing_ok=True)
            wav_dir.rmdir()
    return 0


async def cmd_rebrief(a) -> int:
    """Re-run the brief (current code) on a saved audio transcript; whisper numbers are kept."""
    path = OUT_ROOT / a.variant / "audio.json"
    data = json.loads(path.read_text())
    script = json.loads(Path(a.script).read_text(encoding="utf-8"))
    planted = [Planted(**p) for p in script["planted"]]
    segments = [Segment(**s) for s in data["result"]["transcript"]]
    llama = start_llama(a.llama_port, OUT_ROOT / a.variant)
    try:
        base = f"http://127.0.0.1:{a.llama_port}"
        await wait_ready(base + "/health", llama)
        result = await run_brief(segments, base, llama.pid)
    finally:
        stop(llama)
    data["result"] = result
    data["planted"] = script["planted"]
    data["score"] = asdict(score_brief(result, planted, segments))
    data["extract_s"] = round(result["timings"]["total_s"], 1)
    data["total_s"] = round(data["transcribe_s"] + data["extract_s"], 1)
    data["projected_30min_s"] = round(data["total_s"] * 30 / data["audio_minutes"], 1)
    path.write_text(json.dumps(data, indent=1))
    print(json.dumps({k: v for k, v in data.items() if k not in ("result", "reference", "planted")}, indent=1))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("synth")
    s.add_argument("--set", default="a", choices=("a", "b", "c", "d"))
    s.add_argument("--variant", required=True)
    s.add_argument("--configs", default="all")
    s.add_argument("--minutes30", action="store_true", help="also run one 30-minute call")
    s.add_argument("--rules-only", dest="classify", action="store_false", help="(default) no 1B yes/no check")
    s.add_argument("--classify", dest="classify", action="store_true", help="also ask the 1B model yes/no on candidates")
    s.set_defaults(classify=False)
    s.add_argument("--llama-port", type=int, default=18850)
    au = sub.add_parser("audio")
    au.add_argument("--script", required=True)
    au.add_argument("--variant", required=True)
    au.add_argument("--llama-port", type=int, default=18850)
    au.add_argument("--whisper-port", type=int, default=18861)
    au.add_argument("--keep-wavs", action="store_true")
    au.add_argument("--synth-only", action="store_true", help="only synthesise the WAVs (reused by the next run)")
    rb = sub.add_parser("rebrief")
    rb.add_argument("--script", required=True)
    rb.add_argument("--variant", required=True)
    rb.add_argument("--llama-port", type=int, default=18850)
    r = sub.add_parser("report")
    r.add_argument("--variant", required=True)
    a = ap.parse_args(argv)
    if a.cmd == "synth":
        return asyncio.run(cmd_synth(a))
    if a.cmd == "audio":
        return asyncio.run(cmd_audio(a))
    if a.cmd == "rebrief":
        return asyncio.run(cmd_rebrief(a))
    return summarize(a.variant)


if __name__ == "__main__":
    raise SystemExit(main())
