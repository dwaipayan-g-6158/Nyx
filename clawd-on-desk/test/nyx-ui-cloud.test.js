"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHmac } = require("node:crypto");

const { create, proxyFromElectron } = require("../src/nyx-ui-cloud");
const { registerAll } = require("../src/nyx-ui-domains");
const { createSettingsController } = require("../src/settings-controller");
const { createCloudKey, isValidKey, KEY_FILE, KEY_PREFIX } = require("../src/nyx-cloud-key");
const { createVault } = require("../src/nyx-vault");

const KEY = "sk-ant-api03-TESTKEY-abcdefghijklmnop-wxyz";
const NEW_KEY = "sk-ant-api03-REPLACED-abcdefghijklmnop-9876";
const TOKEN = "0123456789abcdef0123456789abcdef";
const BASE = "http://127.0.0.1:18790";
const SENDER = { id: "settings-webcontents" };

const CURATED = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2" },
];

// What the gateway answers on /api/cloud/proof: HMAC-SHA256 keyed by its token over the nonce.
const proofOf = (nonce, token = TOKEN) => createHmac("sha256", token).update("nyx-gateway-proof-v1:" + nonce).digest("hex");
// A proof a listener could have recorded earlier: valid, but for another nonce.
const EARLIER_NONCE = "ab".repeat(16);
const PROOF_ANSWERS = {
  wrong: () => ({ status: 200, json: { proof: "0".repeat(64) } }),
  none: () => ({ status: 200, json: {} }),
  echo: (nonce) => ({ status: 200, json: { proof: nonce } }),
  replay: () => ({ status: 200, json: { proof: proofOf(EARLIER_NONCE) } }),
  otherToken: (nonce) => ({ status: 200, json: { proof: proofOf(nonce, "f".repeat(32)) } }),
};

const header = (headers, name) => {
  const found = Object.keys(headers || {}).find(k => k.toLowerCase() === name.toLowerCase());
  return found ? headers[found] : undefined;
};

