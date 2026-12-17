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
  // Common words that open a line or sentence (the gateway's email template, headings, the
  // action verbs its rules recognise). Words people are named for (Will, Mark, Grant, Chase, Hope,
  // Bill, Frank) are left out on purpose: they are hashed wherever they stand.
  "Subject", "Re", "Fw", "Fwd", "From", "To", "Dear", "Here", "There", "Regards", "Best", "Cheers", "Recap", "Agreed",
  "Follow", "Up", "Action", "Actions", "Item", "Items", "Step", "Steps", "Note", "Notes", "Summary", "Agenda", "Meeting",
  "Reminder", "Update", "Quick", "Just", "Kind", "Looking", "Happy", "Glad", "Sorry", "Good", "Morning", "Afternoon",
  "Evening", "Today", "Tomorrow", "Tonight", "Yesterday", "What", "Why", "How", "Where", "Who", "Which", "Any", "All",
  "Everyone", "As", "Per", "For", "With", "About", "After", "Before", "On", "In", "At", "Of", "By", "Over", "Once",
  "Until", "Some", "Each", "Both", "Not", "Now", "Do", "Does", "Did", "Can", "Could", "Would", "Should", "Is", "Are",
  "Was", "Were", "Have", "Has", "Had", "Be", "Let", "Want", "Need", "Going", "Sounds", "Right", "Yeah", "Yep", "Well",
  "Actually", "Maybe", "Perhaps", "Absolutely", "Definitely", "Certainly", "Share", "Email", "Forward", "Get", "Set",
  "Schedule", "Book", "Check", "Confirm", "Put", "Draft", "Prepare", "Review", "Loop", "Introduce", "Call", "Arrange",
  "Organise", "Organize", "Run", "Fix", "Look", "Circle", "Come", "Provide", "Sort", "Extend", "Sign", "Talk", "Speak",
  "Raise", "Invite", "Pull", "Write", "Create", "Deliver", "Test", "Reach", "Ask", "Escalate", "Approve", "Finalise",
  "Finalize", "Turn", "Walk", "Demo", "Connect", "Cover", "Find", "Dig", "Document", "Build", "Configure", "Install",
  "Enable", "Add", "Include", "Move", "Push", "Submit", "Bring", "Give", "Hand", "Verify", "Investigate", "Clarify",
  "Summarise", "Summarize", "Record", "Compile", "Gather", "Collect", "Return", "Respond", "Reply", "Validate", "Sync",
  "Meet", "Present", "Propose", "Make", "Mail", "Post", "Upload", "Attach", "Contact", "Notify", "Tell", "Inform",
  "Coordinate", "Work", "Start", "Kick", "Ship", "Ping", "Keep", "File", "Log", "Revert", "Quote", "Invoice", "Release",
  "Patch", "Migrate", "Train", "Onboard", "Map", "Pilot", "Ring", "Assemble", "Double", "E",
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
