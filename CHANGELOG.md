# Changelog

All notable changes to Nyx are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The 2.0.0 entry is dated the day it was published.

## [Unreleased]

## [2.13.1] - 2026-12-31

### Changed
- About credits Nyx to D11i.

### Removed
- The update check. It never ran in Nyx, and its switch in Settings > Privacy did nothing.
- The maintainer's account and address from the app and the file properties.

## [2.13.0] - 2026-12-30

### Added
- **Seven more presences**, drawn live: Helio, a small star with arches of fire; Tempest, a storm that thinks in lightning; Tide, a column of open sea with a whale in it; Refrain, metal that keeps unfolding around a blue heart; Medusa, a deep-sea body of light; Rime, frost that grows to where it is going; and Relief, steel pins with something moving beneath them. Each has its own animation for every card in the classic settings. Choose one in Settings > Appearance.
- The pet looks confused when it recorded you and could not make out a word, when a reminder has no time, and when an attached text does not answer the question.
- After a break or a finished focus timer the pet is in a good mood for ten minutes: its happy animations then come up beside a working agent too.

### Changed
- **You see more of each pet's animations.** By itself the pet now also reads, remembers, hums and looks puzzled, if it has art of its own for that. It never seems to listen by itself. While it sits it looks around in every direction, and it looks at a window that has just opened before it goes there.
- The pet runs less and stays longer: strolls are shorter, it plays three animations at each stop, and every other long way home is one leap.
- It picks more fitting things for the app in front: it reads beside documents, web pages, mail and code, and hums beside a player.

### Fixed
- The reading and remembering poses stay for two seconds. When a file or a note was handled at once, they were gone before anyone could see them.

## [2.12.0] - 2026-12-29

### Added
- **The pet looks after you.** After 50 minutes of work it comes over and suggests a break, and now and then some water. It also speaks up after a long meeting, late at night and when you come back, sometimes with a joke or a quote. It waits for a pause in your typing and keeps quiet in meetings, around the start of a meeting in your calendar, while an app uses the microphone, on Do Not Disturb, with the chat open and with an app full screen. A meeting window counts as a meeting for an hour after the microphone was last used in it. Stepping away for 5 minutes counts as a break. After the second **Not now** no more cards come: the pet looks tired and settles near you until you rest. Nothing about your day is stored or sent.
- **Settings > Reminders > Wellbeing**: turn it off, or choose how often it suggests a break, whether it mentions water, from what hour it is late, and whether it tells jokes and quotes.
- **Focus timer**: 25 or 50 minutes from the command palette, or 25 from **More** in the pet's ring. A ring fills around the pet and it stays put; at the end it suggests a break, also when the pet is tired or after **Good night**.

## [2.11.1] - 2026-12-29

### Changed
- The eight presences are easier to read at a glance. Animations that looked alike now have shapes of their own: working with one, two or more agents, walking, running, roaming and jumping, speaking and reading, being clicked, and being annoyed.
- Shroud's dust stays visible on white windows, and Ichor's pools are a cleaner black.

## [2.11.0] - 2026-12-29

### Added
- **Eight presences**, a new kind of pet with no face and no limbs, drawn live from light and matter: Vigil, Quorum, Choir, Null, Shroud, Ichor, Thorn and Maw. Each has its own animation for every card in the classic settings (49), and more for listening, speaking, reading, remembering and being unsure. They turn toward the cursor while they rest, lean in when it is held still near them, and trail and tilt with their own movement. Choose one in Settings > Appearance. On a computer without WebGL 2 they are shown as still pictures.

## [2.10.1] - 2026-12-29

### Fixed
- A pet that ends up in mid-air comes down at once. It could hang there for a few seconds first.

## [2.10.0] - 2026-12-28

### Added
- **Five more jointed pets**: Calico Fluid, Cloudling Fluid, Cybercat Fluid, Dream Girl Fluid and Sporty Split Fluid. Like Pip, each is one drawing that moves from pose to pose. The first three are new drawings of the built-in pets of those names, which stay in the list unchanged; the other two are new cartoon characters.

### Changed
- Pets made of pictures, downloaded ones included, follow their own movement: they lean into their way, lean back as they brake, stretch in a leap or a drop, and land softly instead of snapping back. Walk art of downloaded pets steps faster when the pet travels faster; animated picture files (Calico, Cybercat) cannot change their speed.
- Settings > Reduce motion also stops this and Pip's own movement.

