"use strict";

// Domain "cloud" (plan: Claude cloud engine, Task 6): the owner's Anthropic API key and Claude
// settings, and the push of that config to the gateway.
//
// The key lives only in <userData>/nyx-cloud.dat (src/nyx-cloud-key.js) and, after a push, in the
// gateway's memory. It is never logged and never returned: getState carries the last four
// characters, and every failure answers with fixed text or the gateway's own fixed sentence,
// never with an error that could echo the key or the gateway token. Settings are written only
// through deps.settingsController. Gateway calls to /api/cloud/config and /api/cloud/test carry
// the per-run token (header X-Nyx-Token) that minicpm-chat.js generated for this host process.
//
// create() reads nothing from deps: this domain registers before main.js has built the chat
// (deps.minicpmChat), so the sidecar URL, the token and the key vault are looked up on first use.
// start() asks the chat to call push() each time the gateway comes up, because a (re)started
// gateway has forgotten the config. That signal also fires for a gateway that is already up (every
// chat-window open), and CloudEngine.configure wipes the sticky failure and the cooldown even for an
// unchanged config, so such a push is skipped when this host's sidecar (same pid) already has
// exactly this config. Anything the owner does is pushed regardless. refresh pushes only what the
// gateway lacks, so opening Settings never wipes a failure or a cooldown the gateway has recorded,
// and while Claude is off it sends nothing at all.
//
// A key, saved or candidate, and the gateway token on this module's own calls (the config push and the
// key test) are only ever POSTed to a gateway that has proved it holds this host's token
// (gatewayIsOurs). The chat window's requests to the gateway port also carry the token and the chat
// text, and they are not checked this way. The proof: a fresh nonce goes out on a request with no
// headers and the answer must be HMAC-SHA256(token, nonce). The proof is asked before each such send
// and is not cached; an unchanged push sends nothing and asks for none. A listener that fails it, or a host with
// no token to check against, gets no push and no key test (both fail like an unreachable gateway).
// getSidecarPid() is null while this host did not start the gateway, and then nothing is sent either.
// The status read carries no key and no token and is unaffected.
//
// The handlers that change what the gateway should hold (connect, disconnect, setModel, setEnabled)
// answer { ok: false, code: "gateway" } when the gateway did not take that change, saying what is
// true: what was saved stays saved, and the owner is told to restart Nyx if it behaves the old way.

const { createHash, createHmac, randomBytes, timingSafeEqual } = require("node:crypto");
const { sidecarUrl } = require("./nyx-sidecar-url");
const { createCloudKey, isValidKey } = require("./nyx-cloud-key");
const { SCHEMA } = require("./prefs");

const ANTHROPIC_URL = "https://api.anthropic.com";
const DEFAULT_MODEL = "claude-sonnet-5-5";
// The same four ids and names as MODEL_LABELS in minicpm-sidecar/gateway/cloud.py.
const CURATED_MODELS = Object.freeze([
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2" },
]);
// Gateway states refresh leaves exactly as the gateway reports them.
const KEPT_AS_IS = new Set(["cooldown", "bad_model", "unavailable"]);
const PUSH_TIMEOUT_MS = 4000;
const STATUS_TIMEOUT_MS = 2000;
// The gateway's own call to Anthropic may take up to a minute; the owner is watching a spinner.
const TEST_TIMEOUT_MS = 30000;

const isModelId = (value) => typeof value === "string" && SCHEMA.nyxCloudModel.validate(value);

async function defaultFetchJson(method, url, body, { headers, timeoutMs = PUSH_TIMEOUT_MS } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let json = null;
  try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}

function defaultResolveProxy(url) {
  return require("electron").session.defaultSession.resolveProxy(url);
}