// routes: "METHOD /path" -> value or (body, opts) => value; a value that is an Error is thrown.
// GET /api/cloud/proof is answered with the right proof unless over.proof says otherwise ("wrong", "none",
// "echo", "replay", "otherToken", an Error, or (nonce) => answer); over.allOk answers { ok: true } on every route.
// over.surface is the surface id the fake host reports for the caller (default "settings").
// Proof requests are recorded in `proofs`, not in `calls`; `order` lists both, in the order they were made.
function setup(over = {}) {
  const calls = [];
  const proofs = [];
  const order = [];
  const logs = [];
  const writes = [];
  const store = { key: over.key ?? null, setThrows: over.setThrows || null, clearThrows: over.clearThrows || null };
  const prefs = { nyxCloudEnabled: false, nyxCloudModel: "claude-sonnet-5-5", ...(over.prefs || {}) };
  const routes = {
    "POST /api/cloud/test": { status: 200, json: { ok: true, models: [{ id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5" }] } },
    "POST /api/cloud/config": { status: 200, json: { ok: true } },
    "GET /api/cloud/status": { status: 200, json: { enabled: true, configured: true, model: "claude-sonnet-5-5", state: "ready", reason: null, retry_in_s: 0 } },
    ...(over.routes || {}),
  };
  const deps = {
    settingsController: {
      getSnapshot: () => ({ ...prefs }),
      applyUpdate: (key, value) => {
        writes.push([key, value]);
        if (over.rejectWrites) return Promise.resolve({ status: "error", message: "refused" });
        prefs[key] = value;
        return { status: "ok" };
      },
    },
    cloudKey: {
      get: () => store.key,
      set: (k) => { if (store.setThrows) throw store.setThrows; store.key = k.trim(); },
      clear: () => { if (store.clearThrows) throw store.clearThrows; store.key = null; },
      hint: () => (store.key ? store.key.slice(-4) : null),
    },
    fetchJson: async (method, url, body, opts = {}) => {
      assert.ok(url.startsWith(BASE), url);
      const [route, query = ""] = url.slice(BASE.length).split("?");
      if (route === "/api/cloud/proof") {
        const nonce = new URLSearchParams(query).get("nonce");
        proofs.push({ method, url, nonce, body, headers: opts.headers, timeoutMs: opts.timeoutMs });
        order.push("proof");
        if (over.allOk) return { status: 200, json: { ok: true } };
        if (over.proof === undefined) return { status: 200, json: { proof: proofOf(nonce) } };
        const made = typeof over.proof === "string" ? PROOF_ANSWERS[over.proof](nonce) : typeof over.proof === "function" ? over.proof(nonce) : over.proof;
        if (made instanceof Error) throw made;
        return made;
      }
      calls.push({ method, route, body, headers: opts.headers, timeoutMs: opts.timeoutMs });
      order.push(method + " " + route);
      if (over.allOk) return { status: 200, json: { ok: true } };
      let answer = routes[method + " " + route];
      if (typeof answer === "function") answer = await answer(body, opts);
      if (answer instanceof Error) throw answer;
      if (!answer) return { status: 404, json: null };
      return answer;
    },
    resolveProxy: async (url) => {
      calls.push({ resolveProxy: url });
      return over.proxy === undefined ? "DIRECT" : over.proxy;
    },
    // pid: what getSidecarPid answers (4242 unless a test says otherwise); null while this host did not spawn the gateway.
    minicpmChat: { getSidecarUrl: () => BASE, getGatewayToken: () => TOKEN, getSidecarPid: () => sidecar.pid },
    // surface: what the host says the sender is ("settings" unless a test says otherwise; null for a window the host does not own).
    host: { getSurfaceForSender: () => (over.surface === undefined ? "settings" : over.surface) },
    log: (...args) => logs.push(args.map(String).join(" ")),
  };
  const sidecar = { pid: over.pid === undefined ? 4242 : over.pid };
  const mod = create(deps);
  const call = (method, payload) => mod.handlers[method](payload, { sender: SENDER });
  const config = () => calls.filter(c => c.route === "/api/cloud/config");
  return { mod, call, deps, calls, proofs, order, logs, writes, store, prefs, config, sidecar };
}

// -- shape --------------------------------------------------------------------

test("create touches nothing in deps and exposes the cloud handlers and the main.js API", () => {
  const trap = new Proxy({}, { get() { throw new Error("create read deps"); }, has() { throw new Error("create read deps"); } });
  const mod = create(trap);
  for (const name of ["getState", "connect", "disconnect", "setModel", "setEnabled", "refresh"]) {
    assert.equal(typeof mod.handlers[name], "function", name);
  }
  for (const name of ["push", "start", "dispose"]) assert.equal(typeof mod[name], "function", name);
});

test("the convention registry loads the cloud domain from its file", () => {
  const domains = {};
  const registry = { registerDomain: (name, handlers) => { domains[name] = handlers; } };
  const result = registerAll(registry, { host: {}, settingsController: {}, store: {}, app: {}, log: () => {} }, {
    names: ["cloud"], log: (m) => { throw new Error(m); },
  });
  assert.equal(typeof domains.cloud.connect, "function");
  assert.equal(typeof result.modules.cloud.push, "function");
});

// -- proxyFromElectron ----------------------------------------------------------

test("proxyFromElectron maps what Electron resolved to a proxy URL the gateway accepts", () => {
  const table = [
    ["DIRECT", null],
    ["PROXY a:8080; DIRECT", "http://a:8080"],
    ["PROXY a:8080", "http://a:8080"],
    ["HTTPS a:443", "https://a:443"],
    ["HTTPS a.example.com:443; PROXY b:1", "https://a.example.com:443"],
    ["SOCKS5 a:1080", null],
    ["SOCKS a:1080; DIRECT", null],
    ["", null],
    ["   ", null],
    [undefined, null],
    [null, null],
    [42, null],
    ["PROXY", null],
    ["PROXY a", null],
    ["PROXY a:8080/path", null],
    ["PROXY user:pw@a:8080", null],
  ];
  for (const [input, expected] of table) assert.equal(proxyFromElectron(input), expected, String(input));
});

// -- connect --------------------------------------------------------------------

test("connect with a failing key test stores nothing, writes no pref and pushes nothing", async () => {
  const t = setup({ routes: { "POST /api/cloud/test": { status: 200, json: { ok: false, code: "auth", message: "Anthropic rejected the API key." } } } });
  const result = await t.call("connect", { apiKey: KEY });
  assert.deepEqual(result, { ok: false, code: "auth", message: "Anthropic rejected the API key." });
  assert.equal(t.store.key, null);
  assert.deepEqual(t.writes, []);
  assert.equal(t.config().length, 0);
});

test("connect with a passing test stores the key, enables Claude and pushes the config with the token", async () => {
  const t = setup();
  const result = await t.call("connect", { apiKey: "  " + KEY + "\n" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.models.map(m => m.id), ["claude-sonnet-5-5"]);
  assert.equal(t.store.key, KEY);
  assert.deepEqual(t.writes, [["nyxCloudEnabled", true]]);

  const test = t.calls.find(c => c.route === "/api/cloud/test");
  assert.equal(test.method, "POST");
  assert.deepEqual(test.body, { api_key: KEY, proxy: null });
  assert.equal(header(test.headers, "x-nyx-token"), TOKEN);

  assert.equal(t.config().length, 1);
  const [push] = t.config();
  assert.deepEqual(push.body, { enabled: true, api_key: KEY, model: "claude-sonnet-5-5", proxy: null });
  assert.equal(header(push.headers, "X-Nyx-Token"), TOKEN);
  // The key is tested before it is stored, and stored before the config goes out.
  assert.ok(t.calls.indexOf(test) < t.calls.indexOf(push));
});

test("connect and push use the proxy Electron resolves for api.anthropic.com", async () => {
  const t = setup({ proxy: "PROXY proxy.corp:8080; DIRECT" });
  assert.equal((await t.call("connect", { apiKey: KEY })).ok, true);
  assert.ok(t.calls.some(c => c.resolveProxy === "https://api.anthropic.com"));
  assert.equal(t.calls.find(c => c.route === "/api/cloud/test").body.proxy, "http://proxy.corp:8080");
  assert.equal(t.config()[0].body.proxy, "http://proxy.corp:8080");
});

test("a proxy lookup that fails means no proxy, never an empty string", async () => {
  const t = setup();
  t.deps.resolveProxy = async () => { throw new Error("no session"); };
  assert.equal(await t.mod.push(), true);
  assert.equal(t.config()[0].body.proxy, null);
});

test("connect replacing a stored key leaves the enabled preference alone", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: false } });
  assert.equal((await t.call("connect", { apiKey: NEW_KEY })).ok, true);
  assert.equal(t.store.key, NEW_KEY);
  assert.deepEqual(t.writes, []);
  assert.equal(t.config()[0].body.api_key, NEW_KEY);
  assert.equal(t.config()[0].body.enabled, false);
});

test("connect answers a fixed storage message when the vault is unavailable, and writes nothing", async () => {
  const t = setup({ setThrows: new Error("Secure storage unavailable") });
  assert.deepEqual(await t.call("connect", { apiKey: KEY }), {
    ok: false,
    code: "storage",
    message: "Secure storage is not available on this PC, so the key cannot be saved.",
  });
  assert.equal(t.store.key, null);
  assert.deepEqual(t.writes, []);
  assert.equal(t.config().length, 0);
});

test("connect reports a key that could not be saved for another reason without echoing the error", async () => {
  const t = setup({ setThrows: new Error("EPERM " + KEY) });
  const result = await t.call("connect", { apiKey: KEY });
  assert.equal(result.ok, false);
  assert.equal(result.code, "storage");
  assert.equal(JSON.stringify(result).includes("sk-ant-"), false);
  assert.deepEqual(t.writes, []);
});

test("connect answers with fixed text when the gateway is down, refuses the token or rejects the body", async () => {
  const cases = [
    { "POST /api/cloud/test": new Error("connect ECONNREFUSED 127.0.0.1:18790") },
    { "POST /api/cloud/test": { status: 403, json: { error: "token required" } } },
    { "POST /api/cloud/test": { status: 422, json: { detail: [{ type: "value_error", loc: ["api_key"], msg: "x" }] } } },
    { "POST /api/cloud/test": { status: 500, json: null } },
    { "POST /api/cloud/test": { status: 200, json: null } },
  ];
  for (const routes of cases) {
    const t = setup({ routes });
    const result = await t.call("connect", { apiKey: KEY });
    assert.equal(result.ok, false);
    assert.equal(result.code, "gateway");
    assert.equal(typeof result.message, "string");
    assert.ok(result.message.length > 0);
    assert.equal(JSON.stringify(result).includes("sk-ant-"), false);
    assert.equal(t.store.key, null);
    assert.deepEqual(t.writes, []);
  }
});

test("connect passes only the gateway's code and message through", async () => {
  const t = setup({ routes: { "POST /api/cloud/test": { status: 200, json: { ok: false, code: "network", message: "Could not reach Anthropic.", extra: KEY } } } });
  assert.deepEqual(await t.call("connect", { apiKey: KEY }), { ok: false, code: "network", message: "Could not reach Anthropic." });
});

test("connect with a blank or missing key asks for one without calling the gateway", async () => {
  for (const payload of [{ apiKey: "   " }, { apiKey: "" }, {}, undefined, { apiKey: 5 }]) {
    const t = setup();
    const result = await t.call("connect", payload);
    assert.equal(result.ok, false);
    assert.equal(result.code, "invalid"); // not "auth": the UI may show "Claude rejected the key" for that
    assert.equal(t.calls.length, 0);
  }
});

// Each row is wrong for one reason only; the length is in range unless the row is about length.
const MISPASTED = {
  "a password": "hunter2",
  "19 characters": "sk-ant-" + "a".repeat(12),
  "301 characters": "sk-ant-" + "a".repeat(294),
  "a space inside": "sk-ant-api03-AAAAAAAAAA BBBBBBBBBB",
  "a newline inside": "sk-ant-api03-AAAAAAAAAA\nBBBBBBBBBB",
  "a tab inside": "sk-ant-api03-AAAAAAAAAA\tBBBBBBBBBB",
  "a non-ASCII letter": "sk-ant-api03-\u00e9AAAAAAAAAABBBBBBBBBB",
  "an upper-case prefix": "SK-ANT-api03-AAAAAAAAAABBBBBBBBBB",
  "another token": "ghp_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};

test("connect refuses a mis-pasted secret before any request, and stores and writes nothing", async () => {
  for (const [name, value] of Object.entries(MISPASTED)) {
    const t = setup();
    const result = await t.call("connect", { apiKey: "  " + value + "\n" });
    assert.deepEqual(result, { ok: false, code: "invalid", message: "That does not look like an Anthropic API key. It starts with sk-ant-." }, name);
    assert.deepEqual(t.order, [], name + ": no proof request, no test, no config push");
    assert.equal(t.calls.length, 0, name);
    assert.equal(t.store.key, null, name);
    assert.deepEqual(t.writes, [], name);
    const text = JSON.stringify(result) + t.logs.join("\n");
    for (const part of value.split(/\s+/)) assert.equal(text.includes(part), false, name + ": the answer must not echo the value");
  }
});

test("connect accepts a 300-character key", async () => {
  const t = setup();
  const longest = "sk-ant-api03-FAKE-" + "b".repeat(282);
  assert.equal(longest.length, 300);
  assert.equal((await t.call("connect", { apiKey: longest })).ok, true);
  assert.equal(t.store.key, longest);
});

// -- getState and models --------------------------------------------------------

test("getState never carries the key, only its last four characters", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  const state = await t.call("getState");
  assert.equal(JSON.stringify(state).includes("sk-ant-"), false);
  assert.equal(JSON.stringify(state).includes(KEY), false);
  assert.equal(state.keyHint, "wxyz");
  assert.equal(state.configured, true);
  assert.equal(state.enabled, true);
  assert.equal(state.model, "claude-sonnet-5-5");
  assert.deepEqual(state.gateway, { state: "ready", reason: null, retryInS: 0 });
  assert.deepEqual(Object.keys(state).sort(), ["configured", "enabled", "gateway", "keyHint", "model", "models"]);
});

test("getState without a stored key is not configured", async () => {
  const t = setup();
  const state = await t.call("getState");
  assert.equal(state.configured, false);
  assert.equal(state.keyHint, null);
  assert.equal(state.enabled, false);
});

test("getState reports the gateway's cooldown with retryInS, and null when it is down or refuses", async () => {
  const cooldown = { status: 200, json: { enabled: true, configured: true, model: "m", state: "cooldown", reason: "network", retry_in_s: 17 } };
  assert.deepEqual((await setup({ routes: { "GET /api/cloud/status": cooldown } }).call("getState")).gateway, { state: "cooldown", reason: "network", retryInS: 17 });
  for (const answer of [new Error("ECONNREFUSED"), { status: 403, json: { error: "token required" } }, { status: 500, json: null }, { status: 200, json: "nope" }]) {
    assert.equal((await setup({ routes: { "GET /api/cloud/status": answer } }).call("getState")).gateway, null);
  }
});

test("models are the four curated ids until a key test lists others", async () => {
  const t = setup();
  assert.deepEqual((await t.call("getState")).models, CURATED);
});

test("models fall back to the curated ids when the tested list is empty", async () => {
  const t = setup({ routes: { "POST /api/cloud/test": { status: 200, json: { ok: true, models: [] } } } });
  const result = await t.call("connect", { apiKey: KEY });
  assert.deepEqual(result.models, CURATED);
  assert.deepEqual((await t.call("getState")).models, CURATED);
});

test("models are the tested list with display names, and the saved model is added at the top when missing", async () => {
  const t = setup({
    prefs: { nyxCloudModel: "claude-sonnet-5-5" },
    routes: {
      "POST /api/cloud/test": {
        status: 200,
        json: { ok: true, models: [
          { id: "claude-opus-5-5", display_name: "Claude Opus 5.5" },
          { id: "claude-future-9", display_name: "" },
          { id: "claude-Bad Id", display_name: "Bad" },
        ] },
      },
    },
  });
  const result = await t.call("connect", { apiKey: KEY });
  const expected = [
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
    { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
    { id: "claude-future-9", label: "claude-future-9" },
  ];
  assert.deepEqual(result.models, expected);
  assert.deepEqual((await t.call("getState")).models, expected);
});

test("a saved model that the tested list has is not added twice, and an unknown one keeps its id as the label", async () => {
  const t = setup({
    prefs: { nyxCloudModel: "claude-experiment-1" },
    routes: { "POST /api/cloud/test": { status: 200, json: { ok: true, models: [{ id: "claude-opus-5-5", display_name: "Claude Opus 5.5" }] } } },
  });
  await t.call("connect", { apiKey: KEY });
  assert.deepEqual((await t.call("getState")).models, [
    { id: "claude-experiment-1", label: "claude-experiment-1" },
    { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  ]);
  assert.deepEqual((await setup({ prefs: { nyxCloudModel: "claude-opus-5-5" } }).call("getState")).models, CURATED);
});

// -- disconnect, setModel, setEnabled -------------------------------------------

test("disconnect clears the key, switches Claude off and pushes enabled false with no key", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  assert.deepEqual(await t.call("disconnect"), { ok: true });
  assert.equal(t.store.key, null);
  assert.deepEqual(t.writes, [["nyxCloudEnabled", false]]);
  assert.deepEqual(t.config().map(c => c.body), [{ enabled: false, api_key: null, model: "claude-sonnet-5-5", proxy: null }]);
  assert.equal(header(t.config()[0].headers, "x-nyx-token"), TOKEN);
});

test("disconnect forgets the tested model list", async () => {
  const t = setup({ routes: { "POST /api/cloud/test": { status: 200, json: { ok: true, models: [{ id: "claude-opus-5-5", display_name: "Claude Opus 5.5" }] } } } });
  await t.call("connect", { apiKey: KEY });
  await t.call("disconnect");
  assert.deepEqual((await t.call("getState")).models, CURATED);
});

test("disconnect leaves the preference alone and reports storage when the key cannot be removed", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, clearThrows: Object.assign(new Error("EBUSY: resource busy"), { code: "EBUSY" }) });
  const result = await t.call("disconnect");
  assert.equal(result.ok, false);
  assert.equal(result.code, "storage");
  assert.equal(typeof result.message, "string");
  assert.deepEqual(t.writes, []);
  assert.equal(t.prefs.nyxCloudEnabled, true);
  assert.equal(t.config().length, 0);
  assert.equal(t.store.key, KEY);
});

