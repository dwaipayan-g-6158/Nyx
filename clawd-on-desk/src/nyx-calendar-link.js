"use strict";

// The private iCal link of a Zoho calendar, encrypted in <userData>/nyx-calendar.dat. The link
// opens the whole calendar without a sign-in, so it is handled like a password: never logged,
// never sent to a window, and no error thrown here quotes it. Same vault as nyx-cloud-key.js.

const nodeFs = require("node:fs");
const path = require("node:path");
const { createVault } = require("./nyx-vault");

const LINK_FILE = "nyx-calendar.dat";
const LINK_PREFIX = "encrypted:calendar:v1:";
const HOST = /^calendar\.(zoho\.(com|in|eu|jp|sa|com\.au|com\.cn)|zohocloud\.ca|zohocorp\.com)$/;

// The link as it will be fetched, or null when it is not a Zoho Calendar iCal link.
function normalizeFeedUrl(input) {
  const text = typeof input === "string" ? input.trim().replace(/^webcal:\/\//i, "https://") : "";
  if (!text || text.length > 1000 || /\s/.test(text)) return null;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || !HOST.test(url.hostname)) return null;
  if (!/^\/ical\/[^/]{16,}$/.test(url.pathname)) return null;
  return url.href;
}

function createCalendarLink({ dir, safeStorage, windows = process.platform === "win32", fs = nodeFs }) {
  const vault = createVault(dir, safeStorage, windows, { file: LINK_FILE, prefix: LINK_PREFIX });

  function get() {
    try {
      const saved = vault("load");
      if (saved === false || !saved.startsWith(LINK_PREFIX)) return null;
      return normalizeFeedUrl(vault("open", saved.slice(LINK_PREFIX.length)));
    } catch {
      return null;
    }
  }

  function set(link) {
    const url = normalizeFeedUrl(link);
    if (!url) throw new Error("Not a Zoho Calendar iCal link");
    vault("commit", LINK_PREFIX + vault("seal", url));
  }

  function clear() {
    fs.rmSync(path.join(dir, LINK_FILE), { force: true });
  }

  function describe() {
    const url = get();
    return url ? { host: new URL(url).hostname, tail: url.slice(-4) } : null;
  }

  return { get, set, clear, describe };
}

module.exports = { createCalendarLink, normalizeFeedUrl, LINK_FILE, LINK_PREFIX };
