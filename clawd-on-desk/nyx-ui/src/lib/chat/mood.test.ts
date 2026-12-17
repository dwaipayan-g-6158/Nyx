// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createMoodDriver } from "./mood";
import type { Mood } from "./types";

function setup(reject = false) {
  const sent: unknown[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  let t = 0;
  const port = {
    set: (m: Mood) => { sent.push(m); return reject ? Promise.reject(new Error("no mood domain")) : Promise.resolve(); },
    level: (l: number) => { sent.push(l); return Promise.resolve(); },
  };
  const driver = createMoodDriver(port, { setTimeoutFn: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeoutFn: () => {}, now: () => t });
  return { sent, timers, driver, tick: (ms: number) => { t += ms; } };
}

describe("createMoodDriver", () => {
  it("drops repeats", () => {
    const { sent, driver } = setup();
    driver.set("thinking"); driver.set("thinking"); driver.set("speaking");
    expect(sent).toEqual(["thinking", "speaking"]);
  });
  it("done(true) is success then idle after 1500 ms; done(false) error then idle after 3000 ms", () => {
    const { sent, timers, driver } = setup();
    driver.done(true);
    expect(timers.at(-1)?.ms).toBe(1500);
    timers.at(-1)!.fn();
    driver.done(false);
    expect(timers.at(-1)?.ms).toBe(3000);
    timers.at(-1)!.fn();
    expect(sent).toEqual(["success", "idle", "error", "idle"]);
  });
  it("a new mood cancels the pending idle", () => {
    const { sent, timers, driver } = setup();
    driver.done(true);
    driver.set("listening");
    timers[0].fn();
    expect(sent).toEqual(["success", "listening"]);
  });
  it("100 level(0.5) calls 10 ms apart send at most 20 times, clamped, NaN ignored", () => {
    const { sent, driver, tick } = setup();
    for (let i = 0; i < 100; i++) { driver.level(0.5); tick(10); }
    expect(sent.length).toBeLessThanOrEqual(20);
    expect(sent.length).toBeGreaterThan(0);
    tick(100); driver.level(7); tick(100); driver.level(-1); tick(100); driver.level(Number.NaN);
    expect(sent.slice(-2)).toEqual([1, 0]);
  });
  it("survives a rejecting port", async () => {
    const { driver } = setup(true);
    driver.set("thinking");
    driver.done(false);
    await new Promise((r) => setTimeout(r, 0));
  });
});
