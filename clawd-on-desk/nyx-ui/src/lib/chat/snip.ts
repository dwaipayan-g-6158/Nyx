// A region snip handed over by the host's chat.snip (src/nyx-snip.js). Types only for now.
// The host reads the text with Windows OCR; thumb is a small data URL for the chip and image is the
// cropped PNG, kept in memory for a later stage that sends it to a model that can see images.

export type SnipImage = { mediaType: "image/png"; data: string; width: number; height: number };

export type SnipAttachment = { text: string; thumb: string; image?: SnipImage };

export type SnipResult =
  | ({ ok: true } & SnipAttachment)
  | { ok: false; reason: "cancelled" | "no-text" | "error" | "busy" | "unsupported"; message?: string };