test("setEnabled(true) without a stored key is nokey and writes nothing", async () => {
  const t = setup();
  const result = await t.call("setEnabled", { enabled: true });
  assert.equal(result.ok, false);
  assert.equal(result.code, "nokey");
  assert.deepEqual(t.writes, []);
  assert.equal(t.config().length, 0);
});

test("setEnabled writes the preference through the controller and pushes", async () => {
  const t = setup({ key: KEY });
  assert.deepEqual(await t.call("setEnabled", { enabled: true }), { ok: true });
  assert.deepEqual(t.writes, [["nyxCloudEnabled", true]]);
  assert.equal(t.config()[0].body.enabled, true);
  assert.equal(t.config()[0].body.api_key, KEY);
  assert.deepEqual(await t.call("setEnabled", { enabled: false }), { ok: true });
  assert.equal(t.config()[1].body.enabled, false);
});

test("setEnabled can switch Claude off without a stored key, and rejects a non-boolean", async () => {
  const t = setup({ prefs: { nyxCloudEnabled: true } });
  assert.deepEqual(await t.call("setEnabled", { enabled: false }), { ok: true });
  assert.deepEqual(t.writes, [["nyxCloudEnabled", false]]);
  for (const payload of [{ enabled: "yes" }, {}, undefined]) {
    const bad = await setup({ key: KEY }).call("setEnabled", payload);
    assert.equal(bad.ok, false);
  }
});

test("setModel writes the preference through the controller and pushes the new model", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  assert.deepEqual(await t.call("setModel", { model: "claude-opus-5-5" }), { ok: true });
  assert.deepEqual(t.writes, [["nyxCloudModel", "claude-opus-5-5"]]);
  assert.equal(t.config()[0].body.model, "claude-opus-5-5");
});

test("setModel refuses an id that is not a Claude model and writes nothing", async () => {
  const t = setup({ key: KEY });
  for (const model of ["gpt-4", "claude-", "claude-UPPER", "claude-" + "a".repeat(61), "", undefined, 7]) {
    const result = await t.call("setModel", { model });
    assert.equal(result.ok, false, String(model));
  }
  assert.deepEqual(t.writes, []);
  assert.equal(t.config().length, 0);
});

test("a preference write the controller refuses is reported and nothing is pushed", async () => {
  const t = setup({ key: KEY, rejectWrites: true });
  const result = await t.call("setModel", { model: "claude-opus-5-5" });
  assert.equal(result.ok, false);
  assert.equal(result.code, "storage");
  assert.equal(t.config().length, 0);
});

// -- refresh --------------------------------------------------------------------

test("refresh gets the config to a gateway that lacks it, re-tests the stored key for its models and returns the state", async () => {
  const t = setup({
    key: KEY,
    prefs: { nyxCloudEnabled: true },
    routes: { "POST /api/cloud/test": { status: 200, json: { ok: true, models: [{ id: "claude-opus-5-5", display_name: "Claude Opus 5.5" }] } } },
  });
  const state = await t.call("refresh");
  assert.equal(t.config().length, 1);
  assert.equal(t.config()[0].body.api_key, KEY);
  const test = t.calls.find(c => c.route === "/api/cloud/test");
  assert.deepEqual(test.body, { api_key: KEY, proxy: null });
  assert.equal(header(test.headers, "x-nyx-token"), TOKEN);
  assert.ok(t.calls.indexOf(t.config()[0]) < t.calls.indexOf(test), "the gateway has the config before the key is tested");
  assert.deepEqual(state.models.map(m => m.id), ["claude-sonnet-5-5", "claude-opus-5-5"]);
  assert.equal(state.configured, true);
  assert.equal(JSON.stringify(state).includes("sk-ant-"), false);
});

test("refresh keeps the old model list when the key test fails, and skips the test without a key", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, routes: { "POST /api/cloud/test": new Error("ECONNREFUSED") } });
  assert.deepEqual((await t.call("refresh")).models, CURATED);
  assert.equal(t.calls.some(c => c.route === "/api/cloud/test"), true, "with Claude on the saved key is tested");
  const none = setup({ prefs: { nyxCloudEnabled: true } });
  await none.call("refresh");
  assert.equal(none.calls.some(c => c.route === "/api/cloud/test"), false);
  assert.equal(none.config().length, 1);
});

// -- push -----------------------------------------------------------------------

test("push is true on success and false, without throwing, when the gateway is down, refuses or rejects", async () => {
  assert.equal(await setup({ key: KEY }).mod.push(), true);
  for (const answer of [
    new Error("connect ECONNREFUSED"),
    { status: 403, json: { error: "token required" } },
    { status: 422, json: { detail: [] } },
    { status: 500, json: null },
    { status: 200, json: { ok: false } },
  ]) {
    assert.equal(await setup({ key: KEY, routes: { "POST /api/cloud/config": answer } }).mod.push(), false);
  }
});

test("push uses short timeouts and the config route only sends the four fields", async () => {
  const t = setup({ key: KEY });
  await t.mod.push();
  assert.deepEqual(Object.keys(t.config()[0].body).sort(), ["api_key", "enabled", "model", "proxy"]);
  assert.ok(t.config()[0].timeoutMs > 0 && t.config()[0].timeoutMs <= 10000);
});

test("pushes never overlap, so the gateway ends with the latest settings", async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  const seen = [];
  const t = setup({
    key: KEY,
    routes: {
      "POST /api/cloud/config": async (body) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise(resolve => setTimeout(resolve, 15));
        seen.push(body.model);
        inFlight -= 1;
        return { status: 200, json: { ok: true } };
      },
    },
  });
  const first = t.mod.push();
  await new Promise(resolve => setTimeout(resolve, 5));
  t.prefs.nyxCloudModel = "claude-opus-5-5";
  const second = t.mod.push();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(maxInFlight, 1);
  assert.deepEqual(seen, ["claude-sonnet-5-5", "claude-opus-5-5"]);
});

// -- repeat pushes: CloudEngine.configure wipes the sticky failure and the cooldown ------------

// What minicpm-chat.js does after every ensureRunning: call the listener start() registered.
function readySignal(t) {
  const listeners = new Set();
  t.deps.minicpmChat.onSidecarReady = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  t.mod.start();
  return async () => { for (const fn of listeners) await fn(); };
}

test("two ready signals in a row, same sidecar and same config, make one POST", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, pid: 4242 });
  const ready = readySignal(t);
  await ready();
  await ready();
  assert.equal(t.config().length, 1);
  assert.equal(await t.mod.push(), true, "a skipped push reports that the config is in place");
  assert.equal(t.config().length, 1);
});

test("a new sidecar pid posts again", async () => {
  const t = setup({ key: KEY, pid: 4242 });
  const ready = readySignal(t);
  await ready();
  t.sidecar.pid = 5151;
  await ready();
  await ready();
  assert.equal(t.config().length, 2);
});

test("an unknown pid never posts: the gateway on the port is not one this host started, so it has no token and must not get the key", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, pid: null });
  const ready = readySignal(t);
  await ready();
  await ready();
  assert.equal(await t.mod.push({ force: true }), false);
  assert.equal(t.calls.some(c => c.method === "POST"), false);
  assert.equal(t.logs.length, 3, "one log line per push attempt: " + t.logs.join(" | "));
  assert.equal(t.logs.join("\n").includes("sk-ant-"), false);
  assert.equal(t.logs.join("\n").includes(TOKEN), false);
});

