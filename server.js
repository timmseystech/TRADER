const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const { APP_CONFIG, DEFAULT_RISK_SETTINGS } = require("./src/config");
const { normaliseInterval } = require("./src/utils/time");
const { getHistory, getLiveQuote } = require("./src/data/marketData");
const { analyseSignal } = require("./src/engines/signalEngine");
const { evaluateRisk, mergeSettings } = require("./src/engines/riskEngine");
const { loadJournal, addDecision, getDailyStats, summariseJournal, readJson, writeJson } = require("./src/engines/journalStore");
const { createPaperTrade, updateOpenTrades, summarisePaperTrades, loadPaperTrades, manuallySkipTrade } = require("./src/engines/paperTradingEngine");
const { runTrainTestBacktest } = require("./src/engines/backtestEngine");
const { callOllamaAnalysis, deterministicFallbackAi } = require("./src/ai/ollamaClient");

const PUBLIC_DIR = path.join(__dirname, "public");

function ensureDataFiles() {
  fs.mkdirSync(path.join(__dirname, "data"), { recursive: true });
  if (!fs.existsSync(APP_CONFIG.riskSettingsPath)) {
    writeJson(APP_CONFIG.riskSettingsPath, DEFAULT_RISK_SETTINGS);
  }
  if (!fs.existsSync(APP_CONFIG.journalPath)) {
    writeJson(APP_CONFIG.journalPath, { decisions: [], dailyStats: {}, reviewNotes: [], mistakeSummaries: [], updated: new Date().toISOString() });
  }
  if (!fs.existsSync(APP_CONFIG.paperTradesPath)) {
    writeJson(APP_CONFIG.paperTradesPath, { trades: [], updated: new Date().toISOString() });
  }
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function sendText(res, statusCode, text, contentType = "text/plain; charset=utf-8") {
  res.writeHead(statusCode, { "Content-Type": contentType, "Cache-Control": "no-store" });
  res.end(text);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("Invalid JSON body"));
      }
    });
  });
}

function serveStatic(req, res, pathname) {
  const filePath = pathname === "/" ? path.join(PUBLIC_DIR, "index.html") : path.join(PUBLIC_DIR, pathname.replace(/^\/+/, ""));
  const resolved = path.resolve(filePath);

  if (!resolved.startsWith(PUBLIC_DIR)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    sendText(res, 404, "Not found");
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8"
  };

  sendText(res, 200, fs.readFileSync(resolved), contentTypes[ext] || "application/octet-stream");
}

function getRiskSettings() {
  return mergeSettings(readJson(APP_CONFIG.riskSettingsPath, DEFAULT_RISK_SETTINGS));
}