### Fixed
- The pet lands on the top edge of Nyx's own windows (Settings, the pet gallery, Call briefs, the dashboard), as it does on other programs' windows. It used to fall through them to the floor.
- A pet let go with its feet a little below a window's top edge steps up onto it instead of dropping past it.

## [2.9.0] - 2026-12-28

### Added
- **Pip, a new built-in pet.** Pip is one jointed drawing that moves from pose to pose instead of swapping pictures, and its feet stay put on the ground while it walks and runs. Choose it in Settings > Theme.
- **Settings > General > Smooth movement**, on by default (Windows only).

### Fixed
- Every pet moves evenly across the screen. Pet life, the hop aside for the ring and the meeting visit now move the pet once per screen refresh. Before, it now and then stood still for a frame and then jumped. Mini mode and Free roam are unchanged.

## [2.8.3] - 2026-12-28

### Fixed
- The animation chosen on the **Free roam walk** card is now the one the pet walks and runs with. Before, only Hamster used it. A Movement card you changed still wins for its own move.

## [2.8.2] - 2026-12-25

### Added
- `pet-life.log` names each animation the pet showed and for how long.
- Three finished drawings that pet life never used: Cloudling's quick way to sleep, Hamster's sleepy peek, and Calico's own answer to a left click.

### Fixed
- An animation counts as played only once it has been on screen, so a trip cut short by typing or an alert no longer skips the rest of its animations.
- A nap shows the pet asleep again instead of another pose (broken in 2.8.1).

## [2.8.1] - 2026-12-25

### Changed
- Beside a working agent the pet changes pose every few seconds instead of repeating one until its next trip, also while you type.

### Fixed
- The pet no longer runs on the spot, at a screen edge or anywhere else: running art shows only while it travels. Downloaded pets are updated when Nyx starts.
- A pet that has running art but no walking art moves at a running pace, so its legs match the ground.

## [2.8.0] - 2026-12-24

### Added
- The pet uses every animation in **Animation and Sound Overrides**, your own overrides included: it deals them out like a deck of cards, so one is not repeated until the others have had a turn. This works for the built-in pets and for downloaded ones.
- **Roam while agents work** (Settings, on by default): the pet keeps taking trips while a coding agent works, about half as often. A permission request, an error or a finished task stops it at once: it stays where it is, shows that, and goes home afterwards.
- A pet on **Stay here** now plays its animations on its spot instead of standing still.

### Changed
- Smoother motion: walks move at the screen's 60 frames a second instead of about 30, speed up and slow down gently, and one pose fades into the next. The pet no longer jitters while it sits or naps away from home.

## [2.7.5] - 2026-12-24

### Changed
- The app's colours match the new logo: its red replaces violet on main buttons, switches, sliders and selection markers. Delete, errors and recording lean to rose and warnings are amber, so they stay distinct from it. Focus outlines, your own chat messages, the highlighted search result and the Claude chip are neutral, and Allow on an approval card is black or white. The status list beside the pet keeps its own colours. In high contrast, Add, Save and Send labels are now dark on the light fill.

### Fixed
- `pet-life.log` no longer reports the pet as resting on nothing while you are dragging it.

## [2.7.4] - 2026-12-24

### Added
- `pet-life.log` now says why a due trip is being held back.

### Fixed
- After a Claude Code turn ended, a late background event could leave the session marked "working" for up to five minutes, so the pet took no trips.

## [2.7.3] - 2026-12-24

