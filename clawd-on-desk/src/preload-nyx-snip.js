"use strict";

// Preload for the snip overlay (sandboxed, contextIsolation on). It exposes
// only the frame listener and the two answers the overlay can give.

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("snipAPI", {
  onFrame: (cb) => {
    if (typeof cb !== "function") return;
    ipcRenderer.on("nyx-snip:frame", (_event, payload) => cb(payload));
  },
  select: (rect) => {
    const r = rect || {};
    ipcRenderer.send("nyx-snip:select", { x: Number(r.x), y: Number(r.y), width: Number(r.width), height: Number(r.height) });
  },
  cancel: () => ipcRenderer.send("nyx-snip:cancel"),
});
