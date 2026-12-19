// MeshLite starter server. Node.js 18+, no dependencies.
//
// It does two things:
//   1. Serves the page in ./public.
//   2. POST /api/meshlite-session: asks MeshLite for a short-lived session token
//      with your secret key, and returns { sessionToken } to the page.
//
// The voice provider (and its API key) is connected in the MeshLite Console,
// not here. This server never sees the provider key.

import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MESHLITE_API = "https://console.meshlite.io";
// Spoken language of the conversation: "en", "fr" or "zh-CN".
const LANGUAGE = "en";
// Session tokens this server issues per visitor IP address per minute.
const SESSIONS_PER_MINUTE = 10;

const here = dirname(fileURLToPath(import.meta.url));

// Reads .env into process.env. Values already set in the environment win.
export function loadEnvFile(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    process.env[match[1]] = value;
  }
}

export function readConfig(env = process.env) {
  const port = Number(env.PORT || 3000);
  return {
    port,
    secretKey: env.MESHLITE_SECRET_KEY || "",
    publishableKey: env.MESHLITE_PUBLISHABLE_KEY || "",
    origin: (env.MESHLITE_ORIGIN || `http://localhost:${port}`).replace(/\/+$/, ""),
    avatar: env.MESHLITE_AVATAR || "",
  };
}

// Names of the settings that are missing or look wrong. Never the values.
export function configProblems(config) {
  const problems = [];
  // A value copied from .env.example as it is ("ml_sk_test_...") counts as missing.
  config = { ...config, secretKey: config.secretKey.endsWith("...") ? "" : config.secretKey,
    publishableKey: config.publishableKey.endsWith("...") ? "" : config.publishableKey };
  if (!config.secretKey) problems.push("Set MESHLITE_SECRET_KEY in .env (a secret key, ml_sk_...).");
  else if (!config.secretKey.startsWith("ml_sk_")) problems.push("MESHLITE_SECRET_KEY must start with ml_sk_.");
  if (!config.publishableKey) problems.push("Set MESHLITE_PUBLISHABLE_KEY in .env (a publishable key, ml_pk_...).");
  else if (!config.publishableKey.startsWith("ml_pk_")) problems.push("MESHLITE_PUBLISHABLE_KEY must start with ml_pk_.");
  const kind = (key) => (key.includes("_live_") ? "live" : key.includes("_test_") ? "test" : null);
  if (kind(config.secretKey) && kind(config.publishableKey) && kind(config.secretKey) !== kind(config.publishableKey)) {
    problems.push("MESHLITE_SECRET_KEY and MESHLITE_PUBLISHABLE_KEY must both be test keys or both be live keys.");
  }
  return problems;
}

const STATIC_FILES = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
};

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function sendError(response, status, code, message, retryable = false) {
  sendJson(response, status, { error: { code, message, retryable } });
}

async function createMeshLiteSession(config, fetchImpl) {
  const response = await fetchImpl(`${MESHLITE_API}/api/v1/client-sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.secretKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      publishableKey: config.publishableKey,
      origin: config.origin, // from server configuration, never from the browser request
      avatar: config.avatar || undefined,
      conversation: { language: LANGUAGE, responseStyle: "concise", idleTimeout: 30 },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, ok: response.ok, body };
}

export function createApp(config, { fetchImpl = fetch } = {}) {
  const hits = new Map(); // ip -> timestamps of the last minute

  function rateLimited(ip) {
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((time) => now - time < 60_000);
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 10_000) hits.clear();
    return recent.length > SESSIONS_PER_MINUTE;
  }

  return createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    try {
      if (request.method === "GET" && STATIC_FILES[pathname]) {
        const [file, type] = STATIC_FILES[pathname];
        response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
        response.end(readFileSync(join(here, "public", file)));
        return;
      }

      if (request.method === "GET" && pathname === "/api/health") {
        const problems = configProblems(config);
        sendJson(response, 200, { ok: true, configured: problems.length === 0, origin: config.origin, problems });
        return;
      }

      // Public values for the page. The publishable key is safe to expose.
      if (request.method === "GET" && pathname === "/api/config") {
        sendJson(response, 200, { publishableKey: config.publishableKey, avatar: config.avatar, language: LANGUAGE });
        return;
      }

      if (request.method === "POST" && pathname === "/api/meshlite-session") {
        const problems = configProblems(config);
        if (problems.length) {
          sendError(response, 500, "CONFIG_MISSING", `${problems.join(" ")} Then restart the server.`);
          return;
        }
        const pageOrigin = request.headers.origin;
        if (pageOrigin && pageOrigin !== config.origin) {
          sendError(response, 403, "ORIGIN_MISMATCH",
            `This page runs on ${pageOrigin}, but MESHLITE_ORIGIN is ${config.origin}. Open ${config.origin}, or change MESHLITE_ORIGIN and your Console project to match.`);
          return;
        }
        if (rateLimited(request.socket.remoteAddress || "unknown")) {
          sendError(response, 429, "RATE_LIMITED", "Too many session requests. Wait a minute and try again.", true);
          return;
        }
        const result = await createMeshLiteSession(config, fetchImpl);
        if (!result.ok || !result.body.sessionToken) {
          const error = result.body.error || {};
          console.error(`[meshlite] session refused: ${error.code || result.status} ${error.message || ""}`.trim());
          sendError(response, result.ok ? 502 : result.status, error.code || "MESHLITE_ERROR",
            error.message || "MeshLite did not return a session token.", error.retryable === true);
          return;
        }
        sendJson(response, 200, { sessionToken: result.body.sessionToken });
        return;
      }

      sendError(response, 404, "NOT_FOUND", "Not found.");
    } catch (error) {
      console.error("[server]", error.name === "TimeoutError" ? "MeshLite did not answer in 10 s." : error.message);
      if (!response.headersSent) sendError(response, 502, "MESHLITE_UNREACHABLE", "Could not reach MeshLite. Try again.", true);
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  loadEnvFile(join(here, ".env"));
  const config = readConfig();
  createApp(config).listen(config.port, () => {
    console.log(`[server] Open ${config.origin}`);
    if (/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(config.origin) && !config.origin.endsWith(`:${config.port}`)) {
      console.warn(`[server] MESHLITE_ORIGIN (${config.origin}) does not use port ${config.port}. The page origin must match it exactly.`);
    }
    for (const problem of configProblems(config)) console.warn(`[server] ${problem}`);
  });
}
