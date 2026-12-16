const { it } = require("node:test");
const assert = require("node:assert");
const { shotName } = require("./shot-name.cjs");

it("builds index-page-title names", () => {
  assert.strictEqual(shotName(0, "Nyx Settings", "file:///C:/app/src/settings.html"), "00-settings-nyx-settings.png");
});
it("slugifies, collapses dashes and caps each part at 40 characters", () => {
  assert.strictEqual(shotName(12, "  A/B  test!! ", "file:///x/minicpm-chat.html?x=1"), "12-minicpm-chat-a-b-test.png");
  assert.ok(shotName(1, "t".repeat(90), "file:///x/a.html").length <= 3 + 40 + 1 + 40 + 4);
});
it("falls back when the page or title slugs are empty", () => {
  assert.strictEqual(shotName(3, "", "file:///x/a.html"), "03-a.png");
  assert.strictEqual(shotName(4, "Chat", "http://127.0.0.1:18765/"), "04-chat.png");
  assert.strictEqual(shotName(5, "", ""), "05-page.png");
});
