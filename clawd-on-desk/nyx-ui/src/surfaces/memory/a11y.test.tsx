import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/memory.json";

describeSurfaceA11y("memory", {
  fixtures,
  ready: () => screen.findByText(fixtures["memory.list"][1].text),
  offlineReady: () => screen.findByRole("button", { name: "Try again" }),
});
