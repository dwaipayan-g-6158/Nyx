// Splits a streamed reply into sentences for speech. Port of src/nyx-sentences.js.

// Built at runtime: the `v` flag needs an ES2024 target in TypeScript.
const EMOJI = new RegExp("\\p{RGI_Emoji}|\\p{Extended_Pictographic}|\\p{Emoji_Modifier}|\\p{Regional_Indicator}|[\\uFE0F\\u20E3]", "gv");
const MAX_CHARS = 6000;

export function sentenceStream(emit: (sentence: string) => void): (delta: string, final?: boolean) => void {
  let pending = "";
  let length = 0;
  return (delta, final = false) => {
    const part = delta.slice(0, MAX_CHARS - length);
    length += part.length;
    pending += part;
    while (pending) {
      const fence = pending.indexOf("```");
      if (fence !== -1) {
        const end = pending.indexOf("```", fence + 3);
        if (end < 0 && !final) return;
        pending = pending.slice(0, fence) + " Code block. " + (end < 0 ? "" : pending.slice(end + 3));
        continue;
      }
      const boundary = /[.!?।](?:[”"’)]*)(?=\s)|[。！？]|\n/u.exec(pending);
      let n = boundary ? boundary.index + boundary[0].length : pending.length;
      if (n > 350) {
        const split = pending.lastIndexOf(" ", 350);
        n = split > 100 ? split : 350;
      } else if (!boundary && !final) return;
      const text = pending.slice(0, n).replace(EMOJI, " ").replace(/\s+/g, " ").replace(/ +([.,!?])/g, "$1").replace(/[*_`#]/g, "").trim();
      pending = pending.slice(n).trimStart();
      if (/[\p{L}\p{N}]/u.test(text)) emit(text);
    }
  };
}
