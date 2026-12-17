import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkChunks } from "./check-chunks.mjs";

function dist(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "nyx-chunks-"));
  mkdirSync(join(dir, "assets"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}
const host = (refs: string[]) => "<html><head>" + refs.map((r) => '<script type="module" src="./' + r + '"></script>').join("") + "</head></html>";

describe("checkChunks", () => {
  it("passes when a highlight chunk exists, host.html does not load it and sizes hold", () => {
    const dir = dist({ "host.html": host(["assets/host-a.js"]), "assets/host-a.js": "x", "assets/highlight-b.js": "y" });
    expect(checkChunks(dir).errors).toEqual([]);
  });

  it("fails without a highlight chunk", () => {
    const dir = dist({ "host.html": host(["assets/host-a.js"]), "assets/host-a.js": "x" });
    expect(checkChunks(dir).errors.join()).toMatch(/no highlight-\*\.js chunk/);
  });

  it("fails when host.html references the highlight chunk", () => {
    const dir = dist({ "host.html": host(["assets/host-a.js", "assets/highlight-b.js"]), "assets/host-a.js": "x", "assets/highlight-b.js": "y" });
    expect(checkChunks(dir).errors.join()).toMatch(/host.html loads/);
  });

  it("holds the chat chunk to its own ceiling", () => {
    const dir = dist({ "host.html": host(["assets/host-a.js"]), "assets/host-a.js": "x", "assets/highlight-b.js": "y", "assets/chat-c.js": "z".repeat(5000) + Math.random() });
    expect(checkChunks(dir, { highlight: 1024, chat: 0, other: 1024 }).errors.join()).toMatch(/chat-c.js/);
  });

  it("fails when a chunk is over its gzip ceiling", () => {
    const dir = dist({ "host.html": host(["assets/host-a.js"]), "assets/host-a.js": "x", "assets/highlight-b.js": "y" });
    expect(checkChunks(dir, { highlight: 0, chat: 1024, other: 1024 }).errors.join()).toMatch(/highlight-b.js/);
  });
});
