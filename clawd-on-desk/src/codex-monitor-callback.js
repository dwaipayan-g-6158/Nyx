"use strict";

function isCodexMonitorPermissionEvent(state) {
  return state === "codex-permission";
}

function isCodexMonitorMetadataOnlyEvent(event, extra) {
  return event === "event_msg:token_count"
    && !!(extra && typeof extra === "object" && extra.contextUsage);
}

// The narrator listens for the Stop an official Codex hook posts to /state. A turn that only the JSONL monitor
// closes (the hook is untrusted or was not registered when the session began) never reaches that route, so the
// monitor's own finished turn is shaped into the same Stop here. Only a finished, local turn with something to say
// counts: an empty turn (idle), an abort, a subagent (headless) and every other log event stay quiet.
function buildCodexNarrationEvent(sessionId, state, event, extra) {
  if (event !== "event_msg:task_complete" || state !== "attention" || !sessionId) return null;
  const input = extra && typeof extra === "object" ? extra : {};
  if (input.headless === true) return null;
  const body = { event: "Stop", state, session_id: String(sessionId), agent_id: "codex" };
  if (typeof input.cwd === "string" && input.cwd) body.cwd = input.cwd;
  if (typeof input.sessionTitle === "string" && input.sessionTitle.trim()) body.session_title = input.sessionTitle.trim();
  if (typeof input.assistantLastOutput === "string" && input.assistantLastOutput) {
    body.assistant_last_output = input.assistantLastOutput;
    body.assistant_last_output_truncated = input.assistantLastOutputTruncated === true;
  }
  return body;
}

function normalizeContextUsage(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const used = Number(value.used);
  if (!Number.isFinite(used) || used < 0) return null;
  const out = { used };
  const limit = Number(value.limit);
  if (Number.isFinite(limit) && limit > 0) out.limit = limit;
  const percent = Number(value.percent);
  if (Number.isFinite(percent)) {
    out.percent = Math.max(0, Math.min(100, Math.round(percent)));
  } else if (out.limit) {
    out.percent = Math.max(0, Math.min(100, Math.round((used / out.limit) * 100)));
  }
  if (value.source === "claude" || value.source === "codex") out.source = value.source;
  return out;
}

function buildCodexMonitorUpdateOptions(extra, options = {}) {
  const input = extra && typeof extra === "object" ? extra : {};
  const out = {
    cwd: input.cwd,
    agentId: "codex",
    sessionTitle: input.sessionTitle,
  };
  if (Object.prototype.hasOwnProperty.call(input, "sourcePid")) out.sourcePid = input.sourcePid;
  if (Object.prototype.hasOwnProperty.call(input, "agentPid")) out.agentPid = input.agentPid;
  if (Object.prototype.hasOwnProperty.call(input, "pidChain")) out.pidChain = input.pidChain;
  if (Object.prototype.hasOwnProperty.call(input, "codexOriginator")) out.codexOriginator = input.codexOriginator;
  if (Object.prototype.hasOwnProperty.call(input, "codexSource")) out.codexSource = input.codexSource;
  const contextUsage = normalizeContextUsage(input.contextUsage);
  if (contextUsage) out.contextUsage = contextUsage;
  if (options.includeHeadless) out.headless = input.headless === true;
  return out;
}

module.exports = {
  buildCodexMonitorUpdateOptions,
  buildCodexNarrationEvent,
  isCodexMonitorMetadataOnlyEvent,
  isCodexMonitorPermissionEvent,
};
