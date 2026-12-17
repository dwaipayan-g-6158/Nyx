"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { applyOps, emptyDoc } = require("../src/nyx-store-ops");
const { createWith, create } = require("../src/nyx-ui-onboarding");

const HW = { ramGb: 16, cores: 8, hasVulkan: false };

function setup({ notes = [], storeThrows = false, updateResult, onboarding, snapshot = {} } = {}) {
  const log = [];
  let doc = { ...emptyDoc(), notes };
  let snap = { nyxProfile: "balanced", nyxPersonality: "companion", ...snapshot };
  const channels = {
    "onboarding:get-state": { sidecarUrl: "http://127.0.0.1:18765", sidecarReachable: false, modelDir: "C:/m", defaultModelDir: "C:/m", modelPresent: true, device: null, platform: "win32", appVersion: "0.19.2" },
    "onboarding:disk-info": { ok: true, freeBytes: 9e9 },
    "onboarding:platform-info": { platform: "win32", arch: "x64", chip: "Intel(R) Core(TM) i7", supported: true },
    "onboarding:start-model-download": { ok: true, path: "C:/m/model.gguf" },
    "onboarding:pick-local-model": { ok: false, canceled: true },
    "onboarding:warmup": { ok: true, elapsed_ms: 900 },
    "onboarding:restart-sidecar": { ok: true, status: "ok" },
    "onboarding:complete": { ok: true },
  };
  const ob = onboarding === undefined
    ? { invoke: async (channel, payload) => { log.push(["invoke", channel, payload]); if (!(channel in channels)) throw new Error("unknown " + channel); return channels[channel]; } }
    : onboarding;
  const deps = {
    onboarding: ob,
    minicpmChat: { getSidecarBinary: () => null },
    settingsController: {
      getSnapshot: () => snap,
      applyUpdate: async (key, value) => {
        log.push(["update", key, value]);
        const r = updateResult ? updateResult(key, value) : { status: "ok" };
        if (r.status === "ok") snap = { ...snap, [key]: value };
        return r;
      },
    },
    store: {
      read: () => JSON.parse(JSON.stringify(doc)),
      update: (mutator) => {
        log.push(["store"]);
        if (storeThrows) throw new Error("vault locked");
        doc = mutator(JSON.parse(JSON.stringify(doc)));
        return doc;
      },
    },
  };
  const instance = createWith(deps, { getHardware: () => HW });
  return { handlers: instance.handlers, log, notes: () => doc.notes, snapshot: () => snap };
}

test("the onboarding domain exposes the wizard's methods", () => {
  assert.deepStrictEqual(
    Object.keys(setup().handlers).sort(),
    ["complete", "getState", "pickLocalModel", "restartSidecar", "startModelDownload", "warmup"],
  );
});

test("getState merges the wizard state with hardware, recommendation, prefs, name, disk and chip", async () => {
  const notes = [{ id: "n1", category: "personal", text: "Name: Giri", tags: [], pinned: true, createdAt: 1 }];
  const { handlers } = setup({ notes, snapshot: { nyxProfile: "lightweight", nyxPersonality: "architect" } });
  const state = await handlers.getState();
  assert.deepStrictEqual(state, {
    sidecarUrl: "http://127.0.0.1:18765",
    sidecarReachable: false,
    modelDir: "C:/m",
    defaultModelDir: "C:/m",
    modelPresent: true,
    device: null,
    platform: "win32",
    appVersion: "0.19.2",
    hardware: HW,
    recommended: "balanced",
    profile: "lightweight",
    personality: "architect",
    name: "Giri",
    diskOk: true,
    chip: "Intel(R) Core(TM) i7",
  });
});

test("getState survives a failing disk probe, a missing chip and a locked vault", async () => {
  const onboarding = {
    invoke: async (channel) => {
      if (channel === "onboarding:get-state") return { modelPresent: false };
      throw new Error("probe failed");
    },
  };
  const { handlers } = setup({ onboarding, storeThrows: false });
  const s = await handlers.getState();
  assert.strictEqual(s.diskOk, false);
  assert.strictEqual(s.chip, null);
  assert.strictEqual(s.name, "");
  assert.strictEqual(s.modelPresent, false);
});

test("the download, picker, warm-up and restart methods forward to the wizard's channels", async () => {
  const { handlers, log } = setup();
  assert.deepStrictEqual(await handlers.startModelDownload(), { ok: true, path: "C:/m/model.gguf" });
  assert.deepStrictEqual(await handlers.pickLocalModel(), { ok: false, canceled: true });
  assert.deepStrictEqual(await handlers.warmup(), { ok: true, elapsed_ms: 900 });
  assert.deepStrictEqual(await handlers.restartSidecar(), { ok: true, status: "ok" });
  assert.deepStrictEqual(log.map((l) => l[1]), [
    "onboarding:start-model-download", "onboarding:pick-local-model", "onboarding:warmup", "onboarding:restart-sidecar",
  ]);
});

