// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildSystem, DEFAULT_CTX_WINDOW_TOKENS, estimateTokens, fitTurns, MAX_HISTORY_TURNS, trimHistoryForContext } from "./context";
import { notesPrompt } from "./notes";
import type { Msg } from "./types";

describe("estimateTokens", () => {
  it("returns 0 for empty / non-string input", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens(null)).toBe(0);
    expect(estimateTokens(undefined)).toBe(0);
  });
  it("counts CJK code points at ~1 token each plus per-message overhead", () => {
    expect(estimateTokens("你好世界")).toBe(8);
  });
  it("counts latin text at ~4 chars/token plus overhead", () => {
    expect(estimateTokens("abcdefgh")).toBe(6);
  });
});

describe("trimHistoryForContext", () => {
  const big = (ch: string) => ch.repeat(4000);
  it("returns [] for empty input", () => {
    expect(trimHistoryForContext([])).toEqual([]);
    expect(trimHistoryForContext(null)).toEqual([]);
  });
  it("returns a copy, not the original array", () => {
    const msgs: Msg[] = [{ role: "user", content: "hi" }];
    const out = trimHistoryForContext(msgs);
    expect(out).not.toBe(msgs);
    expect(out).toEqual(msgs);
  });
  it("keeps short histories intact", () => {
    const msgs: Msg[] = [{ role: "user", content: "hello" }, { role: "assistant", content: "hi there" }, { role: "user", content: "how are you" }];
    expect(trimHistoryForContext(msgs)).toEqual(msgs);
  });
  it("drops oldest turns when the token budget is exceeded", () => {
    const msgs: Msg[] = [
      { role: "user", content: big("x") }, { role: "assistant", content: big("x") },
      { role: "user", content: big("x") }, { role: "assistant", content: big("x") },
      { role: "user", content: "latest" },
    ];
    const out = trimHistoryForContext(msgs, { maxNewTokens: 768 });
    expect(out.length).toBeLessThan(msgs.length);
    expect(out.at(-1)?.content).toBe("latest");
  });
  it("always keeps at least the most recent turn even if it alone exceeds budget", () => {
    const huge = "y".repeat(40000);
    const out = trimHistoryForContext([{ role: "user", content: "old" }, { role: "user", content: huge }], { maxNewTokens: 768 });
    expect(out).toHaveLength(1);
    expect(out[0].content).toBe(huge);
  });
  it("does not leave a leading assistant turn after trimming", () => {
    const msgs: Msg[] = [
      { role: "user", content: big("z") }, { role: "assistant", content: big("z") },
      { role: "user", content: big("z") }, { role: "assistant", content: big("z") },
      { role: "user", content: "latest" },
    ];
    expect(trimHistoryForContext(msgs, { maxNewTokens: 768, ctxWindowTokens: 2600 })[0].role).not.toBe("assistant");
  });
  it("applies the hard sliding-window turn cap", () => {
    const msgs: Msg[] = Array.from({ length: MAX_HISTORY_TURNS + 10 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: "t" + i }));
    const out = trimHistoryForContext(msgs, { ctxWindowTokens: DEFAULT_CTX_WINDOW_TOKENS });
    expect(out.length).toBeLessThanOrEqual(MAX_HISTORY_TURNS);
    expect(out.at(-1)?.content).toBe("t" + (msgs.length - 1));
  });
  it("respects a custom maxTurns option", () => {
    const msgs: Msg[] = Array.from({ length: 20 }, (_, i) => ({ role: "user", content: "m" + i }));
    const out = trimHistoryForContext(msgs, { maxTurns: 5 });
    expect(out).toHaveLength(5);
    expect(out[0].content).toBe("m15");
  });
});

describe("fitTurns and buildSystem", () => {
  const turns = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: "w".repeat(600) }) as Msg);
  it("fits: Architect-length instructions, 12 notes and 40 turns inside 4096", () => {
    const system = buildSystem({ instructions: "I".repeat(900), notes: notesPrompt(Array(12).fill("n".repeat(200))) });
    const kept = fitTurns(turns, system, 768);
    expect(estimateTokens(system) + kept.reduce((n, m) => n + estimateTokens(m.content), 0) + 768 + 320).toBeLessThanOrEqual(4096);
    expect(kept.at(-1)).toBe(turns.at(-1));
  });
  it("keeps more turns with an 8192 window", () => {
    const system = buildSystem({ instructions: "I".repeat(900), notes: "" });
    expect(fitTurns(turns, system, 768, 8192).length).toBeGreaterThan(fitTurns(turns, system, 768).length);
  });
  it("joins only the parts that are present", () => {
    expect(buildSystem({ instructions: "", notes: "" })).toBe("");
    expect(buildSystem({ instructions: "Be brief.", notes: "N" })).toBe("Be brief.\n\nN");
  });
});
