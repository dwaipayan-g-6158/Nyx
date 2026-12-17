"use strict";

// Dev tool: prints "exe | title | match" for the foreground window every 2 s, to the console only
// (never to a file), so meeting window titles can be copied, anonymised by hand, into
// test/fixtures/meeting-windows.json. Usage: node clawd-on-desk/scripts/nyx-foreground-probe.cjs [seconds=60]
const { createForegroundWindowProbe } = require("../src/win-fullscreen-detect");
const { matchMeeting } = require("../src/nyx-meeting-detect");

const seconds = Math.max(1, Number(process.argv[2]) || 60);
const probe = createForegroundWindowProbe({ onError: (err) => console.error("probe unavailable:", err.message) });

function print() {
  const fg = probe.foreground();
  if (!fg) return console.log("(no foreground window)");
  const m = matchMeeting(fg);
  console.log(fg.exe + " | " + fg.title + " | match: " + (m ? m.app : "null"));
}

print();
const timer = setInterval(print, 2000);
setTimeout(() => clearInterval(timer), seconds * 1000);
