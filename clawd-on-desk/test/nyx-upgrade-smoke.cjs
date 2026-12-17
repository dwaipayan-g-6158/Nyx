'use strict';
// A 0.19.2 profile opened by this build inside Electron, with the real safeStorage and DPAPI:
// the 12 v2 notes come through, prefs stay unlocked and onboarding stays closed.
// Run through "nyx-dev smoke" (RUNNER_TEMP set, ELECTRON_RUN_AS_NODE cleared); node:test cannot load Electron's app.
const { app, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { buildFixtureProfile } = require('../../scripts/make-fixture-profile.cjs');
const { createStore } = require('../src/nyx-store');
const prefs = require('../src/prefs');
const initOnboarding = require('../src/minicpm-onboarding');

const dir = path.join(process.env.RUNNER_TEMP, 'nyx-upgrade-profile');
fs.rmSync(dir, { recursive: true, force: true });
// Developer overrides would make shouldShow() answer without reading the sentinel.
delete process.env.MINICPM_BACKEND;
delete process.env.MINICPM_FORCE_ONBOARDING;
// Build the profile before userData points at it: once it does, Chromium may start writing there, and the
// builder insists on an empty folder. windows: true seals through DPAPI (no safeStorage), as 0.19.2 did.
const { expected } = buildFixtureProfile({ dir, windows: true });
app.setPath('userData', dir);

app.whenReady().then(() => {
  assert.equal(safeStorage.isEncryptionAvailable(), true, 'safeStorage must be available for this smoke');

  const store = createStore({ dir, safeStorage, windows: true });
  const doc = store.read();
  assert.equal(doc.meta.migrationError, undefined);
  assert.deepEqual(doc.notes.map(n => n.text), expected.notes);
  assert.equal(doc.settings.recall, expected.recall);
  assert.equal(doc.conversations[0].messages.length, expected.messages.length);

  const loaded = prefs.load(path.join(dir, 'clawd-prefs.json'));
  assert.equal(loaded.locked, false);
  for (const [key, value] of Object.entries(expected.prefs)) assert.deepEqual(loaded.snapshot[key], value, key);
  assert.equal(loaded.snapshot.autoUpdateCheck, false);

  const onboarding = (modelPresent) => initOnboarding({
    getSidecarUrl: () => 'http://127.0.0.1:18765',
    getChat: () => ({ isModelPresent: () => modelPresent }),
    getLang: () => 'en',
    onComplete() {},
    onCancel() {},
  });
  assert.equal(onboarding(true).shouldShow(), false, 'onboarding must stay closed for a 0.19.2 profile');
  // Control: the same sentinel read must be able to answer true, so the line above proves something.
  assert.equal(onboarding(false).shouldShow(), true);
  console.log('upgrade fixture ok: ' + doc.notes.length + ' notes, onboarding closed');
  app.quit();
}).catch(err => { console.error(err); app.exit(1); });
