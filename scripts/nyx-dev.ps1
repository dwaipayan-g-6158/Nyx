<#
.SYNOPSIS
  Nyx Windows dev loop: set up, run from source in an isolated profile, test, smoke-test, install a CI build.

.DESCRIPTION
  Run from any folder:
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\nyx-dev.ps1 <command> [options]

  setup     npm ci + uv sync, runtime binaries from a Nyx installer, models, isolated dev profile
              -Installer <exe>   take binaries from this Nyx-Setup-*-x64.exe instead of the newest
                                 one under .nyx-dev\artifacts
              -Reset             re-seed the dev profile
  start     run Nyx from source with profile .nyx-dev\profile (never %APPDATA%\nyx)
              -Onboarding        force the onboarding wizard
              -Reset             wipe and re-seed the dev profile first
              -DebugPort <n>     add --remote-debugging-port=<n> so scripts\nyx-capture can screenshot every window
              -AppArgs <args>    extra arguments for Nyx, e.g. '--nyx-open=chat,settings' (opens surfaces; start sets NYX_DEV=1)
  test      the unit-test gates CI runs: nyx-ui typecheck, tests and build, npm test (clawd-on-desk), the capture-tool
            tests, and uv run pytest -q (minicpm-sidecar, in the background); prints a PASS/FAIL line with seconds per gate
  smoke     Electron smokes: voice loop, DPAPI vault migrate/restart/cleared, every nyx-ui surface through the host
            (and a missing ui-dist bundle), upgrade fixture (temp profile; builds ui-dist first when it is absent)
  ci        push this branch, wait for the CI and Preview build runs of that commit, and report: the failing step and
            log tail on red; the run ids and the install and publish commands on green (never pushes main)
  install   download a CI build, back up %APPDATA%\nyx, run its installer, check the version
              -Run <id>          Actions run id of a green preview-mac.yml run (required)
#>
param(
  [Parameter(Position = 0)]
  [ValidateSet('setup', 'start', 'test', 'smoke', 'ci', 'install', 'help')]
  [string]$Command = 'help',
  [string]$Installer,
  [string]$Run,
  [switch]$Onboarding,
  [switch]$Reset,
  [int]$DebugPort = 0,
  [string[]]$AppArgs = @()
)

$ErrorActionPreference = 'Stop'

$Root        = Split-Path -Parent $PSScriptRoot
$App         = Join-Path $Root 'clawd-on-desk'
$Sidecar     = Join-Path $Root 'minicpm-sidecar'
$Dev         = Join-Path $Root '.nyx-dev'
$DevProfile  = Join-Path $Dev 'profile'
$DevModels   = Join-Path $Dev 'models'
$BinDir      = Join-Path $Sidecar 'bin\win-x64'
$VenvPython  = Join-Path $Sidecar '.venv\Scripts\python.exe'
$RealProfile = Join-Path $env:APPDATA 'nyx'
$SevenZip    = Join-Path $App 'node_modules\7zip-bin\win\x64\7za.exe'
$ModelFile   = 'MiniCPM5-1B-Q8_0.gguf'
$Artifact    = 'Nyx-preview-windows-x64'

function Say([string]$Message)  { Write-Host "==> $Message" -ForegroundColor Cyan }
function Warn([string]$Message) { Write-Host "!!  $Message" -ForegroundColor Yellow }

# Runs a native command in $Dir with output on the console and returns its exit code.
# No 2>&1 here: under $ErrorActionPreference='Stop' Windows PowerShell 5.1 turns redirected stderr into errors.
function Invoke-Native([string]$Dir, [string]$Exe, [string[]]$ArgList) {
  Push-Location $Dir
  try {
    & $Exe @ArgList | Out-Host
    return $LASTEXITCODE
  } finally {
    Pop-Location
  }
}

