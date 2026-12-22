import { screen } from "@testing-library/react";
import { describeSurfaceA11y } from "@/test/surface-a11y";
import fixtures from "../../../tools/fixtures/reminders.json";

describeSurfaceA11y("reminders", {
  fixtures,
  ready: () => screen.findByText("Call the dentist"),
  offlineReady: () => screen.findByRole("button", { name: "Try again" }),
  steps: [
    {
      name: "done reminders open",
      run: async (user) => {
        await user.click(screen.getByRole("button", { name: /^Done \(1\)/ }));
      },
      ready: () => screen.findByText("Water the plants"),
    },
    {
      name: "editing a reminder",
      run: async (user) => {
        await user.click(screen.getByRole("button", { name: "Edit Pay rent" }));
      },
      ready: () => screen.findByRole("textbox", { name: "Reminder text" }),
    },
    {
      name: "snooze choices",
      run: async (user) => {
        await user.click(screen.getByRole("button", { name: "Snooze Call the dentist" }));
      },
      ready: () => screen.findByRole("group", { name: /Snooze Call the dentist for/ }),
    },
  ],
});
