// Fails the UI build when the bundle is missing or carries an inline <script>,
// which the CSP in host.html (script-src 'self') would block, leaving a blank window.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export function findInlineScripts(html) {
  let count = 0;
  for (const match of html.matchAll(/<script\b([^>]*)>/gi)) {
    if (!/\bsrc\s*=/i.test(match[1])) count += 1;
  }
  return count;
}

function main(argv) {
  const target = argv[2];
  if (!target) {
    console.error("usage: node tools/check-dist.mjs <path-to-host.html>");
    return 1;
  }
  const file = resolve(target);
  if (!existsSync(file)) {
    console.error(`check-dist: ${file} is missing; run npm run build:ui`);
    return 1;
  }
  const inline = findInlineScripts(readFileSync(file, "utf8"));
  if (inline > 0) {
    console.error(`check-dist: ${inline} inline script(s) in ${file}; the CSP would block them`);
    return 1;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv));
}
