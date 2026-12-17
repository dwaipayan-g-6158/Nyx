"use strict";

// Redacted mode (spec C1 to C3): keep only commitments and metrics, and replace every digit run,
// number word and capitalised word (except the keep list) with [#xxxxxx], an HMAC-SHA256 of the
// lower-cased word under a random per-call key the caller never stores. The same word hashes the
// same way within one call, so items stay readable against each other.
const crypto = require("node:crypto");

const KEEP_WORDS = new Set([
  // Pronouns and their contractions
  "I", "I'm", "I'll", "I've", "I'd", "Me", "My", "We", "We'll", "We're", "We've", "We'd", "Us", "Our",
  "You", "You'll", "You're", "You've", "You'd", "Your", "They", "They'll", "They're", "They've", "They'd", "Their", "Them",
  "He", "She", "It", "It's", "His", "Her", "Its",
  // Sentence openers
  "The", "A", "An", "And", "But", "So", "Or", "Yes", "No", "Okay", "Ok", "OK", "Thanks", "Thank", "Hi", "Hello",
  "This", "That", "These", "Those", "If", "When", "Then", "Also", "Please", "Let's", "Sure", "Great", "Next", "Send",
  // Days and months
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
]);

const NUMBER_WORDS = new Set([
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty",
  "fifty", "sixty", "seventy", "eighty", "ninety", "hundred", "thousand", "million", "billion", "dozen",
]);

function hashWord(word, key) {
  return "[#" + crypto.createHmac("sha256", key).update(word.toLowerCase()).digest("hex").slice(0, 6) + "]";
}

function redactText(text, key) {
  return String(text || "").replace(/\d+|[A-Za-z]+(?:'[A-Za-z]+)?/g, (tok) => {
    if (/^\d/.test(tok)) return hashWord(tok, key);
    if (KEEP_WORDS.has(tok)) return tok;
    const possessive = /^(.+)'s$/i.exec(tok);
    const base = possessive ? possessive[1] : tok;
    if (NUMBER_WORDS.has(base.toLowerCase())) return hashWord(base, key) + (possessive ? "'s" : "");
    if (/^[A-Z]/.test(base) && !KEEP_WORDS.has(base)) return hashWord(base, key) + (possessive ? "'s" : "");
    return tok;
  });
}

function redactResult(result, key) {
  if (!Buffer.isBuffer(key) || key.length < 16) throw new Error("redaction key required");
  const r = result || {};
  const items = (Array.isArray(r.items) ? r.items : [])
    .filter((i) => i && i.kind === "commitment")
    .map((i) => ({ ...i, text: redactText(i.text, key), quote: redactText(i.quote, key), due: redactText(i.due, key) }));
  return {
    items,
    metrics: r.metrics || {},
    summary: [],
    email: redactText(r.email, key),
    transcript: [],
    dropped: r.dropped || 0,
  };
}

module.exports = { KEEP_WORDS, NUMBER_WORDS, redactText, redactResult };
