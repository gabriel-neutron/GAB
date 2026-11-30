# Builds the search index of the record at a gentle load until it ends or the time is over. Each
# turn starts its own Ollama, so a hung one does not last. A second start goes on where the first
# one ended.

# A second start would stop the Ollama of the first one.
$only = New-Object System.Threading.Mutex($false, 'gab-index-night')
if (-not $only.WaitOne(0)) { Write-Host 'The night run already runs.'; exit 1 }

Set-Location (Split-Path $PSScriptRoot)
$log = Join-Path $env:TEMP 'gab-index.log'
$ollama = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
# Each child process takes this priority, so the PC stays usable.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'
# Windows does not sleep while this process runs: ES_CONTINUOUS and ES_SYSTEM_REQUIRED.
$power = Add-Type -PassThru -Name Power -Namespace Night -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
$power::SetThreadExecutionState([uint32]'0x80000001') | Out-Null

# Origin of the number: decided, not calibrated. A night and a half.
$end = (Get-Date).AddHours(14)
do {
  Get-Process -Name 'ollama*', 'llama-server' -ErrorAction SilentlyContinue | Stop-Process -Force
  Start-Process $ollama serve -WindowStyle Hidden
  Start-Sleep 20
  "$(Get-Date -Format s) turn starts" | Out-File $log -Append -Encoding utf8
  # No input, so a question of a tool cannot hold the run.
  cmd /c "pnpm worker index-text --gentle >> `"$log`" 2>&1 <NUL"
  $code = $LASTEXITCODE
  "$(Get-Date -Format s) turn ends, exit $code" | Out-File $log -Append -Encoding utf8
  if ($code -ne 0) { Start-Sleep 300 }
} while ($code -ne 0 -and (Get-Date) -lt $end)
