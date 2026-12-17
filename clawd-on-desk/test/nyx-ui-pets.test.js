"use strict";

const test = require("node:test");
const assert = require("node:assert");

const domain = require("../src/nyx-ui-pets");

function trapDeps() {
  return new Proxy({}, { get(_t, key) { throw new Error("create touched deps." + String(key)); } });
}

test("create(deps) touches nothing and returns the pets handlers", () => {
  const instance = domain.create(trapDeps());
  for (const name of ["getDrop", "listInstalled", "galleryList", "galleryPreview", "galleryInstall"]) {
    assert.strictEqual(typeof instance.handlers[name], "function", name);
  }
  assert.strictEqual(typeof instance.dropStore.put, "function");
});

test("getDrop returns what main.js put in the drop store", () => {
  const instance = domain.create({});
  const files = [{ path: "C:\\a.pdf", name: "a.pdf", ext: ".pdf", kind: "document", sizeBytes: 1, tooLarge: false }];
  instance.dropStore.put(files);
  assert.deepStrictEqual(instance.handlers.getDrop(), files);
  assert.deepStrictEqual(instance.handlers.getDrop(), []);
});

test("gallery handlers use an injected gallery", async () => {
  const calls = [];
  const gallery = {
    list: async (q) => { calls.push(["list", q]); return { total: 0, pets: [] }; },
    preview: async (slug) => { calls.push(["preview", slug]); return { dataUrl: "data:image/webp;base64,AA" }; },
    install: async (slug) => { calls.push(["install", slug]); return { status: "ok", themeId: "codex-pet-x" }; },
  };
  const instance = domain.create({}, { gallery });
  await instance.handlers.galleryList({ query: "cat" });
  await instance.handlers.galleryPreview({ slug: "x" });
  assert.deepStrictEqual(await instance.handlers.galleryInstall({ slug: "x" }), { status: "ok", themeId: "codex-pet-x" });
  assert.deepStrictEqual(calls, [["list", { query: "cat" }], ["preview", "x"], ["install", "x"]]);
});

test("install reports an error while codex-pet-main is not available", async () => {
  const instance = domain.create({ codexPetMain: null });
  const gallery = instance.getGallery();
  assert.strictEqual(typeof gallery.list, "function");
  const result = await instance.importFromUrl("https://assets.petdex.dev/pets/x/zip.zip");
  assert.strictEqual(result.status, "error");
  assert.match(result.message, /not ready/);
});

test("importFromUrl reads deps.codexPetMain late, as an object or a getter", async () => {
  const seen = [];
  const cpm = { importFromUrl: async (url, opts) => { seen.push(url); if (opts) seen.push(opts); return { status: "ok", themeId: "t" }; } };
  const viaObject = domain.create({ codexPetMain: cpm });
  assert.deepStrictEqual(await viaObject.importFromUrl("u1"), { status: "ok", themeId: "t" });
  const viaGetter = domain.create({ codexPetMain: () => cpm });
  await viaGetter.importFromUrl("u2", { fetchBuffer: "fb" });
  assert.deepStrictEqual(seen, ["u1", "u2", { fetchBuffer: "fb" }]);
});

test("listInstalled maps the theme list for Settings and reads deps late", () => {
  const themes = [
    { id: "cyber-cat", name: "Cyber Cat", builtin: true, previewFileUrl: "file:///x.png" },
    { id: "codex-pet-yuki", name: { en: "Yuki", ja: "yuki-ja" }, builtin: false },
    { id: "no-name", builtin: false },
    { id: "", name: "blank id" },
    null,
  ];
  const instance = domain.create({ listPets: () => themes });
  assert.deepStrictEqual(instance.handlers.listInstalled(), [
    { id: "cyber-cat", name: "Cyber Cat", builtin: true },
    { id: "codex-pet-yuki", name: "Yuki", builtin: false },
    { id: "no-name", name: "no-name", builtin: false },
  ]);
  assert.deepStrictEqual(domain.create({}).handlers.listInstalled(), []);
  assert.deepStrictEqual(domain.create({ listPets: () => "nope" }).handlers.listInstalled(), []);
});
