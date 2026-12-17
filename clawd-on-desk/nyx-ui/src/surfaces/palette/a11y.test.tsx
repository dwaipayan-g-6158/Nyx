import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/palette.json";

describeSurfaceA11y("palette", {
  fixtures,
  ready: () => screen.findByText("Open settings"),
  offlineReady: () => screen.findByText("Open settings"),
  steps: [
    {
      name: "filtered list",
      run: (user) => user.type(screen.getByRole("combobox"), "mem"),
      ready: () => screen.findByText("Review saved memories"),
    },
    {
      name: "no match falls back to asking Nyx",
      run: (user) => user.type(screen.getByRole("combobox"), "zzzz"),
      ready: () => screen.findByText(/Ask Nyx:/),
    },
    {
      name: "input mode",
      run: (user) => user.click(screen.getByText("Remember something")),
      ready: () => screen.findByLabelText("What should Nyx remember?"),
    },
  ],
});