### Added
- The pet keeps a short log on your PC (`pet-life.log` in Nyx's data folder): what it did, and each time it comes to rest, what is under it, with that window's position, size and program name. No window titles or contents.

## [2.7.2] - 2026-12-24

### Changed
- When the window the pet sits on is closed, moved, minimised or covered, it falls straight down at once, also while you type or an agent works. It waits only while an approval bubble or the chat hangs on it.
- It still visits other monitors but never stops across the edge between two.

### Fixed
- A fullscreen app, Sleep, the ring or a meeting visit no longer leaves it frozen mid-air or across two screens.

## [2.7.1] - 2026-12-24

### Added
- **Stay here**: drag the pet to any spot and pin it from the tray menu, More in the pet's ring, or Settings. It stays there until you unpin it.

### Fixed
- After the window the pet was living on closed, it could leap back up to the empty spot.

## [2.7.0] - 2026-12-24

### Added
- The pet notices what you are doing: it reacts when a window opens, closes, moves or is maximised, and picks its antics by the kind of app in front. No window titles or screen contents are read. Switch it off with **Notice what I'm doing** in Settings.
- Trips are now scenes: nap, sweep, juggle, carry a parcel, stargaze, fireflies, bubbles, confetti and more, on the floor, in a corner, beside or under a window or on top of it. The last 20 are not repeated.
- Sparkles, dust, hearts, notes and other particles, and a waddle while walking. Off under Reduce motion.

### Fixed
- Cyber Cat stands on the taskbar and window tops instead of floating above them, and a click lands on the pet, not beside it.
- A pet dropped in mid-air comes down to the surface below.
- Cyber Cat no longer walks with its being-dragged animation.

## [2.6.1] - 2026-12-24

### Changed
- A new logo everywhere: the n of Nyx standing up, with two eyes in its shoulder. It replaces the violet orb in the app icon and installer, the taskbar and desktop shortcut, the tray (its alert dot is now top left), About, the chat avatar, onboarding, the phone page and the README banner. It blinks and glances now and then, and its eyes scan while Nyx thinks; both stop with Reduce motion on.

## [2.6.0] - 2026-12-24

### Changed
- Nyx sends no Windows notifications. A due reminder brings the pet to the pointer with a card holding **Done** and **Snooze**. While the pet cannot show it (hidden, an app full screen, the PC locked, a meeting, a recorded call or Do Not Disturb) it is held, and shown afterwards; a meeting that has ended is dropped. Coding-agent news appears in the open chat only; approval bubbles are unchanged.
- The Zoho calendar is read every 5 minutes instead of 15, so a meeting added shortly before it starts is less likely to be missed.

### Fixed
- "Remind me ..." typed in the chat now saves a reminder, also with the time in words ("in two minutes", "in half an hour").
- A Zoho Meeting tab that was left no longer keeps Nyx thinking a meeting is on until the browser window closes.

## [2.5.0] - 2026-12-23

### Added
- **Meeting reminders from Zoho Calendar.** Add the calendar's private iCal link under Settings > Reminders (kept encrypted on this PC). A ring fills around the pet for the last 5 minutes; a minute before the start the pet comes beside the pointer with a card holding **Join**; an optional spoken line at the start is off by default. In a meeting, while recording or on Do Not Disturb only the ring shows; with the pet hidden, an app full screen or the PC locked a Windows notification is sent instead.

## [2.4.0] - 2026-12-23

### Added
- **Find me** (the pet's right-click menu and the tray, right after Sleep). The pet jumps onto a window top, tucks behind that window's top edge and hides. It is never really behind the window: the pet window stays on top and clips the pet out of the window it hides behind and every window above it, so it cannot be lost under one. It peeks over the edge for a fifth of a second every 12 to 18 seconds. Move the cursor within 80 px of the part that shows and it hops out and waves; if you never find it, it comes out on its own after 20 to 60 seconds. No score, no message. Typing, a call, a drag, a display change, sleep, switching pet life off, or the hiding window moving, resizing, closing or minimizing ends the round at once: the pet rises onto the window top if it was tucked, and goes home. A drag leaves it where it is until you let go. While it hides, the pet's input window ignores the mouse, so a click goes to the window it is behind. The item does nothing when no window is within the pet's reach or the moment is wrong (typing, a call). In the tray it is greyed out only while pet life is off. A request from a menu is tried again for about two seconds, because the menu's own window can still hold the focus when the click arrives.
- **Let Nyx start hide and seek** (Settings > General, off by default). With it on, the pet starts a round itself in place of a trip, at most once in 48 hours, never on the Calm setting and never while you type. Rounds you start from the menu are not limited. Never with Reduce motion on: a round jumps.
- **Zoomies.** Six to ten seconds of runs back and forth along the ledge the pet stands on, with a lean at each stop, ending where they began. Once a calendar day, after you come back from being away or in the evening between 18:00 and 22:00, never on Calm and never while you type. With Reduce motion on, it is one hop in place. A ledge with less than 300 px to run on, or the cursor on it, skips them and the day is not used.
- **The pet looks at the cursor.** With Cursor follow on, a theme that has look art and no eye tracking, and the pet idle at home, it looks toward the cursor while it is within about 300 px and stops beyond 360 px. Themes without look art keep the tilt they had.

### Changed
- With pet life on, a theme that has look art no longer tilts toward the cursor: the look replaces the tilt. With pet life off, or a theme without look art, the tilt is as before. None of the nine themes in `themes/` declares look art, so today this reaches only a pet that brings its own.

What was run: the unit tests for every item above (the helpers, the clip effect, the round, the menus, the settings, pet-started rounds and the 48 hours, zoomies, looking), a fresh whole-branch review, and the 24-hour simulated soak on nine seeds. The review found five Important problems, each fixed with a test that failed first: the tray item was built greyed out at every start and stayed that way, because it read the engine's state when the menu was built; a Find me chosen from the pet's own menu was refused while the menu's window still held the focus; the clip showed the pet through two windows that overlap (an even-odd path crosses such a point twice), so its rectangles are now made disjoint; a round cut short by Sleep or a fullscreen app left the pet tucked over the window's title bar, so it now rises onto the window top first; and the clip sat on the layer that the cursor tilt rotates, so the cut edge tilted with it, so it now sits on its own layer outside it. It also found that a pet-started round ignored Reduce motion (fixed, with a test). The soak now closes the gate (Sleep, a fullscreen app) for up to two minutes every one to three hours, takes the focus away for up to a minute, and fails if a clip ever has overlapping rectangles. On all nine seeds it ran 24 hours with 53 to 60 rounds, 2 zoomies, 6,400 to 7,700 effects, 5 to 8 missteps, 66 to 80 rides on the odd seeds, 78 to 92 input-window switches, a clip and an input window never left behind, and no watchdog rung ever needed; breaking the input release made seed 2 fail on exactly that. In real Electron on a throwaway profile, the real pet window's markup, preload, effects module, renderer and styles were loaded: a clip payload became the expected evenodd path on the new layer, left the rotated container without one, cut a level edge at the same row in every column with the container tilted 8 degrees, cleared on an empty list and on reset, and sat beside the monitor-seam clip (the earlier run on the first layout also saw malformed input ignored and the clip apply under Reduce motion). Nobody has watched any of this on screen. Find me from either menu, the hide and seek round, the zoomies and the look have never run in the real app: only the clip style was run, on a stand-in window, and the input window's click-through (`setHitInputIgnored`) has never been exercised in a real run. The Korean and Japanese strings were written by me and not read by anyone who speaks the languages. The installed app has not been updated.

## [2.3.0] - 2026-12-23

### Added
- **The pet moves with weight.** It squashes toward its feet for a fraction of a second before a jump and again when it lands, leans when it stops from a run, and fades out and back in when the watchdog has to place it at home instead of dropping it where it stands. These are drawn by the pet window from a small effects channel (`pet:fx`), so they work on every pet without new art, and they do not play with Reduce motion on or while you are typing.
- **Four gaits.** Walk (90 px/s), trot (150), scamper (210) and run (260), made from the walk and run art the pet already has. A hyper pet scampers, a trip to a window trots.
- **Trips have a purpose.** Each trip is one of explore the perimeter, watch from an edge, visit a window or rest in a corner, in a rotation that depends on the Liveliness setting (a calm pet only rests and watches), so its legs read as intent instead of a random walk.
- **A walk to the seam between two monitors.** When two screens touch, the pet walks to the seam, looks over for a moment and hops across instead of taking a long jump. Screens that do not touch, and window tops, keep the long jump.
- **A rare misstep on a window edge.** Walking along the edge of a window top, the pet may lean, topple, fall straight down to the ledge below and shake it off with its "failed" art. At most one in ten minutes and two in an hour, never while you are typing, never with Reduce motion on, and never on the Calm setting.
- **Ride dragged windows** (Settings > General, off by default). When you drag the window Nyx is standing on, or has as home, it rides along with it instead of hopping off, and the window's new place is its home. It follows that one window by its handle, about 0.008 ms a read, instead of listing every window each frame. It stops riding when the window closes, is resized, or leaves the screens, and after two minutes; a home on the window goes with the pet however the ride ends.

### Changed
- The cursor-follow tilt now eases on its own variable instead of on the pet's whole rotation, so a lean or topple is not dropped for 0.3 s each time the tilt moves.

What was run: the engine's unit tests for every item above, a fresh whole-branch review (four Important findings fixed with tests that failed first: a squash or topple left held when a jump or fall was cut short by the cursor or by reduced motion switching on, a ride that ended off-settled leaving home behind the pet, the watchdog's clocks counting a long ride, and the ride listing every window instead of reading its own), and the 24-hour simulated soak on nine seeds (odd seeds ride dragged windows, even seeds step off; each saw 3,400 to 4,200 effects, 4 to 12 missteps, 55 to 85 rides on the odd seeds; no effect left on a standing pet, no position or busy-time violation, no watchdog rung ever needed). In real Electron, beside the installed Nyx on a throwaway profile, the real pet window played each effect and the computed style was read mid-effect: squash 1.08 by 0.82 held and released, lean peaking and returning, a topple held at 40 degrees, a fade to 0 and back, malformed payloads ignored, nothing playing under emulated Reduce motion, and the new by-handle rect read matched the window list for the same window after a move and a resize and gave nothing for a minimized, hidden or closed one (0.008 ms against 0.39 ms for listing 8 windows). That run found the tilt transition problem fixed above. Nobody has watched any of this on screen, the ride and the misstep have only been run in the simulated world, and the installed app has not been updated.

## [2.2.0] - 2026-12-23

### Added
- **The pet watches the windows it walks on.** While it walks, runs, jumps or sits, Nyx reads window positions four times a second (rectangles only, never titles or program names; about 0.7 ms a read on the development PC) and only plans a trip onto a window that has not moved for a fifth of a second. If the window under the pet closes, minimizes or moves away, the pet hops to the nearest window top or the floor beside it, or falls to the ledge below, instead of walking on air. A window being dragged gets 1.2 seconds to settle; after that the pet steps off.
- **A pet that sits on a window top as home follows that window.** When that window closes, minimizes or is dragged away, the pet is rescued and the spot it lands on becomes its home. Raising another window over the perch does not move home. A home on the floor, or one the owner dropped in mid-air, is never touched.
- **The pet keeps clear of the cursor.** It does not plan a trip or a landing within about 120 px of the cursor, refuses a jump whose landing the cursor has moved onto, and a trip in progress yields (the pet looks, then goes home) when the cursor closes within about 90 px. The walk home itself is never refused.
- **A watchdog for a stuck pet.** A trip that runs over three minutes, a walk home that runs over one, a walk home that gains no ground for five seconds, a position that is off every screen or not a number: each climbs a ladder of walking home, a short hop and walk, a quiet glide home, and placing the pet at home. Each rung is logged as `pet life: watchdog rung N`.
- If reading the windows gets slow (95th percentile over 3 ms) the poll drops to twice a second and returns to four times a second once it is fast again.
- A display change, sleep or wake ends a trip in progress; the pet goes home on the new screens and waits a quiet spell before the next trip.

### Fixed
- A pet jumping between window tops near the top of a screen could arc above the screen and out of sight. The arc now stays on the screen the pet is on.
- A display change, sleep or wake no longer ends another module's pet art while Nyx pet life is switched off.
- A jump to a window that closed or moved while the pet was looking at it used to go ahead into empty space. The pet now looks, waits up to a second and a half and ends the trip.

What was run: the engine's unit tests (rescue, cursor, home following, watchdog, display and sleep) and a simulated 24-hour soak with window churn, typing spells, monitors added and removed, sleep and wake, drags and a wandering cursor (nine seeds, including drops onto window tops; no position or busy-time violation, no watchdog rung ever needed). In real Electron, beside the installed Nyx on a throwaway profile, a stand-in pet window standing on a plate window fell to the floor and took the landing as home both when the plate was closed and when it was moved away (reading 7 windows cost 0.4 ms median and 1.2 ms at the 95th percentile on the development PC). Nobody has watched this on screen, and the installed app has not been updated.

## [2.1.1] - 2026-12-23

### Added
- **A Reminders window of its own.** The radial menu's Reminders (also the command palette's Open reminders and Settings > Reminders > Open Reminders) opens a framed window with a taskbar button instead of the chat's side panel. Type a reminder and Nyx shows the time it read before you add it ("call Sam tomorrow at 9am", "stretch every weekday at 10", "water the plants daily at 8am", "gym on friday", "pills tonight"); quick times, a custom time and a repeat list override it. The list is grouped into Overdue, Today, Tomorrow, Later, No time and Done.
- **Repeating reminders.** Daily, every weekday, weekly and monthly (a monthly reminder on the 31st keeps the last day of shorter months). A run missed while Nyx was off fires once and is not replayed. A repeating reminder is never marked done: skip its next run, edit it or delete it.
- **Edit, snooze and undo.** Change a reminder's text, time or repeat in place; snooze one for 10 minutes, 1 hour or until tomorrow 9 AM without moving its own time; skip the next run of a repeating one; **Undo** brings back a deleted reminder for a few seconds.
- A reminder notification now opens the Reminders window on the reminder that fired, with a **Due now** card (Done, Snooze, Dismiss). Windows notifications from Nyx cannot carry buttons of their own.
- The command palette's Create reminder understands the same phrases: "tonight", a weekday, "at 5pm", "every day" and the rest.

