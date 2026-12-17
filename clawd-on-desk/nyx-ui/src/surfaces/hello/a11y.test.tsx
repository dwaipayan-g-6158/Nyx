import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/hello.json";

describeSurfaceA11y("hello", {
  fixtures,
  ready: () => screen.findByText(`Nyx ${fixtures["app.getInfo"].version}`),
  offlineReady: () => screen.findByText("Nyx 1.0.0"),
});
