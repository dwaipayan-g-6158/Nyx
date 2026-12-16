A. Screen Understanding — "It sees what you see"

Feature	Behaviour	Notes
Ask about the screen	Hotkey/selection → "explain this / why is this error happening / translate / what changed in this diff"	On-device reasoner; answer cites the source window
Glanceable quick actions	Select text → pet freezes and head-cocks (ethogram: alert freeze) → radial menu grows one contextual item	Zero new UI chrome; the pet's reaction is the affordance
Error & deadline awareness	Reflex model flags stack traces, calendar conflicts, price/contract anomalies in view	Physical reaction first (ear flick), gift second — Law 2: earned attention
Reading & comprehension	"Summarise this thread / what is this contract clause really saying"	Local by default; documents stay on the machine
Code companion	Explain selection, spot the bug, write the test	Reasoner tier; Phase 2's highest-value professional wedge
B. Meeting & Conversation Intelligence — "It listens at the door"

Feature	Behaviour	Notes
Auto-attend offer	Meeting app detected (Phase 1's detection reused) → pet walks to the edge of the window and waits — one click to let it listen, one to send it to the den	Consent as a relationship gesture, not a modal (Principle 13)
Live, local transcription	Whisper-class streaming ASR, speaker diarisation; transcript never leaves device	The Meetily proof case: local transcription + pluggable summaries is a shipped reality 
Live agenda & drift watch	Reflex model tracks "what was promised, what's off-agenda"	Pet signals subtly: tail flick on "action item detected"
Action items & follow-through	Extracts commitments with owner + due date; tracks "you said you'd send the deck" across days	This is the #1 paid feature in the meeting category 
 — we ship it local
Post-meeting brief	5-line summary: decisions, actions, open questions, mood of the room	One gift object, delivered when you return to your desk
Consent architecture (critical)	Three modes per meeting: Local-only (default) / Announced (on-screen "notes being taken" notice for participants) / Redacted (entities hashed, only actions retained)	Two-party-consent jurisdictions are handled by design, not by disclaimer
No meeting bot	Nothing joins the call as a participant	Direct rejection of the Otter/Fireflies pattern 
; Meetily makes the same argument 
C. Memory & Recall — "Where was that thing"

Feature	Behaviour	Notes
Semantic recall	"The pricing doc from Tuesday" / "what did Ana commit to in the QBR"	Semantic + timeline + speaker search, the pattern Screenpipe proved 
Work timeline	A visual day/week scrubber in the Workbench	The one place we allow a dense UI — the pet carries you to it
Receipts	Every answer shows: source app, window title, timestamp, speaker, and a link to the indexed moment	Principle 15
Rhythms	Phase 1's "when you usually start work" extends to "the standup doc you open every Monday at 9:25" — it has it ready	Memory over novelty (Law 8)
D. Legwork — "It does the boring part"

Feature	Behaviour	Notes
Replies in your voice	Local LoRA/adapter fine-tuned on your sent mail — with explicit opt-in and on-device weights	Drafts only (Principle 14)
Task capture	"Remind me to…" said in a meeting becomes a task draft in your tracker	From conversation → structured action, local
Calendar triage	Conflict detection, prep packs ("meeting in 10 min, here's the last doc you were in")	Proactive but gated by anti-nuisance (≤1 proactive emote / 3 min, kept from Phase 1)
Window & workspace control	"Set up for the QBR" → window layout, docs, mute state	Uses the same OS surface control as Phase 1's zone system
Clipboard intelligence	Smart paste: format fixes, snippet expansion, "this is a phone number / date / secret key" awareness	Secrets are auto-redacted from memory
E. Ambient Proactivity — "It brings you things"
The reflex model watches for the rare high-value event (a message from your boss marked urgent, a build failure, a contract figure that contradicts the deck) and the pet gives you a gift — the Phase 1 cached-object mechanic, now carrying a tiny rendered icon of what it found. You accept it, dismiss it, or it decays. No notification centre. No badges. This is the entire proactive channel of the product, and it is rate-limited by Phase 1's anti-nuisance rules.

F. Mirror & Wellbeing (light touch)
Phase 1 mirrored your work rhythm in the pet's energy. Phase 2 makes it legible: after 4h of calls, the pet is visibly tired too; after a deep-work streak, it settles and stops asking. Never scolds. Never gamifies. Just mirrors — the most animal thing it can do.