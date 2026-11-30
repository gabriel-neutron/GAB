# Builds the search index of the record at a gentle load until it ends. It starts Ollama when it
# does not answer, and it tries again after a stop. A second start goes on where the first ended.

Set-Location (Split-Path $PSScriptRoot)
$log = Join-Path $env:TEMP 'gab-index.log'
$ollama = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
# Each child process takes this priority, so the PC stays usable.
(Get-Process -Id $PID).PriorityClass = 'BelowNormal'

for ($turn = 1; $turn -le 20; $turn++) {
  try { Invoke-RestMethod http://127.0.0.1:11434/api/version -TimeoutSec 5 | Out-Null }
  catch { Start-Process $ollama serve -WindowStyle Hidden; Start-Sleep 20 }
  "$(Get-Date -Format s) turn $turn" | Out-File $log -Append -Encoding utf8
  cmd /c "pnpm worker index-text --gentle >> `"$log`" 2>&1"
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep 300
}
"$(Get-Date -Format s) end, exit $LASTEXITCODE" | Out-File $log -Append -Encoding utf8
