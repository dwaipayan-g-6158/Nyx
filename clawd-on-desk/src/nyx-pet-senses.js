"use strict";

// What the pet notices: windows opening, closing, moving and filling the screen, and the kind of app in front.
// Window rects come from nyx-pet-world.js. The front app's executable name is mapped to a category here and dropped:
// it is never logged, stored or sent. No window title and no pixel is read.

const CATEGORIES = Object.freeze({
  code: ["code.exe", "cursor.exe", "devenv.exe", "idea64.exe", "pycharm64.exe", "webstorm64.exe", "sublime_text.exe", "notepad++.exe", "antigravity.exe"],
  terminal: ["windowsterminal.exe", "cmd.exe", "powershell.exe", "pwsh.exe", "conhost.exe", "mintty.exe", "wezterm-gui.exe"],
  browser: ["chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "arc.exe"],
  chat: ["ms-teams.exe", "teams.exe", "slack.exe", "discord.exe", "cliq.exe", "whatsapp.exe", "telegram.exe", "zoom.exe"],
  writing: ["winword.exe", "notepad.exe", "onenote.exe", "obsidian.exe", "notion.exe", "writer.exe"],
  numbers: ["excel.exe", "calc.exe", "calculatorapp.exe"],
  slides: ["powerpnt.exe"],
  mail: ["outlook.exe", "olk.exe", "thunderbird.exe"],
  media: ["spotify.exe", "vlc.exe", "music.ui.exe", "video.ui.exe", "wmplayer.exe"],
  files: ["explorer.exe"],
  design: ["figma.exe", "photoshop.exe", "illustrator.exe", "mspaint.exe", "blender.exe"],
});
const BY_EXE = new Map(Object.entries(CATEGORIES).flatMap(([name, list]) => list.map((exe) => [exe, name])));
const MOVED_PX = 40;
const MANY_AT_ONCE = 3; // a virtual desktop switch or "show desktop" changes many windows: not an event

function categoryOf(exe) {
  return BY_EXE.get(String(exe || "").toLowerCase()) || "other";
}

function fills(win, workAreas) {
  return (workAreas || []).some((a) => win.x <= a.x + 4 && win.y <= a.y + 4
    && win.x + win.width >= a.x + a.width - 4 && win.y + win.height >= a.y + a.height - 4);
}

// poll() compares with the last poll and returns { type, window?, category } for at most one thing that happened:
// "opened", "closed", "maximised", "moved" (once it has stopped moving) or "app" (another kind of app in front).
function createScreenSense({ listWindows, foreground, workAreas }) {
  let seen = null; // id -> { rect, moving, from }
  let category = null;

  function poll() {
    const front = foreground() || {};
    const nextCategory = categoryOf(front.exe);
    const changedApp = category !== null && nextCategory !== category;
    category = nextCategory;

    const next = new Map();
    const opened = [];
    let settled = null;
    let maximised = null;
    for (const win of listWindows() || []) {
      if (win.id == null) continue;
      const rect = { id: win.id, x: win.x, y: win.y, width: win.width, height: win.height };
      const prev = seen && seen.get(win.id);
      if (!prev) {
        next.set(win.id, { rect, from: rect, moving: false });
        if (seen) opened.push(rect);
        continue;
      }
      const still = prev.rect.x === rect.x && prev.rect.y === rect.y && prev.rect.width === rect.width && prev.rect.height === rect.height;
      if (still && prev.moving) {
        if (fills(rect, workAreas()) && !fills(prev.from, workAreas())) maximised = rect;
        else if (Math.abs(rect.x - prev.from.x) + Math.abs(rect.y - prev.from.y) >= MOVED_PX) settled = rect;
      }
      next.set(win.id, { rect, from: still ? rect : prev.from, moving: !still });
    }
    const closed = seen ? [...seen.values()].filter((v) => !next.has(v.rect.id)).map((v) => v.rect) : [];
    seen = next;

    if (opened.length + closed.length < MANY_AT_ONCE) {
      if (opened.length) return { type: "opened", window: opened[0], category };
      if (closed.length) return { type: "closed", window: closed[0], category };
    }
    if (maximised) return { type: "maximised", window: maximised, category };
    if (settled) return { type: "moved", window: settled, category };
    if (changedApp) return { type: "app", category };
    return null;
  }

  return {
    poll,
    reset() { seen = null; category = null; },
    get category() { return category || "other"; },
  };
}

module.exports = { createScreenSense, categoryOf, CATEGORIES };
