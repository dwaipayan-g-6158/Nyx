"use strict";

// Radial quick-action menu (plan A3 Task 11). The nyx-ui host creates and destroys the
// window; this centres it on the pet, closes it on blur, and serves the "More" list that
// mirrors the native pet menu (mini mode, sleep, hide, send to display, start on login,
// dashboard, quit). "Auto-approve all agent permissions" is deliberately not offered here.
// Module conventions: docs/superpowers/plans/SEAMS.md (create(deps) reads nothing).

const { armBlurClose } = require("./nyx-ui-transient");
const { getSurface } = require("./nyx-ui-surfaces");

const SURFACE = "radial";
const FALLBACK_WORK_AREA = Object.freeze({ x: 0, y: 0, width: 1280, height: 800 });

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);
const isPoint = (point) => !!point && isFiniteNumber(point.x) && isFiniteNumber(point.y);
const isRect = (rect) => isPoint(rect) && isFiniteNumber(rect.width) && isFiniteNumber(rect.height) && rect.width > 0 && rect.height > 0;

// The window centred on the pet, pushed back inside the work area. No edge margin: the
// ring has its own padding. A work area smaller than the window pins it to its top left.
function radialBounds(pet, size, workArea) {
  const fit = (start, length, areaStart, areaLength) => {
    const max = areaStart + areaLength - length;
    return Math.round(Math.max(areaStart, Math.min(start, max)));
  };
  return {
    x: fit(pet.x + pet.width / 2 - size.width / 2, size.width, workArea.x, workArea.width),
    y: fit(pet.y + pet.height / 2 - size.height / 2, size.height, workArea.y, workArea.height),
    width: size.width,
    height: size.height,
  };
}

function createRadialController(options = {}) {
  const { host, screen } = options;
  if (!host) throw new Error("createRadialController requires host");
  if (!screen) throw new Error("createRadialController requires screen");
  const getPetBounds = options.getPetBounds || (() => null);
  const def = getSurface(SURFACE);
  const size = options.size || { width: def.width, height: def.height };
  // Told where the ring went (the pet steps aside for it). A failing hook never stops the ring.
  const onPlaced = typeof options.onPlaced === "function" ? options.onPlaced : null;

  let win = null;
  let blurGuard = null;

  function live() {
    return win && !win.isDestroyed() && host.isOpen(SURFACE) ? win : null;
  }

  function disarm() {
    if (blurGuard) blurGuard.dispose();
    blurGuard = null;
  }

  function onClosed() {
    disarm();
    win = null;
  }

  function close() {
    disarm();
    if (live()) host.close(SURFACE);
  }

  function workAreaAt(point) {
    const display = point ? screen.getDisplayNearestPoint(point) : screen.getPrimaryDisplay();
    return display && isRect(display.workArea) ? display.workArea : FALLBACK_WORK_AREA;
  }

  // Where the ring goes: on the pet; without a pet, on the anchor; else mid-screen.
  function placement(anchor) {
    let pet = null;
    try { pet = getPetBounds(); } catch { pet = null; }
    pet = isRect(pet) ? pet : null;
    const point = isPoint(anchor) ? { x: anchor.x, y: anchor.y } : pet ? { x: pet.x + pet.width / 2, y: pet.y + pet.height / 2 } : null;
    const workArea = workAreaAt(point);
    const target = pet
      || (point ? { x: point.x - 1, y: point.y - 1, width: 2, height: 2 } : { x: workArea.x + workArea.width / 2 - 1, y: workArea.y + workArea.height / 2 - 1, width: 2, height: 2 });
    return radialBounds(target, size, workArea);
  }

  // A second call closes the menu, like the shortcut that toggles the palette.
  function open(anchor) {
    if (live()) {
      close();
      return "closed";
    }
    const bounds = placement(anchor);
    const next = host.open(SURFACE);
    if (win !== next) {
      disarm();
      win = next;
      next.on("closed", onClosed);
    }
    // The host shows the window on ready-to-show, after this synchronous placement.
    next.setBounds(bounds);
    if (onPlaced) {
      try { onPlaced({ ...bounds }); } catch { /* the ring is open either way */ }
    }
    disarm();
    blurGuard = armBlurClose(SURFACE, next, close);
    return "opened";
  }

  return { open, close };
}