### Changed
- The chat's Workspace Tasks tab shows a repeat icon in place of the checkbox on a repeating reminder.

### Fixed
- Opening the chat no longer puts a Nyx button on the Windows taskbar. The command palette, the radial ring, the drop card and the call pill stay off it too; Settings, Call briefs, the pet gallery and setup keep theirs. A chat that was minimized comes back when you open it again.
- **The pet narrates a Codex turn even when no Stop hook reached Nyx.** Narration used to depend on Codex running Nyx's Stop hook, so a session whose hook Codex had not trusted, or that began while Nyx was off, said nothing when it finished. Nyx now also narrates a finished local turn it sees in Codex's own session log (a turn with tool use or a reply, not an aborted or empty one, not a subagent) with the same title and last reply a hook would have given, and never twice for one turn.
- **A call's transcript no longer loses quiet speech, or speech that follows noise.** Two causes of an empty or cut-short transcript. (1) Speech detection kept only sound above a fixed -50 dBFS, so a track recorded with a quiet microphone or a low-volume loopback was thrown away whole (Whisper never ran on it) or kept only its loudest words. A track whose loudest frames sit under -45 dBFS is now read down to -70 dBFS (a test sentence at -60 dBFS reads back word for word where it came back empty); every other track is detected exactly as before. (2) After a request that held only noise, Whisper reported a stale "no speech" score for the next, clear sentence and Nyx discarded it; Nyx now asks that chunk once more before dropping it, and Whisper's "[BLANK_AUDIO]" and similar tags no longer count as transcript text. The engine log also records each track's length, loudest level and speech spans, and warns when a call yields no transcript, so the cause shows next time.

