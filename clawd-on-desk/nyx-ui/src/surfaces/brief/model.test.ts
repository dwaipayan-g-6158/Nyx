import { describe, expect, it } from "vitest";
import { filterTranscript, formatDuration, formatStarted, progressOf, splitHighlight, splitItems, stageLabel, stamp, talkShare } from "./model";

describe("stamp", () => {
  it("is mm:ss and keeps counting minutes past an hour", () => {
    expect(stamp(0)).toBe("00:00");
    expect(stamp(102_400)).toBe("01:42");
    expect(stamp(7_530_000)).toBe("125:30");
    expect(stamp(undefined)).toBe("00:00");
    expect(stamp(-5)).toBe("00:00");
  });
});

describe("formatDuration", () => {
  it("reads naturally and is empty when unknown", () => {
    expect(formatDuration(0)).toBe("");
    expect(formatDuration(undefined)).toBe("");
    expect(formatDuration(30_000)).toBe("30 s");
    expect(formatDuration(28 * 60_000)).toBe("28 min");
    expect(formatDuration(72 * 60_000)).toBe("1 h 12 min");
    expect(formatDuration(120 * 60_000)).toBe("2 h");
  });
});

describe("formatStarted", () => {
  const now = new Date(2026, 11, 17, 12, 0).getTime();
  it("says today and yesterday, then the date", () => {
    expect(formatStarted(new Date(2026, 11, 17, 9, 5).getTime(), now)).toMatch(/^Today, /);
    expect(formatStarted(new Date(2026, 11, 16, 23, 59).getTime(), now)).toMatch(/^Yesterday, /);
    expect(formatStarted(new Date(2026, 11, 3, 9, 5).getTime(), now)).toMatch(/^Dec 3, /);
    expect(formatStarted(new Date(2025, 11, 3, 9, 5).getTime(), now)).toMatch(/2025/);
    expect(formatStarted("soon", now)).toBe("");
  });
});

describe("splitItems", () => {
  it("sorts by kind, keeps positions and drops what it does not know", () => {
    const out = splitItems([
      { kind: "commitment", text: "a", quote: "q1" },
      { kind: "objection", text: "Price", quote: "q2" },
      { kind: "budget", text: "", quote: "q3" },
      { kind: "decision_maker", text: "", quote: "q4" },
      { kind: "weather", text: "", quote: "q5" },
      { kind: "commitment", text: "no quote" },
      null,
    ]);
    expect(out.commitments.map((c) => c.index)).toEqual([0]);
    expect(out.objections.map((c) => c.index)).toEqual([1]);
    expect(out.signals.map((c) => c.index)).toEqual([2, 3]);
    expect(splitItems(undefined).commitments).toEqual([]);
  });
});

describe("talkShare", () => {
  it("adds up to 100 and uses the ratio when no talk time was kept", () => {
    expect(talkShare({ talk_ms: { You: 301_000, Them: 436_000 } })).toMatchObject({ you: 41, them: 59 });
    expect(talkShare({ talk_ratio_you: 0.38 })).toMatchObject({ you: 38, them: 62 });
    expect(talkShare({ talk_ms: { You: 0, Them: 0 } })).toBeNull();
    expect(talkShare(undefined)).toBeNull();
  });
});

describe("progressOf and stageLabel", () => {
  it("takes the live push over the stored value and clamps", () => {
    expect(progressOf(0.25, undefined)).toEqual({ status: undefined, fraction: 0.25 });
    expect(progressOf({ status: "writing", progress: 0.5 }, undefined)).toEqual({ status: "writing", fraction: 0.5 });
    expect(progressOf(0.1, { status: "extracting", progress: 7 })).toEqual({ status: "extracting", fraction: 1 });
    expect(progressOf(undefined, undefined).fraction).toBeNull();
    expect(stageLabel("transcribing")).toBe("Transcribing the audio");
    expect(stageLabel("whatever")).toBe("Making the brief");
    expect(stageLabel("waiting_for_engine")).toBe("Waiting for Nyx's engine to start");
  });
});

describe("transcript search", () => {
  const lines = [
    { speaker: "You", start_ms: 0, text: "The Pricing sheet is ready." },
    { speaker: "Them", start_ms: 1000, text: "Good." },
  ];
  it("matches without regard to case", () => {
    expect(filterTranscript(lines, "pricing")).toHaveLength(1);
    expect(filterTranscript(lines, "  ")).toHaveLength(2);
    expect(filterTranscript(lines, "zzz")).toHaveLength(0);
  });
  it("cuts the text at every match and keeps the original case", () => {
    expect(splitHighlight("Pricing and more pricing.", "PRICING")).toEqual([
      { text: "Pricing", hit: true },
      { text: " and more ", hit: false },
      { text: "pricing", hit: true },
      { text: ".", hit: false },
    ]);
    expect(splitHighlight("a.b", ".")).toEqual([{ text: "a", hit: false }, { text: ".", hit: true }, { text: "b", hit: false }]);
    expect(splitHighlight("none", "")).toEqual([{ text: "none", hit: false }]);
  });
});
