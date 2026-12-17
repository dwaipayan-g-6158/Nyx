import type { PaletteAction } from "../types";

// Call briefs (plan C2 Task 8). Both methods are in src/nyx-ui-brief.js.
const actions: PaletteAction[] = [
  {
    id: "calls.notes",
    title: "Take notes on this call",
    section: "Actions",
    // Opens the offer card beside the pet. Nothing is recorded until Start is clicked there.
    keywords: ["call", "meeting", "record", "notes", "teams", "zoho", "brief"],
    invoke: { domain: "brief", method: "offer" },
  },
  {
    id: "calls.open",
    title: "Open call briefs",
    section: "Actions",
    keywords: ["call", "calls", "meeting", "brief", "briefs", "transcript", "notes", "teams", "zoho", "follow-up"],
    invoke: { domain: "brief", method: "openBriefs" },
  },
];

export default actions;