// -- refresh and the gateway's failure state --------------------------------------------------
// CloudEngine.configure clears a sticky failure (invalid_key, billing, bad_model, unavailable) and the
// cooldown, so refresh only pushes what the gateway does not have, and clears one failure kind on purpose.

const gatewayStatus = (state, reason = null, retryInS = 0) => ({
  status: 200,
  json: { enabled: true, configured: true, model: "claude-sonnet-5-5", state, reason, retry_in_s: retryInS },
});
const keyTestFails = (code) => ({ status: 200, json: { ok: false, code, message: "Fixed sentence for " + code + "." } });
const calledRoutes = (t) => t.calls.filter(c => c.route).map(c => c.method + " " + c.route);
const ON = { nyxCloudEnabled: true };

test("refresh with an unchanged config for the same sidecar makes no POST to the config route", async () => {
  const t = setup({ key: KEY, prefs: ON, pid: 4242 });
  await t.mod.push();
  assert.equal(t.config().length, 1);
  const state = await t.call("refresh");
  await t.call("refresh");
  assert.equal(t.config().length, 1);
  assert.ok(t.calls.some(c => c.route === "/api/cloud/test"), "the key is still tested");
  assert.equal(state.gateway.state, "ready");
});

test("refresh still pushes to a gateway that may not have the config: new pid, failed earlier push", async () => {
  const moved = setup({ key: KEY, prefs: ON, pid: 4242 });
  await moved.mod.push();
  moved.sidecar.pid = 5151;
  await moved.call("refresh");
  assert.equal(moved.config().length, 2);

  let down = true;
  const failed = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "POST /api/cloud/config": () => (down ? new Error("ECONNREFUSED") : { status: 200, json: { ok: true } }) } });
  assert.equal(await failed.mod.push(), false);
  down = false;
  await failed.call("refresh");
  assert.equal(failed.config().length, 2);
});

test("refresh reports a cooldown as the gateway has it and does not reset it", async () => {
  const t = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "GET /api/cloud/status": gatewayStatus("cooldown", "network", 22) } });
  await t.mod.push();
  const state = await t.call("refresh");
  assert.deepEqual(state.gateway, { state: "cooldown", reason: "network", retryInS: 22 });
  assert.equal(t.config().length, 1);
});

for (const [sticky, reason] of [["invalid_key", "auth"], ["billing", "billing"]]) {
  test(`refresh clears a ${sticky} failure that a passing key test disproves: one forced push, then the status is read again`, async () => {
    let cleared = false;
    const t = setup({
      key: KEY,
      prefs: ON,
      pid: 4242,
      routes: {
        "POST /api/cloud/config": () => { cleared = true; return { status: 200, json: { ok: true } }; },
        "GET /api/cloud/status": () => (cleared ? gatewayStatus("ready") : gatewayStatus(sticky, reason)),
      },
    });
    await t.mod.push();
    cleared = false; // the gateway has the config; it met the failure when it used the key
    const before = calledRoutes(t).length;
    const state = await t.call("refresh");
    assert.deepEqual(calledRoutes(t).slice(before), ["POST /api/cloud/test", "GET /api/cloud/status", "POST /api/cloud/config", "GET /api/cloud/status"]);
    assert.equal(t.config().length, 2);
    assert.equal(t.config()[1].body.api_key, KEY);
    assert.deepEqual(state.gateway, { state: "ready", reason: null, retryInS: 0 });
  });
}

test("refresh does not clear invalid_key or billing when the key test did not pass", async () => {
  for (const sticky of ["invalid_key", "billing"]) {
    for (const failing of [keyTestFails("network"), keyTestFails("timeout"), new Error("ECONNREFUSED"), { status: 403, json: { error: "token required" } }]) {
      const t = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "GET /api/cloud/status": gatewayStatus(sticky, "x"), "POST /api/cloud/test": failing } });
      await t.mod.push();
      const state = await t.call("refresh");
      assert.equal(t.config().length, 1, sticky);
      assert.equal(state.gateway.state, sticky);
    }
  }
});

test("refresh never clears or overrides a cooldown, bad_model or unavailable, whatever the key test says", async () => {
  for (const sticky of ["cooldown", "bad_model", "unavailable"]) {
    for (const test of [undefined, keyTestFails("auth"), keyTestFails("billing"), keyTestFails("network")]) {
      const routes = { "GET /api/cloud/status": gatewayStatus(sticky, "x", sticky === "cooldown" ? 9 : 0) };
      if (test) routes["POST /api/cloud/test"] = test;
      const t = setup({ key: KEY, prefs: ON, pid: 4242, routes });
      await t.mod.push();
      const state = await t.call("refresh");
      assert.equal(t.config().length, 1, sticky);
      assert.deepEqual(state.gateway, { state: sticky, reason: "x", retryInS: sticky === "cooldown" ? 9 : 0 });
    }
  }
});

test("a saved key whose test fails with auth or billing is reported as invalid_key or billing although the gateway said ready", async () => {
  for (const [code, state, reason] of [["auth", "invalid_key", "auth"], ["billing", "billing", "billing"]]) {
    const t = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "POST /api/cloud/test": keyTestFails(code) } });
    await t.mod.push();
    const out = await t.call("refresh");
    assert.deepEqual(out.gateway, { state, reason, retryInS: 0 });
    assert.equal(t.config().length, 1, "nothing is pushed for a key that was just rejected");
    assert.deepEqual(out.models, CURATED, "the model list is kept");
    assert.equal(out.keyHint, "wxyz");
    assert.equal(out.configured, true);
    assert.equal(JSON.stringify(out).includes("sk-ant-"), false);
  }
});

test("the invalid_key override also covers an off gateway, an unconfigured one and one that cannot be read", async () => {
  for (const status of [gatewayStatus("off"), gatewayStatus("unconfigured"), { status: 500, json: null }]) {
    const t = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "GET /api/cloud/status": status, "POST /api/cloud/test": keyTestFails("auth") } });
    await t.mod.push();
    assert.deepEqual((await t.call("refresh")).gateway, { state: "invalid_key", reason: "auth", retryInS: 0 });
  }
});

test("a key test that fails for any other reason changes nothing about the gateway state", async () => {
  for (const code of ["network", "timeout", "rate_limit", "overloaded", "server", "model", "sdk", "request", "refused", "gateway"]) {
    for (const [status, expected] of [[gatewayStatus("ready"), "ready"], [gatewayStatus("cooldown", "network", 5), "cooldown"], [gatewayStatus("off"), "off"]]) {
      const t = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "GET /api/cloud/status": status, "POST /api/cloud/test": keyTestFails(code) } });
      await t.mod.push();
      const out = await t.call("refresh");
      assert.equal(out.gateway.state, expected, code);
      assert.equal(t.config().length, 1, code);
    }
  }
  const down = setup({ key: KEY, prefs: ON, pid: 4242, routes: { "POST /api/cloud/test": new Error("ECONNREFUSED") } });
  await down.mod.push();
  assert.equal((await down.call("refresh")).gateway.state, "ready");
});

test("refresh without a stored key tests nothing and overrides nothing", async () => {
  const t = setup({ pid: 4242, routes: { "GET /api/cloud/status": gatewayStatus("unconfigured") } });
  await t.mod.push();
  const out = await t.call("refresh");
  assert.equal(t.calls.some(c => c.route === "/api/cloud/test"), false);
  assert.equal(out.gateway.state, "unconfigured");
});

// -- refresh while Claude is off: nothing is sent anywhere -----------------------------------

test("refresh while Claude is off tests no key and pushes no config, and only returns the state", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: false }, pid: 4242, routes: { "GET /api/cloud/status": gatewayStatus("off") } });
  const state = await t.call("refresh");
  assert.deepEqual(calledRoutes(t), ["GET /api/cloud/status"]);
  assert.equal(t.calls.some(c => c.resolveProxy), false);
  assert.equal(state.enabled, false);
  assert.equal(state.configured, true);
  assert.equal(state.keyHint, "wxyz");
  assert.equal(state.gateway.state, "off");
  assert.deepEqual(state.models, CURATED);
  assert.equal(JSON.stringify(t.calls).includes("sk-ant-"), false);
});

test("refresh while Claude is off keeps the model list from the last key test", async () => {
  const opus = { status: 200, json: { ok: true, models: [{ id: "claude-opus-5-5", display_name: "Claude Opus 5.5" }] } };
  const t = setup({ routes: { "POST /api/cloud/test": opus } });
  assert.equal((await t.call("connect", { apiKey: KEY })).ok, true);
  assert.deepEqual(await t.call("setEnabled", { enabled: false }), { ok: true });
  const before = calledRoutes(t).length;
  const state = await t.call("refresh");
  assert.deepEqual(calledRoutes(t).slice(before), ["GET /api/cloud/status"]);
  assert.deepEqual(state.models.map(m => m.id), ["claude-sonnet-5-5", "claude-opus-5-5"]);
});

test("refresh tests the saved key again as soon as Claude is on", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: false } });
  await t.call("refresh");
  assert.equal(t.calls.some(c => c.route === "/api/cloud/test"), false);
  assert.deepEqual(await t.call("setEnabled", { enabled: true }), { ok: true });
  await t.call("refresh");
  assert.equal(t.calls.filter(c => c.route === "/api/cloud/test").length, 1);
});

// -- a push the gateway did not take is reported, not hidden ---------------------------------

