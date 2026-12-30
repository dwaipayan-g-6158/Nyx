# Nyx user guide

This guide is for people using Nyx on Windows. For a short overview, see the [README](../README.md). Everything here describes what the app does today; where something is limited, it says so.

Contents: [First run](#first-run) | [Chatting](#chatting) | [Use Claude as the first engine](#use-claude-as-the-first-engine) | [Voice](#voice) | [Documents and screenshots](#documents-and-screenshots) | [Memory and incognito](#memory-and-incognito) | [Reminders and tasks](#reminders-and-tasks) | [Meeting reminders](#meeting-reminders-from-zoho-calendar) | [Breaks, water and focus](#breaks-water-and-focus) | [Pets and moods](#pets-and-moods) | [Shortcuts](#shortcuts) | [Call briefs](#call-briefs) | [Settings](#settings) | [Privacy and network use](#privacy-and-network-use) | [Troubleshooting](#troubleshooting)

## First run

The first time Nyx starts, a setup window walks through six steps:

1. **Welcome.** Nothing is installed or recorded yet.
2. **About you.** Optional: the name Nyx should call you and a personality (Companion, Professional, Architect, Creative, Minimalist or Custom). The name is kept in Nyx's encrypted memory on this PC. Both can be changed later in Settings.
3. **Engine.** Choose a runtime profile: **Lightweight**, **Balanced** or **Performance**. All three use the same model. Nyx marks Lightweight as recommended on a PC with less than 8 GB of memory or four or fewer logical processors. Performance is experimental and is never the recommended choice.
4. **Model.** Download the language model (MiniCPM5-1B) once, or choose a model file you already have. Setup warns if there may not be enough free disk space (about 5 GB are needed). When the model is in place Nyx starts the engine and says when it is ready.
5. **Voice.** Optional: play a sample to check your speakers and test your microphone. If the voice is not ready yet you can set it up later in **Settings > Voice**.
6. **Meet Nyx.** Practise the gestures on a small pet: click to chat, double-click to talk, right-click for the menu, Esc to close any window.

If you upgraded from 0.19.x you do not see this wizard again, and your settings and memory carry over. Automatic update checks are switched off after an upgrade.

## Chatting

- **Open the chat** with one click on the pet, or with `Ctrl+Shift+M` from any app. The same shortcut closes it.
- **Three sizes.** Use the header to switch between **Compact** (a small window for quick questions; Nyx's short notes about what a coding agent just did appear here as a toast), **Conversation** (the full chat) and **Workspace** (the chat plus a side panel with **Sources** and **Tasks**). The window can be resized, and Nyx remembers the size of each mode.
- **Toasts open the chat on their text.** When the chat is closed, Nyx shows a quiet Windows notification for what a coding agent just did. Click it and the chat opens (in Compact size if it was closed) with that text shown as a note from Nyx at the end of the conversation. A notification for a reminder that is due opens the [Reminders window](#reminders-and-tasks) on that reminder instead. The note is only shown: it is not sent to the model and is not saved. The one-line toast inside an open chat is not clickable.
- **Status.** The header shows **Ready**, **Waking up** (the engine is starting) or **Offline** (the engine is not running; Nyx shows a banner with what to do).
- **Send** with `Enter`; `Shift+Enter` starts a new line. `Esc` ends voice input first, then stops a reply that is being written, then stops speech, and closes the window when none of those is happening.
- **Replies** are shown as formatted text, with tables and highlighted code. Hover a message for **Copy**, **Read aloud** and, on the last reply, **Regenerate**.
- **Chats sidebar.** Open it to search your conversations (titles and previews), pin the ones you want to keep at the top, delete the ones you no longer want and switch between them. **Delete chat** in the header deletes the open conversation in any window size. Both ask first; the chat's memories stay in Memory, and messages already sent to Claude cannot be recalled. The sidebar also holds the **Incognito** switch.
- **Find in a conversation.** In Conversation and Workspace sizes, the **Find** button in the header (or `Ctrl+F`) opens a find bar: matches in the open conversation are highlighted, `Enter` and `Shift+Enter` step through them, and `Esc` closes the bar before it closes the window.
- **Switch persona by typing.** Typing `switch to neko` loads the bundled neko persona adapter, `list personas` lists what is available, and `use the base model` goes back.

Nyx runs a single, small model on your PC. It is fast and private, but it is not a large model: it can be wrong or plain, so check anything that matters. With an Anthropic API key Claude can answer first instead; see the next section.

## Use Claude as the first engine

Nyx answers with its small model on this PC. If you have an Anthropic API key, you can let Claude answer your chat messages first, with the local model as the backup.

- **Where.** **Settings > AI Engine > Claude**. Paste your key from the Anthropic console and choose **Connect**. Nyx checks the key with Anthropic first and saves it only if Anthropic accepts it; a wrong key is refused and nothing is stored. The key is kept encrypted on this PC, and Settings shows only its last four characters. Your first key switches **Ask Claude first** on.
- **Model.** Before Nyx has checked a key, the list holds Haiku 5.5, Sonnet 5.5, Opus 5.5 and Fable 5.2. After **Connect** (and whenever you open Settings with a key saved while Claude is on) it lists every Claude model that key can use. The default is Sonnet 5.5. A new choice applies from your next message; a reply that is being written finishes with the model it started with.
- **What is sent to Anthropic** while Claude is on and the chat is not Incognito: each message, with the conversation so far (your earlier messages and Nyx's replies, which can include passages Nyx quoted from an attached file or snip), Nyx's personality instructions and the memories Nyx recalls for it. A new chat starts empty: nothing from an earlier chat goes with it. Text you ask Nyx to work on is sent as well: a file you drop on the pet and ask to **Summarize**, **Key points**, **Identify risks**, **Rewrite** or **Translate** (the first 20,000 characters; 5,000 for Rewrite and Translate), a file you pick with **Analyse document**, which is summarized straight away, and the screen text behind **Explain screen selection** (the first 3,000 characters). A file you attach with **Attach** or **Sources**, or choose **Ask** on, stays attached until you remove it or start another chat. Attaching sends nothing, but with each question Nyx sends the question and the passages of the file that best match it (up to six of about 400 characters each, or the start of the file when none match), and a request for a summary sends the first 20,000 characters, as **Summarize** does. **Extract text** and **Ask** on a picture, and the text of a snip copied from the clipboard, are searched or shown on this PC and send nothing. A snip from the snip button is different: while it is attached, each question sends Anthropic the picture of the region (cut to at most 1,568 pixels on its long edge) together with the text Windows read from it (the first 3,000 characters), beside the usual message and conversation. Nyx also keeps that picture and text, encrypted on this PC, with the conversation for 3 days from the moment you took the snip; see [Snip a screen area](#documents-and-screenshots). To keep a snip off the internet, turn **Incognito** on or switch Claude off: then the local model answers from the text alone and the picture is never sent. Pet narration (one line about what your coding agent just did) and the check behind a short persona command ("use the base model") go to Claude as well, except while Incognito is on. If Claude declines a message on safety grounds, Anthropic reruns it on another Claude model it recommends before the local model is used.
- **What always stays on this PC:** reminder and screenshot notices (fixed text, no model), call briefs (unless you turn on **Write briefs with Claude**, and then only Announced calls are sent), command palette commands, the classic chat window, voice transcription, and everything while Claude is off, except the key check when you choose **Connect**. Incognito conversations are always answered by the local model, even when Claude is on, and a conversation that went Incognito stays local if you turn Incognito off later. When Claude cannot answer (no internet, a rate limit, an outage) the local model answers instead, and the chat header says so.
- **Which engine answers.** With Claude on and working, it answers first. If the network, the key, a rate limit or Anthropic itself is not available, or Claude does not start replying within about 10 seconds, that reply comes from the local model instead (a reply that has started and then thinks for longer is not a failure). After a network, timeout, rate-limit or server problem Nyx skips Claude for about 30 seconds, then tries it again with the next message. After a key, billing or model problem it stays on the local model until you change the key or the model in Settings or restart Nyx; the Claude group says what is wrong, and opening **Settings > AI Engine** clears an "invalid key" or "billing" status when the saved key tests fine. If Claude fails part-way through a reply, you keep the text written so far and see an error; your next message tries Claude again. If Claude is unavailable and the local model is not running, the chat shows "Reply interrupted: Claude is unavailable and the local model is not running".
- **The chip.** The chat header shows which engine wrote the latest reply: **Claude · Sonnet 5.5** (the model's name) for Claude, **Local · Claude unavailable** when the local model answered because Claude could not. A plain local reply has no chip. In a narrow window the chip shortens to its first word, then to its icon.
- **Remove the key.** **Remove key** in the Claude group asks "Remove your Anthropic key?" before it does anything. Choosing **Remove key** again in that dialog deletes the key from this PC and switches Claude off; **Keep key** leaves it saved. Nyx cannot show the key again, so remove it only if you have it saved somewhere else. To pause Claude and keep the key, turn **Ask Claude first** off: that switch never deletes the key.
- **Keep the original key.** Keep the key you copied from the Anthropic console in a password manager. The copy Nyx saves is tied to your Windows account: if Windows resets your credentials (an administrator resets your password, for example) or you reinstall Windows, Nyx can no longer read it and you add the key again.
- **Pasting.** Paste the key only into **Settings > AI Engine > Claude**, never into a chat. If Windows clipboard history is on, open it with Win+V afterwards and delete the key from it.
- **Backups.** Restoring a profile backup, such as the one the developer install script makes before it installs a build, puts back the key file it held, so a key you removed or replaced since comes back.
- **Proxy and environment.** Nyx uses the HTTP or HTTPS proxy that Windows gives for api.anthropic.com, with no setting needed. Proxies that ask for NTLM or Kerberos sign-in, and SOCKS proxies, are not supported. `ANTHROPIC_*` variables in the environment are ignored on purpose: the only key Nyx uses is the one you added in Settings.
- **Company networks.** Nyx's chat engine trusts the certificates in the Windows certificate store. On a network that inspects HTTPS with a company certificate, the proxy doing the inspecting can read the key and everything Nyx sends to Anthropic. To check, open https://api.anthropic.com in a browser and look at who issued its certificate: a public certificate authority is normal, your company's name is not. If the variable `SSL_CERT_FILE` or `SSL_CERT_DIR` is set on this PC, the chat engine trusts that file or folder instead (Nyx does not clear them), and the warning still applies when it lists the company certificate.

## Voice

Voice input and spoken replies are optional.

- **A hands-free conversation.** Click the microphone button in the chat, double-click the pet or press `Ctrl+Shift+Space` and Nyx starts listening. A pause of 1.0 seconds ends your turn; Nyx transcribes what you said, answers, and listens again after the reply, with no more clicks. If nobody speaks, it stops by itself after about 30 seconds and says "Stopped listening". Click **End** or press `Esc` to stop it yourself. While Nyx is listening, pressing `Ctrl+Shift+Space` again ends your turn at once; a press in the first second after listening starts is ignored.
- **The voice row** appears above the box only while a conversation is running. It shows what Nyx is doing (Listening, Thinking or Speaking), a small level meter, your words as they are recognised, **Interrupt** while Nyx is thinking or speaking, **End**, and a settings gear with the microphone picker, **Test microphone**, **Test speaker**, a speaking **Speed** control and a **Read replies aloud** switch. A sentence you say is sent on its own unless the box already holds text you typed; then it is added to that text instead.
- **Speech recognition** uses Whisper (the base model) on this PC. The first time you use it Nyx downloads the speech model (about 57 MB) from Hugging Face. **Settings > Voice** has the dictation language (detect automatically, English, Hindi, Bengali, Japanese, Korean, Spanish, French or German), a live transcript and, for the classic chat only, **Stop after a pause** (0.8 seconds of silence) and **Send dictation automatically**. The new chat always ends your turn after a pause of 1.0 seconds and sends it unless the box already holds text or a single-use source is attached (a snip read from the clipboard or the text of a dropped picture, which one question uses up); then the words go into the box for you to send. An attached file and a snip from the snip button never hold it back.
- **Spoken replies** can use a Windows voice or the local Kokoro voices (Heart, Michael or Emma; Kokoro is English). **Install local voices** in **Settings > Voice** is an explicit action and downloads about 121 MB once from GitHub. **Settings > Voice** also has the speaking speed and a preview.
- Nyx listens only after you start it, and the pet shows a listening mood while it does. There is no wake word.

## Documents and screenshots

- **Drop a file on the pet.** A card offers actions for that file type. PDF: Summarize, Key points, Ask, Identify risks. Word documents add Rewrite. Text and Markdown: Summarize, Key points, Ask, Rewrite, Translate. Spreadsheets: Summarize, Key figures, Ask. Images: Extract text, Ask, Translate. Dropping a folder still opens a terminal, as before.
- **Attach in the chat.** The **Attach** button (or **Choose file** in Workspace) takes PDF, Word, Excel, text, Markdown and CSV files. Files must be under 10 MB, and Nyx reads up to the first 50,000 characters. A chip shows how many passages are attached; remove it with the x. The file stays attached for the whole chat, so you can ask about it as often as you like: Nyx answers from the passages that match each question, says where in the file it found them, and says so when the file does not hold the answer. Ask for a summary and it reads the file (the first 20,000 characters of it). If the model cannot be reached, Nyx quotes the matching lines instead. An answer about a file cannot be regenerated, and the file is not kept when you reopen a saved chat. With Claude on, what this sends is listed under [Use Claude as the first engine](#use-claude-as-the-first-engine); Incognito chats are answered on this PC and send nothing.
- **Snip a screen area.** The snip button (the crop icon next to **Attach**, Windows only) hides Nyx's windows for a moment and dims each screen. Drag a region, then Nyx reads the text in it with Windows text recognition, on this PC, and shows a chip with a small thumbnail. In the compact chat the chip sits inline in the one-row message box, thumbnail only (hover it for its label); in the other modes it sits above the box with the label "Screenshot · sent to Claude if connected" ("Screenshot · read as text on this PC" in an Incognito chat). Ask about it by typing or by voice, for example "what does this error mean?". There is no separate button for Claude: while Claude is connected and the chat is not Incognito, each question goes to Claude with the picture of the region as well as the text Windows read from it, so Claude sees the screen even where text recognition garbles a word. With Claude off, or in an Incognito chat, the local model answers from the text alone and the picture stays on this PC. The snip stays with its conversation. It stays attached for follow-up questions until you remove it with the x on the chip, snip again or attach a file; **New chat** leaves it with the old conversation, and opening that conversation from the history brings it back. Close the chat window and open it again within 30 minutes and Nyx picks up the last conversation, snip included; **New chat**, deleting the chat, and a question or file sent to Nyx from outside (a dropped file, the radial menu's Document, an **Ask** from the command palette) start empty. A snip taken from the radial menu, or a click on a coding-agent notification, opens the last conversation and adds to it. Nyx keeps the picture and its text, encrypted on this PC, for 3 days from the moment you took the snip and then deletes them; they are deleted sooner when you remove the chip, delete the conversation or choose **Delete all memory** in Settings. A snip and an attached file never stay attached together: taking a snip removes the file, and attaching a file removes the snip. `Esc` or a right-click cancels a snip; a drag smaller than 8 by 8 points is ignored, and with no selection after 60 seconds the snip cancels itself. Windows text recognition reads text only, and the local model never sees the picture; Claude does, when it is connected. If there is no readable text in the region, Nyx says so and attaches nothing. The model gets up to about 3,000 characters of the text; anything longer is cut off. The picture is cut to at most 1,568 pixels on its long edge before it is sent or kept (saved as a JPEG when a PNG would be over about 4.5 MB). The temporary copy for text recognition is deleted straight away. Nyx also keeps a conversation in which you asked about a snip out of its long-term memory.
- **Snips from the clipboard.** Copy a region of the screen with `Win+Shift+S`, then choose **Screen snip** (Workspace > Sources) or **Explain screen selection** in the command palette. Nyx reads the text in the image with Windows text recognition. It reads text only: it does not describe pictures.
- Documents are read on this PC. The command palette's **Analyse document** and the radial menu's **Document** open a file picker. With Claude on, the text you ask Nyx to summarize, rewrite and so on, and the passages of an attached file that match your question, are sent to Anthropic; see [Use Claude as the first engine](#use-claude-as-the-first-engine).

## Memory and incognito

- Nyx keeps notes about you in an encrypted file on this PC. Open the **memory manager** from the chat or **Settings > Memory** to add, edit, tag and delete notes (up to 200 characters each, up to five tags), in the categories Personal, Preferences, Projects and General. You can export and import your notes.
- **Nyx noticed.** Nyx may suggest a note from your conversation. Nothing is saved until you confirm it.
- **History.** Conversations are kept for the number of days set in the memory manager (7, 14, 30, 90, 180 or 365; 30 by default) and then deleted.
- **Incognito.** Turn on **Incognito** in the Chats sidebar and chats are not saved, and they are always answered by the local model, even when Claude is on. The pet's narration of your coding agent stays on the local model too while Incognito is on. Turn it off again to resume saving.
- **Review and remember** from anywhere with the command palette: **Review saved memories** and **Remember something**.
- **New chats start fresh.** Every new chat is a new conversation; earlier ones stay in the Chats list, where you can open them again.
- **Delete all memory.** The same place has a **Delete all memory** button. It asks first, then removes every note and every saved chat, pinned ones too, together with the screen snips kept beside those chats, and keeps your tasks and settings.

## Reminders and tasks

- **The Reminders window.** The radial menu's **Reminders**, the command palette's **Open reminders** and **Settings > Reminders > Open Reminders** open a window of their own, with a taskbar button like Settings. Type a reminder in the box at the top and Nyx shows the time it read before you press **Add**; the quick times (In 10 min, In 1 hour, Tonight, Tomorrow 9 AM), the **Custom time** box and the **Repeat** list override what you typed. The list is grouped into Overdue, Today, Tomorrow, Later, No time and Done (collapsed). A reminder is up to 180 characters.
- **Times Nyx understands** (in the Reminders window and the command palette's **Create reminder**, `Ctrl+Shift+Alt+Space`): "in 10 minutes", "in 2 hours", "in 3 days", "today at 5pm", "tomorrow at 9:30", "tonight" (8 PM, or "tonight at 9"), a weekday ("friday", "on friday at 3pm"), "at 5pm" or "at 17:30" (the next time that is on the clock), and repeats: "every day", "every weekday", "every week", "every month", "every monday", "daily", "weekly", "monthly", each with an optional "at 8am". Without a time of day the reminder is at 9 AM. A bare "at 5" is not read as a time, and "next friday" is not understood; pick the time yourself instead. If Nyx finds no time it saves the text as a task without a reminder time.
- **Edit, snooze, skip, delete.** Each row has buttons for **Snooze** (10 minutes, 1 hour or tomorrow 9 AM: one extra alert, the reminder keeps its own time), **Edit** (text, time and repeat), **Delete** and, on a repeating reminder, **Skip next run**. **Undo** brings back a deleted reminder for a few seconds.
- **Repeats.** A repeating reminder shows its next run, and its row has a repeat icon instead of a checkbox: it is never "done". After it fires, it moves to the next run, and a run Nyx missed while it was off is not replayed. A monthly reminder on the 31st stays on the last day of shorter months.
- **When one is due** Nyx shows a notification. Click it and the Reminders window opens with a **Due now** card on top: **Done**, **Snooze** or **Dismiss**. Windows notifications from Nyx cannot carry buttons of their own.
- **Tasks** also appear in the **Tasks** panel in Workspace mode, from the same list. A repeating reminder there has a repeat icon instead of a checkbox. Reminders are tasks with a time; when one is due the pet shows its reminder mood.
- Commitments from a call brief can be added to the same list (see [Call briefs](#call-briefs)).
- **Settings > Reminders** has **Mute sounds**, **Volume** and how long notice bubbles stay on screen.

## Meeting reminders from Zoho Calendar

Nyx can remind you of the meetings in your Zoho Calendar and open their join links. It needs only the calendar's private iCal link, not a Zoho sign-in.

1. In Zoho Calendar, open your calendar's settings, then **Sharing and permissions > Private URL**, and copy the **iCal** link.
2. In Nyx, open **Settings > Reminders**, paste the link under **Zoho Calendar** and choose **Connect**.

- **5 minutes before.** A ring appears around the pet and fills toward the start. No sound and no window.
- **1 minute before.** The pet comes over beside your mouse pointer and a card opens next to it with **Join** (when the meeting has a Zoho Meeting, Teams, Zoom, Google Meet or Webex link), **Remind me at start** and **Dismiss**. It goes back when the card closes, by itself 5 minutes after the start. With the chat open, a permission bubble waiting or the pet in mini mode, the card opens where the pet is. All-day events do not remind.
- **At the start (off by default).** Turn on **Say when a meeting starts** in the same settings group and Nyx says "Your next meeting is starting." in the Windows voice, without the meeting's name. Muting sounds silences it too.
- **Quiet states.** While you are in a meeting (a Teams or Zoho Meeting window is up), a call is being recorded or Do Not Disturb is on, you get the ring only: no card, no name, no sound. With the pet hidden, an app full screen or the PC locked, you get a Windows notification instead; click it to open the card.
- **Delay.** Nyx reads the calendar at start and every 15 minutes (**Check now** reads it at once). A meeting added or moved less than about 15 minutes before it starts can be missed, and Zoho itself may take a while to publish a change.
- **Limits.** Nyx must be running and the PC awake. A meeting you declined may still remind. One calendar at a time.
- **The link works like a password.** Anyone who has it can read your whole calendar. Nyx keeps it encrypted on this PC and shows only its host and last four characters. To replace it, choose **Reset** next to Private URL in Zoho, then **Remove** in Nyx and paste the new one.

## Breaks, water and focus

When you have been at the PC for a long time, the pet comes over with a small card and suggests a break or some water. The card never takes the keyboard from what you are doing.

| Card | When it comes | Buttons |
| --- | --- | --- |
| Break | After 50 minutes of work (30 or 90 if you choose). | **Taking a break**, **In 10 min**, **Not now** |
| Water | After 90 minutes of work. When a break is due soon, the break card mentions water instead. | **Had some**, **Not now** |
| After a meeting | Within 10 minutes after a meeting of 25 minutes or more in which the microphone was used. | As on the break card |
| Late | Once a night, after 22:00 (or the hour you choose) and at least 30 minutes of work. | **Good night**: no more of these cards until 04:00, except at the end of a focus timer |
| Welcome back | When you return after 5 minutes to 3 hours, at most 3 times a day. Sometimes with a joke or a quote. | None; it closes after 10 seconds |

- **What counts as a break.** 5 minutes without the keyboard and mouse, or with the PC locked or asleep. You do not have to tell Nyx: stepping away is enough. Time in a meeting counts as work, also when you only listen (see below for how long).
- **Your answer.** **Taking a break** starts the count again, and a ring fills around the pet for 5 minutes. **In 10 min** asks again after 10 minutes. **Not now** asks again after 30 more minutes of work. A break card you leave alone closes after 2 minutes and counts as **Not now**; so does its X.
- **When it keeps quiet.** A card waits until you have not pressed a key for 20 seconds (5 seconds when it has already waited long; 3 for the welcome back). None comes in a meeting, while an app uses the microphone or Nyx records a call, on Do Not Disturb, with an app full screen or the pet hidden, while the chat, a permission bubble, a reminder card or a meeting card is open, or from 6 minutes before until 5 minutes after the start of a meeting in your Zoho Calendar, also when you have joined or dismissed it. A card that is already up stays beside a permission bubble and as a meeting comes near; anything else in this list takes it away, and it comes back later. Apart from the welcome back and an **In 10 min** you asked for, cards are at least 20 minutes apart.
- **Which meetings it knows.** Only Teams and Zoho Meeting are recognised as meetings. In any other call it is the microphone in use that keeps the cards away; an app that has held the microphone for 4 hours or more is ignored, since that is rarely a call. A meeting window counts as a meeting for an hour after the microphone was last used in it (or after it was first seen), because its title can be mistaken; after that cards can come and time away counts as a break, until the microphone is used or another meeting window opens. If you only listen in another app, a card can appear. This has not been tried in a real Teams call yet.
- **The tired pet.** After the second **Not now** to a break without a rest in between, no more cards come, except the one at the end of a focus timer you start. The pet looks tired instead and settles on the floor of the screen, near your pointer. A pinned pet and one in mini mode stay where they are. It recovers when you take a break (5 minutes away). With **Pet life** off it shows nothing; the cards stop all the same.
- **Focus timer.** Run **Start focus (25 minutes)** or **Start focus (50 minutes)** in the command palette, or choose **Focus for 25 minutes** under **More** in the radial menu. A ring fills around the pet, the pet takes no trips and none of these cards come. When the time is up, the break card comes at the next good moment, also when the pet is tired or you chose **Good night**. **Stop focus**, in the same two places, ends it early. The timer does not survive a restart of Nyx.
- **Settings.** The **Wellbeing** group in **Settings > Reminders** has **Look after me**, **Suggest a break every**, **Remind me to drink water**, **Tell me when it is late**, **Late from** and **Jokes and quotes**. Turn **Look after me** off and all of this stops, except the focus timer and the card at its end.
- **Privacy.** Nothing about your day is stored or sent. The counts are kept in memory and start again with Nyx. Only the settings above are saved, and that you have seen the first card.

## Pets and moods

- **Pick a pet.** Cyber Cat is the default. Pip, Red Panda, Codex Frog, Prompt Penguin, Byte Bunny, Calico, Cloudling and Hamster are included. Pip is a jointed figure: it flows from one pose to the next instead of swapping pictures. So do the five pets whose names end in Fluid. Vigil, Quorum, Choir, Null, Shroud, Ichor, Thorn, Maw, Helio (a small star), Tempest (a storm), Tide (a column of open sea), Refrain (metal that keeps unfolding), Medusa (a deep-sea body of light), Rime (growing frost) and Relief (steel pins with something moving beneath them) are presences: light and matter drawn live, with an animation of its own for every card in the classic settings' **Animation and Sound Overrides**. They turn toward the cursor while they rest, and lean in when you hold it still near them. Choose one in **Settings > Appearance**, in the **Pet** row. The classic settings' **Theme** tab (**Settings > Advanced > Open classic settings**) lists the same pets.
- **Browse more pets.** Click **Browse pets** next to the **Pet** row in **Settings > Appearance**, or open the command palette and run **Browse pets**. The gallery lists community pets from petdex.dev. Nyx contacts that site only after you click **Load gallery**. **Install** applies the pet at once.
- **Size, theme and motion.** **Settings > Appearance** has the pet size, the System, Light or Dark theme, **High contrast** and **Reduce motion**.
- **Gestures.** One click opens the chat. A double-click starts voice input. Three quick clicks make the pet annoyed and four or more make it flail. Pressing and holding for half a second, or right-clicking, opens the radial menu.
- **Moods.** The pet shows what Nyx is doing: idle, listening, thinking, speaking, reading, remembering, success, confused, error, sleeping and reminder. Confused means that Nyx recorded you but made out no words, that a reminder needs a time, or that an attached text has no answer. A mood is drawn as a small overlay, so it works on every pet. Coding-agent states that need your attention take priority over a mood.
- **Radial menu.** The ring holds Voice, Screen, Reminders (opens the Reminders window), Settings, Memory and Document. Move with the arrow keys, press `L` for a list view and `Esc` to close. **More** has mini mode, sleep and wake, hide or show the pet, send to another display, start on login, call briefs, the dashboard and quit.
- **Command palette.** `Ctrl+Shift+Alt+Space` opens it. Type to filter actions or type a question and press Enter to ask Nyx. Esc closes it.
- The original Nyx pet is not in this release; its art is not finished.

### Life on your screen

A resting pet always stands on something you can see, inside one screen: if its window is closed, moved or covered, it drops to whatever is below. If it ever seems to float, `%APPDATA%\nyx\pet-life.log` says what it was standing on (a window's position, size and program name, never its title or contents).

While you are not typing, your pet takes little trips from where you put it: it naps, sweeps, juggles, stargazes, leans in a corner or climbs onto a window, then comes back. Drop it in mid-air and it lands on whatever is below.

To keep the pet on one spot, drag it there and choose **Stay here** in the tray menu or under **More** in the pet's right-click ring (in Settings: **Stay where I put it**). It then neither falls nor wanders, but still plays its animations on that spot; drag it again to move the spot, or untick **Stay here** to let it travel.

Over time it plays every animation listed under **Animation and Sound Overrides**, and its reading, remembering, humming and puzzled poses if it has art of its own for them. It never strikes the listening pose by itself, so that pose always means the microphone is on. After a break or a finished focus timer it is in a good mood for ten minutes. Many downloaded pets have the same drawing behind several entries, so you will see fewer different poses than there are entries. `%APPDATA%\nyx\pet-life.log` names each one it showed.

While a coding agent works, the pet still takes trips, about half as often, and in between it stands and changes pose every few seconds. A permission request, an error or a finished task stops it at once: it stays where it is until you have dealt with it, then goes home. Turn this off with **Roam while agents work** in Settings.

With **Notice what I'm doing** on (the default), it also reacts when a window opens, closes, moves or is maximised, and chooses by the kind of app in front (editor, browser, chat, documents and so on), so it may read beside a document or hum beside a player. This happens on your PC: it reads where windows are and which program is in front, never window titles or screen contents, and keeps none of it.

## Shortcuts

These are the defaults. Open **Settings > Shortcuts** to change one: choose **Change**, press the new keys (`Esc` cancels), or use **Reset** for one shortcut or **Reset all**. A combination needs a modifier key, and a few combinations that would break other apps (for example Ctrl+C, Ctrl+V, Ctrl+Z, Alt+F4 and F5) are reserved. Pressing a combination that already belongs to another Nyx shortcut runs that shortcut instead of recording, so remove the other one first.

| Action | Default | Notes |
| --- | --- | --- |
| Open or close the chat | `Ctrl+Shift+M` | |
| Show or hide thinking in the chat | `Ctrl+Shift+T` | |
| Start or stop voice input | `Ctrl+Shift+Space` | |
| Open the command palette | `Ctrl+Shift+Alt+Space` | |
| Show or hide the pet | `Ctrl+Shift+Alt+C` | |
| Allow a permission request | `Ctrl+Shift+Y` | Active only while a coding-agent permission bubble is open. |
| Deny a permission request | `Ctrl+Shift+N` | Active only while a coding-agent permission bubble is open. |

## Call briefs

A call brief is a set of notes Nyx makes from a Microsoft Teams or Zoho Meeting call, after the call. The local model makes it on this PC, unless you turn on **Write briefs with Claude** (see [Briefs written by Claude](#briefs-written-by-claude)).

**Please read this first.** Call briefs were validated on synthetic call audio (voices generated by a text-to-speech program) and on sample transcripts only. They have not been tried on a real Teams or Zoho Meeting call. Test one on a call that does not matter before you rely on a brief. Recording a call can need everyone's consent, and your employer's recording policy applies.

### How it works

1. **Nyx offers.** With **Settings > Call briefs > Offer to take notes when a meeting starts** on (the default), Nyx notices when a Teams or Zoho Meeting window is in front and offers once per meeting. It looks only at which window is in front, never at what is said, and it keeps no window titles in its log. It does not offer while it is already recording, while the pet is hidden or while you are in sleep or do-not-disturb mode. You can also start one yourself with **Take notes on this call** in the command palette.
2. **You consent.** The first time, Nyx shows a recording policy notice that you must acknowledge. Then choose how this call is recorded:
   - **Local-only** (labelled **Local only** in Settings): everything stays on this PC.
   - **Announced:** you tick a box that says you told everyone on the call it is being recorded, and Nyx logs that confirmation. Nyx does not say anything to the call itself.
   - **Redacted:** only action items and call metrics are kept. Names, numbers and capitalised words are replaced by hash codes like `[#a1b2c3]`, no summary or transcript is stored and the call title is left blank.
3. **You click Start recording.** Nothing is recorded until you do. A recording indicator with a timer and a **Stop** button stays on screen the whole time. Nyx needs at least 500 MB of free disk space to start.
4. **What is captured.** Two tracks: **You** (your microphone) and **Them** (everything your PC plays, which includes any other sound on the PC, so close other audio). Headphones are recommended so the call is not picked up twice. Everyone who is not you is "Them"; Nyx does not tell the other people apart.
5. **You stop.** Click **Stop**. A recording also ends by itself when the meeting window closes, after ten minutes in which both tracks are silent, and early (keeping what it has) if the microphone or system audio goes away, the disk fills up, the audio stalls for five seconds or you close the recording indicator. A recording that ends early is marked partial. Nyx never starts a recording by itself.
6. **Nyx builds the brief.** Nyx transcribes both tracks with Whisper (the base model, English only), finds commitments and writes the brief at below-normal priority, and the job waits while the chat is writing a reply. How this feels on a long real call has not been tested. Nyx tells you when it is ready, and clicking that notice opens the brief. If it fails you can try again, and while a job is running you can cancel it.

### What a brief contains

- **Summary** (not in Redacted calls).
- **Commitments:** who owns it (You, Them or Unclear), when ("No date said" if no date was spoken) and the exact words with a time stamp such as `[12:34]`. **Add to tasks** puts a commitment in your task list; it then reads **In tasks**.
- **Possible objections** and **Possible signals**, only if you turn on **Show possible objections and signals** in Settings. They are off by default because they are less reliable. Each is marked Possible and quotes the words.
- **Metrics:** talk ratio, questions asked, longest monologue and silences over five seconds.
- **Follow-up email:** a draft with a **Copy** button. In a local brief it is built from a template, and the model only proposes the subject line, which the code checks. A brief written by Claude has an email Claude wrote for the call.
- **Transcript**, with search.

Every quote in a brief is checked by code against the transcript before it is shown, and the local model never writes a commitment itself. A brief can still miss things.

### Briefs written by Claude

Turn on **Settings > Call briefs > Write briefs with Claude** (off by default) and, while Claude is on in **Settings > AI Engine**, Claude writes the brief of a call recorded as **Announced**: a summary in its own words, the commitments (and, with **Show possible objections and signals**, objections and signals), and a follow-up email written for this call instead of the template.

- **What is sent:** the call's transcript (with You and Them labels and time stamps) goes to Anthropic. **Local only** and **Redacted** calls never use Claude and stay on this PC, whatever this switch says.
- **Checked quotes:** each item Claude returns must quote the transcript word for word. Nyx checks every quote the same way as for a local brief and drops an item whose quote it cannot find, so a quote you see is always in the transcript. The summary and the email are Claude's own words, so read them before you send anything.
- **Fallback:** if Claude cannot answer (no internet, a rate limit, a refusal, an answer of the wrong shape), the local brief is made instead. The brief says **Written by Claude from the transcript** when Claude wrote it.
- This has not been tried on a real call yet.

### What a brief does not do

- It does not record video or read your screen.
- It does not work in languages other than English.
- It does not separate several people on the other side.
- It does not look at what is said to decide whether to offer, and it never starts on its own.
- It may miss or misread a commitment. In the evaluation on synthetic calls, the commitment finder recalled 88.5 percent of the planted commitments overall and about half in a 30-minute call, and showed none that was not in the transcript. These figures come from the evaluation note in the repository (`docs/superpowers/specs/2026-12-17-g6-call-brief-decision.md`), not from real calls.
- Transcribing a 25-minute synthetic call took between 79 and 90 seconds on the developer's PC, and a 30-minute call projects to roughly 95 to 105 seconds. A real call on a different PC can take longer.

### What is stored, for how long, and how to delete it

- Each call is saved as its own encrypted file in the `nyx-calls` folder of Nyx's data folder, with an encrypted index. The recording itself is plain audio files in an `audio` folder inside it, only until it has been transcribed, and then it is deleted. If a brief fails, the audio is kept so you can try again; if you cancel, it is deleted.
- Transcripts and briefs are kept for **Keep calls for (days)** in **Settings > Call briefs** (30 by default, 1 to 365). Older calls are deleted when Nyx starts.
- **Delete one call:** open **Call briefs** (the radial menu's **More** list or the command palette's **Open call briefs**) and use the delete button on the call. **Delete all calls** is in **Settings > Call briefs**. You cannot delete a call while it is recording or while its brief is being made; stop or cancel it first.
- If Nyx is closed in the middle of a call, the next start finishes the recording as partial and builds a brief from the audio it saved.
- Nothing from a call leaves this PC, unless **Write briefs with Claude** is on and the call was recorded as **Announced**: then its transcript is sent to Anthropic to write the brief. The audio never leaves this PC. Call briefs need Windows encryption; if it is unavailable Nyx says so and does not record.

## Settings

The tray menu's **Settings...** opens these sections:

| Section | What it holds |
| --- | --- |
| Appearance | Pet size, theme (system, light or dark), high contrast, reduce motion. |
| General | Start Nyx when you sign in to Windows, and the language of Nyx's windows (System default, English, Korean or Japanese; screens not translated yet stay in English). |
| Personality | Companion, Professional, Architect, Creative, Minimalist or Custom. |
| Voice | Reading replies aloud, the voice engine (Windows voice or Kokoro), speed and preview, **Install local voices**, the microphone and its test, dictation language and behaviour. |
| Memory | What Nyx remembers about you: notes, suggestions and chat history. |
| AI Engine | The runtime profile (Lightweight, Balanced, Performance). Applying one restarts the engine. The **Claude** group holds your Anthropic API key, the Claude model and the **Ask Claude first** switch. |
| Privacy | What is stored locally, **Check for updates automatically** and the network list. |
| Call briefs | Offer, default consent mode, possible objections and signals, Write briefs with Claude, retention, recording policy, delete all calls. |
| Shortcuts | Change, reset and clear global shortcuts. |
| Reminders | Mute, volume, notice bubble time, **Open Reminders**, and the **Wellbeing** group (see [Breaks, water and focus](#breaks-water-and-focus)). |
| Advanced | The chat switch (**Try the new chat**), **Open classic settings**, diagnostics (version, engine address, logs folder) and **Reset settings...**. |
| About | Version, licence, copyright and a link to the source. |

The **classic settings** window still holds the options of the original desk pet: pet themes, coding-agent integrations and permission bubbles, Remote SSH, Telegram approval and animation overrides.

## Privacy and network use

Your chats, notes, memories, call transcripts and briefs are stored on this PC in encrypted files (Windows data protection). The picture of a screen snip is kept in its own encrypted file beside its chat for 3 days. Nyx runs its model on this PC and needs no account; Claude is optional and off until you add a key. The only things that leave it are these, each only in the situation named:

| Host | When |
| --- | --- |
| huggingface.co | You download the chat model, or the Whisper speech model is fetched the first time you use dictation or a call brief. |
| modelscope.cn | You choose it as the model download source. |
| www.cloudflare.com, ipapi.co | During the model download, to learn your country and pick a nearer source. |
| github.com, api.github.com | You install the local voices, or an update check runs (off by default; **Settings > Privacy**). |
| petdex.dev, assets.petdex.dev | You click **Load gallery** or install a pet. |
| api.telegram.org | Only if you turned on Telegram approval in the classic settings. |
| calendar.zoho.com, .in, .eu or your Zoho region | You added a calendar link (see [Meeting reminders](#meeting-reminders-from-zoho-calendar)): at start and every 15 minutes. |
| api.anthropic.com | You added an Anthropic API key (see Use Claude as the first engine): when you choose **Connect** (Nyx checks the key), when you open **Settings > AI Engine** while Claude is on (Nyx checks the saved key again), and, while Claude is on and the chat is not Incognito, with each chat message, the conversation so far, Nyx's personality instructions, the memories Nyx recalls for it, and the text you ask Nyx to work on (a file you summarize or rewrite, **Analyse document**, **Explain screen selection**, the passages of an attached file that match each question), plus the picture and text of a screen snip you took with the snip button, with each question while it is attached. Also the pet's narration of what a coding agent just did (the agent's event summary), and a short chat message that might be a persona command ("use the neko persona"), so Claude can tell whether it is one. With **Write briefs with Claude** on, the transcript of each call recorded as Announced. |

Nyx records audio only after you press a microphone button or **Start recording**, and shows an indicator while it does.

## Troubleshooting

- **The header says Offline or the chat does not answer.** The engine is not running. Wait a few seconds if it says **Waking up**. If it stays offline, open **Settings > AI Engine** and apply the profile again (this restarts the engine), then check **Settings > Advanced** diagnostics for the engine address and the logs folder.
- **Nyx is slow or the PC is slow.** Choose **Lightweight** in **Settings > AI Engine**. The local chat uses a single model, so a bigger local model is not an option; Claude, if you added a key, answers from the cloud.
- **Voice input does nothing.** Check Windows privacy settings for the microphone, pick the right device in the voice row's settings gear (or **Settings > Voice**) and use **Test microphone**. The first use needs a network connection to fetch the Whisper model.
- **Nyx speaks with a robotic voice.** Install the local neural voices in **Settings > Voice** (about 121 MB).
- **A shortcut does nothing.** Another app may already use it. Change it in **Settings > Shortcuts**.
- **The pet is gone.** Press `Ctrl+Shift+Alt+C` to show it, or use **Show Pet** in the tray menu.
- **No offer appears for a meeting.** Check **Offer to take notes when a meeting starts** in **Settings > Call briefs**. Nyx offers only for Teams (the desktop app) and Zoho Meeting (the app or a browser tab with Zoho Meeting in its title), once per meeting, and not while the pet is hidden or in do-not-disturb. Use **Take notes on this call** in the command palette to start one by hand.
- **A call brief failed.** Open the call in **Call briefs** and click **Try again**. If the engine was restarted while the brief was running, the audio may be gone, and the call can only be deleted.
- **I want the old chat back.** Turn off **Try the new chat** in **Settings > Advanced**.
- **I want to reset my settings.** **Settings > Advanced > Reset settings...** puts appearance, language, startup, sounds, the chat choice, personality, voice and shortcuts back to their defaults. It does not change your memories, chats, reminders or the AI engine profile.
