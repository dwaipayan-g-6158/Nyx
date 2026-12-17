"use strict";

// A stand-in for the gateway on 127.0.0.1 for smokes (Plan D Task 2): GET /api/health answers
// with the key set of minicpm-sidecar/gateway/server.py's health(), anything else is a 404 JSON
// like FastAPI's. CORS is open as in the real gateway, so a page loaded from file:// can fetch it.
//   const fake = await startFakeSidecar();   // { port, url, close() }
//   process.env.MINICPM_PORT = String(fake.port);

const http = require("node:http");

const HEALTH_KEYS = Object.freeze([
  "ok", "alive", "backend", "accel", "device", "dtype", "model_dir", "model_name",
  "adapter", "persona", "llama_server", "port", "startup_error", "cloud",
]);

function healthBody() {
  return {
    ok: true,
    alive: true,
    backend: "llama.cpp",
    accel: "cpu",
    device: "cpu",
    dtype: "gguf",
    model_dir: null,
    model_name: null,
    adapter: null,
    persona: "default",
    llama_server: null,
    port: null,
    startup_error: null,
    // CloudEngine.status() for a gateway nobody has configured: off, nothing to retry.
    cloud: { enabled: false, configured: false, model: "claude-sonnet-5-5", state: "off", reason: null, retry_in_s: 0 },
  };
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "*",
};

function startFakeSidecar() {
  const server = http.createServer((req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS);
      res.end();
      return;
    }
    const isHealth = req.method === "GET" && new URL(req.url, "http://127.0.0.1").pathname === "/api/health";
    res.writeHead(isHealth ? 200 : 404, { ...CORS, "content-type": "application/json" });
    res.end(JSON.stringify(isHealth ? healthBody() : { detail: "Not Found" }));
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        port,
        url: "http://127.0.0.1:" + port,
        close: () => new Promise((done) => {
          server.close(() => done());
          if (typeof server.closeAllConnections === "function") server.closeAllConnections();
        }),
      });
    });
  });
}

module.exports = { startFakeSidecar, HEALTH_KEYS };
