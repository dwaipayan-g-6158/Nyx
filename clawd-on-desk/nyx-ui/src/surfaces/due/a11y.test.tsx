import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/due.json";

describeSurfaceA11y("due", {
  fixtures,
  ready: () => screen.findByRole("button", { name: /^done/i }),
  offlineReady: () => screen.findByRole("heading", { name: "Reminder" }),
});