function Invoke-NativeOrThrow([string]$Dir, [string]$Exe, [string[]]$ArgList) {
  $code = Invoke-Native $Dir $Exe $ArgList
  if ($code -ne 0) { throw "$Exe $($ArgList -join ' ') failed with exit code $code" }
}

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  [IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-FileSha256([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return 'absent' }
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}

function Get-RepoSlug {
  $url = (& git -C $Root remote get-url origin).Trim()
  if ($url -notmatch 'github\.com[:/](.+?)(\.git)?$') { throw "origin is not a GitHub remote: $url" }
  return $Matches[1]
}

function Assert-NyxNotRunning {
  if (Get-Process -Name 'Nyx' -ErrorAction SilentlyContinue) {
    throw 'Nyx.exe is running. Quit Nyx from the tray first (never kill it: a forced exit after a memory migration broke recall in 0.18.0 testing).'
  }
}

# ---- setup ----------------------------------------------------------------------------------

function Find-Installer {
  if ($Installer) {
    if (-not (Test-Path -LiteralPath $Installer)) { throw "Installer not found: $Installer" }
    return (Resolve-Path -LiteralPath $Installer).Path
  }
  $dir = Join-Path $Dev 'artifacts'
  if (-not (Test-Path $dir)) { return $null }
  $newest = Get-ChildItem -LiteralPath $dir -Recurse -Filter 'Nyx-Setup-*-x64.exe' -File |
    Sort-Object @{ Expression = { try { [version]($_.Name -replace '^Nyx-Setup-(\d+\.\d+\.\d+).*$', '$1') } catch { [version]'0.0.0' } } }, LastWriteTime -Descending |
    Select-Object -First 1
  if ($newest) { return $newest.FullName }
  return $null
}

function Install-RuntimeBinaries {
  $llama   = Join-Path $BinDir 'llama-server.exe'
  $whisper = Join-Path $BinDir 'whisper\whisper-server.exe'
  if ((Test-Path $llama) -and (Test-Path $whisper) -and -not $Installer) {
    Say 'Runtime binaries already in place (pass -Installer <exe> to replace them).'
    return
  }
  $exe = Find-Installer
  if (-not $exe) {
    throw (@(
      'No Nyx installer to take runtime binaries from. This PC cannot compile whisper-server, so get one:',
      '  gh release download nyx-preview-<version> -p ''Nyx-Setup-*-x64.exe'' -D .nyx-dev\artifacts\release',
      '  (or pass -Installer <path to Nyx-Setup-*-x64.exe>)'
    ) -join [Environment]::NewLine)
  }
  if (-not (Test-Path $SevenZip)) { throw "7za.exe not found at $SevenZip (run npm ci first)." }

  Say "Extracting runtime binaries from $exe"
  $tmp = Join-Path $Dev 'tmp-extract'
  Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force $tmp | Out-Null
  & $SevenZip x $exe "-o$tmp" -y '-ir!resources\sidecar-bin\*' '-xr!minicpm-sidecar.exe' | Out-Null
  # Exit 1 is the harmless "data after the end of archive" warning every NSIS installer gives; 2+ is a real error.
  if ($LASTEXITCODE -gt 1) { throw "7za failed with exit code $LASTEXITCODE" }
  $src = Join-Path $tmp 'resources\sidecar-bin'
  foreach ($need in 'llama-server.exe', 'whisper\whisper-server.exe', 'minilm\model_quantized.onnx') {
    if (-not (Test-Path (Join-Path $src $need))) { throw "$need is missing from $exe" }
  }

  # semantic.py looks for minilm next to the interpreter (.venv\Scripts\minilm) when running from source.
  $minilmDest = Join-Path $Sidecar '.venv\Scripts\minilm'
  Remove-Item $minilmDest -Recurse -Force -ErrorAction SilentlyContinue
  Move-Item (Join-Path $src 'minilm') $minilmDest

  # No frozen gateway in bin\win-x64: locateSidecarBinary would prefer it over the Python source.
  Remove-Item $BinDir -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force $BinDir | Out-Null
  Get-ChildItem -LiteralPath $src -Force | Move-Item -Destination $BinDir -Force
  Remove-Item $tmp -Recurse -Force
  Say "Runtime binaries ready in $BinDir"
}

function Copy-IfDifferent([string]$From, [string]$To) {
  if (-not (Test-Path -LiteralPath $From)) { Warn "Not found in the real profile (read only): $From"; return $false }
  $dest = Get-Item -LiteralPath $To -ErrorAction SilentlyContinue
  if ($dest -and $dest.Length -eq (Get-Item -LiteralPath $From).Length) { return $true }
  Say "Copying $(Split-Path -Leaf $From)"
  Copy-Item -LiteralPath $From -Destination $To -Force
  return $true
}

function Install-DevModels {
  New-Item -ItemType Directory -Force $DevModels, (Join-Path $DevModels 'whisper') | Out-Null
  $realModels = Join-Path $RealProfile 'models'
  $ok = Copy-IfDifferent (Join-Path $realModels $ModelFile) (Join-Path $DevModels $ModelFile)
  $whisperSrc = Join-Path $realModels 'whisper'
  if (Test-Path $whisperSrc) {
    foreach ($f in Get-ChildItem -LiteralPath $whisperSrc -File) {
      [void](Copy-IfDifferent $f.FullName (Join-Path $DevModels "whisper\$($f.Name)"))
    }
  }
  if (-not $ok) { Warn 'No chat model copied. Run start -Onboarding to download one into the dev profile.' }
}

function Initialize-DevProfile {
  $prefsFile = Join-Path $DevProfile 'clawd-prefs.json'
  if ((Test-Path $prefsFile) -and -not $Reset) { Say 'Dev profile already seeded (use -Reset to re-seed).'; return }
  if ($Reset -and (Test-Path $DevProfile)) {
    if (-not $DevProfile.StartsWith($Dev)) { throw "Refusing to delete $DevProfile" }
    Remove-Item $DevProfile -Recurse -Force
  }
  New-Item -ItemType Directory -Force $DevProfile | Out-Null

  Push-Location $App
  try {
    $json = & node -e "const p=require('./src/prefs.js');console.log(JSON.stringify({version:p.CURRENT_VERSION,agents:Object.keys(p.getDefaults().agents)}))"
    if ($LASTEXITCODE -ne 0) { throw 'node could not read src/prefs.js' }
  } finally {
    Pop-Location
  }
  $meta = $json | ConvertFrom-Json
  $agents = [ordered]@{}
  foreach ($id in $meta.agents) { $agents[$id] = [ordered]@{ integrationInstalled = $false; enabled = $false } }
  $prefs = [ordered]@{ version = $meta.version; manageClaudeHooksAutomatically = $false; agents = $agents }
  Write-Utf8NoBom $prefsFile (ConvertTo-Json $prefs -Depth 6)

  $onboarding = [ordered]@{ complete = $true; version = 1; completedAt = (Get-Date).ToUniversalTime().ToString('o'); device = 'auto' }
  Write-Utf8NoBom (Join-Path $DevProfile 'minicpm-onboarding.json') (ConvertTo-Json $onboarding)
  Write-Utf8NoBom (Join-Path $DevProfile 'minicpm-prefs.json') (ConvertTo-Json ([ordered]@{ model_dir = $DevModels }))

  # Prove the seed means what we think: the real loader must see hooks management off and every agent disabled.
  Push-Location $App
  try {
    $check = & node -e "const p=require('./src/prefs.js');const s=p.load(process.argv[1]).snapshot;const on=Object.keys(s.agents).filter(k=>s.agents[k].enabled||s.agents[k].integrationInstalled);console.log(JSON.stringify({manage:s.manageClaudeHooksAutomatically,on}))" $prefsFile
    if ($LASTEXITCODE -ne 0) { throw 'node could not load the seeded prefs' }
  } finally {
    Pop-Location
  }
  $state = $check | ConvertFrom-Json
  if ($state.manage -ne $false -or @($state.on).Count -gt 0) { throw "Seeded prefs are unsafe: $check" }
  Say "Dev profile seeded in $DevProfile (hooks management off, all agent integrations off)."
}

function Invoke-Setup {
  Say 'npm ci (clawd-on-desk)'
  Invoke-NativeOrThrow $App 'npm.cmd' @('ci', '--no-audit', '--no-fund')
  Say 'uv sync (minicpm-sidecar)'
  Invoke-NativeOrThrow $Sidecar 'uv' @('sync')
  New-Item -ItemType Directory -Force $Dev | Out-Null
  Install-RuntimeBinaries
  Install-DevModels
  Initialize-DevProfile
  Say 'Setup complete. Next: nyx-dev.ps1 start'
}

# ---- start ----------------------------------------------------------------------------------

# Everything a dev run must NOT change: every file in the real profile (size + mtime), the Claude hooks
# block, and the Codex hooks file. A folder LastWriteTime would miss in-place writes, so list files.
function Get-IsolationSnapshot {
  $snap = [ordered]@{}
  if (Test-Path $RealProfile) {
    foreach ($f in Get-ChildItem -LiteralPath $RealProfile -Recurse -File -Force -ErrorAction SilentlyContinue) {
      $snap['profile ' + $f.FullName.Substring($RealProfile.Length)] = '{0} bytes, mtime {1}' -f $f.Length, $f.LastWriteTimeUtc.Ticks
    }
  }
  $claude = Join-Path $env:USERPROFILE '.claude\settings.json'
  if (Test-Path $claude) {
    try {
      $hooks = (Get-Content -LiteralPath $claude -Raw | ConvertFrom-Json).hooks
      $text = ConvertTo-Json $hooks -Depth 50 -Compress
      $sha = [Security.Cryptography.SHA256]::Create()
      $snap['~/.claude/settings.json hooks'] = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text)))
    } catch {
      $snap['~/.claude/settings.json hooks'] = 'unparseable, file sha ' + (Get-FileSha256 $claude)
    }
  } else {
    $snap['~/.claude/settings.json hooks'] = 'absent'
  }
  $snap['~/.codex/hooks.json'] = Get-FileSha256 (Join-Path $env:USERPROFILE '.codex\hooks.json')
  return $snap
}

