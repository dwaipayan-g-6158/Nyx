"use strict";

// The pure and stubbed parts of test/nyx-voice-smoke.cjs and its fake host preload. The
// smoke itself needs Electron and a built ui-dist; `nyx-dev smoke` runs that.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { bundleProblem, createSidecarStub, REPLY, DONE } = require("./nyx-voice-smoke.cjs");
const { installNyxStub } = require("./nyx-chat-smoke-preload.cjs");

test("the smoke refuses to start without a built bundle and says how to build it", () => {
  const dist = path.resolve("nowhere", "ui-dist");
  const message = bundleProblem(dist, () => false);
  assert.match(message, /^NYX-VOICE: /);
  assert.ok(message.includes(path.join(dist, "host.html")));
  assert.match(message, /run npm run build:ui$/);
  const seen = [];
  assert.equal(bundleProblem(dist, (file) => { seen.push(file); return true; }), null);
  assert.deepEqual(seen, [path.join(dist, "host.html")]);
});

test("the finish line is the one the plan names", () => {
  assert.equal(DONE, "NYX-VOICE: 10 simulated turns, speech ordering, no echo overlap, late transcript cancelled");
});

async function withStub(options, fn) {
  const stub = createSidecarStub(options);
  const url = await stub.listen();
  try {
    return await fn(stub, url);
  } finally {
    await stub.close();
  }
}

test("the stub sidecar answers every endpoint with CORS headers and a preflight", async () => {
  await withStub({}, async (stub, url) => {
    const pre = await fetch(url + "/api/chat", { method: "OPTIONS" });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), "*");
    assert.match(pre.headers.get("access-control-allow-headers"), /content-type/i);
    assert.match(pre.headers.get("access-control-allow-methods"), /POST/);
    const health = await fetch(url + "/api/health");
    assert.equal(health.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await health.json(), { alive: true, persona: "default" });
    assert.deepEqual(await (await fetch(url + "/api/stt/status")).json(), { status: "ready" });
    assert.equal((await fetch(url + "/api/recall", { method: "POST", body: "{}" })).status, 503);
    assert.equal((await fetch(url + "/api/unknown")).status, 404);
  });
});