## [2.1.0] - 2026-12-22

### Added
- A snip button (the crop icon) next to Attach in the chat: drag a region of the screen and Nyx reads the text in it with Windows text recognition. With Claude connected and the chat not Incognito, each question about it goes to Claude with the picture of the region as well as the text, with no extra button; otherwise the local model answers from the text. The snip stays with its conversation: it stays attached for follow-up questions until you remove it, and Nyx keeps it encrypted on this PC with the conversation for 3 days from the moment you took it, then deletes it (sooner when you remove the chip, delete the chat or choose Delete all memory). Opening that conversation again from the Chats list brings its snip back. A snip and an attached file replace each other. Windows only.
- Clicking a Nyx notification (the note about what a coding agent just did, shown while the chat is closed, or a due reminder) opens the chat on the notification's text, in Compact size if it was closed. The text appears as a note from Nyx; it is not sent to the model or saved.
- **Call briefs written by Claude.** Turn on Settings > Call briefs > Write briefs with Claude (off by default) and Claude writes the brief of a call recorded as Announced: a summary, the commitments (and, with possible objections and signals on, those too) and a follow-up email written for the call. The transcript is sent to Anthropic; Local only and Redacted calls never are. Every quote Claude returns is checked word for word against the transcript and an item whose quote is not found is dropped. When Claude cannot answer, the local brief is made instead, and a brief Claude wrote says so.
- Pet narration of what a coding agent just did and the check behind short persona commands ("use the neko persona") are answered by Claude while it is on, with the local model as the fallback. Both stay on the local model while Incognito is on.
- When Claude declines a message on safety grounds, Anthropic reruns it on the fallback model it recommends before Nyx falls back to the local model.
- The engine log records which engine answered each reply and why the local model stood in.
- **Claude as the first engine.** Add an Anthropic API key in Settings > AI Engine > Claude and choose a model: chat is answered by Claude first, and by the local model when Claude is not available. Nyx checks the key with Anthropic before it saves it, keeps it encrypted in its own file on this PC and sends it only to the engine Nyx itself started. Incognito conversations always stay on the local model, and the chat header shows which engine wrote the latest reply. The User Guide lists exactly what is sent to Anthropic.
- **Delete a chat.** A trash button on each row of the Chats sidebar, and **Delete chat** in the chat header (also in the Compact size), ask first and then remove the conversation from this PC. Memories Nyx saved from it stay in Memory.

