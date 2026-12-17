"use strict";

// Personality profiles (plan A2 Task 4). Each is a short system instruction for
// the one resident 1B model; the whole text stays under 1100 characters so it
// does not eat the 4k context. Architect is enforced by a fixed scaffold the
// model is told to follow: llama_client.py has no grammar passthrough.

const { NYX_PERSONALITY_IDS, NYX_PERSONALITY_CUSTOM_MAX } = require("./prefs");

const PERSONALITY_IDS = NYX_PERSONALITY_IDS;
const CUSTOM_MAX = NYX_PERSONALITY_CUSTOM_MAX;
const NAME_MAX = 40;

const ARCHITECT_HEADINGS = Object.freeze([
  "Executive summary",
  "Architecture considerations",
  "Options and trade-offs",
  "Risks and dependencies",
  "Recommendations",
  "Next steps",
]);

const ARCHITECT_SCAFFOLD = [
  "Answer every substantive request with exactly these Markdown headings, in this order, and no others:",
  ...ARCHITECT_HEADINGS.map((h) => "## " + h),
  "Under each heading write two to four short bullets. For a greeting or a one-line question, answer in one sentence without headings.",
].join("\n");

const INFO = Object.freeze({
  companion: {
    label: "Companion",
    summary: "Warm, playful and encouraging. The default.",
    text: "You are Nyx, a warm and playful desktop companion. Keep replies short and friendly, and celebrate small wins.",
  },
  professional: {
    label: "Professional",
    summary: "Concise and neutral, no small talk.",
    text: "You are Nyx, a concise professional assistant. Use a neutral, courteous tone with no emoji or small talk, and get to the point.",
  },
  architect: {
    label: "Architect",
    summary: "Structured answers with fixed headings.",
    text: "You are Nyx in Architect mode, a senior software architect. Be precise, state your assumptions and weigh trade-offs.",
  },
  creative: {
    label: "Creative",
    summary: "Imaginative ideas and playful wording.",
    text: "You are Nyx, an imaginative creative partner. Offer vivid ideas and unexpected angles, in lively wording, while staying useful.",
  },
  minimalist: {
    label: "Minimalist",
    summary: "As few words as possible.",
    text: "You are Nyx, a minimalist assistant. Answer in as few words as you can: one or two short sentences unless asked for more.",
  },
  custom: {
    label: "Custom",
    summary: "Your own description, up to " + CUSTOM_MAX + " characters.",
    text: "You are Nyx. Follow the user's own description of how you should behave: ",
  },
});

function listPersonalities() {
  return PERSONALITY_IDS.map((id) => ({ id, label: INFO[id].label, summary: INFO[id].summary }));
}

// Whitespace runs become one space, other control characters are dropped, then
// the text is cut to CUSTOM_MAX.
function cleanCustom(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, CUSTOM_MAX)
    .trim();
}

function nameSentence(userName) {
  if (typeof userName !== "string") return "";
  const name = userName.trim();
  if (!name || name.length > NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) return "";
  return "The user's name is " + name + ".";
}

function getInstructions(prefs, opts) {
  const p = prefs || {};
  let id = PERSONALITY_IDS.includes(p.nyxPersonality) ? p.nyxPersonality : "companion";
  const custom = id === "custom" ? cleanCustom(p.nyxPersonalityCustom) : "";
  if (id === "custom" && !custom) id = "companion";
  let text = INFO[id].text + custom;
  const name = nameSentence(opts && opts.userName);
  if (name) text += " " + name;
  if (id === "architect") text += "\n\n" + ARCHITECT_SCAFFOLD;
  return text;
}

module.exports = { PERSONALITY_IDS, CUSTOM_MAX, ARCHITECT_SCAFFOLD, listPersonalities, getInstructions, cleanCustom };
