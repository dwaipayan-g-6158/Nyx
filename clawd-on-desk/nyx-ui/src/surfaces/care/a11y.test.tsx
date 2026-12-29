import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/care.json";

const step = (kind: string, card: { text: string; author?: string }) => ({
  name: kind,
  fixtures: { "care.getState": { card: { author: null, intro: null, ...card, kind }, focus: null } },
  run: async () => {},
  ready: () => screen.findByRole("heading", { name: card.text }),
});

describeSurfaceA11y("care", {
  fixtures,
  ready: () => screen.findByRole("button", { name: "Dismiss" }),
  offlineReady: () => screen.findByRole("heading", { name: "No card right now" }),
  steps: [
    step("water", { text: "Time for some water." }),
    step("late", { text: "It is late." }),
    step("welcome", { text: "An adventure is only an inconvenience rightly considered.", author: "G. K. Chesterton" }),
  ],
});
