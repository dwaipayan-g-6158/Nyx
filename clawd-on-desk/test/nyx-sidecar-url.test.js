"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert");
const { sidecarUrl } = require("../src/nyx-sidecar-url");

describe("sidecarUrl", () => {
  it("defaults to 18765", () => assert.strictEqual(sidecarUrl({}), "http://127.0.0.1:18765"));
  it("uses MINICPM_PORT when valid", () => assert.strictEqual(sidecarUrl({ MINICPM_PORT: "18790" }), "http://127.0.0.1:18790"));
  it("falls back for garbage, ranges and injection", () => {
    for (const bad of ["abc", "0", "80", "70000", "18765; x", "1e3", " 18790", ""]) {
      assert.strictEqual(sidecarUrl({ MINICPM_PORT: bad }), "http://127.0.0.1:18765", bad);
    }
  });
});
