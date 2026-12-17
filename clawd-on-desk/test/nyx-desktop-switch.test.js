"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
  KEY,
  desktopChord,
  pressChord,
  registerDesktopSwitch,
} = require("../src/nyx-desktop-switch");

function recorder(failOn) {
  const calls = [];
  const keyEvent = (vk, scan, flags) => {
    calls.push([vk, flags]);
    if (failOn && failOn(vk, flags, calls.length)) throw new Error("keybd_event failed");
  };
  return { calls, keyEvent };
}

describe("desktopChord", () => {
  it("maps prev and next to Win+Ctrl+Left and Win+Ctrl+Right", () => {
    assert.deepStrictEqual(desktopChord("prev"), { modifiers: [KEY.LWIN, KEY.CONTROL], key: KEY.LEFT });
    assert.deepStrictEqual(desktopChord("next"), { modifiers: [KEY.LWIN, KEY.CONTROL], key: KEY.RIGHT });
  });

  it("rejects anything else", () => {
    for (const bad of ["", "up", "PREV", null, undefined, 3, {}]) assert.strictEqual(desktopChord(bad), null);
  });
});

describe("pressChord", () => {
  it("presses modifiers, taps the arrow with the extended-key flag, then releases in reverse", () => {
    const { calls, keyEvent } = recorder();
    pressChord(keyEvent, desktopChord("next"));
    assert.deepStrictEqual(calls, [
      [KEY.LWIN, 1], [KEY.CONTROL, 0],
      [KEY.RIGHT, 1], [KEY.RIGHT, 3],
      [KEY.CONTROL, 2], [KEY.LWIN, 3],
    ]);
  });

  it("still releases every pressed modifier when the arrow press throws", () => {
    const { calls, keyEvent } = recorder((vk) => vk === KEY.LEFT);
    assert.throws(() => pressChord(keyEvent, desktopChord("prev")), /keybd_event failed/);
    assert.deepStrictEqual(calls.slice(-2), [[KEY.CONTROL, 2], [KEY.LWIN, 3]]);
  });

  it("releases only the modifiers that went down when a modifier press throws", () => {
    const { calls, keyEvent } = recorder((vk) => vk === KEY.CONTROL);
    assert.throws(() => pressChord(keyEvent, desktopChord("prev")), /keybd_event failed/);
    assert.deepStrictEqual(calls, [[KEY.LWIN, 1], [KEY.CONTROL, 0], [KEY.LWIN, 3]]);
  });
});

describe("registerDesktopSwitch", () => {
  function setup(keyEvent) {
    const handlers = new Map();
    const hudContents = { id: "hud" };
    const ipcMain = { handle: (channel, fn) => handlers.set(channel, fn) };
    registerDesktopSwitch({ ipcMain, getHudWebContents: () => hudContents, loadKeyEvent: () => keyEvent });
    return { handler: handlers.get("session-hud:desktop"), hudContents };
  }

  it("sends the chord only for the HUD window and a valid direction", () => {
    const { calls, keyEvent } = recorder();
    const { handler, hudContents } = setup(keyEvent);
    assert.strictEqual(typeof handler, "function");
    handler({ sender: hudContents }, "prev");
    assert.strictEqual(calls.length, 6);
  });

  it("throws and sends nothing for another window or a bad direction", () => {
    const { calls, keyEvent } = recorder();
    const { handler, hudContents } = setup(keyEvent);
    assert.throws(() => handler({ sender: { id: "other" } }, "prev"), /HUD only/);
    assert.throws(() => handler({ sender: hudContents }, "sideways"), /direction/);
    assert.strictEqual(calls.length, 0);
  });
});
