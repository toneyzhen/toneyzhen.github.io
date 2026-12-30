# Registers a daily Windows Task Scheduler job that uploads Claude Code + Codex + Antigravity totals
# to the site (scripts/token_usage.py --publish). Run once, in PowerShell:
#
#   powershell -ExecutionPolicy Bypass -File scripts\schedule_token_sync.ps1
#
# Needs Python 3 and the GitHub CLI signed in (gh auth login). Remove the job with:
#   Unregister-ScheduledTask -TaskName "Portfolio token sync" -Confirm:$false

$ErrorActionPreference = 'Stop'
$taskName = 'Portfolio token sync'
$script = Join-Path $PSScriptRoot 'token_usage.py'
$repoDir = Split-Path $PSScriptRoot -Parent

# Prefer the Python launcher (py), then python on PATH for the visible test run
$py = Get-Command py -ErrorAction SilentlyContinue
$pyw = Get-Command pyw -ErrorAction SilentlyContinue
$pythonw = Get-Command pythonw -ErrorAction SilentlyContinue
if ($py) {
    $testExe = $py.Source
    $testArgs = @('-3', $script, '--publish')
} else {
    $python = Get-Command python -ErrorAction SilentlyContinue
    if (-not $python) { throw 'Python 3 was not found. Install it from python.org, then run this again.' }
    $testExe = $python.Source
    $testArgs = @($script, '--publish')
}
# Use windowless Python (pyw / pythonw) for the scheduled task so no terminal pops up at 9 PM
if ($pyw) {
    $exe = $pyw.Source
    $pyArgs = @('-3', $script, '--publish')
} elseif ($pythonw) {
    $exe = $pythonw.Source
    $pyArgs = @($script, '--publish')
} else {
    $exe = $testExe
    $pyArgs = $testArgs
}
# Task Scheduler takes one argument string; quote the script path in case it has spaces
$arguments = ($pyArgs | ForEach-Object { if ($_ -match ' ') { "`"$_`"" } else { $_ } }) -join ' '

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    throw 'The GitHub CLI (gh) was not found. Install it from cli.github.com and run: gh auth login'
}

# Try it once now so any problem shows up here, not silently in the background
Write-Host 'Test run:'
& $testExe @testArgs
if ($LASTEXITCODE -ne 0) { throw 'The test run failed; fix the error above, then run this again.' }

$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory $repoDir
$trigger = New-ScheduledTaskTrigger -Daily -At '9:00 PM'
# StartWhenAvailable: if the computer was off at 9 PM, run as soon as it's back
# Hidden: keep the scheduled task hidden so it runs silently in the background
$settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
    -Description 'Uploads Claude Code, Codex, and Antigravity token totals, excluding cached reads, to toneyzhen.github.io (data/tokens.json).' -Force | Out-Null

Write-Host "Scheduled '$taskName' to run daily at 9:00 PM (or at next startup if missed)."
