"use strict";

// Builds a Nyx 0.19.2 userData profile from the committed fixture inputs, for the upgrade tests.
//   node scripts/make-fixture-profile.cjs --out .nyx-dev/fixtures/profile-0.19.2 [--fake-codec]
// The vault is sealed here with the real createVault (DPAPI on Windows), so encrypted bytes exist only
// where the profile is built and are never committed. The target folder must not exist or be empty.

const fs = require("node:fs");
const path = require("node:path");
const { createVault } = require("../clawd-on-desk/src/nyx-vault");

const FIXTURE_DIR = path.join(__dirname, "..", "clawd-on-desk", "test", "fixtures", "profile-0.19.2");
// Prefs the fixture sets away from the 0.19.2 defaults; the tests expect them to survive an upgrade.
const OVERRIDE_KEYS = ["lang", "soundMuted", "showTray", "openAtLogin", "positionSaved", "x", "y", "hideBubbles"];

// Reversible stand-in for Electron's safeStorage, for runs off Windows and for --fake-codec.
const FAKE_SAFE_STORAGE = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => "fake",
  encryptString: (text) => Buffer.from("F:" + text),
  decryptString: (bytes) => bytes.toString().slice(2),
};

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, name), "utf8"));
}

function assertSafeTarget(dir) {
  const target = path.resolve(dir);
  const real = process.env.APPDATA ? path.join(process.env.APPDATA, "nyx") : null;
  const lower = target.toLowerCase();
  if (real && (lower === real.toLowerCase() || lower.startsWith(real.toLowerCase() + path.sep))) {
    throw new Error("refusing to write into the real Nyx profile: " + target);
  }
  if (fs.existsSync(target) && fs.readdirSync(target).length > 0) {
    throw new Error(target + " is not empty; pass an empty or new folder");
  }
  return target;
}

// -> { dir, expected: { notes, messages, recall, prefs } }
function buildFixtureProfile({ dir, windows = process.platform === "win32", safeStorage = FAKE_SAFE_STORAGE } = {}) {
  if (!dir) throw new Error("buildFixtureProfile needs a dir");
  const target = assertSafeTarget(dir);
  const v2 = readJson("vault-v2.json");
  const prefs = readJson("clawd-prefs.json");
  fs.mkdirSync(target, { recursive: true });

  const vault = createVault(target, safeStorage, windows);
  if (vault("commit", "encrypted:v2:" + vault("seal", JSON.stringify(v2))) !== true) throw new Error("could not seal the v2 vault");
  for (const name of ["clawd-prefs.json", "minicpm-onboarding.json"]) {
    fs.copyFileSync(path.join(FIXTURE_DIR, name), path.join(target, name));
  }
  return {
    dir: target,
    expected: {
      notes: [...v2.notes],
      messages: v2.recent.map(({ role, content }) => ({ role, content })),
      recall: v2.recall,
      prefs: Object.fromEntries(OVERRIDE_KEYS.map((key) => [key, prefs[key]])),
    },
  };
}

module.exports = { buildFixtureProfile, FAKE_SAFE_STORAGE, FIXTURE_DIR, OVERRIDE_KEYS };

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const at = args.indexOf("--out");
    const unknown = args.filter((arg, i) => arg !== "--fake-codec" && arg !== "--out" && i !== at + 1);
    if (at < 0 || !args[at + 1] || unknown.length) throw new Error("usage: make-fixture-profile.cjs --out <dir> [--fake-codec]");
    const { dir, expected } = buildFixtureProfile({ dir: args[at + 1], windows: args.includes("--fake-codec") ? false : undefined });
    console.log("wrote the 0.19.2 profile to " + dir + " (" + expected.notes.length + " notes, " + expected.messages.length + " recent messages)");
  } catch (err) {
    console.error("make-fixture-profile: " + (err && err.message ? err.message : err));
    process.exit(1);
  }
}
