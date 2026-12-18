import { screen } from "@testing-library/react";
import { afterEach } from "vitest";
import { describeSurfaceA11y, type SurfaceStep } from "@/test/surface-a11y";
import CHAT_A11Y_FIXTURES from "./a11y-fixtures";

// The engine answers /api/health in the fixture pass so the composer is live; offline, every request fails.
const engine = (offline: boolean) =>
  (async (url: string) => {
    if (offline) throw new TypeError("Failed to fetch");
    if (String(url).endsWith("/api/health")) return new Response(JSON.stringify({ alive: true, persona: "default" }));
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;

const RICH_REPLY = [
  "Here is the plan:",
  "",
  "1. Open with the **hook**",
  "2. Walk through the demo",
  "",
  "| Part | Minutes |",
  "| --- | --- |",
  "| Hook | 2 |",
  "| Demo | 8 |",
  "",
  "See [the agenda](https://example.com/agenda).",
  "",
  "```js",
  "const total = 2 + 8;",
  "```",
].join("\n");

const store = CHAT_A11Y_FIXTURES["store.read"] as { conversations: { messages: unknown[] }[] };
const richStore = {
  ...store,
  conversations: [
    { ...store.conversations[0], messages: [{ role: "user", content: "Plan Friday's demo", at: 1 }, { role: "assistant", content: RICH_REPLY, at: 2 }] },
  ],
};

// The history sidebar opens by itself once the intent says workspace; before that it sits behind this button.
async function openHistory(user: Parameters<NonNullable<SurfaceStep["run"]>>[0]) {
  await screen.findByRole("textbox", { name: "Ask Nyx" });
  const toggle = screen.queryByRole("button", { name: "Show chats" });
  if (toggle) await user.click(toggle);
}

afterEach(() => { delete (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__; });

describeSurfaceA11y("chat", {
  fixtures: CHAT_A11Y_FIXTURES,
  fetch: engine,
  ready: () => screen.findByRole("textbox", { name: "Ask Nyx" }),
  offlineReady: () => screen.findByText("Nyx's engine isn't running"),
  steps: [
    {
      name: "chat history",
      run: openHistory,
      ready: () => screen.findByText("Plan for Friday's demo"),
    },
    {
      name: "a conversation with a list, a table, a link and a code block",
      fixtures: { "store.read": richStore },
      run: async (user) => {
        await openHistory(user);
        await user.click(await screen.findByText("Plan for Friday's demo"));
      },
      ready: () => screen.findByText("const total = 2 + 8;"),
    },
    {
      name: "find in chat with a match",
      fixtures: { "store.read": richStore },
      run: async (user) => {
        await openHistory(user);
        await user.click(await screen.findByText("Plan for Friday's demo"));
        await screen.findByText("Walk through the demo");
        await user.keyboard("{Control>}f{/Control}");
        await user.keyboard("hook");
      },
      ready: () => screen.findByText("1 of 2"),
    },
    {
      name: "sources tab",
      run: async (user) => {
        await user.click(await screen.findByRole("tab", { name: "Sources" }));
      },
      ready: () => screen.findByRole("tab", { name: "Sources", selected: true }),
    },
    {
      name: "voice panel",
      run: async (user) => {
        // The row exists only while a session runs, and jsdom has no microphone to run one on.
        (globalThis as Record<string, unknown>).__NYX_CHAT_TEST__ = {
          makeRecorder: () => ({ start: async () => {}, stop: async () => null, cancel: () => {}, analyser: null }),
        };
        await user.click(screen.getByRole("button", { name: "Voice" }));
      },
      ready: () => screen.findByRole("button", { name: "End" }),
    },
  ],
});
