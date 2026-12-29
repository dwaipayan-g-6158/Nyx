const assert = require("node:assert");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const { describe, it } = require("node:test");

const { i18n } = require("../src/i18n");
const { createPetLife } = require("../src/nyx-pet-life");

const MENU_MODULE_PATH = require.resolve("../src/menu");

function loadMenuWithElectron(fakeElectron, fakeTaskbar = null) {
  delete require.cache[MENU_MODULE_PATH];
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === "electron") return fakeElectron;
    if (fakeTaskbar && request === "./taskbar") return fakeTaskbar;
    return originalLoad.apply(this, arguments);
  };
  try {
    return require("../src/menu");
  } finally {
    Module._load = originalLoad;
  }
}

function fakeElectron() {
  return {
    app: { quit: () => {}, setActivationPolicy: () => {}, dock: { show: () => {}, hide: () => {} } },
    BrowserWindow: function BrowserWindow() {},
    Menu: {
      buildFromTemplate(template) {
        return { template };
      },
    },
    Tray: function Tray() {},
    nativeImage: {
      createFromPath() {
        return {
          resize() { return this; },
          setTemplateImage() {},
        };
      },
    },
    screen: {
      getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }],
      getCursorScreenPoint: () => ({ x: 0, y: 0 }),
      getDisplayNearestPoint: () => ({ id: 1 }),
    },
  };
}

function buildBaseCtx(overrides = {}) {
  return {
    win: { isDestroyed: () => false },
    sessions: new Map(),
    currentSize: "P:15",
    doNotDisturb: false,
    lang: "en",
    showTray: true,
    showDock: true,
    openAtLogin: false,
    bubbleFollowPet: false,
    hideBubbles: false,
    soundMuted: false,
    menuOpen: false,
    tray: null,
    contextMenuOwner: null,
    contextMenu: null,
    isQuitting: false,
    petHidden: false,
    getMiniMode: () => false,
    getMiniTransitioning: () => false,
    getDisableMiniMode: () => false,
    getActiveThemeCapabilities: () => ({ miniMode: true }),
    openDashboard: () => {},
    openSettingsWindow: () => {},
    togglePetVisibility: () => {},
    bringPetToPrimaryDisplay: () => {},
    enableDoNotDisturb: () => {},
    disableDoNotDisturb: () => {},
    enterMiniViaMenu: () => {},
    exitMiniMode: () => {},
    miniHandleResize: () => false,
    getPetWindowBounds: () => ({ x: 10, y: 20, width: 120, height: 120 }),
    applyPetWindowBounds: () => {},
    getCurrentPixelSize: () => ({ width: 200, height: 200 }),
    isProportionalMode: () => true,
    repositionBubbles: () => {},
    syncHitWin: () => {},
    flushRuntimeStateToPrefs: () => {},
    reapplyMacVisibility: () => {},
    clampToScreenVisual: (x, y) => ({ x, y }),
    ...overrides,
  };
}

describe("context menu hide pet action (#460)", () => {
  it("exposes a Hide Pet item right before Quit that toggles visibility", () => {
    const initMenu = loadMenuWithElectron(fakeElectron());
    let toggles = 0;
    const ctx = buildBaseCtx({
      togglePetVisibility: () => { toggles += 1; },
    });

    const menu = initMenu(ctx);
    menu.buildContextMenu();

    const labels = ctx.contextMenu.template.map((item) => item.label);
    const hideIdx = labels.indexOf("Hide Pet");
    const quitIdx = labels.indexOf("Quit");
    assert.ok(hideIdx !== -1, "context menu should expose Hide Pet");
    assert.strictEqual(quitIdx, labels.length - 1, "Quit should stay the last item");
    assert.strictEqual(hideIdx, quitIdx - 2, "Hide Pet should sit just above Quit");
    assert.strictEqual(ctx.contextMenu.template[hideIdx + 1].type, "separator");

    ctx.contextMenu.template[hideIdx].click();
    assert.strictEqual(toggles, 1);
  });

  it("labels the item Show Pet while the pet is hidden", () => {
    const initMenu = loadMenuWithElectron(fakeElectron());
    const ctx = buildBaseCtx({ petHidden: true });

    const menu = initMenu(ctx);
    menu.buildContextMenu();

    const labels = ctx.contextMenu.template.map((item) => item.label);
    assert.ok(labels.includes("Show Pet"), "hidden pet should flip the label to Show Pet");
    assert.ok(!labels.includes("Hide Pet"));
  });

  it("popup close callback does not resurrect a pet the menu just hid", () => {
    let ownerWindow = null;
    const electron = fakeElectron();
    electron.BrowserWindow = function BrowserWindow() {
      ownerWindow = {
        isDestroyed: () => false,
        loadURL: () => {},
        on: () => {},
        setBounds: () => {},
        show: () => {},
        focus: () => {},
        hide: () => {},
      };
      return ownerWindow;
    };
    const keepCalls = [];
    const initMenu = loadMenuWithElectron(electron, {
      keepOutOfTaskbar: (win) => keepCalls.push(win),
    });

    let restoredPet = false;
    const ctx = buildBaseCtx({
      win: {
        isDestroyed: () => false,
        showInactive: () => { restoredPet = true; },
        setAlwaysOnTop: () => {},
      },
    });

    initMenu(ctx).popupMenuAt({
      popup({ callback }) {
        // Simulate the Hide Pet click landing before the close callback.
        ctx.petHidden = true;
        callback();
      },
    });

    assert.strictEqual(restoredPet, false, "hidden pet must stay hidden after the menu closes");
    assert.deepStrictEqual(keepCalls, [ownerWindow], "only the owner window should be re-asserted");
  });
});

