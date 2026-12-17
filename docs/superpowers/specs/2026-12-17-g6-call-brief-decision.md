# G6 decision: call briefs (plan C spike), 2026-12-17

Status: measured on synthetic and Kokoro-synthesised calls only. Owner review of the sample briefs and the capture runs are still open (see "Not validated").

## Decision

**GO on the three measurable D7 gates (recall, zero ungrounded items, latency) on synthetic data, with one caveat on recall.** On the strictest test set (D, written from definitions only) recall is 88.5 percent overall, but one call of 13, the 30-minute one, recovered only 4 of 8 commitments. Under the plan's per-call reading that call fails. This holds only after the extraction redesign below: the pipeline as it stood after Tasks 1-8 failed recall completely (0 percent).

Recommended 2.0 scope, whichever way the owner reads the recall caveat: the transcript, call metrics, grounded commitments (owner and due) and the template follow-up email. **Objections and signals should ship as "possible" items or wait.** Objection precision was 50 percent on set C and 78 percent on set D. These items are grounded quotes, so nothing invented is shown, but they are noise. This scope is the spec's fallback scope (transcript, metrics, grounded action items) plus the email, so the recommendation does not depend on the caveat.

The GO is conditional on the items under "Not validated": the 30-minute capture run, one real Teams/Zoho test call with real voices, and the owner reading the three briefs.

## Gates

Reconciliation 9 makes only recall, ungrounded items and latency the G6 gates. Capture and WER are reported for information.

