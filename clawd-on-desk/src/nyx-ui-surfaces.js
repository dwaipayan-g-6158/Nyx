"use strict";

// Surface definitions for the nyx-ui window host (contract C4). One entry per
// surface id; each team edits only its own entry.
//
// Fields: width, height, frame, transparent, alwaysOnTop,
// anchor ("pet" | "center" | "cursor"), idleCloseMs, material ("none" |
// "mica" | "acrylic"), and optional resizable, minWidth, minHeight (passed to
// BrowserWindow only when set; Electron's default is resizable) and partition
// (webPreferences.partition, an isolated in-memory session when it has no
// "persist:" prefix), backgroundThrottling (webPreferences, when set), showInactive (true shows the window without taking focus), skipTaskbar (true keeps the window out of the
// Windows taskbar: the overlays that belong to the pet, not the windows the owner keeps open) and fadeOutMs (the window fades out that long before it
// is destroyed; the host drops it from its open surfaces at once). An entry with
// external: true has no nyx-ui window: the host calls the opener registered
// with host.registerOpener(id, fn) instead.
//
// Transparent windows cannot be resized in Electron, so transparent surfaces
// set resizable: false (integrator choice; the plans leave it open).

function surface(def) {
  return Object.freeze(def);
}

const SURFACES = Object.freeze({
  hello: surface({
    width: 420,
    height: 300,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 180000,
    material: "none",
  }),
  // Plan A1 R2 (reconciliation 4: opaque, frameless, resizable). The chat's
  // window controller re-places it by the old bubble side rules.
  chat: surface({
    width: 440,
    height: 380,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 600000,
    material: "none",
    resizable: true,
    minWidth: 360,
    minHeight: 240,
    skipTaskbar: true,
  }),
  // Plan A2 Task 6. resizable and the minimum size are integrator choices.
  settings: surface({
    width: 920,
    height: 640,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 180000,
    material: "mica",
    resizable: true,
    minWidth: 720,
    minHeight: 520,
  }),
  // The vanilla settings window (src/settings.html), reachable as a surface id
  // (A2 Request 4). main.js registers its opener; it has no nyx-ui page.
  "classic-settings": surface({ external: true }),
  // Plan A2 Task 6: six hours, so the idle timer never closes it mid-download.
  // resizable: false is an integrator choice (fixed wizard layout).
  onboarding: surface({
    width: 840,
    height: 620,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 21600000,
    material: "mica",
    resizable: false,
  }),
  // Plan A3 Task 8.
  palette: surface({
    width: 640,
    height: 420,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    anchor: "center",
    idleCloseMs: 1800000,
    material: "none",
    resizable: false,
    skipTaskbar: true,
  }),
  // Plan A3 Task 11; the radial controller re-centres it on the pet.
  radial: surface({
    width: 380,
    height: 380,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 15000,
    material: "none",
    resizable: false,
    skipTaskbar: true,
    fadeOutMs: 140, // the ring fades out instead of vanishing; see nyx-ui-host.js startFade
  }),
  // Plan B Task 6.
  dropcard: surface({
    width: 340,
    height: 280,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 60000,
    material: "none",
    resizable: false,
    skipTaskbar: true,
  }),
  // Plan B Task 10. resizable and the minimum size are integrator choices.
  gallery: surface({
    width: 720,
    height: 560,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 180000,
    material: "mica",
    resizable: true,
    minWidth: 560,
    minHeight: 420,
  }),
  // Plan C2 Task 2 (request 2): the recording pill. It shrinks and grows itself
  // through app.setSize, so resizable stays false for the user; the isolated
  // partition keeps its media permissions apart from the other surfaces. The pill
  // can hide to the tray mid-call, so a hidden page must keep full speed.
  call: surface({
    width: 360,
    height: 320,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 120000,
    material: "none",
    resizable: false,
    partition: "nyx-call",
    backgroundThrottling: false,
    skipTaskbar: true,
  }),
  // The Reminders window (bug list 12): a standard window the owner keeps open or comes back to, with a taskbar button like
  // Settings. It opens centred; openWindow (nyx-ui-tasks.js) can open it on particular tasks.
  reminders: surface({
    width: 560,
    height: 660,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 600000,
    material: "mica",
    resizable: true,
    minWidth: 420,
    minHeight: 480,
  }),
  // The meeting reminder card (nyx-ui-calendar.js). It opens without taking the keyboard, so a key meant for
  // another window can't join a meeting. The domain closes it, at the latest ten minutes after it opened.
  meeting: surface({
    width: 360,
    height: 220,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 1800000,
    material: "none",
    resizable: false,
    skipTaskbar: true,
    showInactive: true,
  }),
  // The card for the owner's own reminders (nyx-ui-tasks.js), beside the pet like the meeting card.
  due: surface({
    width: 360,
    height: 128,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 1800000,
    material: "none",
    resizable: false,
    skipTaskbar: true,
    showInactive: true,
  }),
  // The care card (nyx-ui-care.js): a break, water, or welcome back. The domain closes it after two minutes at most.
  care: surface({
    width: 360,
    height: 160,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    anchor: "pet",
    idleCloseMs: 1800000,
    material: "none",
    resizable: false,
    skipTaskbar: true,
    showInactive: true,
  }),
  // Plan C2 Task 6 (request 2): the call-brief window.
  brief: surface({
    width: 960,
    height: 680,
    frame: true,
    transparent: false,
    alwaysOnTop: false,
    anchor: "center",
    idleCloseMs: 600000,
    material: "mica",
    resizable: true,
    minWidth: 760,
    minHeight: 520,
  }),
});

function getSurface(id) {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(SURFACES, id) ? SURFACES[id] : null;
}

module.exports = { SURFACES, getSurface };
