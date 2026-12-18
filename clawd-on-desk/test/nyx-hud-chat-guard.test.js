"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHudChatGuard, isChatModuleOpen } = require("../src/nyx-hud-chat-guard");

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

test("isChatModuleOpen reads the chat module's isOpen() whatever its enabled() says", () => {
  // ask and startWithDocument open the new chat window while the nyxUiChat flag is off.
  const flagOff = { enabled: () => false, isOpen: () => true };
  assert.equal(isChatModuleOpen(() => flagOff), true);
  assert.equal(isChatModuleOpen(() => ({ enabled: () => true, isOpen: () => false })), false);
});

test("isChatModuleOpen is false for a missing module, a missing isOpen or a throwing getter or isOpen", () => {
  assert.equal(isChatModuleOpen(() => null), false);
  assert.equal(isChatModuleOpen(() => undefined), false);
  assert.equal(isChatModuleOpen(() => ({})), false);
  assert.equal(isChatModuleOpen(() => { throw new TypeError("modules is undefined"); }), false);
  assert.equal(isChatModuleOpen(() => ({ isOpen: () => { throw new Error("window gone"); } })), false);
});
