"use strict";

// The single main-side entry for nyx-ui surfaces (contract C2): one
// ipcMain.handle("nyx-ui:invoke") that only answers windows the host created.

const CHANNEL = "nyx-ui:invoke";

function label(value) {
  return String(value).slice(0, 64);
}

function registerNyxUiIpc({ ipcMain, host }) {
  if (!ipcMain) throw new Error("registerNyxUiIpc requires ipcMain");
  if (!host) throw new Error("registerNyxUiIpc requires host");
  const domains = new Map();

  ipcMain.handle(CHANNEL, async (event, domain, method, payload) => {
    const sender = event && event.sender;
    if (!host.ownsWebContents(sender)) throw new Error("nyx-ui: sender not allowed");
    const handlers = typeof domain === "string" ? domains.get(domain) : undefined;
    if (!handlers) throw new Error(`nyx-ui: unknown domain ${label(domain)}`);
    const handler = typeof method === "string" ? handlers.get(method) : undefined;
    if (!handler) throw new Error(`nyx-ui: unknown method ${label(domain)}.${label(method)}`);
    return handler(payload, { sender });
  });

  function registerDomain(name, handlers) {
    if (typeof name !== "string" || !name) throw new Error("nyx-ui: domain name must be a non-empty string");
    if (domains.has(name)) throw new Error(`nyx-ui: domain ${name} already registered`);
    const methods = new Map();
    for (const [method, fn] of Object.entries(handlers || {})) {
      if (typeof fn === "function") methods.set(method, fn);
    }
    domains.set(name, methods);
  }

  function dispose() {
    ipcMain.removeHandler(CHANNEL);
    domains.clear();
  }

  return { registerDomain, dispose };
}

module.exports = { registerNyxUiIpc, CHANNEL };
