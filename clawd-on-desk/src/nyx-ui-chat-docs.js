"use strict";

// Reads a file the owner dropped on the pet (or an image of text) into plain
// text for the new chat. Documents go through the bundled gateway's
// --read-document mode, exactly like nyx-tools.readDocument after its picker;
// images go through Windows OCR with the path in an environment variable, so a
// file name can never become PowerShell code.

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const defaultExecute = require("node:util").promisify(execFile);

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_CHARS = 50000;
const READ_TIMEOUT_MS = 30000;
const OCR_TIMEOUT_MS = 25000;
const DOCUMENT_EXTENSIONS = new Set([".pdf", ".docx", ".xlsx", ".txt", ".md", ".csv"]);
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".bmp"]);

// Same engine as nyx-tools.readSnip, fed from a file instead of the clipboard.
// The path arrives in $env:NYX_OCR_PATH. IAsyncOperation\u00601 is the generic
// type name with a backtick, which a JS template literal cannot hold directly.
const OCR_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$file = $env:NYX_OCR_PATH
if (!$file -or !(Test-Path -LiteralPath $file -PathType Leaf)) { throw 'No image file' }
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
$method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\u00601' } | Select-Object -First 1
function Wait-Result($op, $kind) {
  $task = $method.MakeGenericMethod($kind).Invoke($null, @($op))
  $task.GetAwaiter().GetResult()
}
$source = [System.IO.File]::OpenRead($file)
try {
  $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($source)
  $d = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $b = Wait-Result ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if (!$engine) { throw 'No OCR language is installed' }
  $r = Wait-Result ($engine.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
  $r.Lines | ForEach-Object { $_.Text }
} finally {
  $source.Dispose()
}
`;

function powershell() {
  return path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

function failure(file, err) {
  if (err && err.killed) return new Error(`Reading ${path.basename(file)} took too long`);
  const lines = String((err && (err.stderr || err.message)) || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const detail = (lines[lines.length - 1] || "it could not be read").slice(0, 200);
  return new Error(`Could not read ${path.basename(file)}: ${detail}`);
}

async function ocrImageFile(file, execute = defaultExecute) {
  try {
    const { stdout } = await execute(powershell(), ["-NoProfile", "-NonInteractive", "-STA", "-Command", OCR_SCRIPT], {
      windowsHide: true,
      timeout: OCR_TIMEOUT_MS,
      env: { ...process.env, NYX_OCR_PATH: file },
    });
    return String(stdout).trim().slice(0, MAX_CHARS);
  } catch (err) {
    throw failure(file, err);
  }
}

// launch is { binary, python, cwd } from the chat host. io is for tests.
async function readDocumentFile(file, launch, io = {}) {
  const stat = io.stat || fs.promises.stat;
  const execute = io.execute || defaultExecute;
  if (typeof file !== "string" || !path.isAbsolute(file)) throw new Error("A document path must be absolute");
  if (/^[\\/]{2}/.test(file)) throw new Error("Nyx reads local files only, not network paths");
  const ext = path.extname(file).toLowerCase();
  const isImage = IMAGE_EXTENSIONS.has(ext);
  if (!isImage && !DOCUMENT_EXTENSIONS.has(ext)) throw new Error(`Unsupported file type: ${ext || "none"}`);
  const binary = launch && launch.binary;
  const python = launch && launch.python;
  if (!isImage && !binary && !python) throw new Error("The document reader is not available");

  const info = await stat(file);
  if (!info.isFile()) throw new Error("Choose a file, not a folder");
  if (info.size > MAX_BYTES) throw new Error("Nyx reads files under 10 MB");

  if (isImage) return ocrImageFile(file, execute);
  const args = binary ? [] : ["-m", "gateway"];
  try {
    const { stdout } = await execute(binary || python, [...args, "--read-document", file], {
      windowsHide: true,
      timeout: READ_TIMEOUT_MS,
      cwd: binary ? path.dirname(binary) : launch.cwd,
    });
    return String(stdout).trim().slice(0, MAX_CHARS);
  } catch (err) {
    throw failure(file, err);
  }
}

module.exports = { readDocumentFile, ocrImageFile, MAX_BYTES, MAX_CHARS, DOCUMENT_EXTENSIONS, IMAGE_EXTENSIONS };
