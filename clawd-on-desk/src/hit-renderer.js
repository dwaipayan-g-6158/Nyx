// --- Input window: pointer capture, drag, click detection ---
// This is the "controller" — all input decisions happen here.
// Render window is pure "view" — receives reaction commands via IPC relay.

const area = document.getElementById("hit-area");

// ── Theme config (injected via preload-hit.js additionalArguments) ──
let tc = window.hitThemeConfig || {};
let _reactions = (tc && tc.reactions) || {};

// ── Platform (injected via preload-hit.js additionalArguments) ──
const isMac = !!(window.hitPlatform && window.hitPlatform.isMac);

// Theme switch: IPC push overrides additionalArguments
if (window.hitAPI && window.hitAPI.onThemeConfig) {
  window.hitAPI.onThemeConfig((cfg) => {
    tc = cfg || {};
    _reactions = (tc && tc.reactions) || {};
  });
}

// --- State synced from main ---
let currentSvg = null;
let currentState = null;
let miniMode = false;
let dndEnabled = false;
let tiredPose = false; // Nyx: the "roam" art is a tired pet's pose, which a poke may interrupt

window.hitAPI.onStateSync((data) => {
  if (data.currentSvg !== undefined) currentSvg = data.currentSvg;
  if (data.currentState !== undefined) currentState = data.currentState;
  if (data.miniMode !== undefined) {
    miniMode = data.miniMode;
    area.style.cursor = miniMode ? "default" : "";
  }
  if (data.dndEnabled !== undefined) dndEnabled = data.dndEnabled;
  if (data.tiredPose !== undefined) tiredPose = data.tiredPose;
});

// --- Drag state ---
let isDragging = false;
let didDrag = false;
let mouseDownX, mouseDownY;
let lastDragClientX;
let dragReactionDirection = null;
let dragMoveRAF = null;
const DRAG_THRESHOLD = 3;

// --- Reaction state (tracked here to gate input) ---
let isReacting = false;
let isDragReacting = false;

// Cancel signal from main (e.g. state change). Drops a pending rapid-click
// reaction; a pending single (chat) or double (voice) click still resolves.
window.hitAPI.onCancelReaction(() => {
  petGestures.cancelBurst();
  isReacting = false;
  isDragReacting = false;
  dragReactionDirection = null;
});

function queueDragMove() {
  if (dragMoveRAF !== null) return;
  dragMoveRAF = requestAnimationFrame(() => {
    dragMoveRAF = null;
    if (!isDragging) return;
    window.hitAPI.dragMove();
  });
}

function clearQueuedDragMove() {
  if (dragMoveRAF === null) return;
  cancelAnimationFrame(dragMoveRAF);
  dragMoveRAF = null;
}

// --- Pointer handlers ---
area.addEventListener("pointerdown", (e) => {
  cancelHoverDwell();
  if (e.button === 0) {
    if (miniMode) { didDrag = false; return; }
    petGestures.pointerDown(e.clientX, e.clientY, { x: e.screenX, y: e.screenY });
    area.setPointerCapture(e.pointerId);
    isDragging = true;
    didDrag = false;
    mouseDownX = e.clientX;
    mouseDownY = e.clientY;
    lastDragClientX = e.clientX;
    dragReactionDirection = null;
    window.hitAPI.dragLock(true);
    area.classList.add("dragging");
  }
});

document.addEventListener("pointermove", (e) => {
  if (isDragging) {
    petGestures.pointerMove(e.clientX, e.clientY);
    if (!didDrag) {
      const totalDx = e.clientX - mouseDownX;
      const totalDy = e.clientY - mouseDownY;
      if (Math.abs(totalDx) > DRAG_THRESHOLD || Math.abs(totalDy) > DRAG_THRESHOLD) {
        didDrag = true;
        startDragReaction(totalDx < 0 ? "left" : (totalDx > 0 ? "right" : null));
      }
    } else {
      const stepDx = e.clientX - lastDragClientX;
      if (stepDx !== 0) startDragReaction(stepDx < 0 ? "left" : "right");
    }
    lastDragClientX = e.clientX;
    queueDragMove();
  }
});

function stopDrag() {
  if (!isDragging) return;
  clearQueuedDragMove();
  isDragging = false;
  window.hitAPI.dragLock(false);
  area.classList.remove("dragging");
  if (didDrag) {
    window.hitAPI.dragEnd();
  }
  endDragReaction();
}

