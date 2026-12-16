"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const execute = require("node:util").promisify(execFile);

function reminders(file, notify) {
  let items = [];
  if (fs.existsSync(file)) items = JSON.parse(fs.readFileSync(file, "utf8"));
  function save(next) {
    fs.writeFileSync(file + ".tmp", JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
    items = next;
  }
  function tick(now = Date.now()) {
    const due = items.filter(r => r.when <= now);
    if (due.length) {
      save(items.filter(r => r.when > now));
      due.forEach(r => notify(r.text));
    }
  }
  function update(data) {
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

async function readDocument(parent, binary, python, cwd) {
  const { dialog } = require("electron");
  const result = await dialog.showOpenDialog(parent, {
    title: "Choose a document to read locally", properties: ["openFile"],
    filters: [{ name: "Document", extensions: ["pdf", "docx", "xlsx", "txt", "md", "csv"] }],
  });
  if (result.canceled) return null;
  const args = binary ? [] : ["-m", "gateway"];
  const { stdout } = await execute(binary || python, [...args, "--read-document", result.filePaths[0]], {
    windowsHide: true, timeout: 30000, cwd: binary ? path.dirname(binary) : cwd,
  });
  return stdout.trim();
}
module.exports = { reminders, readSnip, readDocument };
