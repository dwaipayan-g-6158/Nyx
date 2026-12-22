"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createCalendarLink, normalizeFeedUrl, LINK_FILE } = require("../src/nyx-calendar-link");

const URL_OK = "https://calendar.zoho.in/ical/0123456789abcdef0123456789abcdef";
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(Buffer.from(s).map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from(b.map((x) => x ^ 0x5a)).toString(),
};

function store() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-cal-"));
  return { dir, link: createCalendarLink({ dir, safeStorage, windows: false }) };
}

test("only a private Zoho Calendar iCal link is accepted", () => {
  assert.equal(normalizeFeedUrl("  " + URL_OK + " "), URL_OK);
  assert.equal(normalizeFeedUrl(URL_OK.replace("https:", "webcal:")), URL_OK);
  assert.equal(normalizeFeedUrl("https://calendar.zoho.com.au/ical/0123456789abcdef0123").startsWith("https://"), true);
  for (const bad of [
    "", null, URL_OK.replace("https:", "http:"), "https://calendar.google.com/ical/0123456789abcdef",
    "https://calendar.zoho.in.evil.example/ical/0123456789abcdef", "https://calendar.zoho.in/html/0123456789abcdef",
    "https://a:b@calendar.zoho.in/ical/0123456789abcdef", "https://calendar.zoho.in:444/ical/0123456789abcdef",
    "https://calendar.zoho.in/ical/", URL_OK + "\nX",
  ]) assert.equal(normalizeFeedUrl(bad), null, String(bad));
});

test("the link is stored encrypted, described by host and last four, and removed by clear", () => {
  const { dir, link } = store();
  assert.equal(link.get(), null);
  assert.equal(link.describe(), null);
  link.set(URL_OK);
  assert.equal(link.get(), URL_OK);
  assert.deepEqual(link.describe(), { host: "calendar.zoho.in", tail: "cdef" });
  const saved = fs.readFileSync(path.join(dir, LINK_FILE), "utf8");
  assert.ok(!saved.includes("zoho") && !saved.includes("0123456789"), "the file holds no readable link");
  link.clear();
  assert.equal(link.get(), null);
  assert.equal(fs.existsSync(path.join(dir, LINK_FILE)), false);
});

test("a refused link is not saved, and the error does not quote it", () => {
  const { dir, link } = store();
  assert.throws(() => link.set("https://evil.example/secret-token"), (err) => !/secret-token/.test(err.message));
  assert.equal(fs.existsSync(path.join(dir, LINK_FILE)), false);
});
