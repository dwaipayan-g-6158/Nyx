"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const metadata = require("../src/product-metadata");
const { create } = require("../src/nyx-ui-advanced");

function setup({ chat, openPath } = {}) {
  const opened = [];
  const shellOpened = [];
  const deps = {
    app: { getVersion: () => "0.19.2" },
    shell: { openPath: openPath || (async (dir) => { shellOpened.push(dir); return ""; }) },
    settingsWindowRuntime: { open: () => { opened.push("classic"); } },
    minicpmChat: chat === undefined
      ? { getSidecarUrl: () => "http://127.0.0.1:18790", getLogsDir: () => "C:/Users/me/AppData/Roaming/nyx/logs" }
      : chat,
  };
  return { handlers: create(deps).handlers, opened, shellOpened };
}

test("the advanced domain exposes openClassic, getDiagnostics, openLogsFolder and getAbout", () => {
  assert.deepStrictEqual(Object.keys(setup().handlers).sort(), ["getAbout", "getDiagnostics", "openClassic", "openLogsFolder"]);
});

test("openClassic opens the classic settings window once", () => {
  const { handlers, opened } = setup();
  assert.strictEqual(handlers.openClassic(), undefined);
  assert.deepStrictEqual(opened, ["classic"]);
});

test("getDiagnostics reports versions, the OS, the sidecar URL and the logs folder", () => {
  const d = setup().handlers.getDiagnostics();
  assert.deepStrictEqual(Object.keys(d).sort(), ["appVersion", "electron", "logsDir", "os", "sidecarUrl"]);
  assert.strictEqual(d.appVersion, "0.19.2");
  assert.strictEqual(d.electron, process.versions.electron || "n/a");
  assert.match(d.os, /\S/);
  assert.strictEqual(d.sidecarUrl, "http://127.0.0.1:18790");
  assert.strictEqual(d.logsDir, "C:/Users/me/AppData/Roaming/nyx/logs");
});

test("getDiagnostics falls back to the configured sidecar URL and no logs folder without a chat", () => {
  const d = setup({ chat: null }).handlers.getDiagnostics();
  assert.match(d.sidecarUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.strictEqual(d.logsDir, null);
});

test("openLogsFolder opens the folder and reports failures", async () => {
  const good = setup();
  assert.deepStrictEqual(await good.handlers.openLogsFolder(), { ok: true });
  assert.deepStrictEqual(good.shellOpened, ["C:/Users/me/AppData/Roaming/nyx/logs"]);
  const failing = setup({ openPath: async () => "The system cannot find the path specified." });
  assert.deepStrictEqual(await failing.handlers.openLogsFolder(), { ok: false, error: "The system cannot find the path specified." });
  const throwing = setup({ openPath: async () => { throw new Error("denied"); } });
  assert.deepStrictEqual(await throwing.handlers.openLogsFolder(), { ok: false, error: "denied" });
});

test("openLogsFolder with no logs folder is not ok", async () => {
  const r = await setup({ chat: { getSidecarUrl: () => "http://127.0.0.1:18765", getLogsDir: () => null } }).handlers.openLogsFolder();
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /logs/i);
  assert.strictEqual((await setup({ chat: null }).handlers.openLogsFolder()).ok, false);
});

test("getAbout matches settings:get-about-info", () => {
  assert.deepStrictEqual(setup().handlers.getAbout(), {
    version: "0.19.2",
    appName: metadata.appDisplayName,
    repoUrl: metadata.repoUrl,
    license: metadata.licenseId,
    copyright: metadata.copyrightLine,
  });
});

test("create(deps) touches nothing in deps", () => {
  const trap = new Proxy({}, { get() { throw new Error("deps read during create"); } });
  assert.strictEqual(typeof create(trap).handlers.getAbout, "function");
});
