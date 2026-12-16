"use strict";

// nyx-ui preload (contract C2). Exposes window.nyx = { surface, invoke, on }.
// This file does not change after Phase 0.

const { contextBridge, ipcRenderer } = require("electron");

const surface = new URLSearchParams(location.search).get("surface") || "";

contextBridge.exposeInMainWorld("nyx", {
  surface,
  invoke: (domain, method, payload) => ipcRenderer.invoke("nyx-ui:invoke", domain, method, payload),
  on: (domain, event, cb) => {
    if (typeof cb !== "function") throw new TypeError("nyx.on needs a callback");
    const listener = (_event, eventDomain, eventName, data) => {
      if (eventDomain === domain && eventName === event) cb(data);
    };
    ipcRenderer.on("nyx-ui:event", listener);
    return () => ipcRenderer.removeListener("nyx-ui:event", listener);
  },
});
