"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const galleryMod = require("../src/nyx-pet-gallery");

const FIXTURE = fs.readFileSync(path.join(__dirname, "fixtures", "petdex", "manifest-sample.json"));

function fakeClock() {
  let t = 1000;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => t,
    setTimeoutFn: (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: t + ms }); return id; },
    clearTimeoutFn: (id) => timers.delete(id),
    advance(ms) {
      t += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.at <= t) { timers.delete(id); timer.fn(); }
      }
    },
    timers,
  };
}

function makeGallery(overrides = {}) {
  const clock = fakeClock();
  const downloads = [];
  const installs = [];
  const gallery = galleryMod.createPetGallery({
    download: async (url, opts) => { downloads.push({ url, opts }); return FIXTURE; },
    importFromUrl: async (url) => { installs.push(url); return { status: "ok", themeId: "codex-pet-homelander" }; },
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
    ...overrides,
  });
  return { gallery, clock, downloads, installs };
}

test("constants match the plan", () => {
  assert.strictEqual(galleryMod.MANIFEST_URL, "https://petdex.dev/api/manifest");
  assert.strictEqual(galleryMod.ASSET_HOST, "assets.petdex.dev");
  assert.strictEqual(galleryMod.MAX_MANIFEST_BYTES, 8388608);
  assert.strictEqual(galleryMod.DEADLINE_MS, 20000);
  assert.strictEqual(galleryMod.CACHE_MS, 600000);
});

test("(a) the fixture parses to four exact pets, one of them v2", () => {
  const parsed = galleryMod.parsePetdexManifest(JSON.parse(FIXTURE.toString("utf8")));
  assert.strictEqual(parsed.total, 5477);
  assert.strictEqual(parsed.generatedAt, "2026-12-16T23:40:08.331Z");
  assert.strictEqual(parsed.pets.length, 4);
  assert.deepStrictEqual(parsed.pets[0], {
    slug: "homelander",
    displayName: "Homelander",
    kind: "character",
    submittedBy: "Serhat",
    zipUrl: "https://assets.petdex.dev/pets/homelander-dbbb6a60a484/zip.zip",
    spritesheetUrl: "https://assets.petdex.dev/pets/homelander-dbbb6a60a484/sprite.webp",
    atlasVersion: 1,
  });
  assert.deepStrictEqual(parsed.pets.filter((p) => p.atlasVersion === 2).map((p) => p.slug), ["sakiko-pixel-pet"]);
});

test("(b) hostile entries are dropped", () => {
  const good = JSON.parse(FIXTURE.toString("utf8")).pets[0];
  const parsed = galleryMod.parsePetdexManifest({
    generatedAt: "x",
    total: 6,
    pets: [
      { ...good, slug: "other-host", zipUrl: "https://evil.example/pets/a/zip.zip" },
      { ...good, slug: "plain-http", zipUrl: "http://assets.petdex.dev/pets/a/zip.zip" },
      { ...good, slug: "not-zip", zipUrl: "https://assets.petdex.dev/pets/a/zip.exe" },
      { ...good, slug: undefined },
      { ...good, slug: "../../x" },
      { ...good, slug: "userinfo", zipUrl: "https://user@assets.petdex.dev/pets/a/zip.zip" },
      null,
      { ...good, slug: "fine" },
    ],
  });
  assert.deepStrictEqual(parsed.pets.map((p) => p.slug), ["fine"]);
  assert.deepStrictEqual(galleryMod.parsePetdexManifest(null).pets, []);
});

test("(c) list searches, caps the limit and caches for ten minutes", async () => {
  const { gallery, clock, downloads } = makeGallery();
  const found = await gallery.list({ query: "homel" });
  assert.deepStrictEqual(found.pets.map((p) => p.displayName), ["Homelander"]);
  const capped = await gallery.list({ limit: 500 });
  assert.strictEqual(capped.limit, 60);
  assert.strictEqual(capped.pets.length, 4);
  const page = await gallery.list({ offset: 2, limit: 1 });
  assert.deepStrictEqual(page.pets.map((p) => p.slug), ["red-panda"]);
  assert.strictEqual(page.total, 4);
  assert.strictEqual(downloads.length, 1);
  clock.advance(599999);
  await gallery.list({});
  assert.strictEqual(downloads.length, 1);
  clock.advance(1);
  await gallery.list({});
  assert.strictEqual(downloads.length, 2);
  await gallery.list({ refresh: true });
  assert.strictEqual(downloads.length, 3);
});