### Changed
- **A screen snip no longer stays on this PC.** While Claude is on and the chat is not Incognito, the picture of the region (at most 1,568 pixels on its long edge) and the text read from it are sent to Anthropic with each question, and Nyx stores both, encrypted, next to the conversation for 3 days. To keep a snip off the internet, turn Incognito on or Claude off. A conversation that read a snip is still kept out of long-term memory.
- **Every new chat is a new conversation.** Nothing from an earlier chat is carried into it, and the Recall recent chats switch is gone. Earlier chats stay in the Chats list.
- The microphone and a double-click on the pet start a hands-free conversation: a pause of 1.0 second (was 0.8) ends your turn, Nyx listens again after the reply, and it stops after about 30 seconds of silence. The Talk and Hands-free buttons and the idle voice panel are gone; the voice row shows only while a conversation runs, with **End** and **Interrupt**.
- A calmer compact chat: smaller header and voice row, and notices that no longer push the conversation around. Opening the chat hides the hover strip.
- **A file you attach stays attached for the whole chat.** Each question sends the question and the passages of the file that best match it to the model (Claude when it is on and Incognito is off, otherwise the local model), and the answer names where in the file it found them. Ask for a summary and Nyx reads the file. If the model cannot be reached, the matching lines are quoted instead. Before, Attach only quoted lines on this PC and was used up by one question. Extracted picture text still stays on this PC.
- A spoken question is now sent while a file or a snip from the snip button is attached; a draft in the composer, a snip read from the clipboard or a dropped picture's text still keeps it out of the chat until you press Send.
- One new logo everywhere: a violet orb with two ears and glowing eyes on a dark tile. It replaces the five older marks in the app icon and installer, the taskbar and desktop shortcut, the tray (and its flash frame), the classic and modern About pages, the chat header, avatar and empty state, the setup wizard, the mobile page's favicon and home-screen icon, reminder notifications and the README. `npm run render:icons` rebuilds all of them from `scripts/nyx-logo-art.cjs`.
- The logo is animated now and then: it blinks and twitches an ear while idle, scans while Nyx is thinking, and shakes when you click it in the classic About page. It stands still under Reduce motion.
- About no longer shows a copyright line or the "Based on work by OpenBMB and contributors" footer. The licence, the source link and the clawd-on-desk credit in NOTICE.md stay.

