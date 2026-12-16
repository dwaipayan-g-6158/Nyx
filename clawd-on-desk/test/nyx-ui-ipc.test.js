"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { registerNyxUiIpc } = require("../src/nyx-ui-ipc");

function setup() {
  const handlers = new Map();
  const removed = [];
  const ipcMain = {
    handle: (channel, fn) => handlers.set(channel, fn),
    removeHandler: channel => { removed.push(channel); handlers.delete(channel); },
  };
  const own = { id: "own" };
  const host = { ownsWebContents: wc => wc === own };
  const registry = registerNyxUiIpc({ ipcMain, host });
  const invoke = (sender, ...args) => handlers.get("nyx-ui:invoke")({ sender }, ...args);
  return { registry, invoke, own, removed, handlers };
}

test("a sender the host did not create is rejected before any lookup", async () => {
  const { registry, invoke } = setup();
  let called = false;
  registry.registerDomain("app", { getInfo: () => { called = true; } });
  await assert.rejects(invoke({ id: "foreign" }, "app", "getInfo"), /sender not allowed/);
  await assert.rejects(invoke(undefined, "nope", "x"), /sender not allowed/);
  assert.equal(called, false);
});

test("a registered handler's value is returned with payload and sender", async () => {
  const { registry, invoke, own } = setup();
  registry.registerDomain("app", { echo: (payload, ctx) => ({ payload, same: ctx.sender === own }) });
  assert.deepEqual(await invoke(own, "app", "echo", { a: 1 }), { payload: { a: 1 }, same: true });
  registry.registerDomain("slow", { get: async () => 42 });
  assert.equal(await invoke(own, "slow", "get"), 42);
});

test("unknown domains and methods reject, including prototype names", async () => {
  const { registry, invoke, own } = setup();
  registry.registerDomain("app", { getInfo: () => 1 });
  await assert.rejects(invoke(own, "nope", "getInfo"), /unknown domain/);
  await assert.rejects(invoke(own, "__proto__", "getInfo"), /unknown domain/);
  await assert.rejects(invoke(own, 5, "getInfo"), /unknown domain/);
  await assert.rejects(invoke(own, "app", "nope"), /unknown method/);
  await assert.rejects(invoke(own, "app", "constructor"), /unknown method/);
  await assert.rejects(invoke(own, "app", "toString"), /unknown method/);
  await assert.rejects(invoke(own, "app", "__proto__"), /unknown method/);
});

test("registering a domain twice throws", () => {
  const { registry } = setup();
  registry.registerDomain("app", { a: () => 1 });
  assert.throws(() => registry.registerDomain("app", { b: () => 2 }), /already registered/);
});

test("a throwing handler rejects with the same message", async () => {
  const { registry, invoke, own } = setup();
  registry.registerDomain("app", {
    sync: () => { throw new Error("sync boom"); },
    async: async () => { throw new Error("async boom"); },
  });
  await assert.rejects(invoke(own, "app", "sync"), { message: "sync boom" });
  await assert.rejects(invoke(own, "app", "async"), { message: "async boom" });
});

test("dispose removes the channel", () => {
  const { registry, removed, handlers } = setup();
  registry.dispose();
  assert.deepEqual(removed, ["nyx-ui:invoke"]);
  assert.equal(handlers.has("nyx-ui:invoke"), false);
});
