import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fakeBridge } from "@/lib/fake-bridge";
import "@/lib/test-dom";
import { blockingFindings, formatFindings, runAxe } from "@/test/a11y";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/brief.json";
import processing from "../../../tools/fixtures/brief-processing.json";
import failed from "../../../tools/fixtures/brief-failed.json";
import redacted from "../../../tools/fixtures/brief-redacted.json";
import BriefSurface from "./index";

describeSurfaceA11y("brief", {
  fixtures,
  // Every call has a title, so the h1 is up once its fixture was read (never during loading).
  ready: () => screen.findByRole("heading", { level: 1 }),
  offlineReady: () => screen.findByRole("button", { name: "Try again" }),
  steps: [
    {
      name: "a brief in progress",
      fixtures: processing,
      run: async () => {},
      ready: () => screen.findByRole("progressbar", { name: "Brief progress" }),
    },
    {
      name: "a failed brief",
      fixtures: failed,
      run: async () => {},
      ready: () => screen.findByText("whisper-server did not start"),
    },
    {
      name: "a redacted brief",
      fixtures: redacted,
      run: async () => {},
      ready: () => screen.findByText(/transcript not kept/i),
    },
  ],
});

// The shared harness cannot walk Tab through a modal, so the delete confirmation gets the axe pass alone.
describe("brief delete confirmation", () => {
  it("has no serious or critical axe violations", async () => {
    render(<BriefSurface bridge={fakeBridge(fixtures)} />);
    await screen.findByRole("heading", { level: 1, name: fixtures["brief.get"].title });
    await userEvent.click(screen.getByRole("button", { name: /^Delete Weekly sync/ }));
    await screen.findByText("Delete this call?");
    const findings = await runAxe(document.body);
    expect(blockingFindings(findings), formatFindings(blockingFindings(findings))).toEqual([]);
  });
});
