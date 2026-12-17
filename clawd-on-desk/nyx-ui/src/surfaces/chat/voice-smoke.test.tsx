// The twin of test/nyx-voice-smoke.cjs: the same scripted conversation, the same fake host
// preload and the same stub sidecar server, driven against ChatSurface in jsdom. It proves the
// smoke's selectors and steps match the real chat DOM; the smoke itself (Electron, built
// ui-dist) is run by `nyx-dev smoke`.
import { render } from "@testing-library/react";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { createBridge } from "@/lib/bridge";
import ChatSurface from "./ChatSurface";

const require = createRequire(import.meta.url);
const smoke = require("../../../../test/nyx-voice-smoke.cjs") as {
  createSidecarStub(): { listen(): Promise<string>; close(): Promise<void>; state: { chats: number; held: number } };
  driveVoice(o: { run(code: string): Promise<unknown> | unknown; sidecar: unknown; pause?(ms: number): Promise<void> }): Promise<void>;
};
const preload = require("../../../../test/nyx-chat-smoke-preload.cjs") as { installNyxStub(cfg: { sidecarUrl: string }): void };

const g = globalThis as Record<string, unknown>;

const realGetContext = HTMLCanvasElement.prototype.getContext;

describe("the voice smoke's conversation on the chat DOM", () => {
  afterEach(() => {
    HTMLCanvasElement.prototype.getContext = realGetContext;
    delete g.__NYX_CHAT_TEST__;
    delete g.sim;
    delete (window as unknown as Record<string, unknown>).nyx;
  });

  it("ten hands-free turns, the recording indicator, a late transcript cancelled and every mic released", async () => {
    g.IS_REACT_ACT_ENVIRONMENT = false;
    // jsdom has no canvas; the waveform draws nothing without a context.
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
    const sidecar = smoke.createSidecarStub();
    const url = await sidecar.listen();
    try {
      preload.installNyxStub({ sidecarUrl: url });
      const { unmount } = render(<ChatSurface bridge={createBridge(window.nyx!)} />);
      await smoke.driveVoice({ run: (code) => (0, eval)(code), sidecar });
      expect(sidecar.state.chats).toBe(10);
      unmount();
      expect((g.sim as { started: number; released: number }).released).toBe((g.sim as { started: number }).started);
    } finally {
      g.IS_REACT_ACT_ENVIRONMENT = true;
      await sidecar.close();
    }
  }, 60_000);
});
