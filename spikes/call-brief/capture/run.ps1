# Starts the call-capture spike with its own profile. ASCII only.
# Optional: -FakeMic <wav> feeds that file to the microphone track instead of the real mic (test runs).
param(
  [string]$FakeMic = ""
)
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
$electron = Join-Path $repo "clawd-on-desk\node_modules\electron\dist\electron.exe"
if (-not (Test-Path $electron)) { throw "Electron not found at $electron. Run npm ci in clawd-on-desk first." }
# Claude Code sets this; with it Electron runs as plain Node and shows no window.
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
$userData = Join-Path $repo ".nyx-dev\spike-profile"
$electronArgs = @($PSScriptRoot, "--user-data-dir=$userData")
if ($FakeMic) {
  $electronArgs += "--use-fake-device-for-media-stream"
  $electronArgs += "--use-file-for-fake-audio-capture=$FakeMic"
}
& $electron @electronArgs