describe("Find me in the pet's menus (petlife tier C)", () => {
  function tray() {
    return { contextMenu: null, setContextMenu(m) { this.contextMenu = m; }, setToolTip() {} };
  }

  it("shows Find me right after Sleep in the context menu and calls findMe", () => {
    const initMenu = loadMenuWithElectron(fakeElectron());
    let calls = 0;
    const ctx = buildBaseCtx({ findMe: () => { calls += 1; }, canFindMe: () => true });
    initMenu(ctx).buildContextMenu();
    const items = ctx.contextMenu.template;
    const sleep = items.findIndex((item) => item.label === "Sleep (Do Not Disturb)");
    assert.ok(sleep !== -1);
    assert.strictEqual(items[sleep + 1].label, "Find me");
    assert.notStrictEqual(items[sleep + 1].enabled, false);
    items[sleep + 1].click();
    assert.strictEqual(calls, 1);
  });

  it("offers Stay here as a checkbox in the context menu and writes petPinned", () => {
    const ctx = buildBaseCtx({ petPinned: false });
    loadMenuWithElectron(fakeElectron())(ctx).buildContextMenu();
    const item = ctx.contextMenu.template.find((i) => i.label === "Stay here");
    assert.ok(item, "listed");
    assert.strictEqual(item.checked, false);
    item.click({ checked: true });
    assert.strictEqual(ctx.petPinned, true);
  });

  it("disables Find me while canFindMe says no, and leaves it out of a context that has no findMe", () => {
    const initMenu = loadMenuWithElectron(fakeElectron());
    const off = buildBaseCtx({ findMe: () => {}, canFindMe: () => false });
    initMenu(off).buildContextMenu();
    assert.strictEqual(off.contextMenu.template.find((item) => item.label === "Find me").enabled, false);
    const none = buildBaseCtx();
    initMenu(none).buildContextMenu();
    assert.ok(!none.contextMenu.template.some((item) => item.label === "Find me"));
  });

  it("greys Find me out while the pet is tired or still, in both menus, and brings it back", () => {
    let menu = null;
    const life = createPetLife({ modeChanged: () => menu.rebuildAllMenus() });
    const ctx = buildBaseCtx({ tray: tray(), findMe: () => {}, canFindMe: () => life.canHide() });
    menu = loadMenuWithElectron(fakeElectron())(ctx);
    menu.rebuildAllMenus();
    const enabled = () => [ctx.contextMenu, ctx.tray.contextMenu].map((m) => m.template.find((item) => item.label === "Find me").enabled);
    assert.deepStrictEqual(enabled(), [true, true]);
    life.setTired(true, { x: 1, y: 1 });
    assert.deepStrictEqual(enabled(), [false, false]);
    life.setTired(false);
    assert.deepStrictEqual(enabled(), [true, true]);
    life.setStill(true);
    assert.deepStrictEqual(enabled(), [false, false]);
    life.setStill(false);
    assert.deepStrictEqual(enabled(), [true, true]);
    const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
    assert.match(main, /canFindMe: \(\) => .*nyxPetLife\.canHide\(\)/);
    assert.match(main, /modeChanged: \(\) => rebuildAllMenus\(\)/);
  });

  it("shows Find me right after Sleep in the tray menu too", () => {
    const initMenu = loadMenuWithElectron(fakeElectron());
    let calls = 0;
    const ctx = buildBaseCtx({ tray: tray(), findMe: () => { calls += 1; }, canFindMe: () => true });
    initMenu(ctx).buildTrayMenu();
    const items = ctx.tray.contextMenu.template;
    const sleep = items.findIndex((item) => item.label === "Sleep (Do Not Disturb)");
    assert.ok(sleep !== -1);
    assert.strictEqual(items[sleep + 1].label, "Find me");
    items[sleep + 1].click();
    assert.strictEqual(calls, 1);
  });

  it("speaks Korean and Japanese", () => {
    const initMenu = loadMenuWithElectron(fakeElectron());
    for (const lang of ["ko", "ja"]) {
      const ctx = buildBaseCtx({ lang, findMe: () => {}, canFindMe: () => true });
      initMenu(ctx).buildContextMenu();
      const labels = ctx.contextMenu.template.map((item) => item.label);
      assert.ok(i18n[lang].findMe, lang + " defines the label");
      assert.ok(labels.includes(i18n[lang].findMe), lang + " shows its own label");
      assert.ok(!labels.includes("Find me"), lang + " does not show the English one");
    }
  });
});
