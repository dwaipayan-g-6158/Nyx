// Palette actions (contract C15): static data that a team adds as src/surfaces/palette/actions/<team>.ts,
// default-exporting PaletteAction[]. The palette collects the files, so nobody edits a shared list.
export type PaletteAction = {
  /** Unique across all teams, for example "voice.start". */
  id: string;
  title: string;
  /** The group heading, for example "Actions". */
  section: string;
  /** Extra words that find the action when typed. */
  keywords: string[];
  /** The host method to call when the action is chosen. */
  invoke: { domain: string; method: string; payload?: unknown };
  /** Collect one line of text first and merge it into the payload as `text`. */
  input?: { placeholder: string };
};
