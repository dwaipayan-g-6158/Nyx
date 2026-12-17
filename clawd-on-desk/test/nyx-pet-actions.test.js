"use strict";

const test = require("node:test");
const assert = require("node:assert");

const {
  parsePetAction,
  createPetActionRouter,
  voiceStateMood,
  createGateWatcher,
  MAX_DROP_PATHS,
} = require("../src/nyx-pet-actions");

const HIT = { sent: [], send(ch) { this.sent.push(ch); }, isDestroyed: () => false };

function harness(overrides = {}) {
  const calls = [];
  const hit = { sent: [], send(ch) { this.sent.push(ch); }, isDestroyed: () => false };
  const deps = {
    isHitSender: (s) => s === hit,
    isMacPlatform: false,
    isMiniBlocked: () => false,
    openChat: () => calls.push(["openChat"]),
    startVoice: () => calls.push(["startVoice"]),
    openRadial: (anchor) => calls.push(["openRadial", anchor]),
    classifyDrop: async (paths) => { calls.push(["classifyDrop", paths]); return overrides.classified || null; },
    openTerminalAt: async (dir) => { calls.push(["openTerminalAt", dir]); return overrides.terminal || { ok: true, terminal: "wt" }; },
    openDropcard: (files) => { calls.push(["openDropcard", files]); return overrides.dropcard !== false; },
    log: () => {},
    ...overrides.deps,
  };
  return { router: createPetActionRouter(deps), calls, hit };
}

test("parsePetAction accepts the four actions and rejects bad payloads", () => {
  assert.deepStrictEqual(parsePetAction({ action: "openChat" }), { action: "openChat" });
  assert.deepStrictEqual(parsePetAction({ action: "startVoice" }), { action: "startVoice" });
  assert.deepStrictEqual(parsePetAction({ action: "openRadial", anchor: { x: 1, y: 2, extra: 3 } }), { action: "openRadial", anchor: { x: 1, y: 2 } });
  assert.deepStrictEqual(parsePetAction({ action: "openRadial" }), { action: "openRadial", anchor: null });
  assert.deepStrictEqual(parsePetAction({ action: "dropFiles", paths: ["C:\\a.pdf"] }), { action: "dropFiles", paths: ["C:\\a.pdf"] });
  for (const bad of [
    null, "openChat", [], { action: "nope" }, { action: "openRadial", anchor: { x: "1", y: 2 } },
    { action: "openRadial", anchor: { x: NaN, y: 2 } }, { action: "dropFiles" }, { action: "dropFiles", paths: [] },
    { action: "dropFiles", paths: ["ok", 3] }, { action: "dropFiles", paths: [""] },
    { action: "dropFiles", paths: new Array(MAX_DROP_PATHS + 1).fill("x") },
  ]) {
    assert.strictEqual(parsePetAction(bad), null, JSON.stringify(bad));
  }
});

test("actions from any sender but the hit window are rejected", async () => {
  const { router, calls } = harness();
  assert.strictEqual(await router.handle({ sender: HIT }, { action: "openChat" }), "rejected");
  assert.strictEqual(await router.handle({}, { action: "openChat" }), "rejected");
  assert.deepStrictEqual(calls, []);
});

test("openChat, startVoice and openRadial route to their deps", async () => {
  const { router, calls, hit } = harness();
  await router.handle({ sender: hit }, { action: "openChat" });
  await router.handle({ sender: hit }, { action: "startVoice" });
  await router.handle({ sender: hit }, { action: "openRadial", anchor: { x: 5, y: 6 } });
  assert.strictEqual(await router.handle({ sender: hit }, { action: "openRadial", anchor: "x" }), "rejected");
  assert.deepStrictEqual(calls, [["openChat"], ["startVoice"], ["openRadial", { x: 5, y: 6 }]]);
});

