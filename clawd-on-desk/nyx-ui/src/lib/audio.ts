// Plays WAV audio sent from the host as base64. The host page has no media-src in its CSP, so an
// <audio> element or data URL is blocked; Web Audio decodes the bytes without a fetch.
export async function playBase64Audio(base64: string, makeContext: () => AudioContext = () => new AudioContext()): Promise<void> {
  const ctx = makeContext();
  try {
    await ctx.resume();
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const buffer = await ctx.decodeAudioData(bytes.buffer);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    await new Promise<void>((resolve) => {
      source.onended = () => resolve();
      source.start();
    });
  } finally {
    await ctx.close().catch(() => {});
  }
}
