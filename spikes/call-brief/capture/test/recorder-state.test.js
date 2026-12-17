"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createRecorderState, createDisplayMediaHandler } = require("../recorder-state");

const click = { type: "click", isTrusted: true };

test("a trusted click starts recording and shows the indicator", () => {
  const r = createRecorderState();
  assert.equal(r.state, "idle");
  assert.equal(r.indicatorVisible(), false);
  assert.equal(r.start(click), true);
  assert.equal(r.state, "recording");
  assert.equal(r.indicatorVisible(), true);
  assert.equal(r.start(click), false, "a second start is refused");
  assert.equal(r.state, "recording");
});

test("no recording without a real click", () => {
  const r = createRecorderState();
  assert.equal(r.start({ type: "click", isTrusted: false }), false);
  assert.equal(r.start({ type: "focus", isTrusted: true }), false);
  assert.equal(r.start(undefined), false);
  assert.equal(r.state, "idle");
  assert.equal(r.indicatorVisible(), false);
});

test("stop hides the indicator and the first click is the only one", () => {
  const r = createRecorderState();
  assert.equal(r.stop(), false, "stop from idle does nothing");
  assert.equal(r.state, "idle");
  r.start(click);
  assert.equal(r.stop(), true);
  assert.equal(r.state, "stopped");
  assert.equal(r.indicatorVisible(), false);
  assert.equal(r.start(click), false);
  assert.equal(r.stop(), false);
});

const sources = [{ id: "screen:0:0", name: "Screen 1" }, { id: "screen:1:0", name: "Screen 2" }];

function run(handler, request) {
  const calls = [];
  const done = handler(request, (arg) => calls.push(arg));
  return Promise.resolve(done).then(() => calls);
}

test("the display handler denies without a user gesture or permission", async () => {
  let asked = 0;
  const getSources = () => { asked += 1; return Promise.resolve(sources); };
  const noGesture = createDisplayMediaHandler({ getSources, allow: () => true });
  assert.deepEqual(await run(noGesture, { userGesture: false }), [null]);
  const notAllowed = createDisplayMediaHandler({ getSources, allow: () => false });
  assert.deepEqual(await run(notAllowed, { userGesture: true }), [null]);
  assert.equal(asked, 0, "screens are not even enumerated when denied");
});

test("the display handler grants the first screen with loopback audio", async () => {
  const handler = createDisplayMediaHandler({ getSources: () => Promise.resolve(sources), allow: () => true });
  const calls = await run(handler, { userGesture: true });
  assert.deepEqual(calls, [{ video: sources[0], audio: "loopback" }]);
});

test("the display handler denies when no screen can be listed", async () => {
  const empty = createDisplayMediaHandler({ getSources: () => Promise.resolve([]), allow: () => true });
  assert.deepEqual(await run(empty, { userGesture: true }), [null]);
  const broken = createDisplayMediaHandler({ getSources: () => Promise.reject(new Error("no")), allow: () => true });
  assert.deepEqual(await run(broken, { userGesture: true }), [null]);
});
