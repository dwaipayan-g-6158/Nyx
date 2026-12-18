"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHudChatGuard } = require("../src/nyx-hud-chat-guard");

test("onChatOpen calls clearReveal then syncHud, in that order", () => {
  const calls = [];
  const hud = { clearReveal: () => calls.push("clearReveal") };
  const guard = createHudChatGuard({
    getHud: () => hud,
    syncHud: () => calls.push("syncHud"),
    isChatOpen: () => false,
  });
  guard.onChatOpen();
  assert.deepEqual(calls, ["clearReveal", "syncHud"]);
});

test("onChatOpen still syncs when getHud returns null or clearReveal is missing", () => {
  for (const hud of [null, undefined, {}]) {
    const calls = [];
    const guard = createHudChatGuard({
      getHud: () => hud,
      syncHud: () => calls.push("syncHud"),
      isChatOpen: () => false,
    });
    guard.onChatOpen();
    assert.deepEqual(calls, ["syncHud"]);
  }
});

test("getHud throwing does not throw out of onChatOpen", () => {
  const calls = [];
  const guard = createHudChatGuard({
    getHud: () => { throw new ReferenceError("Cannot access '_sessionHud' before initialization"); },
    syncHud: () => calls.push("syncHud"),
    isChatOpen: () => false,
  });
  assert.doesNotThrow(() => guard.onChatOpen());
  assert.deepEqual(calls, ["syncHud"]);
});

test("allowReveal is false while isChatOpen() is true and true otherwise", () => {
  let open = false;
  const guard = createHudChatGuard({ getHud: () => null, syncHud: () => {}, isChatOpen: () => open });
  assert.equal(guard.allowReveal(), true);
  open = true;
  assert.equal(guard.allowReveal(), false);
  open = false;
  assert.equal(guard.allowReveal(), true);
});
