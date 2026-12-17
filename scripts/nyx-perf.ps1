<#
.SYNOPSIS
  Sample the resource use of a running dev Nyx, or measure the nyx-ui bundle size.

.DESCRIPTION
  Run from any folder:
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\nyx-perf.ps1 -Label <name> [-Seconds 60] [-IntervalSeconds 5] [-MeasureStartup]
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\nyx-perf.ps1 -Bundle [-BudgetPath <file>]
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\nyx-perf.ps1 -Compare -Label <idle> [-OpenLabel <name>] [-ClosedLabel <name>] [-PerfDir <dir>] [-BudgetPath <file>]

  Sampling needs a dev Nyx started with "nyx-dev.ps1 start" (this script never starts one). It sums the
  working set and CPU of every electron.exe whose command line holds the dev profile (.nyx-dev\profile),
  their child processes, and the gateway python.exe, llama-server.exe and whisper-server.exe of this
  checkout, then writes .nyx-dev\perf\<label>.json:
    { label, seconds, samples: [{ t, rssMb, cpuPct, electronRssMb, electronCpuPct }],
      median: { rssMb, cpuPct, electronRssMb, electronCpuPct }, processes: [{ name, count, rssMb }] }
  rssMb is the working set, which counts pages shared between Electron processes once per process, so
  it reads higher than Task Manager's private working set. cpuPct is the growth of processor seconds
  divided by elapsed seconds, as a percentage of one core. The electron* fields cover the pet's
  Electron processes only; the rest is the sidecar (gateway plus the model servers).

  -Bundle reads clawd-on-desk\ui-dist\assets, gzips every .js and .css file in memory with .NET
  GZipStream (sizes approximate what a zlib gzip gives), prints them and compares them with the
  "absolute" limits of perf-budget.json. Files named host-* are the host entry; each other file is a
  surface chunk. KB means 1024 bytes. The result is also written to .nyx-dev\perf\bundle.json.

  -MeasureStartup (idle run only; start it right after nyx-dev.ps1 start) waits for GET /api/health on the
  gateway to answer 200, then stores startupSeconds in the measurement: time from the creation of the main
  Electron process. The main process must be under 30 s old, else the script exits 2.

  -Compare runs scripts\nyx-perf-compare.cjs on <PerfDir>\<Label>.json (the idle run, with startupSeconds), plus
  <OpenLabel>.json (a nyx-ui window open) and <ClosedLabel>.json (closed again) when given, against the budget
  file, and prints "perf: PASS" or one "perf: FAIL <reason>" line per failure. -PerfDir defaults to .nyx-dev\perf.
  It fails closed: a missing, empty or too short measurement, or a null the check needs in the budget, is exit 2.

  Exit codes: 0 done (and within budget for -Bundle and -Compare), 1 over budget, 2 nothing usable to measure.
#>
param(
  [ValidatePattern('^[A-Za-z0-9._-]+$')]
  [string]$Label,
  [ValidateRange(1, 86400)]
  [int]$Seconds = 60,
  [ValidateRange(1, 3600)]
  [int]$IntervalSeconds = 5,
  [switch]$Bundle,
  [switch]$Compare,
  [switch]$MeasureStartup,
  [ValidatePattern('^[A-Za-z0-9._-]+$')]
  [string]$OpenLabel,
  [ValidatePattern('^[A-Za-z0-9._-]+$')]
  [string]$ClosedLabel,
  [string]$PerfDir,
  [string]$BudgetPath
)

$ErrorActionPreference = 'Stop'

$Root       = Split-Path -Parent $PSScriptRoot
$App        = Join-Path $Root 'clawd-on-desk'
$Sidecar    = Join-Path $Root 'minicpm-sidecar'
$Dev        = Join-Path $Root '.nyx-dev'
$DevProfile = Join-Path $Dev 'profile'
if (-not $PerfDir) { $PerfDir = Join-Path $Dev 'perf' }
if (-not $BudgetPath) { $BudgetPath = Join-Path $Root 'docs\superpowers\specs\perf-budget.json' }

function Fail([string]$Message) { Write-Host "perf: $Message" -ForegroundColor Red }

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false)))
}

function Get-Median([double[]]$Values) {
  $s = @($Values | Sort-Object)
  $n = $s.Count
  if ($n % 2 -eq 1) { return [double]$s[[int](($n - 1) / 2)] }
  return ([double]$s[$n / 2 - 1] + [double]$s[$n / 2]) / 2
}

# ---- bundle size -----------------------------------------------------------------------------

function Get-GzipBytes([string]$Path) {
  $raw = [IO.File]::ReadAllBytes($Path)
  $ms = New-Object IO.MemoryStream
  $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionLevel]::Optimal, $true)
  $gz.Write($raw, 0, $raw.Length)
  $gz.Dispose()
  return $ms.Length
}

