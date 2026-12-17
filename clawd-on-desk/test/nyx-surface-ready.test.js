"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PROBE_EXPRESSION, isSurfaceRendered } = require("../../scripts/nyx-capture/ready.cjs");

const GOOD = {
  url: "file:///C:/Nyx/resources/app.asar/ui-dist/host.html?surface=hello",
  bridgeSurface: "hello",
  markerSurface: "hello",
  markerChildren: 2,
  text: "Hello from Nyx",
};

test("a mounted surface in the packaged bundle is ok", () => {
  assert.deepEqual(isSurfaceRendered(GOOD, "hello"), { ok: true, reason: "" });
});

test("isSurfaceRendered rejects the data: error page", () => {
  const probe = { url: "data:text/html,x", bridgeSurface: null, markerSurface: null, markerChildren: 0, text: "npm run build:ui" };
  const result = isSurfaceRendered(probe, "hello");
  assert.equal(result.ok, false);
  assert.match(result.reason, /bundle/);
});

test("a page that is not ui-dist/host.html is not the bundle, even when it has a marker", () => {
  const probe = { ...GOOD, url: "file:///C:/Nyx/src/settings.html" };
  assert.match(isSurfaceRendered(probe, "hello").reason, /bundle/);
  const lookalike = { ...GOOD, url: "http://127.0.0.1:5173/ui-dist/host.html?surface=hello" };
  assert.match(isSurfaceRendered(lookalike, "hello").reason, /bundle/);
});

test("a missing marker means the surface did not mount", () => {
  const result = isSurfaceRendered({ ...GOOD, markerSurface: null, markerChildren: 0 }, "hello");
  assert.equal(result.ok, false);
  assert.match(result.reason, /did not mount/);
});

test("a marker without children is empty", () => {
  const result = isSurfaceRendered({ ...GOOD, markerChildren: 0 }, "hello");
  assert.equal(result.ok, false);
  assert.match(result.reason, /empty/);
});

test("a missing preload bridge is reported", () => {
  const result = isSurfaceRendered({ ...GOOD, bridgeSurface: null }, "hello");
  assert.equal(result.ok, false);
  assert.match(result.reason, /preload/);
});

test("a surface that is not the expected one is not ok", () => {
  assert.equal(isSurfaceRendered({ ...GOOD, markerSurface: "chat" }, "hello").ok, false);
  const bridge = isSurfaceRendered({ ...GOOD, bridgeSurface: "chat" }, "hello");
  assert.equal(bridge.ok, false);
  assert.match(bridge.reason, /chat/);
});

test("garbage probes fail closed", () => {
  for (const probe of [null, undefined, "hello", 3, {}]) {
    assert.equal(isSurfaceRendered(probe, "hello").ok, false);
  }
});

test("the probe expression is a self-contained expression that yields the Probe fields", () => {
  assert.equal(typeof PROBE_EXPRESSION, "string");
  const fake = {
    location: { href: GOOD.url },
    nyx: { surface: "hello" },
    document: {
      querySelector: (selector) => {
        assert.equal(selector, "[data-nyx-surface]");
        return { getAttribute: (name) => (name === "data-nyx-surface" ? "hello" : null), childElementCount: 2 };
      },
      body: { innerText: "Hello from Nyx" },
    },
  };
  const run = new Function("window", "document", "location", "return (" + PROBE_EXPRESSION + ");");
  assert.deepEqual(run(fake, fake.document, fake.location), GOOD);
});

test("the probe expression survives a page with no bridge, no marker and no body", () => {
  const fake = { location: { href: "data:text/html,x" }, document: { querySelector: () => null, body: null } };
  const run = new Function("window", "document", "location", "return (" + PROBE_EXPRESSION + ");");
  assert.deepEqual(run(fake, fake.document, fake.location), {
    url: "data:text/html,x", bridgeSurface: null, markerSurface: null, markerChildren: 0, text: "",
  });
});