const PUSH_REFUSALS = [
  ["an HTTP 403", { status: 403, json: { error: "token required" } }],
  ["an HTTP 500", { status: 500, json: null }],
  ["a refused connection", new Error("connect ECONNREFUSED " + KEY)],
  ["an answer that is not ok", { status: 200, json: { ok: false } }],
];
const UNCONFIRMED = {
  connect: "The key was saved on this PC, but the chat engine did not confirm it yet. Restart Nyx if Claude does not start answering.",
  disconnect: "The key was removed from this PC, but the chat engine did not confirm it yet. Restart Nyx if Claude keeps answering.",
  setEnabled: "Claude was switched, but the chat engine did not confirm it yet. Restart Nyx if it keeps answering the other way.",
  setModel: "The model was saved, but the chat engine did not confirm it yet. Replies may keep using the old model until it does; restart Nyx if they do.",
};

for (const [what, answer] of PUSH_REFUSALS) {
  test(`${what} on the config push is reported by disconnect, setEnabled, setModel and connect; what was saved stays saved`, async () => {
    const routes = { "POST /api/cloud/config": answer };
    const seen = [];

    let t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, routes });
    seen.push(await t.call("disconnect"));
    assert.deepEqual(seen[0], { ok: false, code: "gateway", message: UNCONFIRMED.disconnect });
    assert.equal(t.store.key, null);
    assert.deepEqual(t.writes, [["nyxCloudEnabled", false]]);
    assert.equal(t.logs.join("\n").includes("sk-ant-"), false);

    t = setup({ key: KEY, routes });
    seen.push(await t.call("setEnabled", { enabled: true }));
    assert.deepEqual(seen[1], { ok: false, code: "gateway", message: UNCONFIRMED.setEnabled });
    assert.equal(t.prefs.nyxCloudEnabled, true);
    assert.equal(t.logs.join("\n").includes("sk-ant-"), false);

    t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, routes });
    seen.push(await t.call("setModel", { model: "claude-opus-5-5" }));
    assert.deepEqual(seen[2], { ok: false, code: "gateway", message: UNCONFIRMED.setModel });
    assert.equal(t.prefs.nyxCloudModel, "claude-opus-5-5");
    assert.equal(t.logs.join("\n").includes("sk-ant-"), false);

    t = setup({ routes });
    seen.push(await t.call("connect", { apiKey: KEY }));
    assert.deepEqual(seen[3], { ok: false, code: "gateway", message: UNCONFIRMED.connect });
    assert.equal(t.store.key, KEY);
    assert.deepEqual(t.writes, [["nyxCloudEnabled", true]]);
    assert.equal(t.logs.join("\n").includes("sk-ant-"), false);

    assert.equal(JSON.stringify(seen).includes("sk-ant-"), false);
  });
}

test("a failed push after Remove key is reported even when the switch could not be saved either", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, rejectWrites: true, routes: { "POST /api/cloud/config": { status: 500, json: null } } });
  assert.deepEqual(await t.call("disconnect"), { ok: false, code: "gateway", message: UNCONFIRMED.disconnect });
  assert.equal(t.store.key, null);
  const taken = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, rejectWrites: true });
  assert.deepEqual(await taken.call("disconnect"), { ok: false, code: "storage", message: "The key was removed, but the setting could not be saved." });
});

test("a connect whose switch could not be saved still says so first, and one whose push failed says the push failed", async () => {
  const noSwitch = setup({ rejectWrites: true });
  assert.equal((await noSwitch.call("connect", { apiKey: KEY })).code, "storage");
  const noPush = setup({ routes: { "POST /api/cloud/config": { status: 500, json: null } } });
  assert.equal((await noPush.call("connect", { apiKey: KEY })).code, "gateway");
});

test("a connect whose key test fails still stores and pushes nothing, whatever the push would do", async () => {
  const t = setup({ routes: { "POST /api/cloud/test": keyTestFails("auth"), "POST /api/cloud/config": { status: 500, json: null } } });
  const result = await t.call("connect", { apiKey: KEY });
  assert.deepEqual(result, { ok: false, code: "auth", message: "Fixed sentence for auth." });
  assert.equal(t.store.key, null);
  assert.equal(t.config().length, 0);
});

// -- an unknown sidecar pid: the gateway on the port is not ours -------------------------------

test("with an unknown sidecar pid no handler sends a body that holds a key, and the messages are the gateway ones", async () => {
  const GATEWAY = "Nyx's engine could not check the key just now. Wait a moment, or restart Nyx, and try again.";
  const results = [];

  let t = setup({ prefs: { nyxCloudEnabled: true }, pid: null });
  results.push(await t.call("connect", { apiKey: NEW_KEY }));
  assert.deepEqual(results[0], { ok: false, code: "gateway", message: GATEWAY });
  assert.equal(t.store.key, null, "a key that was never tested is not stored");
  assert.deepEqual(t.writes, []);
  const all = [t];

  t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, pid: null });
  results.push(await t.call("refresh"));
  assert.equal(results[1].configured, true);
  assert.equal(results[1].gateway.state, "ready");
  results.push(await t.call("disconnect"));
  assert.deepEqual(results[2], { ok: false, code: "gateway", message: UNCONFIRMED.disconnect });
  all.push(t);

  t = setup({ key: KEY, pid: null });
  results.push(await t.call("setEnabled", { enabled: true }));
  assert.deepEqual(results[3], { ok: false, code: "gateway", message: UNCONFIRMED.setEnabled });
  results.push(await t.call("setModel", { model: "claude-opus-5-5" }));
  assert.deepEqual(results[4], { ok: false, code: "gateway", message: UNCONFIRMED.setModel });
  assert.equal(await t.mod.push(), false);
  assert.equal(await t.mod.push({ force: true }), false);
  all.push(t);

  for (const each of all) {
    assert.deepEqual(each.calls.filter(c => c.method === "POST"), [], "nothing is POSTed to a gateway this host did not start");
    assert.deepEqual(each.calls.filter(c => c.route && c.body !== undefined), []);
    const text = JSON.stringify(each.calls) + each.logs.join("\n");
    assert.equal(text.includes("sk-ant-"), false);
    assert.equal(text.includes(TOKEN), false);
  }
  assert.equal(JSON.stringify(results).includes("sk-ant-"), false);
});

test("an unknown pid still lets the status be read, which carries no key and no token", async () => {
  const t = setup({ key: KEY, pid: null, routes: { "GET /api/cloud/status": gatewayStatus("cooldown", "network", 7) } });
  const state = await t.call("getState");
  assert.deepEqual(state.gateway, { state: "cooldown", reason: "network", retryInS: 7 });
  const [read] = t.calls.filter(c => c.route);
  assert.equal(read.method, "GET");
  assert.equal(read.body, undefined);
  assert.equal(header(read.headers, "x-nyx-token"), undefined);
});

// -- the gateway on the port must prove it holds this run's token ------------------------------
// A child process existing (the pid) does not mean it owns the port. Before a body that holds the key
// (config, key test) goes out, the host sends a fresh nonce on a request with no headers and sends on
// only when the answer is HMAC-SHA256(token, nonce). The status read carries nothing and asks for no proof.

const GATEWAY_SENTENCE = "Nyx's engine could not check the key just now. Wait a moment, or restart Nyx, and try again.";
const NOT_PROVEN_PUSH = "Nyx cloud: the Claude config was not sent: the gateway on the port did not prove it is the one this host started";
const NOT_PROVEN_TEST = "Nyx cloud: the key test was not sent: the gateway on the port did not prove it is the one this host started";

// Whatever else happened, the listener on the port received no key and no token, and no proof was logged.
function assertNothingSentToTheListener(t) {
  assert.deepEqual(t.calls.filter(c => c.method === "POST"), [], "no POST reached the listener");
  for (const c of t.calls) {
    assert.equal(!!c.body && typeof c.body === "object" && "api_key" in c.body, false, "no body with an api_key: " + JSON.stringify(c));
    assert.equal(header(c.headers, "x-nyx-token"), undefined, "no X-Nyx-Token header: " + JSON.stringify(c));
  }
  for (const p of t.proofs) {
    assert.equal(p.method, "GET");
    assert.equal(p.body, undefined);
    assert.deepEqual(Object.keys(p.headers || {}), [], "the proof request carries no headers");
  }
  const text = JSON.stringify([t.calls, t.proofs]) + "\n" + t.logs.join("\n");
  for (const secret of [KEY, NEW_KEY, TOKEN, "sk-ant-", ...t.proofs.map(p => proofOf(p.nonce))]) {
    assert.equal(text.includes(secret), false, "leaked " + secret.slice(0, 8));
  }
}

const IMPOSTORS = [
  ["a wrong proof", { proof: "wrong" }],
  ["no proof", { proof: "none" }],
  ["the nonce echoed back", { proof: "echo" }],
  ["a valid proof for an earlier nonce", { proof: "replay" }],
  ["a proof made with another token", { proof: "otherToken" }],
  ["a proof that is too short", { proof: () => ({ status: 200, json: { proof: "abc" } }) }],
  ["a proof that is not a string", { proof: () => ({ status: 200, json: { proof: 42 } }) }],
  ["an empty answer", { proof: () => ({ status: 200, json: null }) }],
  ["the right proof under HTTP 503", { proof: (nonce) => ({ status: 503, json: { proof: proofOf(nonce) } }) }],
  ["a refused connection", { proof: new Error("refused") }],
  ["a listener that answers ok:true on every route", { allOk: true }],
];

