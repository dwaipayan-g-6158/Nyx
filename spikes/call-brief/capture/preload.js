"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("captureApi", {
  info: () => ipcRenderer.invoke("capture:info"),
  begin: (payload) => ipcRenderer.invoke("capture:begin", payload),
  started: (payload) => ipcRenderer.invoke("capture:started", payload),
  pcm: (batch) => ipcRenderer.send("capture:pcm", batch),
  end: () => ipcRenderer.invoke("capture:end"),
  abort: (reason) => ipcRenderer.invoke("capture:abort", reason),
  onState: (cb) => ipcRenderer.on("capture:state", (_event, state) => cb(state)),
});