### Fixed
- Chat answered with the small local model even with Claude connected: a chat that once read a screen snip marked itself local-only, and every new chat copied that mark from the last one, so no chat reached Claude again. Every chat now uses Claude while it is connected and the chat is not Incognito.
- The engine chip in the chat header is no longer cut to "Cla…" once Claude has answered, in the Compact and the Conversation windows. While the window is too narrow for both, the chip keeps the room and the status shows as its coloured dot; the word (Ready, Offline) stays in the tooltip and is still read aloud.

## [2.0.0] - 2026-12-17

Nyx 2.0 is a new front end, a new pet behaviour layer and a call-notes feature on top of the same local engine. The model is unchanged: MiniCPM5-1B is the only language model.

### Added

**New chat**
- A redesigned chat window with three sizes (Compact, Conversation, Workspace). Workspace adds a Sources panel (file and screen snip) and a Tasks panel. Window sizes are remembered per mode.
- A Chats sidebar with search over titles and previews, pinning and an Incognito switch, and Find (button or Ctrl+F) inside an open conversation in Conversation and Workspace sizes.
- A language change in Settings reaches an open chat without reopening it.
- Formatted replies (Markdown, tables, highlighted code) with Copy, Read aloud and Regenerate.
- A voice panel with Talk and Hands-free modes, a waveform, a microphone picker, microphone and speaker tests, speed and interrupt.
- File and screen-snip attachments, and typed persona commands (for example "switch to neko").
- A one-line narration toast in an open chat for what a coding agent just did, and a quiet notification (at most one every 5 seconds, never taking focus) when the chat is closed; clicking it opens the chat.

**Settings and setup**
- A new Settings window with Appearance, General, Personality, Voice, Memory, AI Engine, Privacy, Call briefs, Shortcuts, Reminders, Advanced and About.
- Shortcut recording, reset and clearing in Settings > Shortcuts, with conflict and reserved-combination checks.
- A new setup wizard: Welcome, About you, Engine, Model, Voice and Meet Nyx.
- Runtime profiles (Lightweight, Balanced, Performance) for the one model, with a hardware-based recommendation.
- Personality profiles: Companion, Professional, Architect, Creative, Minimalist and Custom.
- High contrast and Reduce motion options, and a System, Light or Dark theme.
- A **Pet** row in Settings > Appearance that lists every installed pet, applies the one you pick at once, and opens the pet gallery with **Browse pets**.
- Diagnostics (version, Electron, Windows, local engine address, logs folder, copy) and Reset settings in Settings > Advanced.

**Command palette, radial menu and drop card**
- A command palette (Ctrl+Shift+Alt+Space by default) with actions for voice, screen explanation, documents, memories, reminders, settings, the pet gallery and call briefs, recent actions and a free-text ask.
- A radial quick-action menu opened by a long press or right-click on the pet, with a ring view and a list view, and a More list holding the previous pet menu items.
- A drop card for files dropped on the pet, with actions by file type (PDF, Word, Excel, text, Markdown, CSV and images read as text).