// The entries of the native pet menu that the ring has no button for. list() returns plain
// data for the page; the click closures of the latest list stay here, keyed by id, and
// run(id) calls the stored one, so a click does what its label said when it was listed.
function createMoreEntries({ getMenu, getMenuCtx, screen, openBriefs, getCare, beforeRun }) {
  let clicks = new Map();

  function build() {
    const menu = typeof getMenu === "function" ? getMenu() : null;
    const ctx = typeof getMenuCtx === "function" ? getMenuCtx() : null;
    if (!menu || !ctx) throw new Error("The menu is not ready yet");
    const t = menu.t;
    const stored = new Map();
    const entries = [];
    const add = (id, label, run, extra = {}) => {
      const entry = { id, label, enabled: extra.enabled !== false, ...(extra.checked === undefined ? {} : { checked: extra.checked }) };
      stored.set(id, { run, entry });
      return entry;
    };

    const mini = menu.buildMiniModeMenuItem();
    entries.push(add("mini", mini.label, mini.click, { enabled: mini.enabled }));
    entries.push(add("dnd", ctx.doNotDisturb ? t("wake") : t("sleep"), ctx.doNotDisturb ? () => ctx.disableDoNotDisturb() : () => ctx.enableDoNotDisturb()));
    entries.push(add("hide", ctx.petHidden ? t("showPet") : t("hidePet"), () => ctx.togglePetVisibility()));

    const displays = screen.getAllDisplays();
    if (displays.length > 1 && !ctx.getMiniMode()) {
      const children = menu.buildDisplaySubmenu(displays).map((item, index) => add("display:" + index, item.label, item.click, { enabled: item.enabled }));
      const parent = add("display", t("sendToDisplay"), null);
      parent.children = children;
      entries.push(parent);
    }

    entries.push(add("pin", t("pinPet"), () => { ctx.petPinned = !ctx.petPinned; }, { checked: !!ctx.petPinned }));
    // The focus timer (nyx-ui-care.js), English like the call briefs below.
    const care = typeof getCare === "function" ? getCare() : null;
    if (care) {
      entries.push(care.focus()
        ? add("focus", "Stop focus", () => care.handlers.stopFocus())
        : add("focus", "Focus for 25 minutes", () => care.handlers.startFocus({ minutes: 25 })));
    }
    entries.push(add("login", t("startOnLogin"), () => { ctx.openAtLogin = !ctx.openAtLogin; }, { checked: !!ctx.openAtLogin }));
    // Plan C2 Task 8: the ring is full, so the call-brief viewer lives here (English until translated).
    if (typeof openBriefs === "function") entries.push(add("calls", "Call briefs", () => openBriefs()));
    entries.push(add("dashboard", t("openDashboard"), () => { if (typeof ctx.openDashboard === "function") ctx.openDashboard(); }));
    entries.push(add("quit", t("quit"), () => menu.requestAppQuit()));
    return { stored, entries };
  }

  function list() {
    const built = build();
    clicks = built.stored;
    return built.entries;
  }

  function run(id) {
    if (typeof id !== "string") throw new Error("Unknown menu entry");
    if (!clicks.has(id)) list();
    const found = clicks.get(id);
    if (!found) throw new Error("Unknown menu entry: " + id.slice(0, 40));
    if (!found.entry.enabled) throw new Error(found.entry.label + " is disabled");
    if (!found.run) throw new Error(found.entry.label + " is not an action; choose one of its options");
    if (typeof beforeRun === "function") {
      try { beforeRun(id); } catch { /* the action runs either way */ }
    }
    found.run();
  }

  return { list, run };
}

// These entries move or remove the pet: it must be home first, so mini mode, a display change or a restart never
// remembers the spot it hopped to. The other entries let it hop back while they run.
const MOVES_THE_PET = /^(mini|hide|quit|display:\d+)$/;

function create(deps) {
  // Late reads: main.js builds the host, the screen and the menu around registration.
  const lateHost = {
    open: (id) => deps.host.open(id),
    close: (id) => deps.host.close(id),
    isOpen: (id) => deps.host.isOpen(id),
  };
  const lateScreen = {
    getAllDisplays: () => deps.screen.getAllDisplays(),
    getPrimaryDisplay: () => deps.screen.getPrimaryDisplay(),
    getDisplayNearestPoint: (point) => deps.screen.getDisplayNearestPoint(point),
  };
  const controller = createRadialController({
    host: lateHost,
    screen: lateScreen,
    getPetBounds: () => (typeof deps.getPetBounds === "function" ? deps.getPetBounds() : null),
    onPlaced: (bounds) => { if (typeof deps.onRadialPlaced === "function") deps.onRadialPlaced(bounds); },
  });
  const more = createMoreEntries({
    getMenu: () => (typeof deps.getMenu === "function" ? deps.getMenu() : null),
    getMenuCtx: () => (typeof deps.getMenuCtx === "function" ? deps.getMenuCtx() : null),
    screen: lateScreen,
    openBriefs: () => { lateHost.open("brief"); },
    getCare: () => (typeof deps.getCare === "function" ? deps.getCare() : null),
    beforeRun: (id) => { if (MOVES_THE_PET.test(id) && typeof deps.beforeRadialAction === "function") deps.beforeRadialAction(id); },
  });
  return {
    handlers: {
      getMore: () => more.list(),
      run: (payload) => {
        more.run(payload && payload.id);
      },
    },
    // For main.js: openRadial(anchor) from the pet's long press.
    open: (anchor) => controller.open(anchor),
    close: () => controller.close(),
    controller,
  };
}

module.exports = { create, createRadialController, createMoreEntries, radialBounds, SURFACE };
