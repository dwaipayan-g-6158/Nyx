# Plays a WAV through the default output and waits for it to finish. ASCII only.
param(
  [Parameter(Mandatory = $true)][string]$Path
)
$player = New-Object System.Media.SoundPlayer $Path
$player.PlaySync()