| D7 threshold | Measured | Result |
|---|---|---|
| Recall of planted commitments at least 70 percent | Set D, written from definitions only and scored once with frozen rules: **88.5 percent** over 12 calls (69 of 78), worst call 75 percent, 12 of 12 calls passing; its 30-minute call got **50 percent** (4 of 8). Set C (independent writer, but its prompt named promise forms the rules know): 96.2 percent, worst call 80 percent. Set B (tuned on after one look): 96.2 percent. Dev set A: 100 percent. Whisper path on Kokoro audio: 8 of 8 on both calls. Before the redesign: **0 percent** on A and B. | **GO** on the overall reading; **one call of 13 on set D fails** the per-call reading |
| Zero ungrounded items shown | 0 quotes failing verify_quote and 0 unsupported model-written strings in 54 calls (52 synthetic across four sets, 2 Kokoro/whisper). This holds by construction: every quote is a transcript sentence and verify_quote is a hard gate. Item text, due, summary and email are built from those quotes by code. The model writes only the email subject, and code keeps it only when every word in it occurs in the commitment quotes (apart from a fixed frame such as "follow-up", "next steps") and it has no number, date or name they lack. That rejects claims like "Approved discount" over a quote saying "let me confirm the discount". Distractors (fake promises) shown as commitments: 0 of 48 on D and C, 1 of 48 on B. Commitment precision: D 98.6 percent (1 false of 70; D's filler contains ordinary future and modal talk), C 100 percent, B 98.7 percent. | **GO** |
| Whisper plus extraction within 10 minutes for a 30-minute call at low priority | Kokoro call b101: 25.2 min of two-track audio, whisper 78.7 s plus brief 1.3 s, **95 s projected to 30 min**. Call c102: 26.0 min, whisper 89.7 s plus brief 1.1 s, **105 s projected to 30 min**. The 30-minute figures are linear projections from 25-26 minutes of audio, not 30-minute measurements. Brief alone on a 30-minute transcript: 1.0 to 1.7 s (it was 59.7 s before). | **GO** (about 6x headroom) |
| WER at most 15 percent (information only) | You 3.7 / 4.0 percent, Them 6.5 / 5.1 percent on the two Kokoro calls (whisper base q5_1, English). TTS speech is far cleaner than a real call, so this number does not predict real WER. | not a gate; not validated on real speech |
| Capture: both tracks, no dropout over 30 minutes (information only) | Short loopback runs passed (capture NOTES.md). The 30-minute marker run and a real Teams call were not run (they need the owner). | not validated |
| Owner judges three briefs useful | Four briefs (three synthetic, one Kokoro/whisper) are under `docs/superpowers/specs/call-brief-samples/`. | owner to mark (below) |

Recall is gated per call in the plan's wording ("per seed"). Both readings are reported: overall and the worst call.

## How it was measured

- Harness: `spikes/call-brief/eval/`. `synth.py` makes deterministic calls from four phrasing sets. Set A was written by the spike agent and used for development. Sets B, C and D were each written by an independent subagent that never saw the extractor or set A. B and C came from a prompt that listed example promise forms ("leave it with me", "you'll have it", "expect X from us", "Priya on my side will") and told the writer to keep "will" plus an action out of filler. That prompt came from the extractor's author, so B and C are easier than real speech and their precision says little. D's prompt gives definitions only, no example phrasings, and asks for filler that contains ordinary non-committal future and modal talk. D was scored once, with the rules frozen. Each call is 6 to 20 minutes: 8 commitments from both sides, 6 objections and 4 distractors (negated, hypothetical, past, question, vague and small-talk promises); calls under 12 minutes have 5, 4 and 3. Every third call adds 10 percent ASR word noise to filler and splits each planted sentence across two Whisper-style segments. Each set has 12 calls plus one 30-minute call. Noise never touches planted sentences, so the ASR-robustness evidence for commitments is the two Kokoro/whisper calls (16 commitments).
- Scorer: `score.py`. A planted item counts as recovered when a shown item of the same kind quotes at least 60 percent of its words. `ungrounded_shown` re-runs verify_quote on every shown quote. `ungrounded_text` checks every model-authored string shown (item text, due, summary, email) for numbers, dates or capitalised names that its quotes lack. `distractors_shown` counts distractors shown as commitments.
- Runner: `run_eval.py` starts the bundled `llama-server` itself with the gateway's Balanced flags (MiniCPM5-1B Q8_0, ctx 4096, threads auto, CPU, 4 slots of 4096). It lowers its priority only while a model call runs, as the gateway does. It also starts the bundled `whisper-server` (base q5_1, `--language en`, 4 threads, below normal). Both use free ports 18850 and 18861. `run_eval.py audio` speaks a 30-minute script with the bundled Kokoro (am_michael for You, bf_emma for Them; the model files were read in place from a .nyx-dev backup), then runs `transcribe_track` and `merge_tracks` on the two 16 kHz tracks and briefs the merged transcript. The WAVs were deleted afterwards.
- Machine: the owner PC, 14 logical cores, CPU only. Other agents were working on the same PC during the runs, so the latencies are not idle-machine numbers.
- Raw results: `.nyx-dev/spike/eval/<variant>/` (gitignored), one JSON per call plus `report.json`. The final synthetic variant is `v5-final`; the audio results are in `audio-b101/` and `audio-c102/`. `v5-final/report.json` shows latency, transcription and capture as False only because the audio and capture measurements live in other folders. The runner's exit code reflects extraction only.

## Change log (each step re-measured)

| Step | Change | Set A (dev) | Set B | Set C (held-out) |
|---|---|---|---|---|
| Baseline (Tasks 1-8) | 1B extracts items from about 2,800-token windows; 1B summary and email | recall 0 percent (0/78), 0 commitments shown; 5 model strings with unsupported facts; 22 s per call, 59.7 s for 30 min | recall 0 percent; objections 3 percent; 15 unsupported model strings | not run |
| v1 | Recall moves to code (`gateway/brief_rules.py`): sentences with a first-person or own-side subject, a future or offer form and a work verb; negation, hedge, question and condition exclusions; objection keywords (Them track only); signal keywords. Text and due come from the quote. Code-built summary; template email | rules only: recall 100 percent, precision 90.7 percent (8 false of 86) | - | - |
| v1 + 1B check | The 1B model answers yes or no on batches of 8 candidates | recall 93.6 percent, precision 90.1 percent | - | - |
| v2 | "can" counts only with a time reference; in-call actions (share my screen, pull up, keep in mind) excluded; scorer fixes (list-item capitals, distractors counted only as commitments) | rules only: recall 100, precision 100; with 1B check: recall 88.5 (it dropped 9 true commitments and no false one) | first look, accidentally run with the 1B check on: recall 76.9, worst call 20, 8/12 calls passing; objections 45 | - |
| Decision | The 1B yes/no check is off by default (`classify=False`). It never removed a false item and always removed true ones | | | |
| v3 | From B's misses: "you'll have X" plus a time reference; a name opening the sentence ("Sanjay will check"); passive future plus a time reference; negations and hedges looked for only in the promise clause (Whisper run-ons); more pushback words | 100 | 96.2 (B is no longer held-out) | **96.2, worst 80, 12/12**; objections 73.3 at 50 percent precision. With the 1B check: 92.3 |
| v4 | After C was seen, text-only changes: pronoun flip in the email ("so we can test"), "this afternoon" as a due | 100 | 96.2 | 96.2 (unchanged; due accuracy 50/56) |
| v5 | Email subject: every word must come from the quotes (or a fixed frame); a subject ending in "," "&" or ":" is rejected; the scorer checks the subject the same way | 100 | 96.2 | 96.2 |
| v5, set D | Scored once, rules frozen | | | **D: 88.5, worst call 75, 12/12; 30-minute call 50**; precision 98.6; objections 63.3 recall at 78 percent precision |

Honesty notes:
- Set B stopped being held-out once v3 was tuned on its misses. Set C was written after that and scored once with v3. v4 changed only the email wording and due extraction, not recall or precision.
- Two pushback words added from B ("overwhelmed", "freeze") produced false objections on C. That is the overfitting risk of a keyword list, seen directly.
- The synthetic calls reuse pools of about 40 commitments per set, so a sentence the rules miss tends to recur. Set C's 3 misses were all one sentence ("Sarah from compliance will review ...", a name followed by a department). Set D's 9 misses were 6 sentences. Four are causative or resultative "have" ("I'll have Lisa send you ...", "We'll have the purchase order issued within ten business days"); the other two are a missing verb ("export") and "I'll get you a firm go-live date before Thanksgiving". Its 30-minute call drew four of them. Set D was not used for tuning, so these are open gaps.

## What the 1B model does now

- It writes only the email subject (at most 40 tokens, JSON schema), and code verifies it. In practice code rejected most of its subjects: in the v5 run, 46 of 52 calls fell back to "Follow-up and next steps". The six it kept are lists of nouns from the quotes ("Follow-up: Floor Plan and NDA for Warehouse Visit"). A code-only subject would lose nothing.
- The yes/no check is still available (`build_brief(..., classify=True)`, `run_eval.py synth --classify`) for later experiments.
- Chat impact: one short model call per brief, which waits 2 s for chat to go quiet and yields to it (ChatGate). The remaining load is whisper at below-normal priority for about 1.5 minutes per 30-minute call. Chat first-token latency during a job was not measured.

## Known weaknesses

- Objection precision is 50 percent on set C and 78 percent on set D, with recall 73 and 63 percent. False hits are filler with pushback words that is not pushback ("too high for us" about churn, "not sure off the top of my head", "apologies if I freeze", "our biggest headache is ..."). Misses are pushback without a keyword ("the ROI numbers feel optimistic", "our data can't leave Canada"). Signals are noisier still ("the current system crashes" filed as a competitor).
- Missed promise forms: causative "I'll have X do Y", a subject naming a person plus a department ("Sarah from compliance will"), "The plant manager will ...", and work verbs missing from the list ("open", "export"). A distractor got through on B: "We won't be signing anything this quarter, that much I can tell you".
- Due picks the longest time phrase ("before the board" over "tonight").
- On real Whisper output, a sentence can absorb the next one when a full stop is lost; one objection quote in sample 3 carries a run-on tail.
- English only, one "Them" track (no diarisation for several prospects).

## Not validated

- Real Teams or Zoho Meeting audio, real voices, accents, crosstalk, and real mic echo (all audio here is Kokoro TTS, with clean turns and no overlap).
- The 30-minute capture continuity run and speakers versus headphones (owner steps in capture NOTES.md).
- WER on real speech. Whisper small was not tried (program decision: base only).
- Chat responsiveness while a job runs.
- The gateway route end to end (`/api/brief` with the running gateway). Tests cover the routes with fakes; the runner calls the same `build_brief`, `transcribe_track` and `merge_tracks` in-process.

## Owner review of the sample briefs

| Brief | Source | Useful? (owner) | Why (one line) |
|---|---|---|---|
| [brief-1](call-brief-samples/brief-1.md) | set C, seed 5, 15 min, clean | | |
| [brief-2](call-brief-samples/brief-2.md) | set C, seed 12, 20 min, ASR noise and split sentences | | |
| [brief-3](call-brief-samples/brief-3.md) | set D (definitions only), seed 5, 15 min, clean | | |
| [brief-4](call-brief-samples/brief-4.md) | set C script, 26 min, Kokoro audio through whisper base | | |

## Open risks

- C5: employer recording policy (the consent modes and the first-use notice ship).
- C1: one "Them" track per call.
- A keyword-based extractor needs maintenance as phrasing drifts; a 1B model did not help with that here.

## Reproduce

```
cd minicpm-sidecar
uv run pytest -q ../spikes/call-brief/eval tests/test_brief_rules.py tests/test_brief.py
uv run python ../spikes/call-brief/eval/run_eval.py synth --set d --variant v5-final --minutes30
uv run python ../spikes/call-brief/eval/synth.py --script 102 --minutes 30 --phrasing c --out ../.nyx-dev/spike/script-c102
uv run python ../spikes/call-brief/eval/run_eval.py audio --script ../.nyx-dev/spike/script-c102/script.json --variant audio-c102
uv run python ../spikes/call-brief/eval/sample_briefs.py --out ../docs/superpowers/specs/call-brief-samples --call v5-final/c-s05-15m --call v5-final/c-s12-20m-noisy --call v5-final/d-s05-15m --call audio-c102/audio
```
