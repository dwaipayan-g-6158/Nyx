"use strict";

const { spawn } = require("node:child_process");
const path = require("node:path");

// Only fixed code goes on the command line. The voice and text are JSON on stdin.
const setup = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
`;
const speak = `
$data = [Console]::In.ReadToEnd() | ConvertFrom-Json
if ($data.voice) { $s.SelectVoice($data.voice) }
$s.Rate = $data.rate
$prompt = New-Object System.Speech.Synthesis.PromptBuilder
$prompt.AppendBreak([TimeSpan]::FromMilliseconds(280))
$prompt.AppendText([string]$data.text)
$s.Speak($prompt)
$s.Dispose()
`;
const list = `ConvertTo-Json -InputObject @($s.GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Name }) -Compress`;

function createSpeech(launch = spawn) {
  let active;
  function stop() {
    if (active) active.kill();
    active = null;
  }
  function run(payload) {
    if (payload) stop();
    return new Promise((resolve, reject) => {
      const ps = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
      const child = launch(ps, ["-NoProfile", "-NonInteractive", "-Command", setup + (payload ? speak : list)], { windowsHide: true });
      if (payload) active = child;
      let out = "";
      child.stdout.setEncoding("utf8").on("data", chunk => { out += chunk; });
      child.stderr.resume();
      child.on("error", reject);
      child.stdin.on("error", () => {});
      child.on("close", code => {
        if (payload && active !== child) return resolve(false);
        if (payload) active = null;
        if (code !== 0) return reject(new Error("Windows speech unavailable"));
        resolve(payload ? true : out.trim());
      });
      child.stdin.end(payload ? JSON.stringify(payload) : "");
    });
  }
  return {
    stop,
    voices: async () => JSON.parse(await run()),
    speak: ({ text, voice, rate }) => run({ text: String(text).slice(0, 6000), voice: String(voice || ""), rate: Math.max(-5, Math.min(5, Math.round(Number(rate) || 0))) }),
  };
}
module.exports = { createSpeech };
