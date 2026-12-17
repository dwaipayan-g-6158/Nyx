import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/dropcard.json";

const [pdf] = fixtures["pets.getDrop"];

describeSurfaceA11y("dropcard", {
  fixtures,
  ready: () => screen.findByText(pdf.name),
  offlineReady: () => screen.findByText("Could not read the drop"),
  steps: [
    {
      name: "file too large",
      fixtures: { "pets.getDrop": [{ ...pdf, tooLarge: true }] },
      run: async () => {},
      ready: () => screen.findByText(/Nyx reads files under/),
    },
    {
      name: "mixed drop lists what was skipped",
      fixtures: { "pets.getDrop": [pdf, { path: "C:\\x\\notes.bin", name: "notes.bin", ext: ".bin", kind: "unsupported", sizeBytes: 10, tooLarge: false }] },
      run: async () => {},
      ready: () => screen.findByText(/Skipped: notes.bin/),
    },
    {
      name: "the chat could not be opened",
      fixtures: { "chat.startWithDocument": { ok: false, error: "The engine is not running." } },
      run: async (user) => {
        await user.click(screen.getByRole("button", { name: "Summarize" }));
      },
      ready: () => screen.findByRole("alert"),
    },
  ],
});
