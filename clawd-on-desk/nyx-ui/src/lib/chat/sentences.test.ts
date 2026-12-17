// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sentenceStream } from "./sentences";

describe("sentenceStream", () => {
  it("speech starts at a sentence boundary, skips code, flushes once", () => {
    const heard: string[] = []; const feed = sentenceStream((s) => heard.push(s));
    feed("Pi is 3."); expect(heard).toEqual([]); feed("14. More"); feed(" details! ```js\nignored. "); feed("``` End", true);
    expect(heard).toEqual(["Pi is 3.14.", "More details!", "Code block.", "End"]);
  });
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])("splits the same way with %i-character chunks and strips emoji", (size) => {
    const text = "Good morning, Alex! 😀 First three words. Local AI costs 0.25. नमस्ते!";
    const heard: string[] = []; const feed = sentenceStream((s) => heard.push(s));
    for (let i = 0; i < text.length; i += size) feed(text.slice(i, i + size));
    feed("", true);
    expect(heard).toEqual(["Good morning, Alex!", "First three words.", "Local AI costs 0.25.", "नमस्ते!"]);
  });
  it("speaks the voice-smoke chunks as two sentences", () => {
    const heard: string[] = []; const feed = sentenceStream((s) => heard.push(s));
    for (const c of ["😁 One ", "two. Three", " four! 👋"]) feed(c);
    feed("", true);
    expect(heard).toEqual(["One two.", "Three four!"]);
  });
});