document.addEventListener("pointerup", (e) => {
  if (e.button !== 0) return;
  const wasDrag = didDrag;
  stopDrag();
  if (wasDrag) { resetClickAccumulator(); return; }
  // A long press already opened the radial; its release is not a click.
  if (petGestures.isLongPressActive()) { resetClickAccumulator(); return; }

  // macOS Ctrl-click is the system right-click gesture. Let the OS / our
  // contextmenu handler deal with it; do NOT treat it as the Dashboard
  // shortcut, and do NOT fall through to handleClick (would otherwise
  // leak into the click accumulator).
  if (isMac && e.ctrlKey && !e.metaKey) {
    resetClickAccumulator();
    return;
  }

  // Dashboard shortcut: Cmd-click on mac, Ctrl-click elsewhere.
  const isDashboardShortcut = isMac ? e.metaKey : (e.ctrlKey && !e.metaKey);
  if (isDashboardShortcut) {
    resetClickAccumulator();
    window.hitAPI.showDashboard();
    return;
  }

  handleClick(e.clientX);
});

area.addEventListener("pointercancel", () => { stopDrag(); petGestures.abort(); });
area.addEventListener("lostpointercapture", () => { if (isDragging) { stopDrag(); petGestures.abort(); } });
window.addEventListener("blur", () => { stopDrag(); petGestures.abort(); });

// --- Click logic (plan B Task 4, contract C13) ---
// nyx-pet-input.js classifies presses: one click opens chat (400 ms after
// release), a double click starts voice, three or more quick clicks keep the
// annoyed / flail reaction, and a still 500 ms press opens the radial menu.
const { createPetInput, createGestureClassifier, HOVER_DWELL_MS } = NyxPetInput;

let firstClickDir = null;
let hoverTimer = null;

function callHitApi(name, ...args) {
  const fn = window.hitAPI && window.hitAPI[name];
  if (typeof fn === "function") fn(...args);
}

function _getReaction(name) {
  return _reactions[name] || null;
}

// Fresh-read at reaction timer fire time, NOT closured at click time —
// state / DND may change inside the click window.
function canPlayReactionNow() {
  return (currentState === "idle" || (tiredPose && currentState === "roam")) && !dndEnabled && !isReacting;
}

// Long press: give up the drag that pointerdown started, without a dragEnd,
// so neither the hold nor the later movement moves the pet.
function abandonDragForLongPress() {
  if (!isDragging) return;
  clearQueuedDragMove();
  isDragging = false;
  window.hitAPI.dragLock(false);
  area.classList.remove("dragging");
  endDragReaction();
}

// "annoyed" (3 clicks) and "flail" (4+): the theme's double for flail, else
// today's annoyed-or-poke choice with the poke on the first click's side.
function playReactionKind(kind) {
  const dir = firstClickDir;
  firstClickDir = null;
  if (isDragReacting || !canPlayReactionNow()) return;
  const doubleReact = _getReaction("double");
  const annoyedReact = _getReaction("annoyed");
  const leftReact = _getReaction("clickLeft");
  const rightReact = _getReaction("clickRight");
  if (kind === "flail" && doubleReact) {
    const files = doubleReact.files || [doubleReact.file];
    playReaction(files[Math.floor(Math.random() * files.length)], doubleReact.duration || 3500);
  } else if (annoyedReact && Math.random() < 0.5) {
    playReaction(annoyedReact.file, annoyedReact.duration || 3500);
  } else if (leftReact && rightReact) {
    const react = dir === "left" ? leftReact : rightReact;
    playReaction(react.file, react.duration || 2500);
  }
}

const petInput = createPetInput({
  openChat: () => callHitApi("openChat"),
  startVoice: () => callHitApi("startVoice"),
  openRadial: (anchor) => {
    abandonDragForLongPress();
    if (window.hitAPI && typeof window.hitAPI.openRadial === "function") window.hitAPI.openRadial(anchor);
    else callHitApi("showContextMenu");
  },
  playReaction: playReactionKind,
  dropFiles: (paths) => {
    if (window.hitAPI && typeof window.hitAPI.dropFiles === "function") window.hitAPI.dropFiles(paths);
    else callHitApi("dropPaths", paths);
  },
});

const petGestures = createGestureClassifier(petInput, {
  now: () => Date.now(),
  setTimeoutFn: (cb, ms) => setTimeout(cb, ms),
  clearTimeoutFn: (t) => clearTimeout(t),
});

