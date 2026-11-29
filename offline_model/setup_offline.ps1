# VoidTrace Offline Model Setup & Runner
$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "VoidTrace Offline Model Setup: iamherebefore/anything-1:3b" -ForegroundColor Cyan
Write-Host "Models Target Directory: $ScriptDir" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan

$env:OLLAMA_MODELS = $ScriptDir
$env:OLLAMA_HOST = "127.0.0.1:11434"

$localBin = Join-Path $ScriptDir "ollama\ollama.exe"
if (Test-Path $localBin) {
    $ollamaBin = $localBin
} elseif (Test-Path "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe") {
    $ollamaBin = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
} else {
    $ollamaBin = "ollama"
}

Write-Host "Ollama binary: $ollamaBin" -ForegroundColor Gray
Write-Host "Running iamherebefore/anything-1:3b from $ScriptDir ..." -ForegroundColor Green
& $ollamaBin run iamherebefore/anything-1:3b
