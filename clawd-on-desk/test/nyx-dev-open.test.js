const { describe, it } = require("node:test");
const assert = require("node:assert");
const { parseOpenArgs, routeDevOpen } = require("../src/nyx-dev-open");

describe("parseOpenArgs", () => {
  it("returns ids from --nyx-open in order", () => {
    assert.deepStrictEqual(parseOpenArgs(["x", "--nyx-open=chat,settings"]), ["chat", "settings"]);
  });
  it("merges repeated flags and drops duplicates", () => {
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open=chat", "--nyx-open=chat,hello"]), ["chat", "hello"]);
  });
  it("drops ids with invalid characters or uppercase", () => {
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open=Bad Id,ok,,UP"]), ["ok"]);
  });
  it("accepts a ui: prefix for nyx-ui surfaces and keeps bare ids distinct", () => {
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open=ui:chat,chat,ui:classic-settings"]), ["ui:chat", "chat", "ui:classic-settings"]);
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open=ui:,UI:chat,ui:Chat,ui:ui:x,x:chat"]), []);
  });
  it("returns an empty list when the flag is absent or empty", () => {
    assert.deepStrictEqual(parseOpenArgs(["--other"]), []);
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open="]), []);
  });
});

describe("routeDevOpen", () => {
  function make() {
    const calls = [];
    const handlers = {
      ui: (id) => { calls.push(["ui", id]); return "ui"; },
      legacy: { chat: () => { calls.push(["legacy", "chat"]); return "old-chat"; } },
      fallback: (id) => { calls.push(["fallback", id]); return "fallback"; },
    };
    return { calls, handlers };
  }
  it("sends ui:<id> to the nyx-ui host", () => {
    const { calls, handlers } = make();
    assert.strictEqual(routeDevOpen("ui:chat", handlers), "ui");
    assert.deepStrictEqual(calls, [["ui", "chat"]]);
  });
  it("keeps bare ids on the old openers, then the fallback", () => {
    const { calls, handlers } = make();
    assert.strictEqual(routeDevOpen("chat", handlers), "old-chat");
    assert.strictEqual(routeDevOpen("hello", handlers), "fallback");
    assert.deepStrictEqual(calls, [["legacy", "chat"], ["fallback", "hello"]]);
  });
  it("does not treat inherited properties as legacy openers", () => {
    const { calls, handlers } = make();
    routeDevOpen("constructor", handlers);
    assert.deepStrictEqual(calls, [["fallback", "constructor"]]);
  });
});
