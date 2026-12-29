<p align="center">
  <img src="assets/nyx-banner.png" alt="Nyx" width="640">
</p>

# Nyx

Nyx is a local-first desktop pet for Windows. It lives on your desktop, chats, remembers things, reminds you, listens when you ask it to, and can take notes on your Teams and Zoho Meeting calls. The chat, the memory, the voice and the search run on your own PC with one small language model, MiniCPM5-1B. There is no account and no cloud inference, unless you add an Anthropic API key so that Claude can answer your chat first.

<p align="center">
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg" alt="License"></a>
  <a href="https://huggingface.co/openbmb/MiniCPM5-1B-GGUF"><img src="https://img.shields.io/badge/Model-MiniCPM5--1B-green" alt="MiniCPM5-1B"></a>
  <img src="https://img.shields.io/badge/Platform-Windows%20x64-lightgrey" alt="Platform">
</p>

New to Nyx? Read the [User guide](docs/USER-GUIDE.md). What changed in 2.0 is in the [changelog](CHANGELOG.md).

---

## Features

- **Local by default.** After the one-time model download, chat, memory, dictation, spoken replies and call briefs need no network. See [Privacy and network use](#privacy-and-network-use) for every outbound call.
- **A redesigned chat** with three window sizes, saved and pinned conversations, incognito, documents, screen snips and voice.
- **A new Settings window**, a **command palette** and a **radial quick-action menu**.
- **Pets and moods.** Pick a pet, install more from the Petdex gallery, and watch it react while it listens, thinks, speaks, reads, remembers and reminds you.
- **Meeting reminders.** Paste the private iCal link of your Zoho Calendar and a countdown ring fills around the pet in the last 5 minutes, and a minute before the start the pet comes over with a **Join** button for Zoho Meeting, Teams, Zoom, Google Meet and Webex links.
- **Breaks, water and focus.** After a long stretch of work the pet comes over and suggests a break or some water, but not while you type, in a Teams or Zoho Meeting call or while an app uses the microphone. A focus timer fills a ring around the pet. Nothing about your day is stored or sent. See the [user guide](docs/USER-GUIDE.md#breaks-water-and-focus).
- **Call briefs.** Nyx offers to take notes on a Teams or Zoho Meeting call and, after you stop, builds a brief of commitments, metrics and a follow-up email draft on this PC.
- **Coding-agent awareness.** The pet still reacts to Claude Code, Codex and the other agents the original desk pet supports, and still narrates what an agent just did.
- **Personalities.** Companion, Professional, Architect, Creative, Minimalist or your own description change how Nyx talks. The bundled neko persona adapter still works (say "switch to neko" in the chat).

### The chat

The chat is the default in 2.0. A single click on the pet opens it; `Ctrl+Shift+M` opens and closes it from anywhere.

- Three sizes, switched in the header: **Compact**, **Conversation** and **Workspace** (Workspace adds a side panel with your tasks and your sources). The window is resizable and remembers each size.
- A **Chats** sidebar with search, pinning and an **Incognito** switch (nothing is saved while it is on). In Conversation and Workspace sizes, **Find** (or `Ctrl+F`) searches inside the open conversation.
- Replies are rendered as Markdown, with tables and highlighted code, and every message has **Copy**, **Read aloud** and, on the last reply, **Regenerate**.
- **Attach a file** (PDF, Word, Excel, text, Markdown or CSV, up to 10 MB) and ask about it as often as you like, or for a summary, or take a **screen snip** (the snip button, the crop icon next to Attach: drag a region and Nyx reads the text in it, or copy a region with `Win+Shift+S`). Dropped pictures are read as text only (Windows text recognition). With Claude connected, the picture of a snip you take with the snip button goes to Claude too, with no extra button, and Nyx keeps it encrypted on this PC with its chat for 3 days; Incognito or Claude off keeps it local.
- **Voice**: the microphone button, a double-click on the pet or `Ctrl+Shift+Space` starts a hands-free conversation (a 1.0 second pause ends your turn, Nyx listens again after the reply and stops after about 30 seconds of silence), with a microphone picker, a microphone test and a speaker test.
- If the classic chat is what you want, **Settings > Advanced** has the chat switch (labelled "Try the new chat"); turn it off to go back.

### Settings

The tray menu's **Settings...** opens the new Settings window with these sections: Appearance, General, Personality, Voice, Memory, AI Engine, Privacy, Call briefs, Shortcuts, Reminders, Advanced and About. The previous window, which still holds the developer options (coding agents, Telegram approval, Remote SSH, animation overrides and others), opens from **Advanced > Open classic settings**.

The **AI Engine** section picks a runtime profile for the same model: **Lightweight**, **Balanced** (the default) or **Performance**. A profile changes threads, context size, device and animation rate. It never changes the model.

### Command palette

Press `Ctrl+Shift+Alt+Space` from any app. Type to search actions (start a voice conversation, explain a screen selection, analyse a document, review memories, remember something, create a reminder, open settings, browse pets, take notes on a call, open call briefs), or type a question and press Enter to ask Nyx. Recent actions come first. Esc closes it.

### Radial menu

Press and hold the pet for half a second, or right-click it. Six actions sit on a ring: Voice, Screen, Reminders, Settings, Memory, Document. The **More** list holds what the old pet menu had (mini mode, sleep, hide, send to another display, start on login, call briefs, dashboard, quit). Arrow keys move around the ring, `L` switches to a list view, Esc closes it.

### Pets and the Petdex gallery

The default pet is Cyber Cat. Four more starter pets are bundled (Red Panda, Codex Frog, Prompt Penguin, Byte Bunny), Calico, Cloudling and Hamster remain, and Pip, drawn for Nyx, moves as one jointed figure, as do Calico Fluid, Cloudling Fluid, Cybercat Fluid, Dream Girl Fluid and Sporty Split Fluid. Fifteen **presences** (Vigil, Quorum, Choir, Null, Shroud, Ichor, Thorn, Maw, Helio, Tempest, Tide, Refrain, Medusa, Rime and Relief) are no creatures at all: they are made of light or matter and drawn live. Choose one in **Settings > Appearance > Pet**. **Browse pets** there, or in the command palette, opens a gallery of community pets from [petdex.dev](https://petdex.dev); Nyx contacts that site only after you click **Load gallery**, and an installed pet is applied at once. Dragging a file onto the pet opens an action card (summarise, key points, ask about it, identify risks, rewrite, translate, depending on the file type).

### Moods

Nyx has eleven moods: idle, listening, thinking, speaking, reading, remembering, success, confused, error, sleeping and reminder. The pet shows the mood with a small overlay (a waveform while you speak, a glow while it thinks, a bob while it talks, particles when it remembers). Overlays are drawn in code, so every pet, including ones you import, gets them. Coding-agent errors, notifications and attention states take priority over a mood.

### Call briefs

When a Microsoft Teams or Zoho Meeting window is in front, the pet offers once to take notes. Nothing is recorded until you click **Start recording** on the card, and a recording indicator with a **Stop** button stays on screen the whole time. Nyx records two tracks: your microphone ("You") and the audio your PC plays ("Them"). After you stop, Nyx transcribes both with Whisper (base model, English only) and builds a brief on this PC.

A brief holds a short summary, the commitments (who, when, and the exact words with a time stamp), call metrics (talk ratio, questions asked, longest monologue, silences over five seconds), a follow-up email draft and the transcript. Possible objections and signals are hidden unless you turn them on in **Settings > Call briefs**; they are less reliable. Each call has a consent mode: **Local only**, **Announced** or **Redacted**. The call audio is deleted once it has been transcribed. Transcripts and briefs are encrypted on this PC and deleted after the retention period you set (30 days by default).

Call briefs were validated on synthetic call audio and sample transcripts only. They have not been tried on a real Teams or Zoho Meeting call, so test one before you rely on it. See the [user guide](docs/USER-GUIDE.md#call-briefs) for the details and limits.

## Install

1. Open [Releases](https://github.com/dwaipayan-g-6158/Nyx/releases) and download the newest `Nyx-Setup-<version>-x64.exe` (and `SHA256SUMS.txt` if you want to check the file).
2. Run the installer.
3. Start Nyx. The first launch walks you through setup: a welcome, your name and a personality, a runtime profile, the model download, a voice check and a short tutorial.

Upgrading from an earlier Nyx keeps your settings and memory. The memory is copied into a new store (`nyx-store.dat`) the first time it is opened; the old `nyx-memory.dat` is only read, never changed. Upgraders do not see the new setup wizard, and automatic update checking is switched off for them.

To remove Nyx, uninstall it from Windows Settings > Apps. Your profile is in `%APPDATA%\nyx`.

## System requirements

| Item | What Nyx needs |
| --- | --- |
| Operating system | Windows x64. Developed and tested on Windows 11. |
| Memory | The whole app (pet, engine, voice) used about 1.8 GB of working set while idle on the developer's PC (measured in `docs/superpowers/specs/perf-budget.json`), of which the model is about 1 GB. Nyx recommends the Lightweight profile on a PC with less than 8 GB of memory or four or fewer logical processors. |
| Disk | Setup checks for about 5 GB free. The model download is about 1.1 GB; local voices are a one-time download of about 121 MB. Recording a call needs at least 500 MB free. |
| Processor | CPU only is enough. The Performance profile can use an integrated GPU through Vulkan; it is experimental. |
| Network | Needed once to download the model unless you choose a model file you already have. See [Privacy and network use](#privacy-and-network-use). |

macOS builds are produced by CI only and are not tested for this release. Only Windows x64 is supported.

## Shortcuts

Global shortcuts work from any app. Each can be changed or cleared in **Settings > Shortcuts**.

| Action | Default |
| --- | --- |
| Open or close the chat | `Ctrl+Shift+M` |
| Show or hide thinking in the chat | Not set |
| Start or stop voice input | `Ctrl+Shift+Space` |
| Open the command palette | `Ctrl+Shift+Alt+Space` |
| Show or hide the pet | `Ctrl+Shift+Alt+C` |
| Allow a permission request (only while one is open) | `Ctrl+Shift+Y` |
| Deny a permission request (only while one is open) | `Ctrl+Shift+N` |

In the chat, `Enter` sends and `Shift+Enter` adds a line. `Esc` ends voice input first, then stops a reply that is being written, then stops speech, and closes the window when none of those is happening.

## Privacy and network use

Chats, notes and memories are stored in an encrypted file on this PC (Windows data protection); the picture of a screen snip is kept in its own encrypted file beside its chat for 3 days. Nyx runs its model on this PC, unless you add an Anthropic API key (last row). The only things that leave it are the requests below, and each happens only in the situation named.

| Host | When |
| --- | --- |
| huggingface.co | You download the chat model (the default source), or Nyx fetches the Whisper speech model the first time dictation or a call brief needs it. |
| modelscope.cn | You download the chat model from ModelScope, the alternative source. |
| www.cloudflare.com and ipapi.co | During the model download, to learn your country and pick the nearer source. |
| github.com | You choose **Install local voices** (the Kokoro voice files, about 121 MB), or Nyx checks for an update (below). |
| api.github.com | Nyx checks for an update. This happens only when **Check for updates automatically** (Settings > Privacy) is on, which it is not by default, or when you choose Check for Updates. |
| petdex.dev and assets.petdex.dev | You click **Load gallery** in the pet gallery, or install a pet from it. |
| api.telegram.org | Only if you turned on Telegram permission approval in the classic settings. |
| calendar.zoho.com, .in, .eu or your Zoho region | Only if you added a calendar link: Nyx downloads that calendar at start and every 15 minutes while it runs. |
| api.anthropic.com | Only if you added an Anthropic API key: Nyx checks the key when you choose **Connect**, and again when you open **Settings > AI Engine** only while Claude is switched on; while Claude is switched on it also sends your chat messages, the text you ask it to work on and the picture of a screen snip. What is sent is listed in [Use Claude as the first engine](docs/USER-GUIDE.md#use-claude-as-the-first-engine). |

Everything else Nyx does talks to `127.0.0.1` on this PC. Recording starts only when you click Start, never in the background, and there is no wake word. Call audio is deleted after transcription.

## Known limits

- The new windows are English only. Settings offers Korean and Japanese, but screens that are not translated yet stay in English, and the new chat's prompts and notices are English.
- The Chats sidebar search matches titles and previews only; to search the messages of one conversation, use Find inside it.
- Call briefs are English only, were validated on synthetic audio only, and assume one other side: everyone else on the call is "Them".
- Unless you add an Anthropic API key so that Claude answers chat first, Nyx uses one small model (call briefs always use it). Its answers are plainer than a large model's, and it can be wrong; call briefs quote the transcript so you can check them.
- The original Nyx pet is not in this release (its art is not finished), so Cyber Cat is still the default.

## Build from source

Developer setup uses one script, `scripts/nyx-dev.ps1`, from the repository root in Windows PowerShell 5.1 (`nyx-dev` below stands for `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/nyx-dev.ps1`).

| Command | What it does |
| --- | --- |
| `nyx-dev setup` | `npm ci` and `uv sync`, takes the runtime binaries (llama-server, whisper-server, MiniLM) from a Nyx installer under `.nyx-dev/artifacts/`, copies the models, seeds an isolated profile. |
| `nyx-dev start` | Runs Nyx from source with the profile in `.nyx-dev/profile`, never `%APPDATA%\nyx`, and checks afterwards that your real profile and your Claude or Codex hooks were not touched. |
| `nyx-dev test` | `npm test` in `clawd-on-desk` and `uv run pytest -q` in `minicpm-sidecar`. |
| `nyx-dev smoke` | Builds the UI bundle, then runs the Electron smokes: voice loop (new and classic chat), vault migrate/restart/clear, upgrade fixture, every UI surface. |
| `nyx-dev install -Run <id>` | Installs a green CI build over your profile after backing it up. |

The first run needs a Nyx installer to take the binaries from: `gh release download nyx-preview-<version> -p 'Nyx-Setup-*-x64.exe' -D .nyx-dev/artifacts/release`. This PC has no compiler, so `whisper-server` and `llama-server` always come from an installer or CI, never from a local build. The Electron host is in `clawd-on-desk/`, the React windows are in `clawd-on-desk/nyx-ui/` (`npm run build:ui`, tests with `npm run test:ui`) and the Python gateway is in `minicpm-sidecar/`. The release checklists with exact commands are in [`docs/superpowers/plans/gates.md`](docs/superpowers/plans/gates.md). `docs/development.md` describes the older macOS packaging flow and is out of date.

## Acknowledgments

- The desk pet is based on [rullerzhou-afk/clawd-on-desk](https://github.com/rullerzhou-afk/clawd-on-desk). Full attribution is in [`NOTICE.md`](./NOTICE.md).
- Model weights come from the OpenBMB MiniCPM model family and are downloaded separately.
- The bundled neko persona uses the **neko30k** dataset ([liumindmind/NekoQA-30K](https://huggingface.co/datasets/liumindmind/NekoQA-30K)) for fine-tuning data.
- The starter pets are community pets from Petdex; their authors are credited in [`NOTICE.md`](./NOTICE.md).

## License

This repository is distributed under [GNU AGPL-3.0-only](./LICENSE).

MiniCPM model weights are downloaded separately and governed by the [OpenBMB MiniCPM Model License](https://github.com/OpenBMB/MiniCPM/blob/main/MiniCPM%20Model%20License.md). Artwork, third-party code, and datasets keep their own notices; see [`NOTICE.md`](./NOTICE.md) and [`clawd-on-desk/NOTICE.md`](clawd-on-desk/NOTICE.md).