function Compare-IsolationSnapshot($Before, $After) {
  $changed = @()
  foreach ($k in $Before.Keys) {
    if (-not $After.Contains($k)) { $changed += "removed: $k" } elseif ($After[$k] -ne $Before[$k]) { $changed += "changed: $k" }
  }
  foreach ($k in $After.Keys) { if (-not $Before.Contains($k)) { $changed += "added:   $k" } }
  return $changed
}

# A hard kill of Electron (closed terminal, Stop-Process) can leave the gateway's llama-server or whisper-server
# running and holding its port. Stops only gateway/llama-server/whisper-server processes of this checkout whose
# parent process is gone, so a gateway you started by hand (or a live dev Nyx) is left alone. Returns the count.
function Stop-DevOrphans {
  $mine = [regex]::Escape($Sidecar) + '|' + [regex]::Escape($Dev)
  $all = Get-CimInstance Win32_Process
  $alive = @{}
  foreach ($p in $all) { $alive[[int]$p.ProcessId] = $true }
  $stopped = 0
  foreach ($p in $all) {
    if (-not $p.CommandLine -or $p.CommandLine -notmatch $mine) { continue }
    $target = $p.Name -match '^(llama-server|whisper-server)\.exe$' -or ($p.Name -eq 'python.exe' -and $p.CommandLine -match '-m gateway')
    if (-not $target -or $alive.ContainsKey([int]$p.ParentProcessId)) { continue }
    Warn "Stopping leftover $($p.Name) (pid $($p.ProcessId)) from an earlier dev run"
    Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
    $stopped++
  }
  return $stopped
}