for (const [what, over] of IMPOSTORS) {
  test(`${what} on the proof route: connect, refresh, push, setEnabled, setModel and disconnect send no key and no token`, async () => {
    let t = setup({ ...over });
    assert.deepEqual(await t.call("connect", { apiKey: KEY }), { ok: false, code: "gateway", message: GATEWAY_SENTENCE });
    assert.equal(t.store.key, null, "a key that was never tested is not stored");
    assert.deepEqual(t.writes, []);
    assert.equal(t.proofs.length, 1);
    assert.ok(t.logs.includes(NOT_PROVEN_TEST), t.logs.join(" | "));
    const all = [t];

    t = setup({ ...over, key: KEY, prefs: { nyxCloudEnabled: true } });
    assert.equal((await t.call("refresh")).configured, true);
    assert.equal(await t.mod.push(), false);
    assert.equal(await t.mod.push({ force: true }), false);
    assert.equal(t.logs.filter(l => l === NOT_PROVEN_PUSH).length, 3, t.logs.join(" | "));
    assert.ok(t.logs.includes(NOT_PROVEN_TEST), t.logs.join(" | "));
    all.push(t);

    t = setup({ ...over, key: KEY });
    assert.deepEqual(await t.call("setEnabled", { enabled: true }), { ok: false, code: "gateway", message: UNCONFIRMED.setEnabled });
    assert.deepEqual(await t.call("setModel", { model: "claude-opus-5-5" }), { ok: false, code: "gateway", message: UNCONFIRMED.setModel });
    all.push(t);

    t = setup({ ...over, key: KEY, prefs: { nyxCloudEnabled: true } });
    assert.deepEqual(await t.call("disconnect"), { ok: false, code: "gateway", message: UNCONFIRMED.disconnect });
    assert.equal(t.store.key, null, "what was removed stays removed");
    all.push(t);

    for (const each of all) assertNothingSentToTheListener(each);
  });
}

for (const [what, chat] of [
  ["null", { getGatewayToken: () => null }],
  ["empty", { getGatewayToken: () => "" }],
  ["missing", {}],
]) {
  test(`a gateway token that is ${what} sends no proof request and no key`, async () => {
    const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
    t.deps.minicpmChat = { getSidecarUrl: () => BASE, getSidecarPid: () => 4242, ...chat };
    assert.deepEqual(await t.call("connect", { apiKey: NEW_KEY }), { ok: false, code: "gateway", message: GATEWAY_SENTENCE });
    assert.equal(await t.mod.push({ force: true }), false);
    assert.equal((await t.call("refresh")).configured, true);
    assert.equal(t.proofs.length, 0, "there is nothing to prove with, so nothing is asked");
    assert.equal(t.store.key, KEY, "the stored key is untouched");
    assert.deepEqual(t.writes, [], "no pref was written");
    assertNothingSentToTheListener(t);
  });
}

test("an unknown sidecar pid asks for no proof either", async () => {
  const t = setup({ key: KEY, pid: null });
  assert.equal((await t.call("connect", { apiKey: NEW_KEY })).code, "gateway");
  assert.equal(await t.mod.push({ force: true }), false);
  assert.equal(t.proofs.length, 0);
  assertNothingSentToTheListener(t);
});

test("the proof request is a header-less GET with a fresh nonce, made before each config push", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  assert.equal(await t.mod.push({ force: true }), true);
  assert.equal(await t.mod.push({ force: true }), true);
  assert.equal(t.proofs.length, 2);
  for (const p of t.proofs) {
    assert.match(p.nonce, /^[0-9a-f]{32}$/);
    assert.equal(p.method, "GET");
    assert.equal(p.url, BASE + "/api/cloud/proof?nonce=" + p.nonce);
    assert.equal(p.body, undefined);
    assert.deepEqual(Object.keys(p.headers || {}), []);
    assert.equal(p.timeoutMs, 2000);
  }
  assert.notEqual(t.proofs[0].nonce, t.proofs[1].nonce, "no nonce is reused");
  assert.deepEqual(t.order, ["proof", "POST /api/cloud/config", "proof", "POST /api/cloud/config"]);
  // The config still carries the key and the token once the gateway has proved itself.
  assert.equal(t.config()[0].body.api_key, KEY);
  assert.equal(header(t.config()[0].headers, "x-nyx-token"), TOKEN);
});

test("connect proves the gateway before the key test and again before the config push; refresh does the same for each", async () => {
  const t = setup();
  assert.equal((await t.call("connect", { apiKey: KEY })).ok, true);
  assert.deepEqual(t.order, ["proof", "POST /api/cloud/test", "proof", "POST /api/cloud/config"]);
  assert.notEqual(t.proofs[0].nonce, t.proofs[1].nonce);

  const r = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  assert.equal((await r.call("refresh")).gateway.state, "ready");
  assert.deepEqual(r.order, ["proof", "POST /api/cloud/config", "proof", "POST /api/cloud/test", "GET /api/cloud/status"]);
});

test("the status read asks for no proof", async () => {
  const t = setup({ key: KEY });
  assert.equal((await t.call("getState")).gateway.state, "ready");
  assert.deepEqual(t.order, ["GET /api/cloud/status"]);
  assert.equal(t.proofs.length, 0);
});

test("an unchanged config sends nothing and asks for no proof", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  assert.equal(await t.mod.push(), true);
  assert.equal(await t.mod.push(), true);
  assert.equal(t.proofs.length, 1);
  assert.equal(t.config().length, 1);
  await t.call("refresh");
  assert.equal(t.config().length, 1);
  assert.equal(t.proofs.length, 2, "only the key test of refresh asked for a proof");
  assert.deepEqual(t.order.filter(o => o !== "GET /api/cloud/status"), ["proof", "POST /api/cloud/config", "proof", "POST /api/cloud/test"]);
});

test("a push refused for want of a proof is forgotten, so the next one proves and sends again", async () => {
  const answers = ["ok", "bad", "ok"];
  const t = setup({
    key: KEY,
    prefs: { nyxCloudEnabled: true },
    proof: (nonce) => ({ status: 200, json: { proof: answers.shift() === "ok" ? proofOf(nonce) : "0".repeat(64) } }),
  });
  assert.equal(await t.mod.push(), true);
  assert.equal(t.config().length, 1);
  assert.equal(await t.mod.push({ force: true }), false);
  assert.equal(t.config().length, 1);
  assert.equal(await t.mod.push(), true, "the earlier config is not trusted once the gateway failed its proof");
  assert.equal(t.config().length, 2);
});

test("connect, disconnect, setModel and setEnabled post even when nothing changed", async () => {
  const t = setup({ key: KEY, pid: 4242, prefs: { nyxCloudEnabled: true } });
  await t.mod.push();
  assert.equal(t.config().length, 1);
  assert.deepEqual(await t.call("setModel", { model: "claude-sonnet-5-5" }), { ok: true });
  assert.equal(t.config().length, 2);
  assert.deepEqual(await t.call("setEnabled", { enabled: true }), { ok: true });
  assert.equal(t.config().length, 3);
  assert.equal((await t.call("connect", { apiKey: KEY })).ok, true);
  assert.equal(t.config().length, 4);
  assert.deepEqual(await t.call("disconnect"), { ok: true });
  assert.equal(t.config().length, 5);
  assert.deepEqual(t.config().map(c => c.body.enabled), [true, true, true, true, false]);
});

test("a changed model, enabled flag, key or proxy posts even with the same sidecar", async () => {
  const t = setup({ key: KEY, pid: 4242 });
  const ready = readySignal(t);
  await ready();
  t.prefs.nyxCloudModel = "claude-opus-5-5";
  await ready();
  assert.equal(t.config().length, 2);
  assert.equal(t.config()[1].body.model, "claude-opus-5-5");
  t.prefs.nyxCloudEnabled = true;
  await ready();
  assert.equal(t.config().length, 3);
  t.store.key = NEW_KEY;
  await ready();
  assert.equal(t.config().length, 4);
  assert.equal(t.config()[3].body.api_key, NEW_KEY);
  t.deps.resolveProxy = async () => "PROXY proxy.corp:8080";
  await ready();
  assert.equal(t.config().length, 5);
  assert.equal(t.config()[4].body.proxy, "http://proxy.corp:8080");
  await ready();
  assert.equal(t.config().length, 5, "and then it is unchanged again");
});

test("a push the gateway did not take is not remembered, so the next one tries again", async () => {
  let answers = [{ status: 500, json: null }, { status: 200, json: { ok: true } }];
  const t = setup({ key: KEY, pid: 4242, routes: { "POST /api/cloud/config": () => answers.shift() || { status: 200, json: { ok: true } } } });
  const ready = readySignal(t);
  await ready();
  await ready();
  await ready();
  assert.equal(t.config().length, 2, "the failure was retried, the success then held");
});

test("a push with no gateway token still never throws", async () => {
  const t = setup({ key: KEY });
  t.deps.minicpmChat = { getSidecarUrl: () => BASE };
  assert.equal(typeof (await t.mod.push()), "boolean");
});

// -- the key and the token stay out of logs and results -------------------------

