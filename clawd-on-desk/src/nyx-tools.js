"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const execute = require("node:util").promisify(execFile);
const { LIMIT: STORE_LIMIT } = require("./nyx-store-ops");

const LEGACY_MAX = 40;

// While the encrypted tasks are bound (nyx-ui-tasks start), the reminder tick, update and
// list work on them instead of the plaintext file. Read at call time, so it does not matter
// whether reminders() was built before or after the binding.
let bound = null;
function bindTasks(binding) {
  bound = binding || null;
}
// Fires due tasks; the interval that calls it has no try/catch, so nothing may throw out of here.
function tickBound(at) {
  if (!bound) return 0;
  try { return bound.scheduler.tick(at); } catch { return 0; }
}
// Legacy shape: reminders still to come, soonest first. A fired reminder disappeared from the
// legacy file; here it stays an open task, but it is no longer listed or counted as a reminder.
function boundItems() {
  const at = Date.now();
  return bound.service.list().filter(task => !task.done && task.due != null && task.due > at).map(task => ({ id: task.id, text: task.text, when: task.due }));
}

function reminders(file, notify) {
  let items = [];
  if (fs.existsSync(file)) items = JSON.parse(fs.readFileSync(file, "utf8"));
  function save(next) {
    fs.writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
    items = next;
  }
  function tick(now = Date.now()) {
    if (bound) { tickBound(now); return; }
    const due = items.filter(r => r.when <= now);
    if (due.length) {
      save(items.filter(r => r.when > now));
      due.forEach(r => notify(r.text));
    }
  }
  function update(data) {
    if (bound) {
      if (data?.cancel) bound.service.remove(data.cancel);
      else if (data) {
        const { text, when } = data;
        if (!text?.trim() || text.length > 180 || !Number.isFinite(when) || when <= Date.now() || boundItems().length >= LEGACY_MAX) throw new Error("Invalid reminder");
        bound.service.add({ text, due: when });
      }
      return boundItems();
    }
    if (data?.cancel) save(items.filter(r => r.id !== data.cancel));
    else if (data) {
      const { text, when } = data;
      if (!text?.trim() || text.length > 180 || !Number.isFinite(when) || when <= Date.now() || items.length >= 40) throw new Error("Invalid reminder");
      save([...items, { text, when, id: require("node:crypto").randomUUID() }].sort((a,b) => a.when - b.when));
    }
    return items;
  }
  return { tick, update };
}

// One-time copy of the plaintext reminders file into the encrypted tasks collection.
// The file is only read: it stays as a frozen backup until the old chat is removed.
// Items the store would refuse (or that exceed the legacy limits) are skipped one by one,
// so one odd item cannot fail the rest. Returns { migrated, skipped } where skipped is
// null, "done" (already migrated), "missing", "corrupt" (unparsable or not a list) or
// "store" (unreadable or unwritable store).
function migrateReminders({ file, store, now = Date.now }) {
  const doc = store.read();
  if (doc.meta.storeError) return { migrated: 0, skipped: "store" };
  if (doc.meta.remindersMigrated === true) return { migrated: 0, skipped: "done" };
  let items;
  try {
    items = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    return { migrated: 0, skipped: err && err.code === "ENOENT" ? "missing" : "corrupt" };
  }
  if (!Array.isArray(items)) return { migrated: 0, skipped: "corrupt" };
  const ids = new Set(doc.tasks.map(task => task.id));
  const room = Math.min(LEGACY_MAX, STORE_LIMIT - doc.tasks.length);
  const createdAt = now();
  const tasks = [];
  for (const item of items) {
    if (tasks.length >= room) break;
    if (!item || typeof item !== "object") continue;
    const { id, text, when } = item;
    if (typeof id !== "string" || !id || id.length > 100 || ids.has(id)) continue;
    if (typeof text !== "string" || !text.trim() || text.length > 180 || !Number.isFinite(when)) continue;
    ids.add(id);
    tasks.push({ id, text: text.trim(), due: when, done: false, source: "manual", createdAt });
  }
  try {
    store.update(d => {
      d.tasks.push(...tasks);
      d.meta.remindersMigrated = true;
      return d;
    });
  } catch {
    return { migrated: 0, skipped: "store" };
  }
  return { migrated: tasks.length, skipped: null };
}

// Read only the image the user explicitly puts on the clipboard. No screen polling.
const ocr = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$img = [Windows.Forms.Clipboard]::GetImage()
if (!$img) { throw 'No clipboard image' }
$m = New-Object System.IO.MemoryStream
$img.Save($m, [Drawing.Imaging.ImageFormat]::Png)
$m.Position = 0
$stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($m)
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\u00601' } | Select-Object -First 1
function Wait-Result($op, $kind) {
  $task = $method.MakeGenericMethod($kind).Invoke($null, @($op))
  $task.GetAwaiter().GetResult()
}
$d = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$b = Wait-Result ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$r = Wait-Result ($engine.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
$r.Lines | ForEach-Object { $_.Text }
`;

async function readSnip() {
  const ps = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const result = await execute(ps, ["-NoProfile", "-NonInteractive", "-STA", "-Command", ocr], { windowsHide: true, timeout: 20000 });
  return result.stdout.trim().slice(0, 50000);
}

// The documents Nyx reads locally; shared by the chat's file picker and the palette's "Analyse document".
const documentFilters = [{ name: "Document", extensions: ["pdf", "docx", "xlsx", "txt", "md", "csv"] }];

async function readDocument(parent, binary, python, cwd) {
  const { dialog } = require("electron");
  const result = await dialog.showOpenDialog(parent, {
    title: "Choose a document to read locally", properties: ["openFile"],
    filters: documentFilters,
  });
  if (result.canceled) return null;
  const args = binary ? [] : ["-m", "gateway"];
  const { stdout } = await execute(binary || python, [...args, "--read-document", result.filePaths[0]], {
    windowsHide: true, timeout: 30000, cwd: binary ? path.dirname(binary) : cwd,
  });
  return stdout.trim();
}
module.exports = { reminders, migrateReminders, bindTasks, tickBound, readSnip, readDocument, documentFilters };
