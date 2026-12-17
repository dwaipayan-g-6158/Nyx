// One axe + keyboard check per nyx-ui surface (Plan D Task 3). Each surface keeps a small
// a11y.test.tsx next to it that calls describeSurfaceA11y; test/a11y-coverage.test.ts fails when
// a registered surface has none. The surface is mounted through <App>, as the Electron host does,
// first against an offline backend and then against its tools/fixtures data.
import { act, configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { App } from "@/App";
import "@/lib/test-dom";
import { blockingFindings, formatFindings, positiveTabindex, runAxe, tabStops, tabWalkProblems, walkTab } from "./a11y";
import { createMockRaw, fixtureInvoke, type InvokeFn } from "./mock-bridge";

export type SurfaceStep = {
  name: string;
  /** Fixture answers that replace the surface's own for this state only. */
  fixtures?: Record<string, unknown>;
  /** Drives the surface into a state worth checking (open a section, a dialog, a step). */
  run: (user: ReturnType<typeof userEvent.setup>) => Promise<void>;
  /** Resolves once that state is on screen. */
  ready: () => Promise<unknown>;
};

export type SurfaceA11ySpec = {
  fixtures: Record<string, unknown>;
  /** Resolves once the fixture data is on screen: a string only the fixture produces, never the loading state. */
  ready: () => Promise<unknown>;
  /** Resolves once the surface shows its offline or empty state, so the pass never checks a loading screen. */
  offlineReady: () => Promise<unknown>;
  /** Replaces the default fetch stub (every request fails) in both passes; for surfaces that talk to the sidecar. */
  fetch?: (offline: boolean) => typeof fetch;
  /** More states, each checked with the fixtures. */
  steps?: SurfaceStep[];
};

const offlineFetch = (async () => {
  throw new TypeError("Failed to fetch");
}) as unknown as typeof fetch;

async function mount(id: string, invoke: InvokeFn | undefined) {
  const raw = createMockRaw({ surface: id, invoke });
  const view = render(<App search={`?surface=${id}`} win={{ nyx: raw }} />);
  await waitFor(() => expect(document.querySelector("[data-nyx-surface]")).not.toBeNull());
  return view;
}

function expectMounted(id: string) {
  const root = document.querySelector("[data-nyx-surface]");
  expect(root?.getAttribute("data-nyx-surface")).toBe(id);
  expect(root?.childElementCount ?? 0).toBeGreaterThan(0);
}

// Lets effects that follow the awaited content finish before axe reads the page.
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });

async function expectNoBlocking() {
  await settle();
  const findings = await runAxe(document.body);
  expect(blockingFindings(findings), formatFindings(blockingFindings(findings))).toEqual([]);
}

async function expectTabOrder() {
  expect(positiveTabindex(document.body)).toEqual([]);
  expect(tabStops(document.body).length, "nothing on the surface can be reached with Tab").toBeGreaterThan(0);
  const walked = await walkTab(userEvent.setup(), document.body);
  // Stops are read after the walk: focusing a tab can open its panel.
  expect(tabWalkProblems(walked, tabStops(document.body))).toEqual([]);
}

export function describeSurfaceA11y(id: string, spec: SurfaceA11ySpec) {
  describe(`${id} accessibility`, () => {
    beforeAll(() => configure({ asyncUtilTimeout: 5000 }));
    afterEach(() => {
      vi.unstubAllGlobals();
      localStorage.clear();
    });

    it("offline: renders something and has no serious or critical axe violations", async () => {
      vi.stubGlobal("fetch", spec.fetch?.(true) ?? offlineFetch);
      await mount(id, undefined);
      await spec.offlineReady();
      expectMounted(id);
      expect(screen.queryByRole("alert")?.textContent ?? "", "the shell error card is showing").not.toMatch(/Unknown surface|bridge missing/);
      await expectNoBlocking();
    }, 30000);

    it("fixtures: has no serious or critical axe violations", async () => {
      vi.stubGlobal("fetch", spec.fetch?.(false) ?? offlineFetch);
      await mount(id, fixtureInvoke(spec.fixtures));
      await spec.ready();
      expectMounted(id);
      await expectNoBlocking();
    }, 30000);

    it("fixtures: Tab reaches every stop in DOM order, with no positive tabindex", async () => {
      vi.stubGlobal("fetch", spec.fetch?.(false) ?? offlineFetch);
      await mount(id, fixtureInvoke(spec.fixtures));
      await spec.ready();
      await expectTabOrder();
    }, 30000);

    for (const step of spec.steps ?? []) {
      it(`${step.name}: no serious or critical axe violations and a sane tab order`, async () => {
        vi.stubGlobal("fetch", spec.fetch?.(false) ?? offlineFetch);
        await mount(id, fixtureInvoke({ ...spec.fixtures, ...step.fixtures }));
        await spec.ready();
        await step.run(userEvent.setup());
        await step.ready();
        await expectNoBlocking();
        await expectTabOrder();
      }, 30000);
    }
  });
}