# A dev run's first toast makes Electron register this checkout's electron.exe as a COM toast server: an HKCU CLSID whose
# LocalServer32 is the bare exe, and a Start-menu shortcut that points at it. A toast clicked after the run has exited
# then starts electron.exe with no app, which opens Electron's "path-to-app" window instead of Nyx. Lists them.
function Get-DevToastRegistrations {
  $devExe = Join-Path $App 'node_modules\electron\dist\electron.exe'
  $found = @()
  foreach ($key in Get-ChildItem 'HKCU:\Software\Classes\CLSID' -ErrorAction SilentlyContinue) {
    $server = Join-Path $key.PSPath 'LocalServer32'
    if (-not (Test-Path -LiteralPath $server)) { continue }
    $target = [string](Get-ItemProperty -LiteralPath $server -ErrorAction SilentlyContinue).'(default)'
    if ($target.Trim('"') -ieq $devExe) { $found += [pscustomobject]@{ Kind = 'CLSID'; Name = $key.PSChildName; Path = $key.PSPath } }
  }
  $programs = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
  if (Test-Path -LiteralPath $programs) {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($lnk in Get-ChildItem -LiteralPath $programs -Filter '*.lnk' -File -ErrorAction SilentlyContinue) {
      if ($shell.CreateShortcut($lnk.FullName).TargetPath -ieq $devExe) { $found += [pscustomobject]@{ Kind = 'shortcut'; Name = $lnk.Name; Path = $lnk.FullName } }
    }
  }
  return $found
}

function Remove-DevToastRegistrations {
  $removed = @()
  foreach ($item in @(Get-DevToastRegistrations)) {
    if ($item.Kind -eq 'CLSID') { Remove-Item -LiteralPath $item.Path -Recurse -Force -ErrorAction SilentlyContinue }
    else { Remove-Item -LiteralPath $item.Path -Force -ErrorAction SilentlyContinue }
    $removed += "$($item.Kind) $($item.Name)"
  }
  return $removed
}