// What Electron resolved for api.anthropic.com ("PROXY a:8080; DIRECT", "DIRECT", ...) as the
// http(s) proxy URL the gateway accepts, or null for no proxy. Only the first entry counts, and
// SOCKS, credentials, paths and anything odd mean null: the gateway rejects the whole config over
// a proxy string it does not like.
function proxyFromElectron(resolved) {
  if (typeof resolved !== "string") return null;
  const match = /^(PROXY|HTTPS)\s+(\S+)$/i.exec(resolved.split(";")[0].trim());
  if (!match || !/^(?:[a-z0-9.-]+|\[[0-9a-f:.]+\]):\d{1,5}$/i.test(match[2])) return null;
  return (match[1].toUpperCase() === "HTTPS" ? "https://" : "http://") + match[2];
}

const failure = (code, message) => ({ ok: false, code, message });
const gatewayFailure = () => failure("gateway", "Nyx's engine could not check the key just now. Wait a moment, or restart Nyx, and try again.");
const settingNotSaved = () => failure("storage", "The setting could not be saved.");
// The change is saved on this PC but the forced push to the gateway did not land (see pushNow's log line).
const unconfirmed = {
  connect: () => failure("gateway", "The key was saved on this PC, but the chat engine did not confirm it yet. Restart Nyx if Claude does not start answering."),
  disconnect: () => failure("gateway", "The key was removed from this PC, but the chat engine did not confirm it yet. Restart Nyx if Claude keeps answering."),
  setEnabled: () => failure("gateway", "Claude was switched, but the chat engine did not confirm it yet. Restart Nyx if it keeps answering the other way."),
  setModel: () => failure("gateway", "The model was saved, but the chat engine did not confirm it yet. Replies may keep using the old model until it does; restart Nyx if they do."),
};
const SETTINGS_SURFACE = "settings";
const reasonOf = (err) => (err && (err.code || err.name) ? String(err.code || err.name).slice(0, 40) : "error");

