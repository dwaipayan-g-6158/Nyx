"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { ESCAPE_EXEMPT, smokeSurfaceIds, consoleDetails, isUnexpectedConsoleError, waitFor } = require("./nyx-ui-smoke-helpers");
const { SURFACES } = require("../src/nyx-ui-surfaces");

test("smokeSurfaceIds lists every window of the host and skips external entries", () => {
  const surfaces = { hello: { width: 1 }, "classic-settings": { external: true }, chat: { width: 2 } };
  assert.deepEqual(smokeSurfaceIds(surfaces), ["hello", "chat"]);
  const real = smokeSurfaceIds(SURFACES);
  assert.ok(real.includes("hello"));
  assert.ok(!real.includes("classic-settings"));
});

test("smokeSurfaceIds throws for a required surface that is missing or external", () => {
  const surfaces = { hello: {}, "classic-settings": { external: true } };
  assert.deepEqual(smokeSurfaceIds(surfaces, ["hello"]), ["hello"]);
  assert.throws(() => smokeSurfaceIds(surfaces, ["chat"]), /required surface chat/);
  assert.throws(() => smokeSurfaceIds(surfaces, ["classic-settings"]), /required surface classic-settings/);
});

test("only onboarding keeps its window on Escape", () => {
  assert.deepEqual([...ESCAPE_EXEMPT], ["onboarding"]);
  assert.ok(Object.isFrozen(ESCAPE_EXEMPT));
});

test("consoleDetails reads the Electron 35+ event object", () => {
  const event = { level: "error", message: "boom", sourceId: "file:///x.js", lineNumber: 3 };
  assert.deepEqual(consoleDetails([event]), { level: "error", message: "boom", sourceId: "file:///x.js" });
});

test("consoleDetails reads the older positional form with a numeric level", () => {
  assert.deepEqual(consoleDetails([{}, 3, "bad", 7, "src.js"]), { level: "error", message: "bad", sourceId: "src.js" });
  assert.equal(consoleDetails([{}, 2, "w", 1, ""]).level, "warning");
  assert.equal(consoleDetails([{}, 1, "i", 1, ""]).level, "info");
  assert.equal(consoleDetails([{}, 0, "d", 1, ""]).level, "debug");
  assert.equal(consoleDetails([{}]).level, "info");
});

test("isUnexpectedConsoleError ignores everything below error", () => {
  assert.equal(isUnexpectedConsoleError({ level: "warning", message: "x", sourceId: "" }, "http://127.0.0.1:5"), false);
  assert.equal(isUnexpectedConsoleError({ level: "info", message: "x", sourceId: "" }, "http://127.0.0.1:5"), false);
});

test("isUnexpectedConsoleError tolerates calls into unregistered team domains", () => {
  const rejected = { level: "error", message: "Uncaught (in promise) Error: Error invoking remote method 'nyx-ui:invoke': Error: nyx-ui: unknown domain chat", sourceId: "" };
  assert.equal(isUnexpectedConsoleError(rejected, "http://127.0.0.1:5"), false);
  assert.equal(isUnexpectedConsoleError({ ...rejected, message: "nyx-ui: unknown method palette.hide" }, ""), false);
});

test("isUnexpectedConsoleError tolerates a 404 from the fake sidecar but not from anywhere else", () => {
  const fake = "http://127.0.0.1:5000";
  const failed = (sourceId) => ({ level: "error", message: "Failed to load resource: the server responded with a status of 404 (Not Found)", sourceId });
  assert.equal(isUnexpectedConsoleError(failed(fake + "/api/recall"), fake), false);
  assert.equal(isUnexpectedConsoleError(failed("file:///C:/app/ui-dist/assets/chat-abc.js"), fake), true);
  assert.equal(isUnexpectedConsoleError(failed(fake + "/x"), ""), true);
});

test("isUnexpectedConsoleError fails on a real page error", () => {
  assert.equal(isUnexpectedConsoleError({ level: "error", message: "Uncaught TypeError: x is not a function", sourceId: "file:///a.js" }, "http://127.0.0.1:5"), true);
  assert.equal(isUnexpectedConsoleError({ level: "error", message: "Refused to load the script because it violates the Content Security Policy", sourceId: "" }, ""), true);
});

function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; } };
}

test("waitFor resolves the first truthy value", async () => {
  const clock = fakeClock();
  let calls = 0;
  const value = await waitFor(() => (++calls === 3 ? { ok: true } : false), "ready", { timeoutMs: 1000, intervalMs: 100, ...clock });
  assert.deepEqual(value, { ok: true });
  assert.equal(calls, 3);
});

test("waitFor times out and says what it was waiting for and why it was not ready", async () => {
  await assert.rejects(
    waitFor(() => { throw new Error("surface chat did not mount"); }, "render", { timeoutMs: 500, intervalMs: 100, ...fakeClock() }),
    /render: timed out after 500 ms \(surface chat did not mount\)/,
  );
  await assert.rejects(waitFor(() => false, "close", { timeoutMs: 200, intervalMs: 50, ...fakeClock() }), /^Error: close: timed out after 200 ms$/);
});

test("waitFor keeps polling through errors and resolves once check succeeds", async () => {
  let calls = 0;
  const value = await waitFor(() => { if (++calls < 3) throw new Error("not yet"); return "up"; }, "x", { timeoutMs: 1000, ...fakeClock() });
  assert.equal(value, "up");
});
