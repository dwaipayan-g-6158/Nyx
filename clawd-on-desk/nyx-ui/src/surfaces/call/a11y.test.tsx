import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/call-offer.json";
import firstUse from "../../../tools/fixtures/call-offer-first-use.json";
import recording from "../../../tools/fixtures/call-recording.json";

describeSurfaceA11y("call", {
  fixtures,
  // Matches the offer card and, for the recording step, the pill.
  ready: () => screen.findByText(/^(Take notes on this call\?|Recording)$/),
  offlineReady: () => screen.findByText("Nyx is not answering"),
  steps: [
    {
      name: "first use shows the recording-policy notice",
      fixtures: firstUse,
      run: async () => {},
      ready: () => screen.findByRole("button", { name: "I understand" }),
    },
    {
      name: "announced asks for the confirmation",
      run: async (user) => {
        await user.click(await screen.findByRole("radio", { name: /announced/i }));
      },
      ready: () => screen.findByRole("checkbox", { name: /told everyone/i }),
    },
    {
      name: "the recording pill",
      fixtures: recording,
      run: async () => {},
      ready: () => screen.findByRole("button", { name: /stop/i }),
    },
  ],
});
