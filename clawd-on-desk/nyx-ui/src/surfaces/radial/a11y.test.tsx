import { fireEvent, screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/radial.json";

describeSurfaceA11y("radial", {
  fixtures,
  ready: () => screen.findByText("Voice"),
  offlineReady: () => screen.findByText("Voice"),
  steps: [
    {
      name: "list layout with the tray entries",
      // L switches the ring to a list, which adds the tray menu's entries.
      run: async () => {
        fireEvent.keyDown((await screen.findAllByRole("menuitem"))[0], { key: "l" });
      },
      ready: () => screen.findByText("Send to Display"),
    },
  ],
});