async function buildFullAnalysis(url) {
  const interval = normaliseInterval(url.searchParams.get("interval") || APP_CONFIG.defaultInterval);
  const history = await getHistory(interval);
  const live = await getLiveQuote(interval);
  const settings = getRiskSettings();
  const journalStats = getDailyStats(undefined, APP_CONFIG.journalPath);
  const signal = analyseSignal({
    candles: history.candles,
    interval,
    spreadPips: live.spreadPips
  });
  const risk = evaluateRisk({
    pair: "GBP/USD",
    signal,
    settings,
    stats: journalStats,
    spreadPips: live.spreadPips,
    volatilityAtrPips: signal.volatility?.atrPips
  });

  let ai;
  try {
    ai = await callOllamaAnalysis({
      pair: "GBP/USD",
      interval,
      candles: history.candles,
      signal,
      risk,
      ollamaUrl: APP_CONFIG.ollamaUrl,
      model: APP_CONFIG.ollamaModel
    });
  } catch (error) {
    ai = deterministicFallbackAi({
      pair: "GBP/USD",
      interval,
      signal,
      risk,
      model: APP_CONFIG.ollamaModel,
      error
    });
  }

  const finalStatus = risk.status === "risk_locked"
    ? "risk_locked"
    : ai.tradeSetup?.finalStatus || risk.finalSignalStatus;

  const decision = addDecision({
    pair: "GBP/USD",
    interval,
    finalStatus,
    signalStatus: signal.status,
    riskStatus: risk.status,
    direction: signal.direction,
    signal,
    risk,
    reason: signal.reason,
    invalidation: signal.invalidation,
    aiCommentary: ai.commentary,
    source: ai.source
  });

  updateOpenTrades(history.candles, APP_CONFIG.paperTradesPath, APP_CONFIG.journalPath, settings.accountBalance);

  return {
    pair: "GBP/USD",
    interval,
    quote: live,
    signal,
    risk,
    ai,
    finalStatus,
    decisionId: decision.id,
    journalSummary: summariseJournal(APP_CONFIG.journalPath),
    paperTradeSummary: summarisePaperTrades(APP_CONFIG.paperTradesPath),
    dataWarning: history.dataWarning,
    updated: new Date().toISOString()
  };
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method.toUpperCase();

  if (method === "OPTIONS") {
    sendJson(res, 204, {});
    return;
  }

  if (pathname === "/api/config" && method === "GET") {
    sendJson(res, 200, {
      pair: APP_CONFIG.pair,
      defaultInterval: APP_CONFIG.defaultInterval,
      intervals: APP_CONFIG.validIntervals,
      dataProvider: APP_CONFIG.dataProvider,
      model: APP_CONFIG.ollamaModel,
      ollamaUrl: APP_CONFIG.ollamaUrl,
      manualOnly: true,
      brokerExecution: false
    });
    return;
  }

  if (pathname === "/api/gbpusd" && method === "GET") {
    const interval = normaliseInterval(url.searchParams.get("interval") || APP_CONFIG.defaultInterval);
    sendJson(res, 200, await getLiveQuote(interval));
    return;
  }

  if (pathname === "/api/gbpusd/history" && method === "GET") {
    const interval = normaliseInterval(url.searchParams.get("interval") || APP_CONFIG.defaultInterval);
    sendJson(res, 200, await getHistory(interval));
    return;
  }

  if (pathname === "/api/ai/gbpusd-analysis" && method === "GET") {
    sendJson(res, 200, await buildFullAnalysis(url));
    return;
  }

  if (pathname === "/api/risk/settings") {
    if (method === "GET") {
      sendJson(res, 200, getRiskSettings());
      return;
    }
    if (method === "POST") {
      const body = await parseBody(req);
      const next = mergeSettings(body);
      writeJson(APP_CONFIG.riskSettingsPath, next);
      sendJson(res, 200, next);
      return;
    }
  }

  if (pathname === "/api/journal") {
    if (method === "GET") {
      sendJson(res, 200, summariseJournal(APP_CONFIG.journalPath));
      return;
    }
    if (method === "POST") {
      const body = await parseBody(req);
      sendJson(res, 201, addDecision(body, APP_CONFIG.journalPath));
      return;
    }
  }

  if (pathname === "/api/paper-trades") {
    if (method === "GET") {
      sendJson(res, 200, { ...summarisePaperTrades(APP_CONFIG.paperTradesPath), store: loadPaperTrades(APP_CONFIG.paperTradesPath) });
      return;
    }
    if (method === "POST") {
      const body = await parseBody(req);
      if (body.action === "skip" && body.id) {
        sendJson(res, 200, manuallySkipTrade(body.id, body.note || "", APP_CONFIG.paperTradesPath));
        return;
      }
      sendJson(res, 201, createPaperTrade(body, APP_CONFIG.paperTradesPath));
      return;
    }
  }

  if (pathname === "/api/backtest" && (method === "GET" || method === "POST")) {
    const interval = normaliseInterval(url.searchParams.get("interval") || APP_CONFIG.defaultInterval);
    const history = await getHistory(interval);
    const settings = getRiskSettings();
    const body = method === "POST" ? await parseBody(req) : {};
    const result = runTrainTestBacktest({
      candles: body.candles || history.candles,
      interval,
      settings: body.settings || settings,
      spreadPips: body.spreadPips ?? null,
      expiryCandles: body.expiryCandles || 24,
      step: body.step || 3
    });
    sendJson(res, 200, {
      ...result,
      dataWarning: history.dataWarning,
      warning: "Backtest is approximate, conservative, and not a prediction of future results."
    });
    return;
  }

  sendJson(res, 404, { error: "Not found" });
}

async function requestHandler(req, res) {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    serveStatic(req, res, url.pathname);
  } catch (error) {
    sendJson(res, 500, {
      error: error.message || String(error),
      manualOnly: true
    });
  }
}

ensureDataFiles();

const server = http.createServer(requestHandler);
server.listen(APP_CONFIG.port, "127.0.0.1", () => {
  console.log("");
  console.log(`GBP/USD manual signal assistant running at http://127.0.0.1:${APP_CONFIG.port}`);
  console.log(`Manual-only. No broker execution. No real-money automation.`);
  console.log(`Ollama: ${APP_CONFIG.ollamaModel} at ${APP_CONFIG.ollamaUrl}`);
  console.log("");
});
