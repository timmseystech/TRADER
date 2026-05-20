param(
  [int]$Port = 8787,
  [string]$Model = "llama3.2:3b",
  [string]$OllamaUrl = "http://127.0.0.1:11434"
)

$ErrorActionPreference = "Stop"
$env:PORT = "$Port"
$env:OLLAMA_MODEL = "$Model"
$env:OLLAMA_URL = "$OllamaUrl"

Write-Host "Starting Node.js GBP/USD manual signal assistant..." -ForegroundColor Green
Write-Host "Manual-only. No broker execution." -ForegroundColor Yellow

node server.js
