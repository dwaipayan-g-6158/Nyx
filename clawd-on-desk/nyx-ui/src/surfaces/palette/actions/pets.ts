import type { PaletteAction } from "../types";

// Pets (plan B). app.openSurface opens the gallery surface.
const petsActions: PaletteAction[] = [
  {
    id: "pets.gallery",
    title: "Browse pets",
    section: "Pets",
    keywords: ["pet", "gallery", "petdex"],
    invoke: { domain: "app", method: "openSurface", payload: { id: "gallery" } },
  },
];

export default petsActions;