test("nothing logged or returned carries the key or the gateway token", async () => {
  const outcomes = [];
  const flows = [
    {},
    { routes: { "POST /api/cloud/test": new Error("connect ECONNREFUSED " + KEY) } },
    { routes: { "POST /api/cloud/config": new Error("boom " + KEY + " " + TOKEN) } },
    { routes: { "POST /api/cloud/config": { status: 403, json: { error: KEY } } } },
    { routes: { "POST /api/cloud/test": { status: 422, json: { detail: [{ input: KEY }] } } } },
    { setThrows: new Error("Secure storage unavailable") },
    { clearThrows: new Error("EBUSY " + KEY) },
  ];
  for (const flow of flows) {
    const t = setup(flow);
    outcomes.push(await t.call("connect", { apiKey: KEY }));
    outcomes.push(await t.mod.push());
    outcomes.push(await t.call("getState"));
    outcomes.push(await t.call("refresh"));
    outcomes.push(await t.call("setEnabled", { enabled: true }));
    outcomes.push(await t.call("setModel", { model: "claude-opus-5-5" }));
    outcomes.push(await t.call("disconnect"));
    const text = t.logs.join("\n");
    assert.equal(text.includes("sk-ant-"), false, text);
    assert.equal(text.includes(TOKEN), false, text);
  }
  const text = JSON.stringify(outcomes);
  assert.equal(text.includes("sk-ant-"), false);
  assert.equal(text.includes(TOKEN), false);
});

// -- the canary sweep: the key is nowhere it should not be -----------------------

// Shaped to pass the key rule, so every handler really sends it. A test that finds any ten characters of
// it outside the one place it belongs has found a leak. (Not a bare "0123456789": the test token starts with it.)
const CANARY = "sk-ant-api03-FAKE-CANARY-0123456789";
const NEEDLES = [CANARY, "FAKE-CANARY", "-0123456789"];
const holdsCanary = (value) => NEEDLES.some((needle) => JSON.stringify(value).includes(needle));
const KEY_ROUTES = ["/api/cloud/test", "/api/cloud/config"];
const throwing = (message, name) => Object.assign(new Error(message), name ? { name } : {});

// Every way a call can end: what the key test says, what the gateway or the network does, what the vault or
// the controller does, and a listener that cannot prove itself. Throwing fakes echo the canary in their text.
const SWEEP_FLOWS = {
  "everything works": {},
  "the key test says auth": { routes: { "POST /api/cloud/test": { status: 200, json: { ok: false, code: "auth", message: "Anthropic rejected the API key." } } } },
  "the key test says billing": { routes: { "POST /api/cloud/test": { status: 200, json: { ok: false, code: "billing", message: "The Anthropic account has a billing problem." } } } },
  "the key test says network": { routes: { "POST /api/cloud/test": { status: 200, json: { ok: false, code: "network", message: "Could not reach Anthropic." } } } },
  "the key test says timeout": { routes: { "POST /api/cloud/test": { status: 200, json: { ok: false, code: "timeout", message: "Anthropic did not answer in time." } } } },
  "the key test throws": { routes: { "POST /api/cloud/test": throwing("connect ECONNREFUSED " + CANARY) } },
  "the key test times out": { routes: { "POST /api/cloud/test": throwing("timed out " + CANARY, "TimeoutError") } },
  "the key test is refused": { routes: { "POST /api/cloud/test": { status: 403, json: { error: CANARY } } } },
  "the key test body is rejected": { routes: { "POST /api/cloud/test": { status: 422, json: { detail: [{ input: CANARY }] } } } },
  "the key test answers nonsense": { routes: { "POST /api/cloud/test": { status: 200, json: { ok: "maybe", echo: CANARY } } } },
  "the config push throws": { routes: { "POST /api/cloud/config": throwing("boom " + CANARY + " " + TOKEN) } },
  "the config push is refused": { routes: { "POST /api/cloud/config": { status: 403, json: { error: CANARY } } } },
  "the config push is rejected": { routes: { "POST /api/cloud/config": { status: 422, json: { detail: [{ input: CANARY }] } } } },
  "the config push fails inside the gateway": { routes: { "POST /api/cloud/config": { status: 500, json: { error: CANARY } } } },
  "the status read throws": { routes: { "GET /api/cloud/status": throwing("reset " + CANARY) } },
  "the status read fails": { routes: { "GET /api/cloud/status": { status: 500, json: { error: CANARY } } } },
  "the gateway is down": { routes: { "POST /api/cloud/test": throwing("fetch failed " + CANARY), "POST /api/cloud/config": throwing("fetch failed " + CANARY), "GET /api/cloud/status": throwing("fetch failed " + CANARY) } },
  "the proof throws": { proof: throwing("no route to host " + CANARY) },
  "the proof is wrong": { proof: "wrong" },
  "the proof is missing": { proof: "none" },
  "the proof is the nonce echoed": { proof: "echo" },
  "the proof is a replay": { proof: "replay" },
  "the proof is for another token": { proof: "otherToken" },
  "a listener answers ok on every route": { allOk: true },
  "this host did not start the gateway": { pid: null },
  "the vault is unavailable": { setThrows: throwing("Secure storage unavailable " + CANARY) },
  "the vault fails": { setThrows: throwing("EACCES " + CANARY) },
  "the key cannot be removed": { clearThrows: throwing("EBUSY " + CANARY) },
  "the controller refuses every write": { rejectWrites: true },
  "Electron cannot resolve the proxy": { tweak: (t) => { t.deps.resolveProxy = async () => { throw throwing("PAC failed " + CANARY); }; } },
  "a proxy is set": { proxy: "PROXY proxy.corp:8080; DIRECT" },
};

// The values connect must refuse or accept, each holding the canary one way or another.
const SWEEP_PASTES = [
  CANARY,
  "  " + CANARY + "\n",
  CANARY + " " + CANARY,
  CANARY + "\n" + CANARY,
  CANARY.slice("sk-ant-".length),
  CANARY.toUpperCase(),
  CANARY + "\u00e9",
  CANARY.slice(0, 15),
];

async function runSweep(over) {
  const outcomes = [];
  const sink = [];
  const record = async (t, method, payload) => {
    try {
      outcomes.push(await t.call(method, payload));
    } catch (err) {
      outcomes.push({ rejected: String(err && err.message) });
    }
  };
  // A saved key, Claude on: every handler, then the gateway's side of a push.
  let t = setup({ ...over, key: CANARY, prefs: { nyxCloudEnabled: true } });
  if (over.tweak) over.tweak(t);
  for (const [method, payload] of [
    ["getState"], ["refresh"], ["setModel", { model: "claude-opus-5-5" }], ["setEnabled", { enabled: false }],
    ["setEnabled", { enabled: true }], ["refresh"], ["connect", { apiKey: CANARY }], ["disconnect"], ["getState"],
  ]) await record(t, method, payload);
  outcomes.push(await t.mod.push(), await t.mod.push({ force: true }));
  sink.push(t);
  // No saved key: every way connect can be asked.
  for (const paste of SWEEP_PASTES) {
    t = setup({ ...over });
    if (over.tweak) over.tweak(t);
    await record(t, "connect", { apiKey: paste });
    await record(t, "getState");
    sink.push(t);
  }
  return { outcomes, sink };
}

function assertCanaryOnlyInKeyBodies(t, flow) {
  for (const call of [...t.calls, ...t.proofs]) {
    const { body, ...rest } = call;
    assert.equal(holdsCanary(rest), false, flow + ": the canary is in a request's url, headers or route: " + JSON.stringify(rest));
    if (body === undefined) continue;
    if (!KEY_ROUTES.includes(call.route)) {
      assert.equal(holdsCanary(body), false, flow + ": a body to " + call.route + " holds the canary");
      continue;
    }
    const { api_key: apiKey, ...others } = body;
    assert.equal(holdsCanary(others), false, flow + ": a body to " + call.route + " holds the canary outside api_key");
    assert.ok(apiKey === CANARY || apiKey === null, flow + ": api_key is neither the key nor null");
  }
}

for (const [flow, over] of Object.entries(SWEEP_FLOWS)) {
  test("canary sweep: " + flow + ", no handler result, log line, pref write or request carries the key", async () => {
    const { outcomes, sink } = await runSweep(over);
    assert.equal(holdsCanary(outcomes), false, flow + ": a handler result carries the canary: " + JSON.stringify(outcomes));
    for (const t of sink) {
      assert.equal(holdsCanary(t.logs), false, flow + ": a log line carries the canary: " + t.logs.join(" | "));
      assert.equal(holdsCanary(t.writes), false, flow + ": a pref write carries the canary");
      assertCanaryOnlyInKeyBodies(t, flow);
    }
  });
}

test("canary sweep: the sweep sees the key where it belongs, in the api_key field of the key test and the config push only", async () => {
  const { sink } = await runSweep({});
  const carrying = sink.flatMap((t) => [...t.calls, ...t.proofs]).filter((call) => call.body && holdsCanary(call.body));
  assert.ok(carrying.length >= 6, "the sweep never sent the key, so it checks nothing");
  assert.deepEqual([...new Set(carrying.map((call) => call.route))].sort(), [...KEY_ROUTES].sort());
  for (const call of carrying) assert.equal(call.body.api_key, CANARY);
});

test("canary sweep: the failing flows log something, so an empty log is not what passes the sweep", async () => {
  const { sink } = await runSweep(SWEEP_FLOWS["the config push throws"]);
  assert.ok(sink.some((t) => t.logs.length > 0), "nothing was logged, so there was nothing to search");
});