test("a folder drop opens a terminal and acknowledges only on success", async () => {
  const ok = harness({ classified: { kind: "terminal", dir: "C:\\proj" } });
  assert.strictEqual(await ok.router.handle({ sender: ok.hit }, { action: "dropFiles", paths: ["C:\\proj"] }), "accepted");
  assert.deepStrictEqual(ok.calls.slice(1), [["openTerminalAt", "C:\\proj"]]);
  assert.deepStrictEqual(ok.hit.sent, ["pet-drop-accepted"]);

  const fail = harness({ classified: { kind: "terminal", dir: "C:\\proj" }, terminal: { ok: false, message: "x" } });
  assert.strictEqual(await fail.router.handle({ sender: fail.hit }, { action: "dropFiles", paths: ["C:\\proj"] }), "done");
  assert.deepStrictEqual(fail.hit.sent, []);
});

test("a file drop goes to the dropcard and acknowledges", async () => {
  const files = [{ path: "C:\\docs\\a.pdf", name: "a.pdf", kind: "document" }];
  const { router, calls, hit } = harness({ classified: { kind: "dropcard", files } });
  assert.strictEqual(await router.handle({ sender: hit }, { action: "dropFiles", paths: ["C:\\docs\\a.pdf"] }), "accepted");
  assert.deepStrictEqual(calls.slice(1), [["openDropcard", files]]);
  assert.deepStrictEqual(hit.sent, ["pet-drop-accepted"]);
});

test("without a dropcard a file drop falls back to a terminal in its folder", async () => {
  const files = [{ path: "C:\\docs\\a.pdf", name: "a.pdf", kind: "document" }];
  const { router, calls, hit } = harness({ classified: { kind: "dropcard", files }, dropcard: false });
  assert.strictEqual(await router.handle({ sender: hit }, { action: "dropFiles", paths: ["C:\\docs\\a.pdf"] }), "accepted");
  assert.deepStrictEqual(calls.slice(1), [["openDropcard", files], ["openTerminalAt", "C:\\docs"]]);
});

test("drops are ignored on macOS, in mini mode and when nothing classifies", async () => {
  const mac = harness({ deps: { isMacPlatform: true } });
  assert.strictEqual(await mac.router.handle({ sender: mac.hit }, { action: "dropFiles", paths: ["a"] }), "ignored");
  const mini = harness({ deps: { isMiniBlocked: () => true } });
  assert.strictEqual(await mini.router.handle({ sender: mini.hit }, { action: "dropFiles", paths: ["a"] }), "ignored");
  const none = harness();
  assert.strictEqual(await none.router.handle({ sender: none.hit }, { action: "dropFiles", paths: ["a"] }), "ignored");
  assert.deepStrictEqual([...mac.calls, ...mini.calls], []);
  assert.deepStrictEqual(none.hit.sent, []);
});

test("a throwing dep is logged, not thrown", async () => {
  const { router, hit } = harness({ deps: { openChat: () => { throw new Error("boom"); } } });
  assert.strictEqual(await router.handle({ sender: hit }, { action: "openChat" }), "done");
});

test("voiceStateMood maps mood names and drops the rest", () => {
  assert.strictEqual(voiceStateMood("listening"), "listening");
  assert.strictEqual(voiceStateMood("speaking"), "speaking");
  assert.strictEqual(voiceStateMood("idle"), "idle");
  assert.strictEqual(voiceStateMood("transcribing"), null);
  assert.strictEqual(voiceStateMood(undefined), null);
});

test("the gate watcher coalesces checks and fires only on a key change", () => {
  const queue = [];
  let key = "a";
  let changes = 0;
  const w = createGateWatcher({ readKey: () => key, onChange: () => { changes++; }, defer: (fn) => queue.push(fn) });
  w.check(); w.check();
  assert.strictEqual(queue.length, 1);
  queue.shift()();
  assert.strictEqual(changes, 1);
  w.check(); queue.shift()();
  assert.strictEqual(changes, 1);
  key = "b";
  w.check(); queue.shift()();
  assert.strictEqual(changes, 2);
});
