# A pet that looks after you (design)

Date: 2026-12-29. Branch: `feat/pet-care`, from `feat/presence-pets` (2.11.1, installed but not on `main` yet).
Status: approved by the owner on 2026-12-29.

## Intent

The owner: "The pet should care about the user wellbeing." During a long day at the PC the pet notices, comes over and
suggests a break or water, sometimes with a joke or a quote. It should feel like a companion, not an alarm.

## Decided with the owner

- The pet notices and speaks up by itself. A focus timer is a small extra.
- Moments: a long stretch without a pause, water, after a long meeting, late at night, coming back from a break.
- It never interrupts typing, meetings or full-screen apps. Stepping away counts as the break. No scores, streaks or guilt.
- After two "Not now"s there are no more cards: the pet looks tired and settles near the owner until they rest.
- Each pet keeps its own manner.
- Earlier rules that still hold: no Windows notifications from Nyx; the presences are never cute; Nyx stays light.

Everything below that is not in this list is the designer's call.

## Approaches

- **A. A care helper with fixed rules and written lines, on the meeting reminders' visit and card.** Chosen: private,
  light, predictable, testable. Cost: every line has to be written.
- B. Repeating reminders in the Reminders list. Rejected: a fixed schedule interrupts typing and ignores breaks already taken.
- C. A model decides when to speak and what to say. Rejected: sends activity out, costs money, unpredictable, and the
  local 1B model writes poor jokes.

## What the owner sees

A card beside the pet, in the style of the meeting card, that never takes focus:

    You've been at it for 55 minutes.
    Water, and a look out of the window?
    [ Taking a break ]  [ In 10 min ]  [ Not now ]

| Moment | When it is due | Card |
|---|---|---|
| Break | 50 minutes of work since the last rest | Taking a break / In 10 min / Not now |
| Water | 90 minutes of work since the last water | One line on the break card when a break is due within 20 minutes; else its own card: Had some / Not now |
| After a meeting | A detected meeting of 25 minutes or more ended in the last 10 minutes | The break card, worded for it |
| Late | After 22:00 with 30 minutes of work since the last rest, once a night (a night ends at 04:00) | One line, closes by itself. Button: Good night, which stops all care cards until 04:00 |
| Welcome back | First input after 5 minutes to 3 hours away, at most 3 a day | One line, about half the time a joke or a quote; closes after 10 seconds. It waits only for 3 seconds without a key and is dropped after 2 minutes |

If several are due at once: after a meeting, break, late, water. Welcome back is separate, since work has just restarted.

### Rules

- **Work and rest.** Work is time with any key or mouse input in the last 5 minutes, plus time in a detected meeting even
  without input (one known by its title alone counts for 60 minutes after the last use of the microphone, see below). Rest is 5 minutes without input outside a meeting, or the PC locked or asleep for 5 minutes. Rest sets the
  break clock to zero and clears the tired state. It does not reset water.
- **A good moment.** A due card waits until no key has been pressed for 20 seconds while the owner is still there. After 15
  minutes of waiting, 5 seconds is enough. It never appears during typing.
- **Quiet.** No card in a meeting, while a call is recorded, on Do Not Disturb, with an app full screen, with the pet hidden,
  while a permission bubble, the chat, a reminder card or a meeting card is open, or from 6 minutes before until 5 minutes
  after the start of a meeting in the calendar, joined or dismissed ones included. A card that is up stays beside a permission
  bubble and as a meeting comes near; it gives way to all the others, the chat included since it covers the card, and comes
  back after 5 minutes at the earliest. The
  clocks keep running and the card is worked out afresh afterwards; missed cards never pile up.
- **Answers.** *Taking a break* is believed: the clock goes to zero and a 5 minute ring fills around the pet. *In 10 min*
  asks at the next good moment after 10 minutes and does not count as a no. *Not now* asks again after 30 minutes of work. A
  break card with no answer closes after 2 minutes and counts as *Not now*.
- **Water answers.** *Had some*, or *Taking a break* on a card that names water, sets the water clock to zero. *Not now* on
  a water card waits for the next break card and does not count towards tired.
- **At most one care card in 20 minutes**, welcome back excepted. An *In 10 min* the owner asked for is exempt too.
- **Tired.** Begins at the second *Not now* to a break in one stretch. No care cards at all, the late one included; only the card
  after a focus timer still comes, and a *Not now* to it changes nothing. The pet
  goes to the floor of the screen the pointer is on, near the pointer, once; pinned pets and mini mode stay where they are.
  There it shows its yawn and doze art in turn, and takes no trips. Pets without that art
  use their sleeping art; where that is only a still of the idle pose (Byte Bunny, Codex Frog, Prompt Penguin, Red Panda and
  pets imported the same way) the idle art sags slowly and dims a little instead. Tired is drawn over an agent's ordinary
  thinking and working art, as trips already are: otherwise it would hardly be seen on a PC where agents run all day. Agent
  alerts, reminders, meeting visits, dragging and clicks win, and the tired pose returns after them. It ends at rest, or when
  care is switched off. With pet life switched off the cards stop and the pet shows nothing.

