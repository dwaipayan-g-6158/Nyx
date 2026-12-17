// Plan D Request 3: invoke answers ("domain.method") for an axe pass over the chat surface.
// The sidecar URL is the discard port, so a fixture run never reaches a real engine.
export const CHAT_A11Y_FIXTURES: Record<string, unknown> = {
  "app.getInfo": { version: "1.0.0", platform: "win32", sidecarUrl: "http://127.0.0.1:9", surface: "chat" },
  "store.read": {
    version: 3,
    notes: [],
    tasks: [{ id: "t1", text: "Send the demo agenda", due: null, done: false, source: "manual", createdAt: 1 }],
    conversations: [
      { id: "c1", title: "Plan for Friday's demo", pinned: true, createdAt: 1, updatedAt: 2, messages: [{ role: "user", content: "Plan Friday's demo", at: 1 }, { role: "assistant", content: "Three parts: hook, walkthrough, ask.", at: 2 }] },
    ],
    settings: { recall: false, incognito: false, historyDays: 30 },
    meta: {},
  },
  "chat.takeIntent": { mode: "workspace" },
  "chat.getParams": { max_new_tokens: 768 },
  "chat.getI18n": null,
  "chat.ensureSidecar": { ok: true },
  "memory.recallCandidates": [],
  "tasks.list": [{ id: "t1", text: "Send the demo agenda", due: null, done: false, source: "manual", createdAt: 1 }],
  "personality.getInstructions": "",
};

export default CHAT_A11Y_FIXTURES;
