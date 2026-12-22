import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/meeting.json";

describeSurfaceA11y("meeting", {
  fixtures,
  ready: () => screen.findByRole("button", { name: /^join/i }),
  offlineReady: () => screen.findByText("No meeting right now"),
});