test("/api/chat streams the three deltas as server-sent events and counts the request", async () => {
  await withStub({}, async (stub, url) => {
    const res = await fetch(url + "/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: [] }) });
    assert.match(res.headers.get("content-type"), /text\/event-stream/);
    const body = await res.text();
    const events = body.split("\n\n").filter(Boolean).map((block) => JSON.parse(block.replace(/^data: /, "")));
    assert.deepEqual(events.map((e) => e.event), ["delta", "delta", "delta"]);
    assert.deepEqual(events.map((e) => e.content), REPLY);
    assert.equal(stub.state.chats, 1);
  });
});

test("/api/transcribe answers Good morning, and holds the answer until released", async () => {
  await withStub({}, async (stub, url) => {
    const post = () => fetch(url + "/api/transcribe", { method: "POST", headers: { "Content-Type": "audio/wav" }, body: new Uint8Array(8) });
    assert.deepEqual(await (await post()).json(), { text: "Good morning" });
    stub.holdTranscripts();
    let settled = false;
    const pending = post().then((r) => r.json()).then((body) => { settled = true; return body; });
    for (let i = 0; i < 100 && stub.state.held < 1; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(stub.state.held, 1);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(settled, false);
    stub.releaseTranscripts();
    assert.deepEqual(await pending, { text: "Good morning" });
    assert.equal(stub.state.transcribes, 2);
    assert.deepEqual(await (await post()).json(), { text: "Good morning" });
    assert.equal(stub.state.held, 1);
  });
});

function fakePage() {
  const fake = { nyx: null, sim: null };
  const saved = { window: globalThis.window, document: globalThis.document };
  globalThis.window = fake;
  globalThis.document = { querySelector: () => null };
  return {
    fake,
    restore() {
      if (saved.window === undefined) delete globalThis.window; else globalThis.window = saved.window;
      if (saved.document === undefined) delete globalThis.document; else globalThis.document = saved.document;
    },
  };
}

test("the fake preload exposes window.nyx like the real one and rejects what no one registered", async () => {
  const page = fakePage();
  try {
    installNyxStub({ sidecarUrl: "http://127.0.0.1:1234" });
    const { nyx } = page.fake;
    assert.equal(nyx.surface, "chat");
    assert.equal(typeof nyx.on("chat", "pause", () => {}), "function");
    const info = await nyx.invoke("app", "getInfo");
    assert.equal(info.sidecarUrl, "http://127.0.0.1:1234");
    assert.equal(info.surface, "chat");
    assert.deepEqual(await nyx.invoke("chat", "takeIntent"), { mode: "conversation" });
    assert.equal(await nyx.invoke("chat", "takeIntent"), null);
    await assert.rejects(nyx.invoke("nobody", "home"), /No handler for nobody\.home/);
    await assert.rejects(nyx.invoke("chat", "neural", {}), /No handler/);
  } finally {
    page.restore();
  }
});

test("the fake store assigns ids on add like the real one and keeps what is set", async () => {
  const page = fakePage();
  try {
    installNyxStub({ sidecarUrl: "http://x" });
    const { nyx } = page.fake;
    const after = await nyx.invoke("store", "patch", [{ op: "add", collection: "conversations", value: { title: "T", pinned: false, messages: [{ role: "user", content: "hi", at: 1 }] } }]);
    assert.equal(after.conversations.length, 1);
    const id = after.conversations[0].id;
    assert.ok(id);
    const set = await nyx.invoke("store", "patch", [{ op: "set", collection: "conversations", id, value: { title: "U" } }, { op: "setSetting", key: "incognito", value: true }]);
    assert.equal(set.conversations[0].title, "U");
    assert.equal(set.conversations[0].messages.length, 1);
    assert.equal(set.settings.incognito, true);
    const gone = await nyx.invoke("store", "patch", [{ op: "remove", collection: "conversations", id }]);
    assert.equal(gone.conversations.length, 0);
    // read() hands out copies.
    (await nyx.invoke("store", "read")).conversations.push({});
    assert.equal((await nyx.invoke("store", "read")).conversations.length, 0);
  } finally {
    page.restore();
  }
});

test("chat.speak records the text and flags an echo when the mic is open; the recorder counts releases once", async () => {
  const page = fakePage();
  try {
    installNyxStub({ sidecarUrl: "http://x" });
    const { nyx, sim, __NYX_CHAT_TEST__: seam } = page.fake;
    await nyx.invoke("chat", "speak", { text: "One two." });
    assert.deepEqual(sim.heard, ["One two."]);
    assert.equal(sim.overlap, false);
    assert.equal(sim.speaking, false);

    const hooks = { onSilence: () => { hooks.fired = true; } };
    const rec = seam.makeRecorder(hooks);
    await rec.start();
    assert.equal(sim.listening, true);
    assert.equal(sim.started, 1);
    sim.finish();
    assert.equal(hooks.fired, true);
    await nyx.invoke("chat", "speak", { text: "while listening" });
    assert.equal(sim.overlap, true);
    const heard = await rec.stop();
    assert.ok(heard.wav instanceof ArrayBuffer);
    rec.cancel();
    rec.cancel();
    assert.equal(sim.released, 1);
    assert.equal(sim.listening, false);
  } finally {
    page.restore();
  }
});

test("a page showing the recording indicator while Nyx speaks is flagged", async () => {
  const page = fakePage();
  try {
    installNyxStub({ sidecarUrl: "http://x" });
    globalThis.document.querySelector = (selector) => (selector === '[data-recording="true"]' ? {} : null);
    await page.fake.nyx.invoke("chat", "speak", { text: "x" });
    assert.equal(page.fake.sim.recordingWhileSpeaking, true);
  } finally {
    page.restore();
  }
});

test("mood pushes are recorded so the smoke can check the pet heard them", async () => {
  const page = fakePage();
  try {
    installNyxStub({ sidecarUrl: "http://x" });
    await page.fake.nyx.invoke("mood", "set", { mood: "listening" });
    await page.fake.nyx.invoke("mood", "level", { level: 0.4 });
    assert.deepEqual(page.fake.sim.moods, ["listening"]);
  } finally {
    page.restore();
  }
});
