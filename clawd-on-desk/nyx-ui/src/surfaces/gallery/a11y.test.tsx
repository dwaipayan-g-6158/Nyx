import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/gallery.json";

describeSurfaceA11y("gallery", {
  fixtures,
  ready: () => screen.findByRole("button", { name: "Load gallery" }),
  offlineReady: () => screen.findByRole("button", { name: "Load gallery" }),
  steps: [
    {
      name: "loaded gallery",
      run: async (user) => {
        await user.click(screen.getByRole("button", { name: "Load gallery" }));
      },
      ready: () => screen.findByText(fixtures["pets.galleryList"].pets[0].displayName),
    },
  ],
});