### Focus timer

*Start focus (25 minutes)*, *Start focus (50 minutes)* and *Stop focus* in the command palette, and *Focus* under More in the
radial menu (25 minutes; Stop while one runs). A ring fills around the pet, the pet stays put and no care card shows. At the
end the break card appears at the next good moment, also when the pet is tired or after *Good night*. Stopping early says nothing. Not kept over a restart.

### Settings

A **Wellbeing** group in Settings > Reminders: *Look after me* (on), *Suggest a break every* 30 / 50 / 90 minutes (50),
*Remind me to drink water* (on), *Tell me when it is late* (on) with the hour 20:00 to 01:00 (22:00), *Jokes and quotes* (on).
The first card ever shown adds "You can change this in Settings > Reminders." The focus timer works with *Look after me* off.

### Words

- One file of lines in English, by moment and by manner. Three manners: **calm** (brief, plain), **warm** (friendly), **dry**
  (deadpan, a little eerie). Vigil, Quorum, Choir and Null are calm; Shroud, Ichor, Thorn and Maw dry; all others warm,
  imported pets included.
- At least 10 lines for each moment and manner. 40 warm jokes and 40 dry ones (calm pets tell the dry ones), and 40 quotes
  shared by all. A line is not repeated until its set is used up in
  that run of Nyx. Up to 120 characters; a quote up to 160 with its author.
- Jokes are written for Nyx, kind, safe at work, and never about the owner's body, work or habits. Quotes come from authors
  who died before 1950, each checked against the original work; one that cannot be traced is left out. The owner reads the
  whole file before it goes to `main`.
- No health claims and no amounts of water.

## How it is built

- A new domain beside the calendar one, with its rules in a pure module that takes a clock and signals and returns what to
  show, so days can be simulated in tests. One check every 15 seconds, and every 2 seconds only while a card waits for a pause in
  typing or is up; no new process, no resident window.
- Its own surface for the card, opened without focus like the meeting card.
- **The ring needs an owner.** With a calendar connected, the calendar clears the ring on each of its 15 second checks, so a break or focus ring would
  vanish. The host must take rings by owner: a meeting wins, then focus, then a break.
  Its label ("N min", then "now") suits a meeting; a break or focus ring shows the minutes left and simply goes at the end.
- **The visit already has an owner** (`visitPet(who)`, `returnPet(who)`); care is a third one. A meeting or reminder card that
  becomes due closes a care card, which then counts as not shown.
- **Do not trust the meeting detection as a clock.** It was made for one offer that can be dismissed: a Teams meeting lasts
  until its window closes, whatever the title becomes, and the title rules are unverified. Care counts a meeting only while the
  title still matches or an app is using the microphone, and shows the after-a-meeting card only if the microphone was in use
  during it. A title counts for 60 minutes since the microphone was last seen in use in that meeting window (or since the
  title was first seen, if it never was), unless the
  microphone cannot be read; after that, input alone decides between work and rest until the microphone is used or the meeting
  window changes. A Teams title that begins with one of its own views ("Activity | Priya") is no meeting for care. This has to be tried in a real Teams call before the owner relies on it.
- **Tired is a pet-life state**, not a mood overlay, so alerts keep their priority.
- **Any call, not only Teams and Zoho Meeting.** Today's meeting detection knows only those two. Before a card opens, care also
  asks Windows whether an app is using the microphone (the privacy setting's own record in the registry, read only then, while a card is up, and once a minute while a meeting is detected or a call holds a card back). If
  that cannot be read, the known detection stands alone. An app using the microphone keeps cards quiet but does not count as
  a meeting for the clocks.
- **Mac.** Idle time comes from Electron's system idle time where the Windows call is missing. Without a typing signal, any
  input counts as typing. Meeting and microphone checks are Windows only. Nothing here is tested on a Mac.
- **Privacy.** Clocks stay in memory and start fresh with Nyx. Nothing about the day is written, logged or sent; the log gets
  the kind of card and why one was held, never times worked. Only the settings above and "first card shown" are saved.

## Not included

Statistics, history or goals; blocking the screen; sounds or speech; posture or camera; phone reminders; health advice;
languages other than English; lines written by a model.

## Failure would be

The owner switches it off within a week; a card over typing or in a call; a presence being cute; any hint of guilt.

## Checks

- Simulated days: steady work, short absences, back-to-back meetings, a late night, sleep and wake, clock changes.
- No card in any quiet state; never two cards at once; meeting and reminder cards always win.
- Tired begins at the second no, ends at rest, and gives way to alerts, on a pet with yawn art, one without, and a pinned one.
- The real card, visit, ring and tired pose seen in a temporary-profile Electron run, on light and dark.
- `nyx-dev test` and `nyx-dev smoke` green. One real Teams call. Judged in the end by the owner living with it for some days.

## Left to the builder

File names, exact card layout within the meeting card's style, art timing, the animation used for welcome back, wording.
