"use strict";

const DEFAULT_PORT = 18765;

// Base URL of the local gateway. MINICPM_PORT is honoured only when it is a
// plain decimal integer in 1024..65535; anything else falls back to the default.
function sidecarUrl(env = process.env) {
  const raw = env && env.MINICPM_PORT;
  const port = typeof raw === "string" && /^\d{1,5}$/.test(raw) ? Number(raw) : NaN;
  return `http://127.0.0.1:${port >= 1024 && port <= 65535 ? port : DEFAULT_PORT}`;
}

module.exports = { sidecarUrl };
