# GBP/USD Manual Signal Assistant

A fully free, local-first, manual-only GBP/USD signal assistant.

It is not a trading bot. It does not connect to a broker. It does not place trades. It does not guarantee profit.

The system is designed to help reject weak trades, enforce risk discipline, paper-trade signals, and use Ollama as a local second-opinion reviewer.

## Architecture

1. Data layer: `src/data/marketData.js`
2. Deterministic signal engine: `src/engines/signalEngine.js`
3. Deterministic risk engine: `src/engines/riskEngine.js`
4. Paper trading engine: `src/engines/paperTradingEngine.js`
5. Journal store: `src/engines/journalStore.js`
6. Backtesting engine: `src/engines/backtestEngine.js`
7. Ollama reviewer: `src/ai/ollamaClient.js`
8. Frontend dashboard: `public/index.html`, `public/app.js`, `public/styles.css`
9. API routes: `server.js`

## Requirements

- Node.js 18 or newer
- Optional: Ollama for local AI review

## Setup from zero

```powershell
# 1. Install Node.js LTS from nodejs.org, then check:
node -v

# 2. Go into this project
cd gbpusd_manual_signal_assistant

# 3. No npm packages are required, but this validates package scripts
npm install

# 4. Run tests
npm test

# 5. Start server
npm start
```

Open:

```text
http://127.0.0.1:8787
```

## Ollama setup

Install Ollama from the official Ollama website, then pull a small local model:

```powershell
ollama pull llama3.2:3b
```

Optional stronger models if your computer can handle them:

```powershell
ollama pull qwen2.5:7b
ollama pull qwen2.5-coder:7b
ollama pull qwen3:8b
```

Start this app with a different model:

```powershell
$env:OLLAMA_MODEL="qwen2.5:7b"
npm start
```

## API routes

- `GET /api/config`
- `GET /api/gbpusd?interval=5min`
- `GET /api/gbpusd/history?interval=5min`
- `GET /api/ai/gbpusd-analysis?interval=5min`
- `GET /api/risk/settings`
- `POST /api/risk/settings`
- `GET /api/journal`
- `POST /api/journal`
- `GET /api/paper-trades`
- `POST /api/paper-trades`
- `GET /api/backtest?interval=5min`
- `POST /api/backtest`

## Testing

```powershell
npm test
```

Manual tests:

```powershell
curl http://127.0.0.1:8787/api/config
curl http://127.0.0.1:8787/api/gbpusd/history?interval=5min
curl http://127.0.0.1:8787/api/ai/gbpusd-analysis?interval=5min
curl http://127.0.0.1:8787/api/backtest?interval=5min
```

## Important limitations

Free market data is limited. Yahoo chart data is unofficial and may fail, delay, throttle, or change. When it fails, this project uses generated sample candles only for UI/testing. Do not trade from generated candles.

Spread is unavailable from Yahoo candle data, so the assistant warns when spread cannot be verified. A strong setup should be treated as paper-only unless you manually confirm spread and pricing from your own platform.

Backtests are conservative approximations, not predictions.

## Core rule

Risk control comes before signal confidence. If the risk engine locks trading, the AI cannot override it.