test("canary sweep: getState shows only the last four characters of the key, whatever the gateway says", async () => {
  for (const over of [{}, { pid: null }, { proof: "wrong" }, { routes: { "GET /api/cloud/status": throwing("reset " + CANARY) } }]) {
    const t = setup({ ...over, key: CANARY, prefs: { nyxCloudEnabled: true } });
    const state = await t.call("getState");
    assert.equal(state.configured, true);
    assert.equal(state.keyHint, "6789");
    assert.equal(holdsCanary(state), false);
    assert.equal(JSON.stringify(state).includes("56789"), false);
    assert.equal(JSON.stringify(state).includes("sk-ant-"), false);
  }
});

// -- start and dispose ----------------------------------------------------------

test("start subscribes to the chat's sidecar-ready signal and pushes when it fires; dispose unsubscribes", async () => {
  const t = setup({ key: KEY });
  const listeners = new Set();
  t.deps.minicpmChat = {
    getSidecarUrl: () => BASE,
    getGatewayToken: () => TOKEN,
    getSidecarPid: () => 4242,
    onSidecarReady: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  t.mod.start();
  assert.equal(listeners.size, 1);
  for (const fn of listeners) await fn();
  assert.equal(t.config().length, 1);
  assert.equal(t.config()[0].body.api_key, KEY);
  t.mod.dispose();
  assert.equal(listeners.size, 0);
});

test("start without a chat that can signal readiness does nothing and does not throw", () => {
  const t = setup();
  t.deps.minicpmChat = null;
  assert.doesNotThrow(() => { t.mod.start(); t.mod.dispose(); });
});

// -- only the Settings window may use the cloud domain -----------------------------

const SETTINGS_ONLY = [
  ["getState", undefined],
  ["connect", { apiKey: NEW_KEY }],
  ["disconnect", undefined],
  ["setModel", { model: "claude-opus-5-5" }],
  ["setEnabled", { enabled: false }],
  ["refresh", undefined],
];

// What a refused call must leave alone: the saved key, the prefs, and everything sent anywhere.
function untouched(t) {
  assert.equal(t.store.key, KEY, "the key file is untouched");
  assert.deepEqual(t.writes, [], "no pref was written");
  assert.deepEqual(t.calls, [], "nothing was fetched, no proxy was resolved");
  assert.deepEqual(t.proofs, [], "no proof was asked");
  assert.deepEqual(t.logs, [], "nothing was logged");
}

for (const surface of ["chat", "onboarding", "palette", "classic-settings", null]) {
  test("a caller in the " + (surface === null ? "unowned" : surface) + " window is refused by every cloud handler and nothing changes", async () => {
    const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, surface });
    for (const [method, payload] of SETTINGS_ONLY) {
      await assert.rejects(async () => t.call(method, payload), /Settings window required/, method);
    }
    untouched(t);
  });
}

test("a call with no sender, a null sender or no context is refused by every cloud handler and nothing changes", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  for (const [method, payload] of SETTINGS_ONLY) {
    for (const context of [undefined, null, {}, { sender: null }, { sender: undefined }]) {
      await assert.rejects(async () => t.mod.handlers[method](payload, context), /Settings window required/, method);
    }
  }
  untouched(t);
});

test("a host that is missing, cannot name surfaces or throws while naming one gets every cloud handler refused with the fixed error", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true } });
  const hosts = [
    undefined,
    null,
    {},
    { getSurfaceForSender: "settings" },
    { getSurfaceForSender: () => { throw new Error("no such window: " + KEY); } },
  ];
  for (const host of hosts) {
    t.deps.host = host;
    for (const [method, payload] of SETTINGS_ONLY) {
      await assert.rejects(async () => t.call(method, payload), (err) => {
        assert.ok(err instanceof Error && !(err instanceof TypeError), method + ": " + err);
        assert.match(err.message, /^Settings window required$/, method);
        return true;
      }, method);
    }
  }
  untouched(t);
});

test("the Settings window is asked about by its sender, and the host is read at call time", async () => {
  const t = setup({ key: KEY });
  const asked = [];
  t.deps.host = { getSurfaceForSender: (sender) => { asked.push(sender); return "settings"; } };
  assert.equal((await t.call("getState")).configured, true);
  assert.deepEqual(asked, [SENDER]);
  t.deps.host = { getSurfaceForSender: () => "chat" };
  await assert.rejects(async () => t.call("getState"), /Settings window required/);
});

test("a refused disconnect leaves the key file in place while the Settings window can still remove it", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, surface: "chat" });
  await assert.rejects(async () => t.call("disconnect"), /Settings window required/);
  assert.equal(t.store.key, KEY);
  t.deps.host = { getSurfaceForSender: () => "settings" };
  assert.equal((await t.call("disconnect")).ok, true);
  assert.equal(t.store.key, null);
});

test("push, start and dispose stay open to the host: they take no window", async () => {
  const t = setup({ key: KEY, prefs: { nyxCloudEnabled: true }, surface: null });
  assert.equal(await t.mod.push({ force: true }), true);
  assert.equal(t.config().length, 1);
});

// -- the real settings controller (a fake one would pass while the app fails) ----

function realController() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-cloud-controller-"));
  return { controller: createSettingsController({ prefsPath: path.join(dir, "clawd-prefs.json") }), dir };
}

test("setModel and setEnabled go through the real settings controller", async (t) => {
  const { controller, dir } = realController();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = setup({ key: KEY });
  s.deps.settingsController = controller;
  assert.equal(controller.get("nyxCloudEnabled"), false);
  assert.equal(controller.get("nyxCloudModel"), "claude-sonnet-5-5");

  assert.deepEqual(await s.call("setModel", { model: "claude-opus-5-5" }), { ok: true });
  assert.equal(controller.get("nyxCloudModel"), "claude-opus-5-5");
  assert.deepEqual(await s.call("setEnabled", { enabled: true }), { ok: true });
  assert.equal(controller.get("nyxCloudEnabled"), true);
  assert.deepEqual(s.config().map(c => [c.body.enabled, c.body.model]), [[false, "claude-opus-5-5"], [true, "claude-opus-5-5"]]);
  assert.deepEqual((await s.call("getState")).model, "claude-opus-5-5");
});

test("connect enables Claude through the real settings controller", async (t) => {
  const { controller, dir } = realController();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = setup();
  s.deps.settingsController = controller;
  assert.equal((await s.call("connect", { apiKey: KEY })).ok, true);
  assert.equal(controller.get("nyxCloudEnabled"), true);
  assert.equal((await s.call("disconnect")).ok, true);
  assert.equal(controller.get("nyxCloudEnabled"), false);
});

test("the real controller rejects a model id that is not a Claude id", async (t) => {
  const { controller, dir } = realController();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const value of ["gpt-4", "claude-", "claude-UPPER", "claude-" + "a".repeat(61), "", 5, null]) {
    const result = controller.applyUpdate("nyxCloudModel", value);
    assert.equal(result.status, "error", String(value));
    assert.doesNotMatch(result.message, /unknown settings key/);
  }
  assert.equal(controller.applyUpdate("nyxCloudModel", "claude-haiku-5-5").status, "ok");
  assert.equal(controller.applyUpdate("nyxCloudEnabled", "yes").status, "error");
  assert.doesNotMatch(controller.applyUpdate("nyxCloudEnabled", "yes").message, /unknown settings key/);
  assert.equal(controller.applyUpdate("nyxCloudEnabled", true).status, "ok");
});

// -- a key an earlier build stored under the looser shape rule ---------------------------------

const FAKE_SAFE_STORAGE = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "dpapi",
  encryptString: (s) => Buffer.from("E:" + s),
  decryptString: (b) => b.toString().slice(2),
};

test("a stored key the strict shape refuses is kept when the gateway answers 422: the push fails on a fixed log line and the key stays readable", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-cloud-legacy-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // Written straight through the real vault, the way an earlier build could have stored it.
  const earlier = "sk-ant-api03-caf\u00e9-stored-by-an-earlier-build";
  assert.equal(isValidKey(earlier), false, "the strict shape refuses it");
  const vault = createVault(dir, FAKE_SAFE_STORAGE, false, { file: KEY_FILE, prefix: KEY_PREFIX });
  vault("commit", KEY_PREFIX + vault("seal", earlier));

  const detail = [{ type: "string_pattern_mismatch", loc: ["body", "api_key"], msg: "String should match pattern", input: earlier }];
  const s = setup({ prefs: { nyxCloudEnabled: true }, routes: { "POST /api/cloud/config": { status: 422, json: { detail } } } });
  s.deps.cloudKey = createCloudKey({ dir, safeStorage: FAKE_SAFE_STORAGE, windows: false });

  assert.equal(await s.mod.push({ force: true }), false);
  assert.equal(s.config().length, 1, "the host tried once, and the gateway was the one to refuse");
  assert.deepEqual(s.logs, ["Nyx cloud: the gateway did not take the Claude config (HTTP 422)"]);
  assert.equal(s.logs.join("\n").includes("sk-ant-"), false, "no key in the log");
  assert.equal(s.logs.join("\n").includes("caf"), false);

  assert.equal(fs.existsSync(path.join(dir, KEY_FILE)), true, "the key file is not deleted");
  assert.equal(s.deps.cloudKey.get(), earlier, "the key is still readable");
  assert.deepEqual(s.writes, [], "no pref was touched");
  const state = await s.call("getState");
  assert.equal(state.configured, true);
  assert.equal(state.keyHint, "uild");
});