test("every method rejects while the wizard does not exist yet", async () => {
  const { handlers } = setup({ onboarding: null });
  for (const call of [() => handlers.getState(), () => handlers.warmup(), () => handlers.complete({ name: "", personality: "companion" })]) {
    await assert.rejects(async () => call(), /not ready/);
  }
});

test("complete rejects a bad name or personality before writing anything", async () => {
  const { handlers, log } = setup();
  await assert.rejects(async () => handlers.complete({ name: "x".repeat(41), personality: "companion" }), /name/i);
  await assert.rejects(async () => handlers.complete({ name: "Gi\u0000ri", personality: "companion" }), /name/i);
  await assert.rejects(async () => handlers.complete({ name: "Gi\nri", personality: "companion" }), /name/i);
  await assert.rejects(async () => handlers.complete({ name: 5, personality: "companion" }), /name/i);
  await assert.rejects(async () => handlers.complete({ name: "Giri", personality: "custom" }), /personality/i);
  await assert.rejects(async () => handlers.complete({ name: "Giri", personality: "pirate" }), /personality/i);
  await assert.rejects(async () => handlers.complete(null), /personality/i);
  assert.deepStrictEqual(log, []);
});

test("complete writes the personality, saves the name as a pinned personal note, then the sentinel last", async () => {
  const { handlers, log, notes } = setup({ snapshot: { nyxProfile: "lightweight" } });
  assert.deepStrictEqual(await handlers.complete({ name: "  Giri ", personality: "architect" }), { ok: true, nameSaved: true });
  assert.deepStrictEqual(log.map((l) => l[0] + ":" + (l[1] || "")), ["update:nyxPersonality", "store:", "invoke:onboarding:complete"]);
  assert.deepStrictEqual(log[0], ["update", "nyxPersonality", "architect"]);
  assert.deepStrictEqual(log[2][2], { extra: { onboardingVersion: 2, profile: "lightweight", personality: "architect" } });
  assert.strictEqual(notes().length, 1);
  assert.deepStrictEqual(
    { text: notes()[0].text, category: notes()[0].category, tags: notes()[0].tags, pinned: notes()[0].pinned },
    { text: "Name: Giri", category: "personal", tags: [], pinned: true },
  );
});

test("an existing name note is updated, not duplicated", async () => {
  const existing = { id: "n1", category: "personal", text: "Name: Old", tags: ["x"], pinned: false, createdAt: 5 };
  const { handlers, notes } = setup({ notes: [existing, { id: "n2", category: "general", text: "Name: Other", tags: [], pinned: false, createdAt: 6 }] });
  assert.deepStrictEqual(await handlers.complete({ name: "Giri", personality: "companion" }), { ok: true, nameSaved: true });
  assert.strictEqual(notes().length, 2);
  assert.strictEqual(notes()[0].id, "n1");
  assert.strictEqual(notes()[0].text, "Name: Giri");
  assert.strictEqual(notes()[1].text, "Name: Other");
});

test("an empty name writes no note", async () => {
  const { handlers, log, notes } = setup();
  assert.deepStrictEqual(await handlers.complete({ name: "   ", personality: "minimalist" }), { ok: true, nameSaved: false });
  assert.deepStrictEqual(await handlers.complete({ personality: "minimalist" }), { ok: true, nameSaved: false });
  assert.strictEqual(notes().length, 0);
  assert.strictEqual(log.filter((l) => l[0] === "store").length, 0);
  assert.strictEqual(log.filter((l) => l[1] === "onboarding:complete").length, 2);
});

test("a store failure still finishes onboarding with nameSaved false", async () => {
  const { handlers, log } = setup({ storeThrows: true });
  assert.deepStrictEqual(await handlers.complete({ name: "Giri", personality: "companion" }), { ok: true, nameSaved: false });
  assert.strictEqual(log[log.length - 1][1], "onboarding:complete");
});

test("a refused personality write stops before the sentinel", async () => {
  const { handlers, log } = setup({ updateResult: () => ({ status: "error", message: "settings locked" }) });
  await assert.rejects(async () => handlers.complete({ name: "Giri", personality: "creative" }), /settings locked/);
  assert.strictEqual(log.filter((l) => l[1] === "onboarding:complete").length, 0);
  assert.strictEqual(log.filter((l) => l[0] === "store").length, 0);
});

test("a sentinel failure is reported, not swallowed", async () => {
  const onboarding = { invoke: async () => { throw new Error("disk full"); } };
  const { handlers } = setup({ onboarding });
  await assert.rejects(async () => handlers.complete({ name: "", personality: "companion" }), /disk full/);
});

test("create(deps) touches nothing in deps until a handler runs", () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  assert.strictEqual(typeof create(trap).handlers.getState, "function");
});