function Invoke-BundleCheck {
  $dir = Join-Path $App 'ui-dist\assets'
  if (-not (Test-Path $dir)) {
    Fail "no UI bundle at $dir. Build it: npm --prefix clawd-on-desk/nyx-ui ci, then npm --prefix clawd-on-desk run build:ui"
    return 2
  }
  if (-not (Test-Path $BudgetPath)) { Fail "budget file not found: $BudgetPath"; return 2 }
  $limits = (Get-Content -Raw -Path $BudgetPath | ConvertFrom-Json).absolute
  if (-not $limits -or $null -eq $limits.bundleHostGzipKb -or $null -eq $limits.bundleChunkGzipKb) {
    Fail "$BudgetPath has no absolute.bundleHostGzipKb / bundleChunkGzipKb"
    return 2
  }
  $hostLimit = [double]$limits.bundleHostGzipKb
  $chunkLimit = [double]$limits.bundleChunkGzipKb

  $files = @(Get-ChildItem -Path $dir -File | Where-Object { $_.Extension -in '.js', '.css' } | Sort-Object Name)
  if ($files.Count -eq 0) { Fail "no .js or .css files under $dir"; return 2 }
  $rows = @()
  foreach ($f in $files) {
    $rows += [pscustomobject]@{
      file    = $f.Name
      role    = $(if ($f.Name -like 'host-*') { 'host' } else { 'chunk' })
      rawKb   = [Math]::Round($f.Length / 1KB, 1)
      gzipKb  = [Math]::Round((Get-GzipBytes $f.FullName) / 1KB, 1)
    }
  }
  $hostKb = [Math]::Round((($rows | Where-Object { $_.role -eq 'host' } | Measure-Object gzipKb -Sum).Sum), 1)
  $totalKb = [Math]::Round((($rows | Measure-Object gzipKb -Sum).Sum), 1)
  $rows | Format-Table file, role, rawKb, gzipKb -AutoSize | Out-String | Write-Host
  $other = @(Get-ChildItem -Path $dir -File | Where-Object { $_.Extension -notin '.js', '.css' })
  if ($other.Count -gt 0) {
    $otherKb = [Math]::Round((($other | Measure-Object Length -Sum).Sum) / 1KB, 1)
    Write-Host "other assets (not budgeted): $($other.Count) files, $otherKb KB raw"
  }
  Write-Host "host $hostKb KB gzip (limit $hostLimit), all $totalKb KB gzip"

  $failures = @()
  if ($hostKb -gt $hostLimit) { $failures += "host is $hostKb KB gzip, limit $hostLimit KB" }
  foreach ($r in ($rows | Where-Object { $_.role -eq 'chunk' -and $_.gzipKb -gt $chunkLimit })) {
    $failures += "chunk $($r.file) is $($r.gzipKb) KB gzip, limit $chunkLimit KB"
  }

  if (-not (Test-Path $PerfDir)) { New-Item -ItemType Directory -Path $PerfDir | Out-Null }
  $out = [ordered]@{
    hostGzipKb = $hostKb; totalGzipKb = $totalKb
    limits = [ordered]@{ hostGzipKb = $hostLimit; chunkGzipKb = $chunkLimit }
    files = @($rows)
    ok = ($failures.Count -eq 0)
  }
  Write-Utf8NoBom (Join-Path $PerfDir 'bundle.json') (ConvertTo-Json -InputObject $out -Depth 5)

  if ($failures.Count -gt 0) {
    foreach ($m in $failures) { Fail "bundle FAIL $m" }
    return 1
  }
  Write-Host 'perf: bundle PASS' -ForegroundColor Green
  return 0
}

# ---- process sampling ------------------------------------------------------------------------

