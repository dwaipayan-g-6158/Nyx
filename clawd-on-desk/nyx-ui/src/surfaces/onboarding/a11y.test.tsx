import { screen, waitFor } from "@testing-library/react";
import { describeSurfaceA11y, type SurfaceStep } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/onboarding.json";

// With the model already on the PC the Model step warms up and Next unlocks, so every step is reachable.
const withModel = { "onboarding.getState": { ...fixtures["onboarding.getState"], modelPresent: true } };

function stepTo(index: number, name: string): SurfaceStep {
  return {
    name: `${name} step`,
    fixtures: withModel,
    run: async (user) => {
      for (let i = 0; i < index; i++) {
        const next = screen.getByRole("button", { name: i === 0 ? "Get started" : "Next" });
        await waitFor(() => expect(next).toBeEnabled());
        await user.click(next);
        await screen.findByRole("heading", { level: 1 });
      }
    },
    ready: () => screen.findByRole("heading", { level: 1, name }),
  };
}

describeSurfaceA11y("onboarding", {
  fixtures,
  ready: () => screen.findByRole("button", { name: "Get started" }),
  offlineReady: () => screen.findByText("Setup could not start"),
  steps: [
    stepTo(1, "About you"),
    stepTo(2, "Choose how Nyx runs"),
    stepTo(3, "Get the language model"),
    stepTo(4, "Voice"),
    stepTo(5, "Meet Nyx"),
  ],
});