**Memory and tasks**
- A memory manager with categories, tags, edit and delete, export and import, history length, a Recall recent chats switch, Delete all memory (with confirmation) and Nyx-noticed suggestions that need your confirmation.
- Tasks in the encrypted store, with natural time phrases for reminders ("in 10 minutes", "tomorrow at 9").
- An encrypted v3 document store (nyx-store.dat). The first open copies the v2 memory in and never changes the v2 file.

**Pets and moods**
- Eleven moods with procedural overlays that work on any pet: idle, listening, thinking, speaking, reading, remembering, success, confused, error, sleeping and reminder.
- Pet gestures: click opens the chat, double-click starts voice input, rapid clicks make the pet annoyed and then flail, long press or right-click opens the radial menu.
- Idle behaviours in the host (stretching, sitting on the taskbar, following the cursor) behind preferences; see the known limits.
- A Petdex gallery (Browse pets in the command palette) that installs community pets and applies them at once.
- Four bundled starter pets: Red Panda, Codex Frog, Prompt Penguin and Byte Bunny.

**Call briefs**
- Detection of Microsoft Teams and Zoho Meeting windows, and an offer card with three consent modes (Local only, Announced, Redacted) and a recording policy notice.
- Two-track capture (your microphone and the system audio), a recording indicator with Stop, and handling of a lost device, a full disk, a stalled capture, long silence, a closed meeting window and a crash.
- A per-call encrypted store with retention (1 to 365 days, 30 by default), delete one call and delete all calls. Call audio is deleted after transcription.
- A brief pipeline in the gateway: Whisper base transcription (English), rule-based commitment extraction with code-verified quotes, metrics, a template follow-up email and a transcript.
- A brief viewer with Add to tasks for each commitment, Copy for the email, Try again, Cancel and a call list.
- Possible objections and signals, hidden unless you turn them on.
- An evaluation harness and a written decision note for the call-brief scope.

**Quality tooling**
- A visual compare mode and an accessibility check for the new windows, a performance gate with budgets measured from the 1.x idle baseline, a command palette latency check and an upgrade fixture smoke.
- Unit tests for the new host modules and the new windows.
- A user guide, an accessibility checklist and a gates document with the exact commands for every release gate.

### Changed

- The new Settings window and setup wizard replace their classic versions when the UI bundle is present, and the new chat is the default chat. The classic chat is still available: turn off **Try the new chat** in Settings > Advanced. The classic settings window opens from Settings > Advanced.
- Reminders are copied from the old plaintext file into the encrypted task store the first time Nyx starts. The old file is left in place.
- Upgrades from 0.19.x keep the Cyber Cat pet and their settings, skip the new setup wizard and keep automatic update checking off.
- The preference file is version 12 and adds the keys for profiles, personality, theme, accessibility, the new chat and call briefs.
- The radial menu does not offer "auto-approve all agent permissions".
- The README, NOTICE and this changelog were rewritten for the Windows-only, 1B-only product.

### Known limits

- Call briefs were validated on synthetic call audio and sample transcripts only. They have not been tried on a real Teams or Zoho Meeting call, a 30-minute capture run has not been done and the real word error rate is not known. An owner test is needed.
- Call briefs use the Whisper base model and are English only. All other people on a call are one speaker, "Them". On the synthetic set the commitment finder recalled 88.5 percent overall and about half in a 30-minute call, and showed no commitment that was not in the transcript. Possible objections were right about half the time in one set and 78 percent in the other, so they are hidden by default.
- Known weaknesses of the commitment finder: sentences like "I'll have X do Y" can be assigned to the wrong person, a due date picks the longest phrase, and subjects that are a name plus a department are missed.
- Retention for call briefs is applied when Nyx starts, not while it runs.
- Document and literal replies cannot be regenerated, and after a conversation is reopened from history the last reply of such a turn may offer Regenerate again.
- The new windows and the new chat's prompts and notices are English only; Korean and Japanese fall back to English for screens that are not translated yet.
- The original Nyx pet is not included (its art is not finished), so Cyber Cat is the default pet.
- The idle stretch, sit-on-taskbar and cursor-follow behaviours, and the low-resource mode set by the Lightweight profile, have no switches in Settings.
- Only Windows x64 is supported. macOS builds are produced by CI and are not tested.
- The Performance profile is experimental.