# The dev Nyx's processes, picked the way Stop-DevOrphans in nyx-dev.ps1 recognises them:
#  - electron.exe with the dev profile in its command line, plus every electron/python/llama-server/
#    whisper-server below one in the process tree (Chromium children do not always repeat the switch);
#  - gateway python.exe, llama-server.exe and whisper-server.exe whose command line names this checkout.
# Returns @{ Roots = <main electron count>; Procs = <Win32_Process rows> }.
function Get-NyxProcesses {
  $all = @(Get-CimInstance Win32_Process)
  $names = 'electron.exe', 'python.exe', 'llama-server.exe', 'whisper-server.exe'
  $children = @{}
  foreach ($p in $all) {
    $k = [int]$p.ParentProcessId
    if (-not $children.ContainsKey($k)) { $children[$k] = New-Object System.Collections.ArrayList }
    [void]$children[$k].Add($p)
  }
  $picked = @{}
  $queue = New-Object System.Collections.Queue
  foreach ($p in $all) {
    if ($p.Name -ne 'electron.exe' -or -not $p.CommandLine) { continue }
    if ($p.CommandLine.IndexOf($DevProfile, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
    $picked[[int]$p.ProcessId] = $p
    $queue.Enqueue($p)
  }
  $roots = $picked.Count
  $mine = [regex]::Escape($Sidecar) + '|' + [regex]::Escape($Dev)
  foreach ($p in $all) {
    if (-not $p.CommandLine -or $p.CommandLine -notmatch $mine) { continue }
    if ($p.Name -match '^(llama-server|whisper-server)\.exe$' -or ($p.Name -eq 'python.exe' -and $p.CommandLine -match '-m gateway')) {
      if (-not $picked.ContainsKey([int]$p.ProcessId)) { $picked[[int]$p.ProcessId] = $p; $queue.Enqueue($p) }
    }
  }
  while ($queue.Count -gt 0) {
    $cur = $queue.Dequeue()
    $kids = $children[[int]$cur.ProcessId]
    if (-not $kids) { continue }
    foreach ($c in $kids) {
      if ($names -contains $c.Name -and -not $picked.ContainsKey([int]$c.ProcessId)) {
        $picked[[int]$c.ProcessId] = $c
        $queue.Enqueue($c)
      }
    }
  }
  return @{ Roots = $roots; Procs = @($picked.Values) }
}

# One reading: working set in MB and per-pid processor seconds, for all picked processes and for the electron ones.
function Get-Reading {
  $found = Get-NyxProcesses
  $r = @{ Roots = $found.Roots; Rss = 0.0; ElectronRss = 0.0; Cpu = @{}; Electron = @{}; Procs = $found.Procs }
  foreach ($p in $found.Procs) {
    $mb = [double]$p.WorkingSetSize / 1MB
    $cpu = ([double]$p.KernelModeTime + [double]$p.UserModeTime) / 1e7
    $r.Rss += $mb
    $r.Cpu[[int]$p.ProcessId] = $cpu
    if ($p.Name -eq 'electron.exe') { $r.ElectronRss += $mb; $r.Electron[[int]$p.ProcessId] = $true }
  }
  return $r
}

# Processor seconds used between two readings: growth for pids seen in both, all of it for a pid that appeared
# in between (it started inside the interval), nothing for one that exited.
function Get-CpuGrowth($Prev, $Cur, [bool]$ElectronOnly) {
  $sum = 0.0
  foreach ($procId in $Cur.Cpu.Keys) {
    if ($ElectronOnly -and -not $Cur.Electron.ContainsKey($procId)) { continue }
    $before = 0.0
    if ($Prev.Cpu.ContainsKey($procId)) { $before = $Prev.Cpu[$procId] }
    $sum += [Math]::Max(0.0, $Cur.Cpu[$procId] - $before)
  }
  return $sum
}

# Seconds from the creation of the dev Nyx's main Electron process to the first 200 from the gateway's
# /api/health (chat renderer, nyx-dev and the sidecar all use 18765). $null, after a message, when the main
# process is more than 30 s old (the measurement would not be a start), exits, or the gateway stays silent.
function Get-StartupSeconds {
  $mains = @(Get-CimInstance Win32_Process -Filter "Name = 'electron.exe'" | Where-Object {
    $_.CommandLine -and $_.CommandLine.IndexOf($DevProfile, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.CommandLine -notmatch '--type='
  } | Sort-Object CreationDate -Descending)
  if ($mains.Count -eq 0) { Fail 'cannot find the main Electron process of the dev Nyx'; return $null }
  $main = $mains[0]
  $age = ((Get-Date) - $main.CreationDate).TotalSeconds
  if ($age -gt 30) {
    Fail "the main process is $([int]$age) s old; run -MeasureStartup within 30 s of nyx-dev.ps1 start"
    return $null
  }
  $url = 'http://127.0.0.1:18765/api/health'
  $deadline = $main.CreationDate.AddSeconds(300)
  while ((Get-Date) -lt $deadline) {
    $status = 0
    try { $status = [int](Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2).StatusCode } catch { $status = 0 }
    if ($status -eq 200) { return [Math]::Round(((Get-Date) - $main.CreationDate).TotalSeconds, 1) }
    if (-not (Get-Process -Id $main.ProcessId -ErrorAction SilentlyContinue)) { Fail 'Nyx exited while waiting for the gateway'; return $null }
    Start-Sleep -Milliseconds 250
  }
  Fail "no 200 from $url within 300 s of the start"
  return $null
}

# Runs scripts\nyx-perf-compare.cjs on the saved measurements. Its output is only printed, so the function returns
# nothing but the exit code (0 pass, 1 over budget, 2 nothing usable).
function Invoke-Compare {
  if (-not $Label) { Fail 'pass -Label <idle measurement> with -Compare'; return 2 }
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { Fail 'node is not on PATH'; return 2 }
  $nodeArgs = @((Join-Path $PSScriptRoot 'nyx-perf-compare.cjs'), '--perf-dir', $PerfDir, '--label', $Label, '--budget', $BudgetPath)
  if ($OpenLabel) { $nodeArgs += @('--open', $OpenLabel) }
  if ($ClosedLabel) { $nodeArgs += @('--closed', $ClosedLabel) }
  $before = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $node.Source @nodeArgs 2>&1 | ForEach-Object { Write-Host "$_" }
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $before
  }
  if ($code -isnot [int]) { return 2 }
  return $code
}

function Invoke-Sample {
  if (-not $Label) { Fail 'pass -Label <name> to sample, or -Bundle to measure the bundle'; return 2 }
  $prev = Get-Reading
  if ($prev.Roots -eq 0) {
    Fail "no dev Nyx is running (no electron.exe with $DevProfile in its command line). Start one with: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\nyx-dev.ps1 start"
    return 2
  }
  $startup = $null
  if ($MeasureStartup) {
    $startup = Get-StartupSeconds
    if ($null -eq $startup) { return 2 }
    Write-Host "perf: startup $startup s"
    $prev = Get-Reading
  }
  $count = [Math]::Max(1, [int][Math]::Floor($Seconds / $IntervalSeconds))
  Write-Host "perf: sampling $label every $IntervalSeconds s, $count samples ($($prev.Procs.Count) processes)"
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $prevT = 0.0
  $samples = @()
  $cur = $prev
  for ($i = 1; $i -le $count; $i++) {
    $wait = $i * $IntervalSeconds - $clock.Elapsed.TotalSeconds
    if ($wait -gt 0) { Start-Sleep -Milliseconds ([int]($wait * 1000)) }
    $cur = Get-Reading
    $t = $clock.Elapsed.TotalSeconds
    if ($cur.Roots -eq 0) {
      Fail "Nyx exited after $([Math]::Round($t, 1)) s; nothing written"
      return 2
    }
    $elapsed = $t - $prevT
    $s = [ordered]@{
      t              = [Math]::Round($t, 1)
      rssMb          = [Math]::Round($cur.Rss, 1)
      cpuPct         = [Math]::Round(100 * (Get-CpuGrowth $prev $cur $false) / $elapsed, 2)
      electronRssMb  = [Math]::Round($cur.ElectronRss, 1)
      electronCpuPct = [Math]::Round(100 * (Get-CpuGrowth $prev $cur $true) / $elapsed, 2)
    }
    $samples += [pscustomobject]$s
    Write-Host ("  t={0,6:N1}s  rss={1,8:N1} MB  cpu={2,6:N2}%  (electron {3:N1} MB, {4:N2}%)" -f $s.t, $s.rssMb, $s.cpuPct, $s.electronRssMb, $s.electronCpuPct)
    $prev = $cur
    $prevT = $t
  }

  $median = [ordered]@{
    rssMb          = [Math]::Round((Get-Median ($samples | ForEach-Object { $_.rssMb })), 1)
    cpuPct         = [Math]::Round((Get-Median ($samples | ForEach-Object { $_.cpuPct })), 2)
    electronRssMb  = [Math]::Round((Get-Median ($samples | ForEach-Object { $_.electronRssMb })), 1)
    electronCpuPct = [Math]::Round((Get-Median ($samples | ForEach-Object { $_.electronCpuPct })), 2)
  }
  $processes = @($cur.Procs | Group-Object Name | Sort-Object Name | ForEach-Object {
    [pscustomobject][ordered]@{
      name  = $_.Name
      count = $_.Count
      rssMb = [Math]::Round((($_.Group | Measure-Object WorkingSetSize -Sum).Sum) / 1MB, 1)
    }
  })
  $out = [ordered]@{
    label     = $Label
    seconds   = $Seconds
    samples   = @($samples)
    median    = $median
    processes = $processes
  }
  if ($null -ne $startup) { $out['startupSeconds'] = $startup }
  if (-not (Test-Path $PerfDir)) { New-Item -ItemType Directory -Path $PerfDir | Out-Null }
  $path = Join-Path $PerfDir "$Label.json"
  Write-Utf8NoBom $path (ConvertTo-Json -InputObject $out -Depth 5)
  Write-Host ("perf: {0} median rss {1:N1} MB, cpu {2:N2}% of one core ({3} samples) -> {4}" -f $Label, $median.rssMb, $median.cpuPct, $samples.Count, $path) -ForegroundColor Green
  return 0
}

if ($Bundle) { exit (Invoke-BundleCheck) }
if ($Compare) { exit (Invoke-Compare) }
exit (Invoke-Sample)
