const { describe, it } = require("node:test");
const assert = require("node:assert");
const { parseOpenArgs } = require("../src/nyx-dev-open");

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
  it("returns an empty list when the flag is absent or empty", () => {
    assert.deepStrictEqual(parseOpenArgs(["--other"]), []);
    assert.deepStrictEqual(parseOpenArgs(["--nyx-open="]), []);
  });
});
