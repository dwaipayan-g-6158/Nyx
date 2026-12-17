"use strict";

// Rule-based memory suggestions. Code rules only, never the model: they read the
// owner's own turns, drop anything that looks like a secret, and the memory domain
// saves nothing until the owner accepts a suggestion.

const MAX_TURNS = 6;
const MAX_CHARS = 2000;
const MAX_SUGGESTIONS = 3;
const MAX_TEXT = 200;
const MIN_TEXT = 3;

// Whole-word secret terms, 13 to 19 digit runs (cards, with optional spaces or dashes) and key prefixes.
const SECRET = /\b(?:password|passcode|secret|token|api[\s_-]?key|otp|pin)s?\b|\b\d(?:[ -]?\d){12,18}\b|\b(?:sk-|ghp_|xox)[\w-]{6,}/i;

// Lower-case letters and digits only: the key for de-duplicating and for dismissed text.
function normalise(text) {
  return String(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// The text from `from` up to the first sentence end, and whether that sentence is a question.
function sentenceFrom(line, from) {
  const rest = line.slice(from);
  const end = rest.search(/[.!?](?:\s|$)/);
  if (end === -1) return { text: rest, question: false };
  return { text: rest.slice(0, end), question: rest[end] === "?" };
}

// The rule's last group runs to the end of the line; the suggestion keeps its first sentence.
function tail(content, match) {
  const last = match[match.length - 1];
  return sentenceFrom(content, match.index + match[0].length - last.length);
}

// The rule's group is the whole value; only the question check looks past it.
function word(content, match) {
  return { text: match[1], question: sentenceFrom(content, match.index + match[0].length).question };
}

const capital = text => text.charAt(0).toUpperCase() + text.slice(1);

// "remember" comes first: when it matches, the turn yields that one suggestion and no other.
const RULES = [
  {
    rule: "remember", score: 0.9, category: "general", read: tail,
    re: /(?:^|[.!?]\s+|\b(?:please|pls|can you|could you)\s+)remember(?:\s+that)?[:,]?\s+(?!to\b)(\S.*)/imu,
    build: text => capital(text),
  },
  {
    rule: "name", score: 0.8, category: "personal", read: word,
    re: /\b[Mm]y name is (\p{Lu}[\p{L}'\u2019-]*(?: \p{Lu}[\p{L}'\u2019-]*){0,2})/u,
    build: text => "Name: " + text,
  },
  {
    rule: "preference", score: 0.7, category: "preferences", read: tail,
    re: /\bI\s+prefer\s+(\S.*)/iu,
    build: text => "Prefers " + text,
  },
  {
    rule: "project", score: 0.6, category: "projects", read: tail,
    re: /\bI(?:['\u2019]m| am)\s+working on\s+(\S.*)/iu,
    build: text => "Working on " + text,
  },
  {
    rule: "work", score: 0.5, category: "personal", read: tail,
    re: /\bI\s+work\s+(?<prep>at|for|as)\s+(\S.*)/iu,
    build: (text, match) => "Works " + match.groups.prep.toLowerCase() + " " + text,
  },
];

function clean(text) {
  return text.replace(/\s+/g, " ").trim().replace(/[\s.,;:!]+$/, "");
}

// turns: [{ role, content }]; opts.existing and opts.dismissed are texts or keys to leave out.
// Returns at most three { text, category, rule, score }, best score first, newest first on ties.
function extractSuggestions(turns, opts = {}) {
  if (!Array.isArray(turns)) return [];
  const skip = new Set([...(opts.existing || []), ...(opts.dismissed || [])].filter(value => typeof value === "string").map(normalise));
  const own = turns
    .filter(turn => turn && turn.role === "user" && typeof turn.content === "string")
    .slice(-MAX_TURNS)
    .reverse();
  const found = [];
  for (const turn of own) {
    const content = turn.content.slice(0, MAX_CHARS);
    for (const rule of RULES) {
      const match = rule.re.exec(content);
      if (!match) continue;
      const { text: raw, question } = rule.read(content, match);
      const text = clean(rule.build(clean(raw), match));
      const key = normalise(text);
      const usable = !question && text.length >= MIN_TEXT && text.length <= MAX_TEXT && key && !SECRET.test(text) && !skip.has(key);
      if (usable) {
        skip.add(key);
        found.push({ text, category: rule.category, rule: rule.rule, score: rule.score });
      }
      if (rule.rule === "remember") break;
    }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, MAX_SUGGESTIONS);
}

module.exports = { extractSuggestions, normalise, SECRET };
