"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const createAgentRuntimeMain = require("../src/agent-runtime-main");

const SRC_DIR = path.join(__dirname, "..", "src");

function makeFakeMonitorClass(instances) {
  return class FakeCodexLogMonitor {
    constructor(agent, callback, options) {
      this.agent = agent;
      this.callback = callback;
      this.options = options;
      this.started = 0;
      this.stopped = 0;
      instances.push(this);
    }

    start() {
      this.started += 1;
    }

    stop() {
      this.stopped += 1;
    }

    emit(sessionId, state, event, extra) {
      return this.callback(sessionId, state, event, extra);
    }
  };
}

describe("agent-runtime-main", () => {
  it("keeps Codex monitor ownership and agent deferred wrappers out of main", () => {
    const mainSource = fs.readFileSync(path.join(SRC_DIR, "main.js"), "utf8");

    assert.match(mainSource, /createAgentRuntimeMain/);
    assert.ok(!mainSource.includes("_codexMonitor"));
    assert.ok(!mainSource.includes("CODEX_LOG_EVENTS_COVERED_BY_OFFICIAL_HOOKS"));
    assert.ok(!mainSource.includes("function _deferredStartMonitorForAgent"));
    assert.ok(!mainSource.includes("function _deferredDismissPermissionsByAgent"));
  });

  it("marks official Codex sessions and suppresses covered JSONL events until the TTL expires", () => {
    let currentTime = 1000;
    const updates = [];
    const runtime = createAgentRuntimeMain({
      now: () => currentTime,
      updateSession: (...args) => updates.push(args),
      codexSubagentClassifier: {},
    });

    runtime.updateSessionFromServer("codex-1", "working", "event_msg:task_started", {
      agentId: "codex",
      hookSource: "codex-official",
    });

    assert.deepStrictEqual(updates, [[
      "codex-1",
      "working",
      "event_msg:task_started",
      { agentId: "codex", hookSource: "codex-official" },
    ]]);
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex-1", "working", "event_msg:guardian_assessment"),
      true
    );
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex-1", "codex-permission", "response_item:function_call"),
      true
    );
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex-1", "working", "event_msg:context_compacted"),
      false
    );

    currentTime += createAgentRuntimeMain.CODEX_OFFICIAL_LOG_SUPPRESS_TTL_MS + 1;
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex-1", "working", "event_msg:guardian_assessment"),
      false
    );
  });

  it("lets JSONL token_count update official-hook Codex session metadata during suppression", () => {
    let currentTime = 1000;
    const instances = [];
    const calls = [];
    const FakeMonitor = makeFakeMonitorClass(instances);
    const runtime = createAgentRuntimeMain({
      now: () => currentTime,
      loadCodexLogMonitor: () => FakeMonitor,
      loadCodexAgent: () => ({ id: "codex" }),
      isAgentEnabled: (agentId) => agentId === "codex",
      updateSession: (...args) => calls.push(["update", ...args]),
      clearCodexNotifyBubbles: (...args) => calls.push(["clear", ...args]),
      codexSubagentClassifier: {},
    });
    const monitor = runtime.startCodexLogMonitor();

    runtime.updateSessionFromServer("codex:abc", "working", "UserPromptSubmit", {
      agentId: "codex",
      hookSource: "codex-official",
    });

    monitor.emit("codex:abc", "idle", "event_msg:task_complete", {
      cwd: "D:\\repo",
      contextUsage: {
        used: 49961,
        limit: 258400,
        percent: 19,
        source: "codex",
      },
    });

    assert.deepStrictEqual(calls, [
      ["update", "codex:abc", "working", "UserPromptSubmit", {
        agentId: "codex",
        hookSource: "codex-official",
      }],
      ["update", "codex:abc", "idle", "event_msg:task_complete", {
        cwd: "D:\\repo",
        agentId: "codex",
        sessionTitle: undefined,
        contextUsage: {
          used: 49961,
          limit: 258400,
          percent: 19,
          source: "codex",
        },
        headless: false,
        preserveState: true,
      }],
    ]);
  });

  it("handles JSONL token_count as metadata without clearing bubbles or changing state", () => {
    const instances = [];
    const calls = [];
    const FakeMonitor = makeFakeMonitorClass(instances);
    const runtime = createAgentRuntimeMain({
      loadCodexLogMonitor: () => FakeMonitor,
      loadCodexAgent: () => ({ id: "codex" }),
      isAgentEnabled: (agentId) => agentId === "codex",
      updateSession: (...args) => calls.push(["update", ...args]),
      clearCodexNotifyBubbles: (...args) => calls.push(["clear", ...args]),
      codexSubagentClassifier: {},
    });
    const monitor = runtime.startCodexLogMonitor();

    monitor.emit("codex:abc", "working", "event_msg:token_count", {
      cwd: "D:\\repo",
      contextUsage: {
        used: 23959,
        limit: 258400,
        percent: 9,
        source: "codex",
      },
    });

    assert.deepStrictEqual(calls, [
      ["update", "codex:abc", "working", "event_msg:token_count", {
        cwd: "D:\\repo",
        agentId: "codex",
        sessionTitle: undefined,
        contextUsage: {
          used: 23959,
          limit: 258400,
          percent: 9,
          source: "codex",
        },
        headless: false,
        preserveState: true,
      }],
    ]);
  });

  it("captures Ghostty terminal id for foreground session-start events", () => {
    const updates = [];
    const focusUpdates = [];
    const captures = [];
    const runtime = createAgentRuntimeMain({
      updateSession: (...args) => updates.push(args),
      getStateRuntime: () => ({
        updateSessionFocusMetadata: (...args) => focusUpdates.push(args),
      }),
      captureGhosttyTerminalId: (request, callback) => {
        captures.push(request);
        callback("ghostty-term-42");
        return true;
      },
      codexSubagentClassifier: {},
    });

    runtime.updateSessionFromServer("sid", "thinking", "UserPromptSubmit", {
      agentId: "claude-code",
      sourcePid: 1234,
      cwd: "/repo",
    });
    runtime.updateSessionFromServer("remote", "thinking", "UserPromptSubmit", {
      agentId: "claude-code",
      sourcePid: 1235,
      host: "remote-box",
    });
    runtime.updateSessionFromServer("tool", "working", "PreToolUse", {
      agentId: "claude-code",
      sourcePid: 1236,
    });

    assert.deepStrictEqual(updates.map((call) => call[0]), ["sid", "remote", "tool"]);
    assert.deepStrictEqual(captures, [{ sourcePid: 1234, cwd: "/repo" }]);
    assert.deepStrictEqual(focusUpdates, [["sid", {
      sourcePid: 1234,
      ghosttyTerminalId: "ghostty-term-42",
    }]]);
  });

  it("maps Codex JSONL monitor permission and state callbacks through the main runtime effects", () => {
    const instances = [];
    const calls = [];
    const classifier = { classify: () => null };
    const FakeMonitor = makeFakeMonitorClass(instances);
    const runtime = createAgentRuntimeMain({
      loadCodexLogMonitor: () => FakeMonitor,
      loadCodexAgent: () => ({ id: "codex" }),
      codexSubagentClassifier: classifier,
      isAgentEnabled: (agentId) => agentId === "codex",
      updateSession: (...args) => calls.push(["update", ...args]),
      showCodexNotifyBubble: (...args) => calls.push(["notify", ...args]),
      clearCodexNotifyBubbles: (...args) => calls.push(["clear", ...args]),
    });

    const monitor = runtime.startCodexLogMonitor();

    assert.equal(monitor, instances[0]);
    assert.equal(monitor.started, 1);
    assert.deepStrictEqual(monitor.agent, { id: "codex" });
    assert.equal(monitor.options.classifier, classifier);

    monitor.emit("sid", "codex-permission", "event_msg:exec_command_end", {
      cwd: "D:\\repo",
      sessionTitle: "Run tests",
      headless: true,
      permissionDetail: { command: "npm test" },
    });
    monitor.emit("sid", "working", "response_item:web_search_call", {
      cwd: "D:\\repo",
      sessionTitle: "Run tests",
      headless: true,
    });

    assert.deepStrictEqual(calls, [
      ["update", "sid", "notification", "event_msg:exec_command_end", {
        cwd: "D:\\repo",
        agentId: "codex",
        sessionTitle: "Run tests",
      }],
      ["notify", { sessionId: "sid", command: "npm test" }],
      ["clear", "sid", "codex-state-transition:working"],
      ["update", "sid", "working", "response_item:web_search_call", {
        cwd: "D:\\repo",
        agentId: "codex",
        sessionTitle: "Run tests",
        headless: true,
      }],
    ]);
  });

  it("starts and stops the Codex monitor through agent gate hooks and cleanup", () => {
    const instances = [];
    const FakeMonitor = makeFakeMonitorClass(instances);
    const runtime = createAgentRuntimeMain({
      loadCodexLogMonitor: () => FakeMonitor,
      loadCodexAgent: () => ({ id: "codex" }),
      codexSubagentClassifier: {},
      isAgentEnabled: () => false,
    });

    const monitor = runtime.startCodexLogMonitor();

    assert.equal(monitor.started, 0);
    runtime.startMonitorForAgent("claude-code");
    runtime.stopMonitorForAgent("claude-code");
    assert.equal(monitor.started, 0);
    assert.equal(monitor.stopped, 0);

    runtime.startMonitorForAgent("codex");
    runtime.stopMonitorForAgent("codex");
    runtime.cleanup();

    assert.equal(monitor.started, 1);
    assert.equal(monitor.stopped, 2);
  });

  it("delegates integration repair and sync calls to the server when available", () => {
    const calls = [];
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getServer: () => ({
        syncIntegrationForAgent: (agentId) => {
          calls.push(["sync", agentId]);
          return "synced";
        },
        repairIntegrationForAgent: (agentId, options) => {
          calls.push(["repair", agentId, options]);
          return "repaired";
        },
        stopIntegrationForAgent: (agentId) => {
          calls.push(["stop", agentId]);
          return "stopped";
        },
      }),
    });
    const missingServerRuntime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getServer: () => null,
    });

    assert.equal(runtime.syncIntegrationForAgent("codex"), "synced");
    assert.equal(runtime.repairIntegrationForAgent("codex", { force: true }), "repaired");
    assert.equal(runtime.stopIntegrationForAgent("codex"), "stopped");
    assert.deepStrictEqual(calls, [
      ["sync", "codex"],
      ["repair", "codex", { force: true }],
      ["stop", "codex"],
    ]);
    assert.equal(missingServerRuntime.syncIntegrationForAgent("codex"), false);
    assert.equal(missingServerRuntime.repairIntegrationForAgent("codex"), false);
    assert.equal(missingServerRuntime.stopIntegrationForAgent("codex"), false);
  });

  it("clears sessions and releases Kimi permission state when an agent is disabled", () => {
    const calls = [];
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getPermissionRuntime: () => ({
        dismissPermissionsByAgent: (agentId) => {
          calls.push(["dismiss", agentId]);
          return 3;
        },
      }),
      getStateRuntime: () => ({
        clearSessionsByAgent: (agentId) => {
          calls.push(["clear", agentId]);
          return 2;
        },
        disposeAllKimiPermissionState: () => {
          calls.push(["disposeKimi"]);
          return true;
        },
        resolveDisplayState: () => {
          calls.push(["resolve"]);
          return "idle";
        },
        getSvgOverride: (state) => `svg:${state}`,
        setState: (state, svg) => calls.push(["setState", state, svg]),
      }),
    });

    assert.equal(runtime.clearSessionsByAgent("kimi-cli"), 2);
    assert.equal(runtime.dismissPermissionsByAgent("kimi-cli"), 3);
    assert.deepStrictEqual(calls, [
      ["clear", "kimi-cli"],
      ["dismiss", "kimi-cli"],
      ["disposeKimi"],
      ["resolve"],
      ["setState", "idle", "svg:idle"],
    ]);
  });

  it("rescues a stuck local Codex turn with JSONL task_complete while suppressing other covered events", () => {
    const sessions = new Map();
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getStateRuntime: () => ({ sessions }),
    });

    // Official hooks were active this turn, but the official Stop never arrived,
    // so the session is still shown as working-like.
    runtime.markCodexOfficialHookSession("codex:s1");
    sessions.set("codex:s1", { agentId: "codex", state: "working" });

    // task_complete from JSONL is allowed through to close the turn (attention
    // when the turn used tools, idle when it did not).
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "attention", "event_msg:task_complete"),
      false
    );
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "idle", "event_msg:task_complete"),
      false
    );

    // Every other covered JSONL event stays suppressed under recent official hooks.
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "working", "event_msg:task_started"),
      true
    );
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "attention", "event_msg:exec_command_end"),
      true
    );
  });

  it("treats every working-like state as a rescuable local Codex turn", () => {
    const sessions = new Map();
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getStateRuntime: () => ({ sessions }),
    });
    runtime.markCodexOfficialHookSession("codex:s1");

    for (const workingLike of ["working", "thinking", "juggling"]) {
      sessions.set("codex:s1", { agentId: "codex", state: workingLike });
      assert.equal(
        runtime.shouldSuppressCodexLogEvent("codex:s1", "idle", "event_msg:task_complete"),
        false,
        `expected ${workingLike} session to allow the JSONL completion fallback`
      );
    }
  });

  it("keeps suppressing JSONL task_complete once the official Stop has idled the session", () => {
    const sessions = new Map();
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getStateRuntime: () => ({ sessions }),
    });
    runtime.markCodexOfficialHookSession("codex:s1");

    // Official Stop already closed the turn → no longer working-like.
    sessions.set("codex:s1", { agentId: "codex", state: "idle" });
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "attention", "event_msg:task_complete"),
      true
    );

    // A session that has moved on to a fresh non-working state is not rescued either.
    sessions.set("codex:s1", { agentId: "codex", state: "attention" });
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "idle", "event_msg:task_complete"),
      true
    );
  });

  it("does not apply the JSONL completion fallback to remote or headless Codex sessions", () => {
    const sessions = new Map();
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getStateRuntime: () => ({ sessions }),
    });
    runtime.markCodexOfficialHookSession("codex:remote");
    runtime.markCodexOfficialHookSession("codex:headless");

    sessions.set("codex:remote", { agentId: "codex", state: "working", host: "ssh:example" });
    sessions.set("codex:headless", { agentId: "codex", state: "working", headless: true });

    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:remote", "idle", "event_msg:task_complete"),
      true
    );
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:headless", "attention", "event_msg:task_complete"),
      true
    );
  });

  it("only rescues known local Codex sessions, and never suppresses without recent official hooks", () => {
    const sessions = new Map();
    const runtime = createAgentRuntimeMain({
      codexSubagentClassifier: {},
      getStateRuntime: () => ({ sessions }),
    });
    runtime.markCodexOfficialHookSession("codex:s1");

    // Recent official hook, but the state runtime has no entry for the session.
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "idle", "event_msg:task_complete"),
      true
    );

    // Recent official hook, but the session belongs to a different agent.
    sessions.set("codex:s1", { agentId: "claude-code", state: "working" });
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s1", "idle", "event_msg:task_complete"),
      true
    );

    // No official hook seen for this session: JSONL is the only completion source,
    // so it must not be suppressed regardless of working-like state.
    sessions.set("codex:s2", { agentId: "codex", state: "working" });
    assert.equal(
      runtime.shouldSuppressCodexLogEvent("codex:s2", "idle", "event_msg:task_complete"),
      false
    );
  });

  it("lets the JSONL monitor close a stuck local Codex turn, then suppresses the duplicate", () => {
    const instances = [];
    const calls = [];
    const sessions = new Map();
    const FakeMonitor = makeFakeMonitorClass(instances);
    const runtime = createAgentRuntimeMain({
      loadCodexLogMonitor: () => FakeMonitor,
      loadCodexAgent: () => ({ id: "codex" }),
      codexSubagentClassifier: {},
      isAgentEnabled: (agentId) => agentId === "codex",
      getStateRuntime: () => ({ sessions }),
      updateSession: (...args) => calls.push(["update", ...args]),
      showCodexNotifyBubble: (...args) => calls.push(["notify", ...args]),
      clearCodexNotifyBubbles: (...args) => calls.push(["clear", ...args]),
    });

    const monitor = runtime.startCodexLogMonitor();

    // Recent official hook activity + a still-working local Codex session whose
    // official Stop never arrived.
    runtime.markCodexOfficialHookSession("codex:s1");
    sessions.set("codex:s1", { agentId: "codex", state: "working" });

    monitor.emit("codex:s1", "idle", "event_msg:task_complete", {
      cwd: "D:\\repo",
      sessionTitle: "Codex turn",
    });

    assert.deepStrictEqual(calls, [
      ["clear", "codex:s1", "codex-state-transition:idle"],
      ["update", "codex:s1", "idle", "event_msg:task_complete", {
        cwd: "D:\\repo",
        agentId: "codex",
        sessionTitle: "Codex turn",
        headless: false,
      }],
    ]);

    // The fallback idled the turn; a duplicate JSONL task_complete is now dropped
    // so there is no double done/celebration.
    calls.length = 0;
    sessions.set("codex:s1", { agentId: "codex", state: "idle" });
    monitor.emit("codex:s1", "idle", "event_msg:task_complete", {
      cwd: "D:\\repo",
      sessionTitle: "Codex turn",
    });
    assert.deepStrictEqual(calls, []);
  });

  describe("narration of Codex turns the JSONL monitor completes", () => {
    // The narrator listens for the Stop an official Codex hook posts to /state. A turn that only the JSONL monitor
    // closes (the hook is untrusted, or was not registered when the session began) never reached it.
    function setup({ enabled = true, throwing = false } = {}) {
      const instances = [];
      const calls = [];
      const narrated = [];
      const sessions = new Map();
      const clock = { t: 1000 };
      const runtime = createAgentRuntimeMain({
        now: () => clock.t,
        loadCodexLogMonitor: () => makeFakeMonitorClass(instances),
        loadCodexAgent: () => ({ id: "codex" }),
        codexSubagentClassifier: {},
        isAgentEnabled: () => enabled,
        getStateRuntime: () => ({ sessions }),
        updateSession: (...args) => calls.push(["update", ...args]),
        onNarrationEvent: (data) => {
          narrated.push(data);
          if (throwing) throw new Error("the chat is gone");
        },
      });
      return { runtime, monitor: runtime.startCodexLogMonitor(), calls, narrated, sessions, clock };
    }
    const officialStop = (runtime, sid) => runtime.updateSessionFromServer(sid, "attention", "Stop", { agentId: "codex", hookSource: "codex-official" });
    const finished = {
      cwd: "D:\\repo",
      sessionTitle: "Fix the login bug",
      assistantLastOutput: "Added the missing check and a test.",
      assistantLastOutputTruncated: false,
      headless: false,
    };

    it("feeds a finished turn to the narrator as a Stop with the context a hook would have sent", () => {
      const { monitor, calls, narrated } = setup();
      monitor.emit("codex:n1", "attention", "event_msg:task_complete", finished);
      assert.deepStrictEqual(narrated, [{
        event: "Stop",
        state: "attention",
        session_id: "codex:n1",
        agent_id: "codex",
        cwd: "D:\\repo",
        session_title: "Fix the login bug",
        assistant_last_output: "Added the missing check and a test.",
        assistant_last_output_truncated: false,
      }]);
      assert.ok(calls.some((call) => call[0] === "update" && call[1] === "codex:n1" && call[2] === "attention"), "the state still updates");
    });

    it("leaves out what the monitor does not know", () => {
      const { monitor, narrated } = setup();
      monitor.emit("codex:n2", "attention", "event_msg:task_complete", { cwd: "D:\\repo" });
      assert.deepStrictEqual(narrated, [{ event: "Stop", state: "attention", session_id: "codex:n2", agent_id: "codex", cwd: "D:\\repo" }]);
    });

    it("narrates a turn whose official Stop never arrived while other official hooks did", () => {
      const { runtime, monitor, narrated, sessions } = setup();
      runtime.markCodexOfficialHookSession("codex:s1");
      sessions.set("codex:s1", { agentId: "codex", state: "working" });
      monitor.emit("codex:s1", "attention", "event_msg:task_complete", finished);
      assert.equal(narrated.length, 1);
    });

    it("narrates a reply-only turn when the Stop hook is untrusted but the session's other hooks are", () => {
      // Only the session-start hook ran, so the session is idle and the runtime suppresses the JSONL turn end: the
      // pet's state stays as it is, but the turn is still narrated.
      const { runtime, monitor, calls, narrated, sessions } = setup();
      runtime.markCodexOfficialHookSession("codex:s3");
      sessions.set("codex:s3", { agentId: "codex", state: "idle" });
      monitor.emit("codex:s3", "attention", "event_msg:task_complete", finished);
      assert.equal(narrated.length, 1);
      assert.deepStrictEqual(calls, []);
    });

    it("stays quiet when the official Stop just closed the turn, and narrates the next turn once the window has passed", () => {
      const { runtime, monitor, narrated, sessions, clock } = setup();
      runtime.markCodexOfficialHookSession("codex:s2");
      sessions.set("codex:s2", { agentId: "codex", state: "idle" });
      officialStop(runtime, "codex:s2");
      clock.t += 800;
      monitor.emit("codex:s2", "attention", "event_msg:task_complete", finished);
      assert.deepStrictEqual(narrated, []);
      clock.t += 60_000;
      monitor.emit("codex:s2", "attention", "event_msg:task_complete", finished);
      assert.equal(narrated.length, 1, "a later turn whose hook did not arrive is narrated");
    });

    it("does not narrate an empty turn, an aborted turn, a subagent turn or any other event", () => {
      const { monitor, narrated } = setup();
      monitor.emit("codex:q1", "idle", "event_msg:task_complete", finished);
      monitor.emit("codex:q1", "idle", "event_msg:turn_aborted", finished);
      monitor.emit("codex:q1", "working", "event_msg:task_started", finished);
      monitor.emit("codex:q1", "attention", "event_msg:exec_command_end", finished);
      monitor.emit("codex:q1", "attention", "event_msg:task_complete", { ...finished, headless: true });
      assert.deepStrictEqual(narrated, []);
    });

    it("narrates nothing for a Codex agent that is turned off", () => {
      const { monitor, narrated } = setup({ enabled: false });
      monitor.emit("codex:off", "attention", "event_msg:task_complete", finished);
      assert.deepStrictEqual(narrated, []);
    });

    it("never lets a failing narrator break the state update", () => {
      const { monitor, calls, narrated } = setup({ throwing: true });
      assert.doesNotThrow(() => monitor.emit("codex:n3", "attention", "event_msg:task_complete", finished));
      assert.equal(narrated.length, 1);
      assert.ok(calls.some((call) => call[0] === "update" && call[1] === "codex:n3"));
    });
  });

  describe("narration from a real Codex rollout file", () => {
    const os = require("node:os");
    const codexConfig = require("../agents/codex");
    const FILE = "rollout-2026-12-22T10-00-00-0190aaaa-bbbb-7ccc-8ddd-000000000001.jsonl";
    const SID = "codex:0190aaaa-bbbb-7ccc-8ddd-000000000001";

    const stamp = (msAgo) => new Date(Date.now() - msAgo).toISOString();
    // One finished turn, as Codex writes it: every line carries its timestamp.
    const turn = (msAgo, reply) => [
      { timestamp: stamp(msAgo), type: "event_msg", payload: { type: "task_started" } },
      { timestamp: stamp(msAgo), type: "response_item", payload: { type: "function_call", name: "shell_command", arguments: "{\"command\":\"ls\"}" } },
      { timestamp: stamp(msAgo), type: "event_msg", payload: { type: "exec_command_end" } },
      { timestamp: stamp(msAgo), type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: reply }] } },
      { timestamp: stamp(msAgo), type: "event_msg", payload: { type: "task_complete" } },
    ];
    const meta = { timestamp: stamp(120_000), type: "session_meta", payload: { cwd: "D:\\repo" } };
    const toText = (lines) => lines.map((l) => JSON.stringify(l)).join("\n") + "\n";

    function start(lines, { ageMs = 0 } = {}) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nyx-codex-narrate-"));
      const now = new Date();
      const day = path.join(dir, String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0"));
      fs.mkdirSync(day, { recursive: true });
      const file = path.join(day, FILE);
      fs.writeFileSync(file, toText(lines));
      if (ageMs) {
        const old = new Date(Date.now() - ageMs);
        fs.utimesSync(file, old, old);
      }
      const narrated = [];
      const sessions = new Map();
      const runtime = createAgentRuntimeMain({
        loadCodexAgent: () => ({ ...codexConfig, logConfig: { ...codexConfig.logConfig, sessionDir: dir, pollIntervalMs: 50 } }),
        getStateRuntime: () => ({ sessions }),
        isAgentEnabled: () => true,
        updateSession: (sid, state) => sessions.set(sid, { agentId: "codex", state }),
        onNarrationEvent: (data) => narrated.push(data),
      });
      runtime.startCodexLogMonitor();
      return {
        narrated,
        append: (more) => fs.appendFileSync(file, toText(more)),
        settle: () => new Promise((resolve) => setTimeout(resolve, 500)),
        stop: () => { runtime.cleanup(); fs.rmSync(dir, { recursive: true, force: true }); },
      };
    }

    it("narrates the finished turn of a live session no official hook has reached", async () => {
      const run = start([{ ...meta, timestamp: stamp(0) }, ...turn(0, "Fixed the login bug and added a test.")]);
      try {
        await run.settle();
        assert.deepStrictEqual(run.narrated, [{
          event: "Stop",
          state: "attention",
          session_id: SID,
          agent_id: "codex",
          cwd: "D:\\repo",
          assistant_last_output: "Fixed the login bug and added a test.",
          assistant_last_output_truncated: false,
        }]);
      } finally { run.stop(); }
    });

    it("does not replay turns that finished before Nyx started, and narrates only the turn written afterwards", async () => {
      // A session file Nyx finds on start (last written a minute ago) holds two finished turns: neither is narrated.
      const run = start([meta, ...turn(90_000, "First answer."), ...turn(70_000, "Second answer.")], { ageMs: 60_000 });
      try {
        await run.settle();
        assert.deepStrictEqual(run.narrated, [], "history is not narrated");
        run.append(turn(0, "Third answer."));
        await run.settle();
        assert.equal(run.narrated.length, 1);
        assert.equal(run.narrated[0].assistant_last_output, "Third answer.");
      } finally { run.stop(); }
    });

    it("stays quiet for a turn that used no tool and said nothing", async () => {
      const run = start([
        { ...meta, timestamp: stamp(0) },
        { timestamp: stamp(0), type: "event_msg", payload: { type: "task_started" } },
        { timestamp: stamp(0), type: "event_msg", payload: { type: "task_complete" } },
      ]);
      try {
        await run.settle();
        assert.deepStrictEqual(run.narrated, []);
      } finally { run.stop(); }
    });
  });
});