function create(deps) {
  let keyStore = null;
  // [{ id, label }] from the last successful key test; null until there is one.
  let testedModels = null;
  let pushes = Promise.resolve();
  // Which sidecar process the gateway last accepted a config on, and a hash of that config (the
  // key is not kept here twice). Null when the last push failed or none was made.
  let lastPush = null;
  let unsubscribe = null;

  const log = (...args) => { if (typeof deps.log === "function") deps.log(...args); };
  const chat = () => deps.minicpmChat || null;
  const fetchJson = (...args) => (deps.fetchJson || defaultFetchJson)(...args);
  const prefs = () => deps.settingsController.getSnapshot() || {};

  function keys() {
    if (!keyStore) {
      keyStore = deps.cloudKey || createCloudKey({
        dir: deps.app.getPath("userData"),
        safeStorage: require("electron").safeStorage,
      });
    }
    return keyStore;
  }

  function gatewayUrl() {
    const host = chat();
    return (host && typeof host.getSidecarUrl === "function" && host.getSidecarUrl()) || sidecarUrl();
  }

  function gatewayToken() {
    const host = chat();
    const token = host && typeof host.getGatewayToken === "function" ? host.getGatewayToken() : null;
    return typeof token === "string" && token ? token : null;
  }

  function tokenHeaders() {
    const token = gatewayToken();
    return token ? { "X-Nyx-Token": token } : {};
  }

  async function proxy() {
    try {
      return proxyFromElectron(await (deps.resolveProxy || defaultResolveProxy)(ANTHROPIC_URL));
    } catch {
      return null;
    }
  }

  const savedModel = (p) => (isModelId(p.nyxCloudModel) ? p.nyxCloudModel : DEFAULT_MODEL);

  async function writePref(key, value) {
    const result = await deps.settingsController.applyUpdate(key, value);
    return !!result && result.status === "ok";
  }

  // -- the gateway ------------------------------------------------------------

  // The pid of the gateway this host started; null while it did not start the one on the port.
  function sidecarPid() {
    const host = chat();
    return (host && typeof host.getSidecarPid === "function" && host.getSidecarPid()) || null;
  }

  // True only when whatever answers on the gateway port holds this host's token. The proof request has
  // no headers, so the token itself is never sent to a listener that has not proved itself. It is asked
  // before each send that carries the key or the token, never cached. A relay to this host's own
  // gateway cannot exist: the gateway owns the fixed port, so a valid proof means the listener is the
  // child this host spawned. Never throws; never logs the token or the proof.
  async function gatewayIsOurs() {
    try {
      const token = gatewayToken();
      if (!token) return false;
      const nonce = randomBytes(16).toString("hex");
      const res = await fetchJson("GET", gatewayUrl() + "/api/cloud/proof?nonce=" + nonce, undefined, { timeoutMs: STATUS_TIMEOUT_MS });
      if (!res || res.status !== 200 || !res.json || typeof res.json.proof !== "string") return false;
      const expected = Buffer.from(createHmac("sha256", token).update("nyx-gateway-proof-v1:" + nonce).digest("hex"));
      const given = Buffer.from(res.json.proof);
      return given.length === expected.length && timingSafeEqual(given, expected);
    } catch {
      return false;
    }
  }

  async function pushNow(force) {
    try {
      const pid = sidecarPid();
      if (pid === null) {
        lastPush = null;
        log("Nyx cloud: the Claude config was not sent: this host did not start the gateway on the port");
        return false;
      }
      const p = prefs();
      const body = {
        enabled: p.nyxCloudEnabled === true,
        api_key: keys().get() || null,
        model: savedModel(p),
        proxy: await proxy(),
      };
      const digest = createHash("sha256").update(JSON.stringify(body)).digest("hex");
      if (!force && lastPush && lastPush.pid === pid && lastPush.digest === digest) return true;
      lastPush = null;
      if (!(await gatewayIsOurs())) {
        log("Nyx cloud: the Claude config was not sent: the gateway on the port did not prove it is the one this host started");
        return false;
      }
      const res = await fetchJson("POST", gatewayUrl() + "/api/cloud/config", body, { headers: tokenHeaders(), timeoutMs: PUSH_TIMEOUT_MS });
      if (res.status === 200 && res.json && res.json.ok === true) {
        lastPush = { pid, digest };
        return true;
      }
      log("Nyx cloud: the gateway did not take the Claude config (HTTP " + res.status + ")");
      return false;
    } catch (err) {
      log("Nyx cloud: the Claude config did not reach the gateway (" + reasonOf(err) + ")");
      return false;
    }
  }

  // One at a time, each reading the settings when its turn comes, so the gateway ends with the latest.
  // Without { force: true } an unchanged config for the same sidecar is not sent again (it resolves true).
  function push({ force = false } = {}) {
    pushes = pushes.then(() => pushNow(force));
    return pushes;
  }

  // The gateway's verdict on a key that is not saved yet: { ok: true, models } or { ok: false, code, message }.
  async function testKey(apiKey) {
    if (sidecarPid() === null) {
      log("Nyx cloud: the key test was not sent: this host did not start the gateway on the port");
      return gatewayFailure();
    }
    if (!(await gatewayIsOurs())) {
      log("Nyx cloud: the key test was not sent: the gateway on the port did not prove it is the one this host started");
      return gatewayFailure();
    }
    let res;
    try {
      res = await fetchJson("POST", gatewayUrl() + "/api/cloud/test", { api_key: apiKey, proxy: await proxy() }, { headers: tokenHeaders(), timeoutMs: TEST_TIMEOUT_MS });
    } catch (err) {
      log("Nyx cloud: the key test did not reach the gateway (" + reasonOf(err) + ")");
      return err && err.name === "TimeoutError" ? failure("timeout", "Anthropic did not answer in time.") : gatewayFailure();
    }
    const answer = res.status === 200 ? res.json : null;
    if (!answer || typeof answer !== "object") {
      log("Nyx cloud: the gateway did not run the key test (HTTP " + res.status + ")");
      return gatewayFailure();
    }
    if (answer.ok === true && Array.isArray(answer.models)) {
      const models = answer.models
        .filter((m) => m && isModelId(m.id))
        .map((m) => ({ id: m.id, label: typeof m.display_name === "string" && m.display_name.trim() ? m.display_name.trim().slice(0, 80) : m.id }));
      return { ok: true, models };
    }
    if (answer.ok === false && typeof answer.code === "string" && typeof answer.message === "string") {
      return failure(answer.code.slice(0, 40), answer.message.slice(0, 200));
    }
    return gatewayFailure();
  }

  async function gatewayStatus() {
    try {
      const res = await fetchJson("GET", gatewayUrl() + "/api/cloud/status", undefined, { timeoutMs: STATUS_TIMEOUT_MS });
      const status = res.status === 200 ? res.json : null;
      if (!status || typeof status !== "object" || typeof status.state !== "string") return null;
      return {
        state: status.state,
        reason: typeof status.reason === "string" ? status.reason : null,
        retryInS: Number.isFinite(status.retry_in_s) ? status.retry_in_s : 0,
      };
    } catch {
      return null;
    }
  }

  // -- handlers ---------------------------------------------------------------

  // A host that cannot name the sender's surface, or throws while trying, answers false (fails closed).
  function isSettingsWindow(context) {
    const sender = context && context.sender;
    const host = deps.host;
    if (!sender || !host || typeof host.getSurfaceForSender !== "function") return false;
    try {
      return host.getSurfaceForSender(sender) === SETTINGS_SURFACE;
    } catch {
      return false;
    }
  }

  // Every handler answers the Settings window only: the key, the switch and the model are not for the
  // chat window (it renders model output) or any other window. deps.host is read at call time.
  function fromSettings(fn) {
    return (payload, context) => {
      if (!isSettingsWindow(context)) throw new Error("Settings window required");
      return fn(payload, context);
    };
  }

  function modelList() {
    const saved = savedModel(prefs());
    const models = (testedModels && testedModels.length ? testedModels : CURATED_MODELS).map((m) => ({ id: m.id, label: m.label }));
    if (!models.some((m) => m.id === saved)) {
      const known = CURATED_MODELS.find((m) => m.id === saved);
      models.unshift({ id: saved, label: known ? known.label : saved });
    }
    return models;
  }

  async function getState() {
    const p = prefs();
    const key = keys().get();
    return {
      enabled: p.nyxCloudEnabled === true,
      configured: !!key,
      keyHint: key ? key.slice(-4) : null,
      model: savedModel(p),
      models: modelList(),
      gateway: await gatewayStatus(),
    };
  }

  // Claude switches on with the first key; replacing a key keeps the owner's on/off choice.
  async function connect(payload) {
    const apiKey = payload && typeof payload.apiKey === "string" ? payload.apiKey.trim() : "";
    if (!apiKey) return failure("invalid", "Enter your Anthropic API key.");
    // A mis-pasted secret (a password, another token) is refused here, before anything is sent to Anthropic.
    if (!isValidKey(apiKey)) return failure("invalid", "That does not look like an Anthropic API key. It starts with sk-ant-.");
    const tested = await testKey(apiKey);
    if (!tested.ok) return tested;
    const hadKey = !!keys().get();
    try {
      keys().set(apiKey);
    } catch (err) {
      log("Nyx cloud: the key was not saved (" + reasonOf(err) + ")");
      return /Secure storage unavailable/.test(String(err && err.message))
        ? failure("storage", "Secure storage is not available on this PC, so the key cannot be saved.")
        : failure("storage", "The key could not be saved on this PC.");
    }
    testedModels = tested.models;
    const switchedOn = hadKey || (await writePref("nyxCloudEnabled", true));
    const pushed = await push({ force: true });
    if (!switchedOn) return failure("storage", "The key was saved, but Claude could not be switched on. Use the switch in Settings.");
    return pushed ? { ok: true, models: modelList() } : unconfirmed.connect();
  }

  async function disconnect() {
    try {
      keys().clear();
    } catch (err) {
      log("Nyx cloud: the key was not removed (" + reasonOf(err) + ")");
      return failure("storage", "The key could not be removed from this PC. Try again in a moment.");
    }
    testedModels = null;
    const switchedOff = await writePref("nyxCloudEnabled", false);
    // A gateway that kept the key is the worse news, so it is reported before an unsaved switch.
    if (!(await push({ force: true }))) return unconfirmed.disconnect();
    return switchedOff ? { ok: true } : failure("storage", "The key was removed, but the setting could not be saved.");
  }

  async function setModel(payload) {
    const model = payload && payload.model;
    if (!isModelId(model)) return failure("model", "That is not a Claude model id.");
    if (!(await writePref("nyxCloudModel", model))) return settingNotSaved();
    return (await push({ force: true })) ? { ok: true } : unconfirmed.setModel();
  }

  async function setEnabled(payload) {
    const enabled = payload && payload.enabled;
    if (typeof enabled !== "boolean") return failure("invalid", "enabled must be true or false.");
    if (enabled && !keys().get()) return failure("nokey", "Add your Anthropic API key first.");
    if (!(await writePref("nyxCloudEnabled", enabled))) return settingNotSaved();
    return (await push({ force: true })) ? { ok: true } : unconfirmed.setEnabled();
  }

  // The owner opened Settings or asked to check again. While Claude is off nothing is sent: the saved
  // key is not tested and no config is pushed, the state is only read (the model list is the last tested
  // one, or the curated four). While it is on the push is never forced: CloudEngine.configure
  // wipes a sticky failure and the cooldown even for an unchanged config, so a gateway that has the
  // config is left alone. The saved key is tested for the model list, and its verdict corrects the
  // gateway block of the returned state in the two cases where the gateway is wrong or stale:
  //  - the test passes but the gateway still shows invalid_key or billing: that failure is disproved,
  //    so one forced push clears it and the status is read again;
  //  - the test fails with auth or billing: the gateway only learns of a bad key when a reply uses
  //    it, so the state says invalid_key or billing now.
  // cooldown, bad_model and unavailable are neither cleared nor overridden; any other test failure
  // (network, timeout, rate_limit, ...) changes nothing.
  async function refresh() {
    if (prefs().nyxCloudEnabled !== true) return getState();
    await push();
    const key = keys().get();
    const tested = key ? await testKey(key) : null;
    if (tested && tested.ok) testedModels = tested.models;
    let state = await getState();
    const gateway = state.gateway;
    if (tested && tested.ok) {
      if (gateway && (gateway.state === "invalid_key" || gateway.state === "billing")) {
        await push({ force: true });
        state = await getState();
      }
    } else if (tested && (tested.code === "auth" || tested.code === "billing")) {
      if (!gateway || !KEPT_AS_IS.has(gateway.state)) {
        state = { ...state, gateway: { ...gateway, state: tested.code === "auth" ? "invalid_key" : "billing", reason: tested.code, retryInS: 0 } };
      }
    }
    return state;
  }

  return {
    handlers: {
      getState: fromSettings(getState),
      connect: fromSettings(connect),
      disconnect: fromSettings(disconnect),
      setModel: fromSettings(setModel),
      setEnabled: fromSettings(setEnabled),
      refresh: fromSettings(refresh),
    },
    // For main.js (nyxUi.modules.cloud) and the chat's ready signal; never throws.
    push,
    start() {
      const host = chat();
      if (unsubscribe || !host || typeof host.onSidecarReady !== "function") return;
      unsubscribe = host.onSidecarReady(() => push());
    },
    dispose() {
      if (!unsubscribe) return;
      try { unsubscribe(); } catch { /* already gone */ }
      unsubscribe = null;
    },
  };
}

module.exports = { create, proxyFromElectron };
