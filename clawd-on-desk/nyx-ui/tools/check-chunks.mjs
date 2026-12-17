// Checks the chat bundle split (plan A1 Task 6): the highlight.js grammars sit in
// their own highlight-*.js chunk that host.html never loads, and every chunk stays
// under its gzip ceiling.
//   node tools/check-chunks.mjs ../ui-dist
// Ceilings (gzip bytes): the first build measured highlight 27.2 KB and chat 78.3 KB
// (node zlib); each ceiling is that plus 15 percent. Other chunks keep the plan's 350 KB.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const LIMITS = { highlight: 32 * 1024, chat: 90 * 1024, other: 350 * 1024 };

export function checkChunks(dist, limits = LIMITS) {
  const errors = [];
  const sizes = {};
  const assets = join(dist, "assets");
  const files = existsSync(assets) ? readdirSync(assets).filter((f) => f.endsWith(".js")) : [];
  const highlight = files.filter((f) => /^highlight-.*\.js$/.test(f));
  if (!highlight.length) errors.push("no highlight-*.js chunk in " + assets);
  const host = existsSync(join(dist, "host.html")) ? readFileSync(join(dist, "host.html"), "utf8") : "";
  if (!host) errors.push("host.html is missing in " + dist);
  for (const f of highlight) if (host.includes(f)) errors.push("host.html loads " + f + "; it must load on demand");
  for (const f of files) {
    const gz = gzipSync(readFileSync(join(assets, f))).length;
    sizes[f] = gz;
    const limit = highlight.includes(f) ? limits.highlight : /^chat-.*\.js$/.test(f) && limits.chat !== undefined ? limits.chat : limits.other;
    if (gz > limit) errors.push(f + " is " + gz + " bytes gzipped, over " + limit);
  }
  return { errors, sizes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = resolve(process.argv[2] || "../ui-dist");
  const { errors, sizes } = checkChunks(dist);
  for (const [f, n] of Object.entries(sizes).sort((a, b) => b[1] - a[1])) console.log((n / 1024).toFixed(1).padStart(8) + " KB  " + f);
  for (const e of errors) console.error("check-chunks: " + e);
  process.exit(errors.length ? 1 : 0);
}
