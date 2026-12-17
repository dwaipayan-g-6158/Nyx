"use strict";

// nyx-ui domain "pets" (plan B Tasks 5 and 9).
//   getDrop()                       files of the last pet drop, for the dropcard
//   galleryList({ query, offset, limit, refresh })
//   galleryPreview({ slug })        -> { dataUrl }
//   galleryInstall({ slug })        -> { status, themeId?, message? }
//
// main.js routes a drop through nyx-drop-router.classifyDrop() and, for a
// dropcard result, calls nyxUi.modules.pets.dropStore.put(files) before it
// opens the dropcard surface. Gallery installs go through codex-pet-main's
// importFromUrl, read late from deps.codexPetMain (object or getter).

const { createDropStore } = require("./nyx-drop-router");
const { createPetGallery } = require("./nyx-pet-gallery");
const { downloadHttpsBuffer } = require("./codex-pet-importer");

function create(deps, options = {}) {
  const dropStore = options.dropStore || createDropStore();
  let gallery = options.gallery || null;

  function resolveCodexPetMain() {
    const value = deps && deps.codexPetMain;
    return typeof value === "function" ? value() : value || null;
  }

  async function importFromUrl(url, importOptions) {
    const codexPetMain = resolveCodexPetMain();
    if (!codexPetMain || typeof codexPetMain.importFromUrl !== "function") {
      return { status: "error", message: "pet import is not ready yet" };
    }
    return codexPetMain.importFromUrl(url, importOptions);
  }

  function getGallery() {
    if (!gallery) {
      gallery = createPetGallery({ download: downloadHttpsBuffer, importFromUrl });
    }
    return gallery;
  }

  function slugOf(payload) {
    const slug = typeof payload === "string" ? payload : payload && payload.slug;
    if (typeof slug !== "string" || !slug) throw new Error("a pet slug is required");
    return slug;
  }

  return {
    handlers: {
      getDrop: () => dropStore.take(),
      galleryList: (payload) => getGallery().list(payload || {}),
      galleryPreview: (payload) => getGallery().preview(slugOf(payload)),
      galleryInstall: (payload) => getGallery().install(slugOf(payload)),
    },
    dropStore,
    getGallery,
    importFromUrl,
  };
}

module.exports = { create };