function Invoke-Start {
  foreach ($need in $VenvPython, (Join-Path $BinDir 'llama-server.exe'), (Join-Path $App 'node_modules\electron\dist\electron.exe'), (Join-Path $DevProfile 'clawd-prefs.json')) {
    if (-not (Test-Path $need)) { throw "Missing $need. Run: nyx-dev.ps1 setup" }
  }
  if (Test-Path (Join-Path $BinDir 'minicpm-sidecar.exe')) {
    throw "$BinDir\minicpm-sidecar.exe exists. The frozen gateway would shadow your source edits; delete it."
  }
  Assert-NyxNotRunning
  $running = Get-CimInstance Win32_Process | Where-Object {
    $_.Name -eq 'electron.exe' -and $_.CommandLine -and $_.CommandLine.IndexOf($App, [StringComparison]::OrdinalIgnoreCase) -ge 0
  } | Select-Object -First 1
  if ($running) { throw "A dev Nyx from this checkout is already running (electron.exe pid $($running.ProcessId)). Quit it from the tray first." }
  [void](Stop-DevOrphans)
  $busy = Get-NetTCPConnection -State Listen -LocalPort 18765, 23333 -ErrorAction SilentlyContinue
  if ($busy) {
    $ports = ($busy | Select-Object -ExpandProperty LocalPort -Unique) -join ', '
    $pids = ($busy | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '
    throw "Port $ports is in use (pid $pids). The chat renderer hardcodes 18765, so only one Nyx can run. Quit it first."
  }
  if ($Reset) { Initialize-DevProfile }

  $before = Get-IsolationSnapshot
  $env:MINICPM_SIDECAR_DIR = $Sidecar
  $env:MINICPM_PYTHON      = $VenvPython
  $env:MINICPM_MODEL_DIR   = $DevModels
  if ($Onboarding) { $env:MINICPM_FORCE_ONBOARDING = '1' } else { Remove-Item Env:MINICPM_FORCE_ONBOARDING -ErrorAction SilentlyContinue }
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  $env:NYX_DEV = '1'

  $launchArgs = @('launch.js', "--user-data-dir=$DevProfile")
  if ($DebugPort -gt 0) { $launchArgs += "--remote-debugging-port=$DebugPort" }
  $launchArgs += $AppArgs

  Say "Starting Nyx from source. Profile: $DevProfile (Ctrl+C or the tray menu to quit)"
  $code = Invoke-Native $App 'node' $launchArgs

  # After a hard kill the gateway notices its dead parent within a moment, which orphans its llama-server.
  for ($i = 0; $i -lt 4; $i++) { [void](Stop-DevOrphans); Start-Sleep -Milliseconds 500 }
  $toast = @(Remove-DevToastRegistrations)
  if ($toast.Count -gt 0) { Say "Removed the dev toast launcher this checkout left behind: $($toast -join ', ')" }
  $changed = Compare-IsolationSnapshot $before (Get-IsolationSnapshot)
  if ($changed.Count -gt 0) {
    Write-Host ''
    Write-Host '################################################################' -ForegroundColor Red
    Write-Host '# ISOLATION BREACH: the dev run changed things it must not touch #' -ForegroundColor Red
    Write-Host '################################################################' -ForegroundColor Red
    $changed | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
    Write-Host 'Do not start the installed Nyx until you have looked at this.' -ForegroundColor Red
    return 3
  }
  Say 'Isolation check passed: real profile and Claude/Codex hooks unchanged.'
  return $code
}

# ---- test and smoke ------------------------------------------------------------------------

# One timed gate: runs a native command with output on the console.
function Invoke-Gate([string]$Name, [string]$Dir, [string]$Exe, [string[]]$ArgList) {
  Say $Name
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $code = Invoke-Native $Dir $Exe $ArgList
  return [pscustomobject]@{ Name = $Name; Code = $code; Seconds = [int]$sw.Elapsed.TotalSeconds }
}

# The same unit-test gates ci.yml runs, so green here means the CI job will be green: UI typecheck, UI tests, UI
# build, host tests, capture-tool tests and the Python suite. pytest is the slowest, so it runs beside the rest.
function Invoke-Test {
  $logDir = Join-Path $Dev 'logs'
  New-Item -ItemType Directory -Force $logDir | Out-Null
  $pyOut = Join-Path $logDir 'pytest.out.txt'
  $pyErr = Join-Path $logDir 'pytest.err.txt'
  $py = $null
  try {
    $py = Start-Process -FilePath 'uv' -ArgumentList @('run', 'pytest', '-q') -WorkingDirectory $Sidecar -NoNewWindow -PassThru -RedirectStandardOutput $pyOut -RedirectStandardError $pyErr
    $null = $py.Handle
    Say 'pytest started in the background (minicpm-sidecar)'
  } catch {
    Warn "Could not start pytest: $($_.Exception.Message)"
  }

  $gates = @()
  $gates += Invoke-Gate 'ui typecheck' $App 'npm.cmd' @('run', 'typecheck:ui')
  $gates += Invoke-Gate 'ui tests' $App 'npm.cmd' @('run', 'test:ui')
  $gates += Invoke-Gate 'ui build' $App 'npm.cmd' @('run', 'build:ui')
  $gates += Invoke-Gate 'host tests (npm test)' $App 'npm.cmd' @('test')
  $capDir = Join-Path $Root 'scripts\nyx-capture'
  if (Test-Path (Join-Path $capDir 'node_modules')) {
    $capTests = @(Get-ChildItem -LiteralPath $capDir -Filter '*.test.cjs' | ForEach-Object { $_.Name })
    $gates += Invoke-Gate 'capture tools' $capDir 'node' (@('--test') + $capTests)
  } else {
    Warn 'Skipping the capture-tool tests (CI runs them): npm --prefix scripts/nyx-capture ci'
  }

  Say 'waiting for pytest'
  $pyCode = 1
  if ($py) {
    $py.WaitForExit()
    $pyCode = $py.ExitCode
    $outText = @(Get-Content -LiteralPath $pyOut -ErrorAction SilentlyContinue)
    $tail = if ($pyCode -eq 0) { 3 } else { 60 }
    $outText | Select-Object -Last $tail | Out-Host
    if ($pyCode -ne 0) { @(Get-Content -LiteralPath $pyErr -ErrorAction SilentlyContinue) | Select-Object -Last 20 | Out-Host }
  }
  $pySeconds = if ($py) { [int]($py.ExitTime - $py.StartTime).TotalSeconds } else { 0 }
  $gates += [pscustomobject]@{ Name = 'python (uv run pytest)'; Code = $pyCode; Seconds = $pySeconds }

  Write-Host ''
  $failed = 0
  foreach ($g in $gates) {
    $verdict = if ($g.Code -eq 0) { 'PASS' } else { "FAIL (exit $($g.Code))" }
    if ($g.Code -ne 0) { $failed++ }
    Write-Host ('{0,-26}: {1}  ({2}s)' -f $g.Name, $verdict, $g.Seconds)
  }
  if ($failed -gt 0) { return 1 }
  return 0
}

function Invoke-Smoke {
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('nyx-smoke-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force $tmp | Out-Null
  $env:RUNNER_TEMP = $tmp
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  try {
    $steps = @(
      @('voice loop', @('node_modules/electron/cli.js', 'test/nyx-voice-smoke.cjs')),
      @('voice loop (classic chat)', @('node_modules/electron/cli.js', 'test/nyx-voice-smoke-legacy.cjs')),
      @('vault migrate', @('node_modules/electron/cli.js', 'test/nyx-windows-smoke.cjs', 'migrate')),
      @('vault restart', @('node_modules/electron/cli.js', 'test/nyx-windows-smoke.cjs', 'restart')),
      @('vault cleared', @('node_modules/electron/cli.js', 'test/nyx-windows-smoke.cjs', 'cleared')),
      @('upgrade fixture', @('node_modules/electron/cli.js', 'test/nyx-upgrade-smoke.cjs')),
      @('nyx ui surfaces', @('node_modules/electron/cli.js', 'test/nyx-ui-smoke.cjs')),
      @('nyx ui missing bundle', @('node_modules/electron/cli.js', 'test/nyx-ui-smoke.cjs', 'missing-bundle')),
      @('snip overlay', @('node_modules/electron/cli.js', 'test/nyx-snip-smoke.cjs'))
    )
    # The voice loop and the surface smokes load the packaged bundle, so build it fresh every run: a
    # stale ui-dist would pass or fail on yesterday's code.
    Say 'smoke: building ui-dist (npm run build:ui)'
    $code = Invoke-Native $App 'npm.cmd' @('run', 'build:ui')
    if ($code -ne 0) { Write-Host "SMOKE FAILED: build:ui (exit $code)" -ForegroundColor Red; return 1 }
    foreach ($s in $steps) {
      Say "smoke: $($s[0])"
      $code = Invoke-Native $App 'node' $s[1]
      if ($code -ne 0) { Write-Host "SMOKE FAILED: $($s[0]) (exit $code)" -ForegroundColor Red; return 1 }
    }
    Say 'All smokes passed.'
    return 0
  } finally {
    Remove-Item Env:RUNNER_TEMP -ErrorAction SilentlyContinue
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# ---- install -------------------------------------------------------------------------------

# electron-builder's NSIS installer records InstallLocation under Software\<build.nsis.guid> (not under Uninstall).
function Get-NyxInstallDir {
  $guid = (Get-Content -LiteralPath (Join-Path $App 'package.json') -Raw | ConvertFrom-Json).build.nsis.guid
  foreach ($hive in 'HKCU', 'HKLM') {
    $p = Get-ItemProperty -Path ($hive + ':\Software\' + $guid) -ErrorAction SilentlyContinue
    if ($p -and $p.InstallLocation) { return $p.InstallLocation }
  }
  return $null
}

# Nyx-Setup crashes (0xC0000005 in the NSIS System plugin, 3 s after launch) when started from a Claude Code
# shell, even with a cleaned environment. Task Scheduler gives it a clean parent in the user's session.
function Invoke-InstallerViaTask([string]$Path) {
  $tn = 'NyxInstall'
  $tr = '\"' + $Path + '\" /S'
  & schtasks.exe /Create /TN $tn /TR $tr /SC ONCE /ST 23:59 /F | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "schtasks /Create failed (exit $LASTEXITCODE)" }
  try {
    & schtasks.exe /Run /TN $tn | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "schtasks /Run failed (exit $LASTEXITCODE)" }
    $deadline = (Get-Date).AddMinutes(5)
    do {
      Start-Sleep -Seconds 2
      $q = (& schtasks.exe /Query /TN $tn /V /FO LIST | Out-String)
      $busy = ($q -match 'Status:\s+Running') -or ($q -match 'Last Result:\s+267011')   # 267011 = not run yet
    } while ($busy -and (Get-Date) -lt $deadline)
    if ($busy) { throw 'The installer did not finish within 5 minutes.' }
    if ($q -match 'Last Result:\s+(-?\d+)') { return [int]$Matches[1] }
    return -1
  } finally {
    & schtasks.exe /Delete /TN $tn /F | Out-Null
  }
}

function Invoke-Install {
  if ($Run -notmatch '^\d+$') { throw 'install needs -Run <Actions run id>. List runs with: gh run list --workflow preview-mac.yml' }
  Assert-NyxNotRunning
  $repo = Get-RepoSlug
  $dest = Join-Path $Dev "artifacts\$Run"
  $setup = $null
  if (Test-Path -LiteralPath $dest) { $setup = Get-ChildItem -LiteralPath $dest -Recurse -Filter 'Nyx-Setup-*-x64.exe' -File | Select-Object -First 1 }
  if ($setup) {
    Say "Using the installer already downloaded from run $Run"
  } else {
    Say "Downloading $Artifact from run $Run ($repo)"
    Invoke-NativeOrThrow $Root 'gh' @('run', 'download', $Run, '-R', $repo, '-n', $Artifact, '-D', $dest)
    $setup = Get-ChildItem -LiteralPath $dest -Recurse -Filter 'Nyx-Setup-*-x64.exe' -File | Select-Object -First 1
  }
  if (-not $setup) { throw "No Nyx-Setup-*-x64.exe in $dest" }
  $version = $setup.Name -replace '^Nyx-Setup-(.+)-x64\.exe$', '$1'
  Say "Installer: $($setup.Name) ($version)"

  $backup = $null
  if (Test-Path $RealProfile) {
    $backup = Join-Path $Dev ('backups\nyx-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    Say "Backing up $RealProfile -> $backup (Chromium caches and models skipped)"
    & robocopy $RealProfile $backup /E /XD Cache 'Code Cache' GPUCache DawnGraphiteCache DawnWebGPUCache 'Shared Dictionary' models /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "Backup failed (robocopy exit $LASTEXITCODE); not installing." }
  } else {
    Say 'No existing profile at %APPDATA%\nyx; nothing to back up.'
  }

  Say 'Running the installer silently via Task Scheduler (about 30 seconds).'
  $setupExit = Invoke-InstallerViaTask $setup.FullName
  if ($setupExit -ne 0) { Warn "Installer exit code $setupExit." }

  $dir = Get-NyxInstallDir
  $exe = if ($dir) { Join-Path $dir 'Nyx.exe' } else { $null }
  if ($exe -and (Test-Path $exe)) {
    # electron-builder stamps the exe with four parts (0.19.0.0); the installer name has three.
    $got = (Get-Item $exe).VersionInfo.ProductVersion -replace '^(\d+\.\d+\.\d+)\.0$', '$1'
    if ($got -eq $version) { Say "Installed Nyx.exe ProductVersion $got matches the artifact." }
    else { Warn "Installed Nyx.exe is $got but the artifact is $version." }
  } else {
    Warn 'Could not find the installed Nyx.exe. Check the version by hand.'
  }
  Write-Host ''
  Write-Host 'If something is wrong (never force-kill Nyx; quit it from the tray):' -ForegroundColor Yellow
  Write-Host '  1. Quit Nyx, then uninstall it in Settings > Apps if you want this version gone.'
  if ($backup) {
    Write-Host ('  2. Restore the profile: robocopy "{0}" "{1}" /E' -f $backup, $RealProfile)
  } else {
    Write-Host '  2. (no profile backup was taken: there was no profile)'
  }
  Write-Host "  3. Reinstall the previous release: gh release download nyx-preview-<previous> -R $repo -p 'Nyx-Setup-*-x64.exe'"
  return 0
}

# ---- ci -------------------------------------------------------------------------------------

function Get-CiRuns([string]$Slug, [string]$Sha) {
  $json = & gh run list -R $Slug --commit $Sha --limit 20 --json databaseId,workflowName,status,conclusion,url
  if ($LASTEXITCODE -ne 0) { throw "gh run list failed with exit code $LASTEXITCODE" }
  $text = ($json -join [Environment]::NewLine).Trim()
  if (-not $text) { return @() }
  # Windows PowerShell 5.1 returns a JSON array as one object; foreach unrolls it.
  $runs = @()
  foreach ($run in (ConvertFrom-Json $text)) { $runs += $run }
  return $runs
}

# Pushes this branch, waits for the CI and Preview build runs of that commit, and reports. Exit 0 only when both are green.
function Invoke-Ci {
  $branch = (& git -C $Root branch --show-current).Trim()
  if (-not $branch) { throw 'HEAD is detached. Switch to a feat/, fix/ or chore/ branch first.' }
  if ($branch -eq 'main') { throw "Not pushing main from here: main only moves by fast-forward from a green branch, with the owner's OK." }
  $dirty = @(& git -C $Root status --short)
  if ($dirty.Count -gt 0) {
    Warn 'Uncommitted changes are NOT in this push; the runs test the last commit:'
    $dirty | Select-Object -First 15 | ForEach-Object { Write-Host "    $_" }
  }
  Say "Pushing $branch"
  Invoke-NativeOrThrow $Root 'git' @('push', '-u', 'origin', 'HEAD')
  $sha = (& git -C $Root rev-parse HEAD).Trim()
  $slug = Get-RepoSlug
  $short = $sha.Substring(0, 7)

  Say "Waiting for the runs of $short"
  $runs = @()
  $deadline = (Get-Date).AddSeconds(120)
  while ((Get-Date) -lt $deadline) {
    $runs = @(Get-CiRuns $slug $sha)
    $haveCi = @($runs | Where-Object { $_.workflowName -eq 'CI' }).Count -gt 0
    $haveBuild = @($runs | Where-Object { $_.workflowName -like 'Preview build*' }).Count -gt 0
    if ($haveCi -and $haveBuild) { break }
    Start-Sleep -Seconds 5
  }
  if ($runs.Count -eq 0) { throw "No workflow run started for $short within 2 minutes. Check the Actions tab." }

  $last = ''
  $errors = 0
  $limit = (Get-Date).AddMinutes(25)
  while ($true) {
    try {
      $runs = @(Get-CiRuns $slug $sha)
      $errors = 0
    } catch {
      $errors++
      if ($errors -ge 6) { throw }
    }
    $line = (@($runs | Sort-Object workflowName | ForEach-Object {
      $state = if ($_.status -eq 'completed') { $_.conclusion } else { $_.status }
      ($_.workflowName -split ' ')[0] + ': ' + $state
    }) -join '    ')
    if ($line -ne $last) { Say $line; $last = $line }
    if (@($runs | Where-Object { $_.status -ne 'completed' }).Count -eq 0) { break }
    if ((Get-Date) -gt $limit) { throw 'Runs are still going after 25 minutes; stopped watching (they keep running on GitHub).' }
    Start-Sleep -Seconds 15
  }

  $bad = @($runs | Where-Object { $_.conclusion -ne 'success' })
  foreach ($r in $bad) {
    Write-Host ''
    Warn "$($r.workflowName) ended $($r.conclusion): $($r.url)"
    $detail = (& gh run view "$($r.databaseId)" -R $slug --json jobs) -join [Environment]::NewLine | ConvertFrom-Json
    foreach ($j in $detail.jobs) {
      foreach ($s in $j.steps) {
        if ($s.conclusion -eq 'failure') { Write-Host "    failed: job '$($j.name)', step '$($s.name)'" }
      }
    }
    @(& gh run view "$($r.databaseId)" -R $slug --log-failed) | Select-Object -Last 60 | Out-Host
  }
  if ($bad.Count -gt 0) {
    Write-Host ''
    Write-Host 'Local repro: nyx-dev test (CI job) or nyx-dev smoke (a smoke step in the build).'
    return 1
  }

  $build = @($runs | Where-Object { $_.workflowName -like 'Preview build*' })[0]
  $ci = @($runs | Where-Object { $_.workflowName -eq 'CI' })[0]
  Write-Host ''
  Say "Green for $short on $branch."
  Write-Host "  CI run:        $($ci.databaseId)   $($ci.url)"
  if ($build) {
    Write-Host "  Build run:     $($build.databaseId)   $($build.url)"
    Write-Host ''
    Write-Host 'Next, when you want it:'
    Write-Host "  Install here (quit Nyx from the tray first): nyx-dev install -Run $($build.databaseId)"
    Write-Host '  Publish: /nyx-release <version>'
  }
  return 0
}

# ---- dispatch ------------------------------------------------------------------------------

try {
  $exitCode = 0
  switch ($Command) {
    'setup'   { Invoke-Setup }
    'start'   { $exitCode = Invoke-Start }
    'test'    { $exitCode = Invoke-Test }
    'smoke'   { $exitCode = Invoke-Smoke }
    'ci'      { $exitCode = Invoke-Ci }
    'install' { $exitCode = Invoke-Install }
    default   { Get-Help $PSCommandPath -Detailed | Out-Host }
  }
  exit $exitCode
} catch {
  Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
