"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { create, proxyFromElectron } = require("../src/nyx-ui-cloud");
const { registerAll } = require("../src/nyx-ui-domains");
const { createSettingsController } = require("../src/settings-controller");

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

const header = (headers, name) => {
  const found = Object.keys(headers || {}).find(k => k.toLowerCase() === name.toLowerCase());
  return found ? headers[found] : undefined;
};

// routes: "METHOD /path" -> value or (body, opts) => value; a value that is an Error is thrown.
function setup(over = {}) {
  const calls = [];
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
      const route = url.slice(BASE.length);
      calls.push({ method, route, body, headers: opts.headers, timeoutMs: opts.timeoutMs });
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
    // pid: what getSidecarPid answers; null while this host did not spawn the gateway.
    minicpmChat: { getSidecarUrl: () => BASE, getGatewayToken: () => TOKEN, getSidecarPid: () => sidecar.pid },
    log: (...args) => logs.push(args.map(String).join(" ")),
  };
  const sidecar = { pid: over.pid === undefined ? null : over.pid };
  const mod = create(deps);
  const call = (method, payload) => mod.handlers[method](payload, { sender: SENDER });
  const config = () => calls.filter(c => c.route === "/api/cloud/config");
  return { mod, call, deps, calls, logs, writes, store, prefs, config, sidecar };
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
  const t = setup({ key: KEY, routes: { "POST /api/cloud/test": new Error("ECONNREFUSED") } });
  assert.deepEqual((await t.call("refresh")).models, CURATED);
  const none = setup();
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

test("an unknown pid always posts, because the gateway may be a different one", async () => {
  const t = setup({ key: KEY, pid: null });
  const ready = readySignal(t);
  await ready();
  await ready();
  assert.equal(t.config().length, 2);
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

test("refresh still pushes to a gateway that may not have the config: unknown pid, new pid, failed earlier push", async () => {
  const unknown = setup({ key: KEY, prefs: ON, pid: null });
  await unknown.mod.push();
  await unknown.call("refresh");
  assert.equal(unknown.config().length, 2);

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
    const t = setup({ key: KEY, pid: 4242, routes: { "GET /api/cloud/status": status, "POST /api/cloud/test": keyTestFails("auth") } });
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

// -- start and dispose ----------------------------------------------------------

test("start subscribes to the chat's sidecar-ready signal and pushes when it fires; dispose unsubscribes", async () => {
  const t = setup({ key: KEY });
  const listeners = new Set();
  t.deps.minicpmChat = {
    getSidecarUrl: () => BASE,
    getGatewayToken: () => TOKEN,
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
