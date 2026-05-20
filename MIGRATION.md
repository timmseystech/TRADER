# Migration from the current PowerShell app

## What changes

Your current app is:

- `index.html`: large single-file frontend with inline CSS and JavaScript.
- `server.ps1`: PowerShell `HttpListener` server with data routes, local deterministic overlay logic, and Ollama fallback.

This version moves the trading logic into testable JavaScript modules:

- `src/engines/signalEngine.js`
- `src/engines/riskEngine.js`
- `src/engines/paperTradingEngine.js`
- `src/engines/journalStore.js`
- `src/engines/backtestEngine.js`
- `src/ai/ollamaClient.js`

## Safe migration path

1. Keep your old files untouched.
2. Copy this folder beside your old project, not over it.
3. Run this version on the same default port only after closing the old PowerShell server.
4. Compare `/api/gbpusd/history` from old and new.
5. Compare `/api/ai/gbpusd-analysis` from old and new.
6. Only then replace the old launch process.

## Why Node.js is recommended here

PowerShell is fine for a single local server, but this target system needs modular engines, JSON stores, testable functions, and stricter AI JSON validation. Node.js is a better fit because the frontend, deterministic engines, API routes, journal logic, and tests can all share the same JavaScript logic.

## Rollback

Close the Node terminal and run your old command again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\server.ps1
```