test("(d) constructing the gallery downloads nothing", () => {
  const { downloads } = makeGallery();
  assert.strictEqual(downloads.length, 0);
});

test("(e) the manifest download is capped and has a total deadline", async () => {
  const { gallery, downloads } = makeGallery();
  await gallery.list({});
  assert.strictEqual(downloads[0].url, galleryMod.MANIFEST_URL);
  assert.strictEqual(downloads[0].opts.maxBytes, 8388608);

  const clock = fakeClock();
  const pending = galleryMod.createPetGallery({
    download: () => new Promise(() => {}),
    importFromUrl: async () => ({}),
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  const listing = pending.list({});
  clock.advance(20000);
  await assert.rejects(listing, /timed out/);

  const oversize = makeGallery({ download: async () => Buffer.alloc(8388609) }).gallery;
  await assert.rejects(oversize.list({}), /exceeds/);
  const rejecting = makeGallery({ download: async () => { throw new Error("Codex Pet download exceeds 8388608 bytes"); } }).gallery;
  await assert.rejects(rejecting.list({}), /exceeds/);
});

test("the deadline timer is cleared once the download settles", async () => {
  const { gallery, clock } = makeGallery();
  await gallery.list({});
  assert.strictEqual(clock.timers.size, 0);
});

test("(f) install passes the zipUrl to importFromUrl; unknown slugs error", async () => {
  const { gallery, installs } = makeGallery();
  const ok = await gallery.install("homelander");
  assert.deepStrictEqual(ok, { status: "ok", themeId: "codex-pet-homelander" });
  assert.deepStrictEqual(installs, ["https://assets.petdex.dev/pets/homelander-dbbb6a60a484/zip.zip"]);
  const unknown = await gallery.install("nope");
  assert.strictEqual(unknown.status, "error");
  assert.match(unknown.message, /unknown pet/);
  const failing = makeGallery({ importFromUrl: async () => { throw new Error("boom"); } }).gallery;
  assert.deepStrictEqual(await failing.install("homelander"), { status: "error", message: "boom" });
});

test("install downloads through a deadline-wrapped fetchBuffer", async () => {
  const clock = fakeClock();
  const installed = [];
  const gallery = galleryMod.createPetGallery({
    download: (url) => (url === galleryMod.MANIFEST_URL ? Promise.resolve(FIXTURE) : new Promise(() => {})),
    importFromUrl: async (url, options) => {
      const buf = await options.fetchBuffer(url, { maxBytes: 25 * 1024 * 1024, kind: "zip" });
      installed.push(buf);
      return { status: "ok" };
    },
    now: clock.now,
    setTimeoutFn: clock.setTimeoutFn,
    clearTimeoutFn: clock.clearTimeoutFn,
  });
  await gallery.list({});
  const pending = gallery.install("homelander");
  await new Promise((r) => setImmediate(r));
  clock.advance(20000);
  const result = await pending;
  assert.strictEqual(result.status, "error");
  assert.match(result.message, /timed out/);
  assert.strictEqual(installed.length, 0);
});

test("install's fetchBuffer passes the importer's byte cap to the download", async () => {
  const seen = [];
  const { gallery } = makeGallery({
    download: async (url, opts) => { seen.push({ url, opts }); return FIXTURE; },
    importFromUrl: async (url, options) => { await options.fetchBuffer(url, { maxBytes: 123 }); return { status: "ok" }; },
  });
  await gallery.install("homelander");
  assert.strictEqual(seen[1].opts.maxBytes, 123);
});

test("(g) preview downloads the sheet under 16 MiB as a data URL", async () => {
  const sheet = Buffer.from("RIFFxxxxWEBP");
  const seen = [];
  const { gallery } = makeGallery({
    download: async (url, opts) => { seen.push({ url, opts }); return url === galleryMod.MANIFEST_URL ? FIXTURE : sheet; },
  });
  const { dataUrl } = await gallery.preview("red-panda");
  assert.strictEqual(dataUrl, "data:image/webp;base64," + sheet.toString("base64"));
  assert.strictEqual(seen[1].url, "https://assets.petdex.dev/pets/red-panda-92e0542b04d2/sprite.webp");
  assert.strictEqual(seen[1].opts.maxBytes, 16777216);
  await assert.rejects(gallery.preview("nope"), /unknown pet/);
});
