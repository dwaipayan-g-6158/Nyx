import { describe, expect, it } from "vitest";
import { createBriefApi, errorText } from "./api";

const apiAnswering = (answer: unknown) => createBriefApi({ invoke: async () => answer, on: () => () => {} });

describe("the brief api", () => {
  it("treats the host's { ok: false, error } refusal as a failure with its own words", async () => {
    const api = apiAnswering({ ok: false, error: "Stop the recording first" });
    await expect(api.removeAll()).rejects.toThrow("Stop the recording first");
    await expect(api.remove("c-1")).rejects.toThrow("Stop the recording first");
    await expect(api.cancel("c-1")).rejects.toThrow("Stop the recording first");
    await expect(api.retry("c-1")).rejects.toThrow("Stop the recording first");
    await expect(api.copy("text")).rejects.toThrow("Stop the recording first");
    await expect(api.offer()).rejects.toThrow("Stop the recording first");
  });

  it("gives a refusal without words a plain message", async () => {
    await expect(apiAnswering({ ok: false }).removeAll()).rejects.toThrow("Nyx could not do that.");
  });

  it("accepts { ok: true }, nothing and the call state as success", async () => {
    for (const answer of [{ ok: true }, undefined, null, { phase: "offer" }]) {
      await expect(apiAnswering(answer).removeAll()).resolves.toBeUndefined();
    }
  });

  it("sends the call id as { id }", async () => {
    const sent: unknown[] = [];
    const api = createBriefApi({ invoke: async (_d, method, payload) => (sent.push([method, payload]), { ok: true }), on: () => () => {} });
    await api.cancel("c-1");
    await api.retry("c-2");
    await api.remove("c-3");
    await api.get("c-4");
    expect(sent).toEqual([["cancel", { id: "c-1" }], ["retry", { id: "c-2" }], ["remove", { id: "c-3" }], ["get", { id: "c-4" }]]);
  });
});

describe("errorText", () => {
  it("drops the wrapper Electron puts around an error thrown by a host handler", () => {
    const wrapped = new Error("Error invoking remote method 'nyx-ui:invoke': Error: Wait for the brief or cancel it");
    expect(errorText(wrapped)).toBe("Wait for the brief or cancel it");
  });

  it("leaves other messages alone", () => {
    expect(errorText(new Error("Stop the recording first"))).toBe("Stop the recording first");
    expect(errorText("plain")).toBe("plain");
    expect(errorText(new Error(""))).toBe("Nyx could not do that.");
  });
});
