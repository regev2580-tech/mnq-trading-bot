# start_max.ps1 — הפעלת מקס (Business Scout)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host ""
Write-Host "╔══════════════════════════════════════╗" -ForegroundColor Yellow
Write-Host "║   מקס — Business Scout 🧭            ║" -ForegroundColor Yellow
Write-Host "╚══════════════════════════════════════╝" -ForegroundColor Yellow
Write-Host ""

if (-not $env:ANTHROPIC_API_KEY) {
    $env:ANTHROPIC_API_KEY = [System.Environment]::GetEnvironmentVariable("ANTHROPIC_API_KEY","User")
}
# Anthropic key: kept in a private file, not a Windows variable, so Claude Code stays on the claude.ai subscription
$KeyFile = Join-Path $env:USERPROFILE ".secrets\anthropic-api-key.txt"
if (-not $env:ANTHROPIC_API_KEY -and (Test-Path $KeyFile)) { $env:ANTHROPIC_API_KEY = (Get-Content $KeyFile -Raw).Trim() }
if (-not $env:ANTHROPIC_API_KEY) {
    $key = Read-Host "ANTHROPIC_API_KEY"
    $env:ANTHROPIC_API_KEY = $key.Trim()
}

Write-Host "🌐 Dashboard: http://localhost:5001" -ForegroundColor Cyan
Write-Host "מפעיל את מקס... (Ctrl+C לעצירה)" -ForegroundColor Green
Write-Host ""

Set-Location $ScriptDir
python -X utf8 max_web.py