function resetClickAccumulator() {
  petGestures.cancel();
  firstClickDir = null;
}

function handleClick(clientX) {
  if (miniMode) {
    resetClickAccumulator();
    window.hitAPI.exitMiniMode();
    return;
  }
  if (isDragReacting) { resetClickAccumulator(); return; }

  const count = petGestures.pointerUp();
  if (count === 1) {
    firstClickDir = clientX < area.offsetWidth / 2 ? "left" : "right";
    // First click reveals the session HUD. Lightweight side effect — NOT
    // gated by isReacting (HUD reveal is independent of pet animation).
    window.hitAPI.revealSessionHud();
  }
}

// Hovering still over the pet for 700 ms reveals the session HUD.
function cancelHoverDwell() {
  if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
}

area.addEventListener("pointerenter", () => {
  cancelHoverDwell();
  if (miniMode) return;
  hoverTimer = setTimeout(() => {
    hoverTimer = null;
    if (!miniMode && !isDragging) window.hitAPI.revealSessionHud();
  }, HOVER_DWELL_MS);
});
area.addEventListener("pointerleave", cancelHoverDwell);

function playReaction(svg, duration) {
  if (!svg) return;
  isReacting = true;
  window.hitAPI.playClickReaction(svg, duration);
  // Local timer to ungate input after duration
  setTimeout(() => { isReacting = false; }, duration);
}

// --- Drag reaction ---
function startDragReaction(direction) {
  if (dndEnabled) return;
  if (isDragReacting && dragReactionDirection === direction) return;

  if (isReacting) {
    isReacting = false;
  }

  isDragReacting = true;
  dragReactionDirection = direction;
  window.hitAPI.startDragReaction(direction);
}

function endDragReaction() {
  if (!isDragReacting) return;
  isDragReacting = false;
  dragReactionDirection = null;
  window.hitAPI.endDragReaction();
}

// --- OS file drop → open terminal at that directory (#459, Windows/Linux only) ---
// macOS is OUT: the pet windows live at screen-saver level so they stay above
// fullscreen apps, and macOS drag-destination search never delivers drag
// events to windows at that level (real-machine bisect, 2026-06-11 — lowering
// only the hit window doesn't help either, the overlapping screen-saver render
// window still blocks the search; ignoresMouseEvents passes mouse events
// through but NOT drag destinations). Don't re-attempt without changing the
// window-level model; listeners are simply not registered on mac.
//
// Affordance gating lives HERE (not only in main): in mini mode dragover must
// not preventDefault, so the OS shows "no drop" instead of a copy cursor that
// would then do nothing. Main re-checks mini (and platform) as the second layer.
function dragHasFiles(e) {
  const types = e.dataTransfer && e.dataTransfer.types;
  if (!types) return false;
  for (const t of types) { if (t === "Files") return true; }
  return false;
}

if (!isMac) {
  area.addEventListener("dragover", (e) => {
    if (miniMode || !dragHasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });

  area.addEventListener("drop", (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    if (miniMode) return;
    const paths = [];
    for (const file of e.dataTransfer.files || []) {
      const p = window.hitAPI.getPathForFile(file);
      if (typeof p === "string" && p) paths.push(p);
    }
    // Main classifies the drop: a folder opens a terminal (#459), files go
    // to the dropcard (plan B Task 5).
    petInput.onDrop(paths);
  });

  // Main confirmed the drop opened a terminal → react. Routed back through the
  // local playReaction so isReacting gating stays consistent. Best-effort with a
  // fallback chain: double (Clawd) → clickLeft/clickRight poke (Calico) →
  // nothing (Cloudling only ships a drag reaction; no new theme capability is
  // invented for drops).
  window.hitAPI.onDropAccepted(() => {
    if (!canPlayReactionNow()) return;
    const doubleReact = _getReaction("double");
    if (doubleReact) {
      const files = doubleReact.files || [doubleReact.file];
      playReaction(files[Math.floor(Math.random() * files.length)], doubleReact.duration || 3500);
      return;
    }
    const left = _getReaction("clickLeft");
    const right = _getReaction("clickRight");
    const poke = left && right ? (Math.random() < 0.5 ? left : right) : (left || right);
    if (poke) playReaction(poke.file, poke.duration || 2500);
  });
}

// --- Right-click: the radial menu at the cursor (falls back to the context menu) ---
document.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  resetClickAccumulator();
  petInput.onLongPress({ x: e.screenX, y: e.screenY });
});
