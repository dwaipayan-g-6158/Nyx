import { describe, expect, it } from "vitest";
import { fakeBridge } from "../fake-bridge";
import { createAdvancedApi } from "./advanced";
import { createEngineApi } from "./engine";
import { createOnboardingApi } from "./onboarding";
import { createPersonalityApi } from "./personality";
import { createVoiceSetupApi } from "./voiceSetup";

describe("typed domain wrappers", () => {
  it("engine", async () => {
    const bridge = fakeBridge();
    const api = createEngineApi(bridge);
    await api.status();
    await api.benchmark();
    await api.getProfile();
    await api.applyProfile("lightweight");
    await api.applyProfile("balanced", true);
    expect(bridge.calls.map((c) => [c.domain, c.method, c.payload])).toEqual([
      ["engine", "status", undefined],
      ["engine", "benchmark", undefined],
      ["engine", "getProfile", undefined],
      ["engine", "applyProfile", { profile: "lightweight", restart: undefined }],
      ["engine", "applyProfile", { profile: "balanced", restart: true }],
    ]);
  });

  it("personality", async () => {
    const bridge = fakeBridge();
    const api = createPersonalityApi(bridge);
    await api.list();
    await api.get();
    await api.set({ id: "architect" });
    await api.set({ id: "custom", custom: "Be brief" });
    await api.getInstructions();
    expect(bridge.calls.map((c) => [c.domain, c.method, c.payload])).toEqual([
      ["personality", "list", undefined],
      ["personality", "get", undefined],
      ["personality", "set", { id: "architect" }],
      ["personality", "set", { id: "custom", custom: "Be brief" }],
      ["personality", "getInstructions", undefined],
    ]);
  });

  it("voiceSetup", async () => {
    const bridge = fakeBridge();
    const api = createVoiceSetupApi(bridge);
    await api.listVoices();
    await api.sample({ engine: "kokoro", voice: "af_heart", rate: 1 });
    await api.installKokoro();
    await api.stop();
    expect(bridge.calls.map((c) => [c.domain, c.method, c.payload])).toEqual([
      ["voiceSetup", "listVoices", undefined],
      ["voiceSetup", "sample", { engine: "kokoro", voice: "af_heart", rate: 1 }],
      ["voiceSetup", "installKokoro", undefined],
      ["voiceSetup", "stop", undefined],
    ]);
  });

  it("advanced", async () => {
    const bridge = fakeBridge();
    const api = createAdvancedApi(bridge);
    await api.openClassic();
    await api.getDiagnostics();
    await api.openLogsFolder();
    await api.getAbout();
    expect(bridge.calls.map((c) => [c.domain, c.method])).toEqual([
      ["advanced", "openClassic"],
      ["advanced", "getDiagnostics"],
      ["advanced", "openLogsFolder"],
      ["advanced", "getAbout"],
    ]);
  });

  it("onboarding", async () => {
    const bridge = fakeBridge();
    const api = createOnboardingApi(bridge);
    await api.getState();
    await api.startModelDownload();
    await api.pickLocalModel();
    await api.warmup();
    await api.restartSidecar();
    await api.complete({ name: "Mira", personality: "companion" });
    expect(bridge.calls.map((c) => [c.domain, c.method, c.payload])).toEqual([
      ["onboarding", "getState", undefined],
      ["onboarding", "startModelDownload", undefined],
      ["onboarding", "pickLocalModel", undefined],
      ["onboarding", "warmup", undefined],
      ["onboarding", "restartSidecar", undefined],
      ["onboarding", "complete", { name: "Mira", personality: "companion" }],
    ]);
  });
});
