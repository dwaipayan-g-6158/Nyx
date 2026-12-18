"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { startFakeSidecar, HEALTH_KEYS } = require("./nyx-fake-sidecar");
const { sidecarUrl } = require("../src/nyx-sidecar-url");

// The keys the gateway's /api/health returns (minicpm-sidecar/gateway/server.py).
const GATEWAY_KEYS = ["ok", "alive", "backend", "accel", "device", "dtype", "model_dir", "model_name", "adapter", "persona", "llama_server", "port", "startup_error", "cloud"];

test("health answers with exactly the gateway's keys and ok true", async () => {
  const fake = await startFakeSidecar();
  try {
    const res = await fetch(fake.url + "/api/health");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), [...GATEWAY_KEYS].sort());
    assert.deepEqual([...HEALTH_KEYS].sort(), [...GATEWAY_KEYS].sort());
    assert.equal(body.ok, true);
  } finally {
    await fake.close();
  }
});

test("the key set is the one gateway/server.py returns", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "..", "minicpm-sidecar", "gateway", "server.py"), "utf8");
  const start = source.indexOf("async def health()");
  assert.ok(start > 0, "health() not found in server.py");
  const literal = source.slice(source.indexOf("return {", start), source.indexOf("\n        }", start));
  const keys = [...literal.matchAll(/^\s+"([a-z_]+)":/gm)].map((m) => m[1]);
  assert.deepEqual(keys.sort(), [...HEALTH_KEYS].sort());
});

test("any other path is a 404 JSON", async () => {
  const fake = await startFakeSidecar();
  try {
    const res = await fetch(fake.url + "/nope");
    assert.equal(res.status, 404);
    assert.match(res.headers.get("content-type"), /application\/json/);
    assert.deepEqual(await res.json(), { detail: "Not Found" });
    const post = await fetch(fake.url + "/api/health", { method: "POST" });
    assert.equal(post.status, 404);
  } finally {
    await fake.close();
  }
});

test("CORS is open, including the preflight, so a file:// page can fetch it", async () => {
  const fake = await startFakeSidecar();
  try {
    const pre = await fetch(fake.url + "/api/chat", { method: "OPTIONS" });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), "*");
    const get = await fetch(fake.url + "/api/health");
    assert.equal(get.headers.get("access-control-allow-origin"), "*");
  } finally {
    await fake.close();
  }
});

test("MINICPM_PORT makes sidecarUrl equal the fake's url", async () => {
  const fake = await startFakeSidecar();
  try {
    assert.ok(fake.port >= 1024, "sidecarUrl ignores ports below 1024");
    assert.equal(sidecarUrl({ MINICPM_PORT: String(fake.port) }), fake.url);
  } finally {
    await fake.close();
  }
});

test("close frees the port", async () => {
  const fake = await startFakeSidecar();
  await fake.close();
  await new Promise((resolve, reject) => {
    const socket = net.connect(fake.port, "127.0.0.1");
    socket.once("connect", () => { socket.destroy(); reject(new Error("still listening")); });
    socket.once("error", (err) => { assert.equal(err.code, "ECONNREFUSED"); resolve(); });
  });
  const again = net.createServer();
  await new Promise((resolve, reject) => { again.once("error", reject); again.listen(fake.port, "127.0.0.1", resolve); });
  await new Promise((resolve) => again.close(resolve));
});
