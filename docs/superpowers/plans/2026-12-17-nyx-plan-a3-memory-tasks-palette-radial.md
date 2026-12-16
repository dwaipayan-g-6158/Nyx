# Nyx Plan A3: Memory, Tasks, Command Palette and Radial Menu

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memory manager with confirmed suggestions, incognito and retention; the encrypted tasks backend with due-time notifications; a keyboard command palette; a radial quick-action menu with a list alternative.

**Architecture:** Main-side domain modules `src/nyx-ui-memory.js`, `nyx-ui-tasks.js`, `nyx-ui-palette.js`, `nyx-ui-radial.js` register on the P0 registry and work over the P0 store. React surfaces live in `nyx-ui/src/surfaces/{memory,palette,radial}` and use only `nyx.invoke`. The old reminders tick is reused, not duplicated.

**Tech Stack:** Electron ^41 host (node:test, injected fakes), React + shadcn (Command/cmdk) + Vitest. No gateway change.

**Spec:** docs/superpowers/specs/2026-12-17-nyx-1-0-program-design.md sections 5 (A4, A6, A7), 13 (D1, D5, D9), 15; master plan contracts C2, C4, C6, C8, C11 to C15. Starts after G0; branch `feat/a3-memory` from `main`. Only the integrator and QA run the app: steps marked (integrator/QA) are theirs. "P0" modules come from Phase 0 (branch `feat/p0-foundation`).


## Global Constraints

- The only chat model is the resident MiniCPM5-1B. No second or larger model, no model catalog, no reasoner download.
- No cloud inference, accounts, wake word, passive listening, or automatic update checking.
- Windows x64 is the shipped platform. macOS is CI-only; do not spend UI work on it.
- Recording starts only on an explicit click and a visible indicator stays on while recording.
- The encrypted memory vault must never be lost or corrupted by an upgrade.
- No resident process or window that is not needed while the owner is idle: surface windows are created on demand and destroyed after idle.
- Run dev Nyx only through `nyx-dev start` (isolated profile). Treat `%APPDATA%\nyx` as read-only; the only writer is `nyx-dev install` after its backup.
- Every settings write goes through `src/settings-controller.js`.
- PowerShell files are ASCII only. Put PowerShell in .ps1 files when called from Git Bash.
- Design palette (verbatim): Midnight Black #0B0D14, Deep Navy #141824, Electric Violet #8B5CF6, Lavender #C4B5FD, Cyber Cyan #22D3EE, Emerald #34D399, Soft White #F8FAFC; font Segoe UI Variable; line icons only.
- English strings are complete at 1.0; zh/ko/ja fall back to English for new strings.
- Commit messages are plain imperative sentences with no type prefix. No Co-Authored-By: Claude trailer. Commit with `git -c user.name=dwaipayan-g-6158 -c user.email="$NYX_GH_ID+dwaipayan-g-6158@users.noreply.github.com" commit` where `NYX_GH_ID=$(gh api user --jq .id)`. Commit steps run only once the owner has approved execution; never force-push.
- Gateway stays dependency-light: no torch or transformers.

Added for A3:

- Notes stay at most 200 characters and 200 notes (`/api/recall` takes 12 notes of 200). Suggestions come from code rules on the owner's own turns, never the model, and nothing is saved without a click.
- `nyx-reminders.json` is never modified or deleted here, and no second interval is added for tasks.
- Palette and radial windows are transient; only the palette may become kept-alive, and only if the 300 ms gate fails.
- `nyxHistoryDays` is written through `settingsController.applyUpdate`. New strings are English.
- `store.update(mutator)` stores what the mutator returns (it gets a copy), so every mutator ends with `return doc`; domain `register` functions touch no store before `start()`, which runs after `app.whenReady()`.

## Review Focus

1. **A hostile or oversized memory file.** Import adds only valid, de-duplicated notes, stops at 200 and leaves tasks and conversations alone; export never holds conversations. Test `memory import keeps tasks and conversations and rejects hostile files` (Task 1).
2. **Reminders that fire twice, never, or in a flood.** Tests `a past-due task fires once and a restart does not refire it` and `idle ticks do not write the vault` (Task 5); `migration is idempotent and leaves the old file byte-identical`, including a corrupt file (Task 4).
3. **Suggestions that capture the wrong text.** Test `suggestions ignore assistant turns, secrets and dismissed text`, plus incognito (Task 3).
4. **Retention and incognito boundaries.** Test `pruneDoc keeps exactly 30 days and pinned`, garbage days, dropped incognito writes, a startup prune that writes only on change (Task 2).
5. **Transient windows.** Tests `blur before focus is ignored and a held blur keeps the palette open` (Task 8: a native file dialog would otherwise destroy the window awaiting its result), `radialBounds clamps at screen edges and on negative displays` (Task 11), and the 300 ms cold-open gate (Task 8).

## Plan notes

Verified in the repo (P0 as on `feat/p0-foundation`, host files still uncommitted; re-check at merge):

- `reminders(file, notify)` (`src/nyx-tools.js`) returns `{ tick, update }`; items `{ text, when, id }` in `<userData>/nyx-reminders.json`, 40 items, 180 characters, `when` in the future. `minicpm-chat.js:1838-1842` builds it with a "Nyx reminder" `Notification` and a 10 s `setInterval`. That file is A1's, so `reminders()` keeps its signature and delegates to the store after `bindTasks`; the existing interval is the store's tick.
- P0's `validateDoc` keeps notes as `{id,text,category,tags,pinned,createdAt}` and tasks as `{id,text,due,done,source,createdAt}` (no `updatedAt`); `meta` is free-form; `LIMIT` is 200 per collection; a failed load is not cached and `update` then refuses to write.
- Old notes: strings, 200 characters, 12 at most (`/api/recall` returns indices only, 0.22 floor, so it cannot de-duplicate). Old vault tests live in `test/nyx-companion.test.js` (P0 T3's `test/nyx-vault*.test.js` matches nothing).
- `POST /api/classify` is a 501 stub (`server.py:629-634`, `README.md:127`) and `llama_client.py` has no classify, so suggestions are ranked by rule weight in code; no gateway task.
- "Explain screen selection" reuses `tools.readSnip()`: clipboard image only (Win+Shift+S first), Windows OCR, 50,000-character cap, no screen polling.
- Start on login is tray-only (`menu.js:176`). Auto-approve-all stays out of the radial list (Q3). `buildDisplaySubmenu` is internal to `menu.js` and shown only with several displays outside mini mode. P0's `pet` anchor sits beside the pet, so the radial controller re-centres with `setBounds`.
- `prefs.js:240-243` derives shortcut defaults from `getDefaultShortcuts()`, so three test files hard-code the map; `resetAllShortcuts` needs a `shortcutHandlers` entry per persistent action (`main.js:338`).

Decisions:

- **Retention:** pref `nyxHistoryDays` (default 30, 1 to 365) is the source; `doc.settings.historyDays` mirrors it. P0 prunes messages; Task 2 adds whole-conversation and startup pruning.
- **Tasks:** once the store opens it is the only source and the legacy file stays a frozen backup. "Fired" is `doc.meta.notified[taskId] = due`. Pending suggestions live in `doc.meta.suggestions` and `doc.meta.dismissed`.
- **Start-up order:** `main.js` calls `registerNyxUiDomains` at module top level (about line 620), before `app.whenReady()` (line 3730). `safeStorage` is not assured then (unverified) and a failed v2 migration is cached with `meta.migrationError`, so `register` reads no store; services expose `start()`, called inside `whenReady` (Request 2).
- **Import/export:** `store.importJson` replaces the whole document and `main.js` hands domains a `{read,update}` wrapper, so the memory domain exports `store.read().notes` and merges imports through `store.update`.
- **Analyse document** uses `summarize` (C14); plan B's drop card offers the rest.
- **Shortcut `CommandOrControl+Shift+Alt+Space`:** Ctrl+Alt+Space is AltGr on many layouts and reportedly Claude Desktop's quick entry; Alt+Space, Ctrl+Space, Win+Space and Ctrl+Shift+P belong to the system menu, IME and VS Code. It sits beside `togglePet` and push-to-talk and is rebindable.
- **Coverage:** scope (1) Tasks 1, 2, 6; (2) 3, 6; (3) 4, 5; (4) 2; (5) 7 to 10; (6) 11, 12.

---

## Tasks

### Task 1: Memory domain over the notes collection

**Files:** Create `clawd-on-desk/src/nyx-ui-memory.js`, `clawd-on-desk/test/nyx-ui-memory.test.js`.
**Interfaces:** Consumes (P0) `store.read()` and `store.update(mutator)` (verified: it calls `mutator(copy)` and stores the doc the mutator returns, so every mutator ends with `return doc`), `createStore`, `emptyDoc()`. Produces `CATEGORIES=["personal","preferences","projects","general"]`; `createMemoryService({store,settingsController?,now?,newId?,emit?})` with `list():Note[]` (pinned first, then newest), `add({text,category?,tags?}):Note`, `update({id,text?,category?,tags?,pinned?}):Note`, `remove({id}):void`, `recallCandidates():string[]` (pinned first, at most 12), `exportNotes():string`, `importNotes(text):{added,skipped}`, `getState():{incognito,recall,historyDays,noteCount}`; `register(registry,deps):MemoryService` (handlers only; domain `memory`, event `memory:changed` via `deps.host.broadcast`; the service gains `start()` in Task 2). Valid note: text 1 to 200 characters, known category (default `general`), at most 5 unique lower-case tags of 1 to 24 characters, else `Error("Invalid note")`.

- [ ] **Step 1: Write the failing tests** (temp dir, P0 store, fake `safeStorage`, `NOW=1_800_000_000_000`, `node:assert/strict` functions destructured):
```js
deepStrictEqual(svc.add({text:" Prefers concise answers "}),{id:"n1",text:"Prefers concise answers",category:"general",tags:[],pinned:false,createdAt:NOW});
for(const bad of [{text:""},{text:"x".repeat(201)},{text:"a",category:"work"}]) throws(()=>svc.add(bad),/Invalid note/);
// 15 notes, n1 pinned: list()[0].id==="n1"; recallCandidates().length===12
// test "memory import keeps tasks and conversations and rejects hostile files" (store holds one task and one conversation)
deepStrictEqual(svc.importNotes(JSON.stringify({version:3,notes:[{text:"A",category:"projects"},{text:"a"},{text:"b".repeat(201)},{text:"C",category:"bogus"}]})),{added:1,skipped:3});
// then 300 distinct notes give {added:199,skipped:101}; tasks and conversations equal their earlier values
throws(()=>svc.importNotes('{"version":2,"notes":[]}'),/version/); throws(()=>svc.importNotes("{"),/Invalid memory file/);
throws(()=>svc.importNotes("x".repeat(200001)),/too large/);
deepStrictEqual(Object.keys(JSON.parse(svc.exportNotes())),["version","notes"]);
```
- [ ] **Step 2:** From `clawd-on-desk` run `node --test test/nyx-ui-memory.test.js`; expect FAIL (module not found).
- [ ] **Step 3: Implement** one `cleanNote()` shared by `add`, `update`, `importNotes`; export is `{version:3,notes}` from `store.read().notes`; import is one `store.update` merging by lower-cased text. **Step 4:** re-run; expect PASS.
- [ ] **Step 5: Commit** "Add the memory domain over the store notes with guarded import and export".

### Task 2: Incognito and retention

**Files:** Modify `src/nyx-store-ops.js`, `src/nyx-store.js` (its `prune()`; P0 files, A3-owned afterwards), `src/nyx-ui-memory.js`; tests `test/nyx-store-ops.test.js`, `test/nyx-store.test.js`, `test/nyx-ui-memory.test.js`.
**Interfaces:** Consumes Task 1. Produces `pruneDoc(doc,now):Doc` and `needsPrune(doc,now):boolean` (unpinned conversations with `updatedAt` strictly older than `now-historyDays*86400000` go, and `needsPrune` also reports messages older than that; a new empty conversation stays); `applyOps` drops `add`/`set` on `conversations` while `settings.incognito`; `setIncognito({on})`; `setHistoryDays({days})` (integer 1 to 365 else `Error("days must be an integer from 1 to 365")`; calls `settingsController.applyUpdate("nyxHistoryDays",days)`, throwing its message unless `status==="ok"`); `startRetention({store,settingsController,now?}):()=>void` (pref via `get`, default 30; writes only when `historyDays` differs or `needsPrune`; `subscribeKey("nyxHistoryDays",(_c,snapshot)=>…)` re-syncs; run by `memory.start()`, which `register` adds to the service and never calls).

- [ ] **Step 1: Write the failing tests:**
```js
// test "pruneDoc keeps exactly 30 days and pinned": conversations "old" 31d, "edge" 30d, "new" 29d, "pin" 400d (pinned), "fresh" (now, messages:[])
deepStrictEqual(pruneDoc(doc,NOW).conversations.map(c=>c.id),["edge","new","pin","fresh"]);
deepStrictEqual(applyOps(incognitoDoc,[{op:"add",collection:"conversations",value:conv}],deps).conversations,[]);
for(const bad of [0,366,1.5,"30",NaN]) throws(()=>svc.setHistoryDays({days:bad}),/days/); // applyUpdate not called
// setHistoryDays({days:90}) calls applyUpdate("nyxHistoryDays",90) once
// store with a 40-day-old conversation, controller.get()===30: startRetention empties conversations with 1 store.update; a second call adds 0 writes
```
- [ ] **Step 2:** Run the three files with `node --test`; expect FAIL. **Step 3: Implement** as listed (`pruneDoc` runs inside `update` after P0's message pruning). **Step 4:** re-run plus `npm test`; expect PASS.
- [ ] **Step 5: Commit** "Prune old conversations and drop incognito writes".

### Task 3: Rule-based suggestions that need confirmation

**Files:** Create `src/nyx-suggest.js`, `test/nyx-suggest.test.js`; Modify `src/nyx-ui-memory.js` and its test.
**Interfaces:** Consumes Task 1. Produces `extractSuggestions(turns:{role:"user"|"assistant",content:string}[],opts?:{existing?:string[],dismissed?:string[]}):{text,category,rule,score}[]` (user turns only, last 6, 2,000 characters each; scores remember 0.9, name 0.8, preference 0.7, project 0.6, work 0.5; at most 3; secrets dropped: `password|passcode|secret|token|api key|otp|pin`, 13 to 19 digit runs, `sk-`/`ghp_`/`xox`). Service `observe({turns}):Suggestion[]`, `suggestions()`, `acceptSuggestion({id,text?}):Note`, `dismissSuggestion({id})`; `Suggestion={id,text,category,rule,score}` in `doc.meta.suggestions` (20) and `doc.meta.dismissed` (100 keys). A1 calls `nyx.invoke("memory","observe",{turns})` after each finished reply.

- [ ] **Step 1: Write the failing tests:**
```js
extractSuggestions([u("My name is Sam Rivera. I prefer concise answers."),u("Please remember that the Nyx demo is on Friday"),u("I'm working on the Nyx desktop assistant.")]).map(s=>[s.text,s.category])
// ===[["The Nyx demo is on Friday","general"],["Name: Sam Rivera","personal"],["Prefers concise answers","preferences"]]
// test "suggestions ignore assistant turns, secrets and dismissed text": all return []
extractSuggestions([{role:"assistant",content:"Remember that you prefer tea."}]);
extractSuggestions([u("remember that my password is hunter2"),u("remember that card 4111111111111111"),u("remember my api key sk-abcdefghij123456")]);
extractSuggestions([u("I prefer tea.")],{dismissed:["prefers tea"]}); // and {existing:["Prefers tea"]}
```
Service: `observe` while incognito returns `[]` with zero `store.update` calls; accepting `s1` adds the note and clears it; a dismissed text is not re-suggested by a new service on the same store; the 21st pending suggestion evicts the oldest.
- [ ] **Step 2:** `node --test test/nyx-suggest.test.js test/nyx-ui-memory.test.js`; expect FAIL. **Step 3: Implement** one regex per rule and a normalised key (lower-case letters and digits) for de-duplication. **Step 4:** expect PASS.
- [ ] **Step 5: Commit** "Suggest memories from the owner's own turns and ask before saving".

### Task 4: Migrate the plaintext reminders into tasks

**Files:** Modify `src/nyx-tools.js`; create `test/nyx-tools-tasks.test.js`.
**Interfaces:** Consumes the P0 store. Produces `migrateReminders({file,store,now?}):{migrated:number,skipped:null|"done"|"missing"|"corrupt"|"store"}`. `meta.remindersMigrated===true` gives `"done"` without reading the file; missing or unparsable files write nothing; items become `{id(kept),text,due:when,done:false,source:"manual",createdAt:now()}`, skipping text over 180 characters, non-finite `when`, duplicate ids and anything past 40; tasks and the flag go in one `store.update`. The file is only read.

- [ ] **Step 1: Write the failing tests** (file: `a` valid, `b` 181 characters, `c` with `when:"soon"`):
```js
// test "migration is idempotent and leaves the old file byte-identical"
deepStrictEqual(migrateReminders({file,store,now:()=>NOW}),{migrated:1,skipped:null});
deepStrictEqual(store.read().tasks,[{id:"a",text:"call Ana",due:NOW+60000,done:false,source:"manual",createdAt:NOW}]);
deepStrictEqual(migrateReminders({file,store,now:()=>NOW}),{migrated:0,skipped:"done"});
ok(fs.readFileSync(file).equals(bytesBefore)); // no sibling files appear
// missing file: skipped "missing"; file "{": skipped "corrupt"; neither throws, meta.remindersMigrated stays undefined
```
- [ ] **Step 2:** `node --test test/nyx-tools-tasks.test.js`; expect FAIL. **Step 3: Implement** in `nyx-tools.js`. **Step 4:** expect PASS, and the reminders test in `test/nyx-companion.test.js` still passes.
- [ ] **Step 5: Commit** "Migrate plaintext reminders into the encrypted tasks collection without touching the old file".

### Task 5: Tasks domain, due-time scheduler and legacy adapter

**Files:** Create `src/nyx-ui-tasks.js`, `test/nyx-ui-tasks.test.js`; Modify `src/nyx-tools.js`, `test/nyx-tools-tasks.test.js`.
**Interfaces:** Consumes Task 4, P0 `host.broadcast`. Produces `createTasksService({store,now?,newId?,emit?})`: `list():Task[]` (open by due, undated last, done last), `add({text,due?}):Task` (text 1 to 180 else `Error("text must be 1 to 180 characters")`; `due` null or future else `Error("due must be in the future")`), `toggle(id)`, `remove(id)`; each change calls `emit("changed",list)` (broadcast `tasks:changed`). `createTaskScheduler({store,notify,now?}):{tick(at?):number}` fires open tasks with `due<=at` and `meta.notified[id]!==due`, records `meta.notified[id]=due` in one `update`, prunes entries of missing tasks, notifies `"<n> tasks are due"` when over three, and never calls `update` when nothing fires. In `nyx-tools.js`: `bindTasks({service,scheduler}|null)` and `tickBound(at?)`; while bound, `reminders(file,notify)`'s `tick` calls the scheduler instead of reading the file, `update({cancel})` removes the task, `update({text,when})` keeps the legacy checks then calls `service.add`, and results are `{id,text,when}`. `register(registry,deps)` registers domain `tasks` (handlers only), uses `deps.notify` or, by default, an Electron `Notification` titled "Nyx reminder" (as `minicpm-chat.js:1839-1842` does), and returns the service; `service.start()` migrates and binds only if `store.read().meta.storeError` is unset and the migration did not report `"store"`, and a bound tick uses the scheduler's `notify`, not the legacy one.

- [ ] **Step 1: Write the failing tests:**
```js
// test "a past-due task fires once and a restart does not refire it": one task due NOW-1000
strictEqual(createTaskScheduler({store,notify,now:()=>NOW}).tick(),1);
strictEqual(createTaskScheduler({store,notify,now:()=>NOW+60000}).tick(),0); // calls===["Call Ana"]
// done, undated and future tasks: tick()===0. Five due: calls===["5 tasks are due"]. 100 ticks with a future task: 0 store.update calls
// bound adapter: reminders(file,notify).update({text:"keep",when:NOW+60000}) stores a task; tick(NOW+60000) notifies ["keep"]; file never created
// service: 181 characters throws /text/; due NOW-1 throws /future/; remove prunes meta.notified; register makes zero store calls; start() with an unreadable store (`meta.storeError`) leaves tasks unbound and a legacy tick still works
```
- [ ] **Step 2:** `node --test test/nyx-ui-tasks.test.js test/nyx-tools-tasks.test.js`; expect FAIL. **Step 3: Implement** as listed; the 10 s interval at `minicpm-chat.js:1842` stays the only tick. **Step 4:** expect PASS plus `npm test`.
- [ ] **Step 5: Commit** "Add the tasks domain, a due-time scheduler on the existing tick and a legacy reminder adapter".

### Task 6: MemoryManager component (contract C12)

**Files:** Create `nyx-ui/src/surfaces/memory/{MemoryManager.tsx,model.ts,MemoryManager.test.tsx,model.test.ts}`, `nyx-ui/src/lib/bridge/memory.ts` and `tasks.ts` (typed wrappers; `tasks.ts` is for A1); shadcn `input badge switch select alert-dialog dropdown-menu` via `npx shadcn@latest add` in `nyx-ui`.
**Interfaces:** Consumes Tasks 1 to 3, P0 `NyxBridge`. Produces default export `MemoryManager({bridge}:{bridge:NyxBridge})`; `groupNotes(notes,q:{query:string,tag?:string}):{category:Category,notes:Note[]}[]` (order personal, preferences, projects, general; pinned first; empty groups dropped; query matches text or tags); `createMemoryApi(bridge)`; `createTasksApi(bridge)` (C11).

- [ ] **Step 1: Write the failing tests** (mock `bridge.invoke`/`bridge.on`; notes "Name: Giri" personal, "Prefers concise responses" preferences, tag "style", pinned):
```tsx
await screen.findByRole("heading",{name:"PERSONAL"}); // PREFERENCES too, no GENERAL; text "Stored locally on this computer"
await user.type(screen.getByLabelText("Search memories"),"concise"); // "Name: Giri" disappears
await user.click(screen.getByRole("button",{name:"Unpin Prefers concise responses"})); // invoke("memory","update",{id:"2",pinned:false})
// Delete Name: Giri -> dialog -> Delete => ("memory","remove",{id:"1"}); Cancel => no call
// Edit with 201 characters -> role="alert" "Notes are limited to 200 characters", no update
// suggestion "Prefers tea": Remember -> acceptSuggestion({id:"s1"}); Dismiss -> dismissSuggestion({id:"s1"})
// switch "Incognito" -> setIncognito({on:true}); select "90 days" -> setHistoryDays({days:90})
// Export -> exportNotes; file input "Import memory file" -> importNotes(text), status "Added 1, skipped 3"
// memory.list rejecting "Secure storage unavailable" -> role="alert" with that text; a memory:changed callback triggers a second list
```
- [ ] **Step 2:** From `clawd-on-desk` run `npm --prefix nyx-ui test -- src/surfaces/memory`; expect FAIL. **Step 3: Implement** with shadcn `Card`, `Input`, `Switch`, `Select`, `AlertDialog`, line icons only, sections as in the roadmap; after `npx shadcn@latest add`, `git diff --stat nyx-ui/package.json` must be empty, else stop and file a Request. **Step 4:** expect PASS.
- [ ] **Step 5: Commit** "Add the memory manager component and typed memory and tasks bridge wrappers".

### Task 7: togglePalette shortcut

**Files:** Modify `src/shortcut-actions.js`; tests `test/shortcut-actions.test.js`, `test/prefs.test.js`, `test/settings-actions.test.js` (edits forced by the new action; tell QA).
**Interfaces:** Produces `SHORTCUT_ACTIONS.togglePalette={persistent:true,defaultAccelerator:"CommandOrControl+Shift+Alt+Space",labelKey:"shortcutLabelTogglePalette"}`, appended last.

- [ ] **Step 1: Update and extend the tests.** Each literal default map in `shortcut-actions.test.js` (id list line 22; maps near 36, 207, 225, 255) and `prefs.test.js` (near 681, 697, 715, 733) gains `togglePalette:"CommandOrControl+Shift+Alt+Space"` last; the fake `shortcutHandlers` in `settings-actions.test.js` (near 1179) gains `togglePalette:()=>{}`. New test:
```js
const acc=getDefaultShortcuts().togglePalette;
strictEqual(parseAccelerator(acc).accelerator,acc); strictEqual(isDangerousAccelerator(acc),false);
strictEqual(Object.values(getDefaultShortcuts()).filter(v=>v===acc).length,1);
for(const known of ["CommandOrControl+Alt+Space","Alt+Space","CommandOrControl+Space","CommandOrControl+Shift+P"]) notStrictEqual(acc,known);
```
- [ ] **Step 2:** `node --test test/shortcut-actions.test.js test/prefs.test.js test/settings-actions.test.js`; expect FAIL. **Step 3: Implement** the entry. **Step 4:** expect PASS, then `npm test` (the `main.js` handler is Request 2).
- [ ] **Step 5: Commit** "Add the command palette shortcut action".

### Task 8: Palette window controller, blur guard and latency gate

**Files:** Create `src/nyx-ui-transient.js`, `src/nyx-ui-palette.js`, `test/nyx-ui-palette.test.js`, `scripts/nyx-palette-latency.cjs`; Modify `src/nyx-ui-surfaces.js` (own entry, C4).
**Interfaces:** Consumes P0 `host.open/close/isOpen/broadcast`. Produces `armBlurClose(id,win,close):{dispose()}` (ignores blur until the first `focus` and while `holdOpen(id,promise):Promise` is pending); surface `palette:{width:640,height:420,frame:false,transparent:true,alwaysOnTop:true,anchor:"center",idleCloseMs:60000,material:"none"}`; `PALETTE_KEEP_ALIVE=false`, `PALETTE_BUDGET_MS=300`; `createPaletteController({host,now?,keepAlive?,log?})` with `toggle():"opened"|"closed"`, `hide()`, `ready()`, `stats():{opens:{ms,cold}[],p50ColdMs:number|null,overBudget:boolean}`; domain `palette` (`toggle`, `hide`, `ready`, `stats`); `register` returns the controller. Kept-alive mode hides instead of closing; the next `toggle` calls `host.open` (verified: it shows and focuses an existing hidden window) and broadcasts `palette:shown`.

- [ ] **Step 1: Write the failing tests** (fake host and window):
```js
c.toggle(); t+=180; c.ready(); // stats().opens deep-equals [{ms:180,cold:true}]; log "[nyx-ui] palette ready in 180 ms (cold)"
// second toggle returns "closed", host.close once; setSkipTaskbar(true) on open
// keepAlive: close calls win.hide() not host.close; the next toggle calls host.open again and broadcast("palette","shown",{})
// test "blur before focus is ignored and a held blur keeps the palette open": win.emit("blur") before "focus" keeps it open; after "focus" closes it; blur during holdOpen("palette",pending) keeps it open
// cold opens 180,420,200 -> p50ColdMs 200, overBudget false; 320,350,400 -> true
```
- [ ] **Step 2:** `node --test test/nyx-ui-palette.test.js`; expect FAIL. **Step 3: Implement.** The script drives `playwright-core` (from `scripts/nyx-capture/node_modules`) against a `hello` page: `--runs` cycles of `nyx.invoke("palette","toggle")`, prints `palette.stats`, exits 1 when `overBudget`. **Step 4:** expect PASS.
- [ ] **Step 5 (integrator/QA):** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=hello'` then `node scripts/nyx-palette-latency.cjs --port 9333 --runs 10`. Exit 1: set `PALETTE_KEEP_ALIVE=true` and `idleCloseMs:1800000` (the host already destroys a hidden window after its `idleCloseMs`). Record numbers in `docs/superpowers/specs/spikes/2026-12-17-palette-latency.md`.
- [ ] **Step 6: Commit** "Add the palette window controller with a blur guard and a latency gate".

### Task 9: Palette native actions and text helpers

**Files:** Create `src/nyx-palette-text.js`, `test/nyx-palette-text.test.js`; Modify `src/nyx-ui-palette.js`, `src/nyx-tools.js` (export `documentFilters`, reused by `readDocument`), `test/nyx-ui-palette.test.js`.
**Interfaces:** Consumes Tasks 5, 8, `host.getSurfaceForSender`. Produces `parseDue(text,now):{text,due:number|null}` ("in N minutes|hours|days", "today|tomorrow at H[:MM][am|pm]", leading "remind me to" removed; a time not after `now` leaves the text whole with `due:null`); `buildSnipPrompt(ocr):string` (OCR cut at 3,000 characters, then `[truncated]`). Palette methods (injectable `dialog`, `readSnip`, `isWin`, `getMenuCtx`, `getSurface`): `analyseDocument()` gives `null` or `{next:{domain:"chat",method:"startWithDocument",payload:{paths,action:"summarize"}}}`; `explainSnip()` gives `{next:{domain:"chat",method:"ask",payload:{source:"snip",text}}}` or `{message}`; `createReminder({text}):{task,scheduled}` (its own `createTasksService` over the same store); `openSettings()`; `openMemory()`. Dialog and OCR run under `holdOpen` for the calling surface.

- [ ] **Step 1: Write the failing tests** (`NOW=new Date(2026,11,17,10,0).getTime()`):
```js
parseDue("remind me to call Ana in 10 minutes",NOW) // {text:"call Ana",due:NOW+600000}
parseDue("send deck tomorrow at 9am",NOW)           // due new Date(2026,11,18,9,0).getTime()
parseDue("stand up today at 9am",NOW)               // {text:"stand up today at 9am",due:null}
buildSnipPrompt("x".repeat(50000)).length<=3200     // ends with "[truncated]"
// cancelled dialog -> null; OCR throwing -> message matching /Win\+Shift\+S/; "" -> "No readable text found in the copied snip."
// createReminder({text:"call Ana in 10 minutes"}) -> task due NOW+600000, scheduled true; openMemory with getSurface("settings")===null calls getMenuCtx().openSettingsWindow()
```
- [ ] **Step 2:** `node --test test/nyx-palette-text.test.js test/nyx-ui-palette.test.js`; expect FAIL. **Step 3: Implement** as listed. **Step 4:** expect PASS. **Step 5: Commit** "Add the palette's document, screen snip, reminder and settings actions".

### Task 10: Command palette surface

**Files:** Modify `nyx-ui/src/main.tsx` (one lazy `palette` line in `SURFACES`); create `nyx-ui/src/surfaces/palette/{Palette.tsx,registry.ts,types.ts,recents.ts,actions/a3.ts}`, `nyx-ui/src/lib/bridge/{run.ts,palette.ts}`, tests `registry.test.ts`, `recents.test.ts`, `Palette.test.tsx`; shadcn `command` via `npx shadcn@latest add command`.
**Interfaces:** Consumes Tasks 8, 9. Produces `PaletteAction={id,title,section,keywords:string[],invoke:{domain,method,payload?},input?:{placeholder:string}}` (`input` is Request 6); `collectActions(mods):PaletteAction[]` (drops duplicate ids and entries without `invoke.domain` with a warning; orders by section, then title); `allActions` from `import.meta.glob("./actions/*.ts",{eager:true})`; `pushRecent(ids,id,max=5)`; `loadRecents(storage)`; `invokeWithNext(bridge,invoke,text?)` (merges `text` into the payload, follows one `{next}` hop, returns `{message}` if given); `Palette({bridge,actions?,storage?})`. Seeds in `a3.ts`: `voice.start` (`chat.startVoice`), `screen.explain` (keywords include "snip"), `document.analyse`, `memory.review` (`palette.openMemory`), `memory.remember` (`memory.add`, payload `{category:"general"}`, input), `reminder.create` (`palette.createReminder`, input), `settings.open` (`palette.openSettings`).

- [ ] **Step 1: Write the failing tests** (stub `ResizeObserver` and `Element.prototype.scrollIntoView` for cmdk in jsdom):
```tsx
expect(allActions.map(a=>a.id)).toEqual(expect.arrayContaining(["voice.start","screen.explain","document.analyse","memory.review","memory.remember","reminder.create","settings.open"]));
expect(new Set(allActions.map(a=>a.id)).size).toBe(allActions.length);
expect(pushRecent(["a","b","c","d","e"],"c")).toEqual(["c","a","b","d","e"]); expect(loadRecents({getItem:()=>"{"})).toEqual([]);
// input placeholder "Ask Nyx or search actions…"; stored recents render under "Recent" above "Actions"
// typing "snip" leaves only "Explain screen selection"; ArrowDown then Enter runs the second row
// Enter on "Start voice conversation": invoke("chat","startVoice",undefined) then invoke("palette","hide")
// "Remember something" then "tea"+Enter -> invoke("memory","add",{category:"general",text:"tea"})
// Escape in input mode returns to the list; Escape in the list invokes palette.hide; a rejected invoke shows role="alert" and stays open
// a palette:shown event clears the query; mounting invokes ("palette","ready")
```
- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/surfaces/palette`; expect FAIL. **Step 3: Implement** with shadcn `Command`, `CommandInput`, `CommandList`, `CommandGroup`, `CommandItem` (cmdk props `keywords`, `onSelect`, `loop`), with the same `package.json` check. **Step 4:** expect PASS.
- [ ] **Step 5 (integrator/QA):** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=palette'` then `node scripts/nyx-capture/capture.cjs --port 9333 --label palette`; the PNG shows the input, Recent and Actions with legible text.
- [ ] **Step 6: Commit** "Add the command palette surface with registry-driven actions and recent items".

### Task 11: Radial window and the More list

**Files:** Create `src/nyx-ui-radial.js`, `test/nyx-ui-radial.test.js`; Modify `src/nyx-ui-surfaces.js` (own entry, C4).
**Interfaces:** Consumes Task 8 `armBlurClose` and lazy `getMenu()`/`getMenuCtx()` (Request 1). Produces surface `radial:{width:360,height:360,frame:false,transparent:true,alwaysOnTop:true,anchor:"pet",idleCloseMs:15000,material:"none"}`; `radialBounds(pet:Rect,size:{width,height},workArea:Rect):Rect` (centred on the pet, clamped into `workArea`); `createRadialController({host,getPetBounds,screen})` with `open(anchor?:{x,y}):"opened"|"closed"` (a second call closes; `host.open("radial")`, then `setBounds` and `setSkipTaskbar(true)` before it shows; the display is the one nearest `anchor` or the pet centre) and `close()`; `createMoreEntries({getMenu,getMenuCtx,screen})` with `list():MoreEntry[]` and `run(id):void`, `MoreEntry={id,label,enabled,checked?,children?}`. Ids in order: `mini` (`menu.buildMiniModeMenuItem()`), `dnd`, `hide`, `display` (children from `menu.buildDisplaySubmenu(screen.getAllDisplays())`, only with several displays and not in mini mode), `login` (`menuCtx.openAtLogin`), `dashboard`, `quit` (`menu.requestAppQuit`); labels from `menu.t`. `register` returns the controller and adds domain `radial` (`getMore`, `run`).

- [ ] **Step 1: Write the failing tests** (size 360, workArea `{x:0,y:0,width:1920,height:1040}`):
```js
// test "radialBounds clamps at screen edges and on negative displays"
radialBounds({x:900,y:500,width:100,height:100},size,wa) // {x:770,y:370,width:360,height:360}
radialBounds({x:0,y:0,width:100,height:100},size,wa)     // x 0, y 0
radialBounds({x:1820,y:940,width:100,height:100},size,wa) // x 1560, y 680
radialBounds(pet,size,{x:-1920,y:0,width:1920,height:1040}) // stays within x -1920..0
// open() twice closes; blur before focus keeps it; setBounds runs before the window shows
// mini item enabled:false (transition) -> entry enabled false, run("mini") throws /disabled/; one display -> no "display" entry
// two displays: ids are exactly ["mini","dnd","hide","display","login","dashboard","quit"] (never auto-approve); run("login") sets getMenuCtx().openAtLogin to false when it was true
```
- [ ] **Step 2:** `node --test test/nyx-ui-radial.test.js`; expect FAIL. **Step 3: Implement**; `list()` keeps the `click` closures of its latest call in a Map and `run` invokes the stored one. **Step 4:** expect PASS.
- [ ] **Step 5: Commit** "Add the radial window controller and a More list that mirrors the native menu".

### Task 12: Radial menu surface

**Files:** Modify `nyx-ui/src/main.tsx` (one lazy `radial` line); create `nyx-ui/src/surfaces/radial/{Radial.tsx,items.ts,geometry.ts,Radial.test.tsx,geometry.test.ts}`, `nyx-ui/src/lib/bridge/radial.ts`.
**Interfaces:** Consumes Tasks 10, 11. Produces `RADIAL_ITEMS` clockwise from the top: `voice` (`chat.startVoice`), `screen` (`palette.explainSnip`), `reminders` (`chat.open` with `{mode:"workspace"}`), `settings` (`palette.openSettings`), `memory` (`palette.openMemory`), `document` (`palette.analyseDocument`); `itemPosition(index,count,radius):{x,y}`; `Radial({bridge,storage?})`: ring `role="menu"` with roving `tabindex` `role="menuitem"` buttons, a centre "More" button, and a list layout toggled by "List view" or `L` and kept in `storage["nyx.radial.layout"]`.

- [ ] **Step 1: Write the failing tests:**
```tsx
expect(itemPosition(0,6,100)).toEqual({x:0,y:-100}); expect(itemPosition(1,6,100)).toEqual({x:86.6,y:-50}); // rounded to 0.1
// menuitems in DOM order: Voice, Screen, Reminders, Settings, Memory, Document
// ArrowRight moves focus Voice -> Screen; ArrowLeft from Voice wraps to Document; Enter on Voice -> invoke("chat","startVoice") then app.closeSurface
// Escape -> app.closeSurface and no other invoke; "L" shows the list with the six items plus More entries; re-render restores it from storage
// More entries from radial.getMore: checked entry has aria-checked="true"; disabled entry never calls radial.run; Quit -> radial.run({id:"quit"})
// a {next} result from Document or Screen is followed once; a {message} result shows in role="status"
```
- [ ] **Step 2:** `npm --prefix nyx-ui test -- src/surfaces/radial`; expect FAIL. **Step 3: Implement** with lucide line icons, `invokeWithNext` from Task 10 and no transitions under `prefers-reduced-motion`. **Step 4:** expect PASS, then `npm run typecheck:ui`.
- [ ] **Step 5 (integrator/QA):** `nyx-dev start -DebugPort 9333 -AppArgs '--nyx-open=radial'` then `capture.cjs --label radial`; the PNG shows six items around the centre.
- [ ] **Step 6: Commit** "Add the radial menu surface with a keyboard list alternative".

## Requests to the integrator

1. `src/nyx-ui-domains.js`: add `require("./nyx-ui-memory").register(registry,deps)` and the same for `tasks`, `palette`, `radial`; `registerAll` returns `{memory,tasks,palette,radial}` (each `register`'s result). In `main.js` extend the `registerNyxUiDomains` deps (today `host, settingsController, store, app`) with `getPetBounds: () => getPetWindowBounds()`, `screen`, and lazy `getMenu: () => _menu`, `getMenuCtx: () => _menuCtx` (they are `const`s declared much later, so passing them directly would throw).
2. `src/main.js`: capture the result (`const nyxUi = registerNyxUiDomains(...)`, discarded today); in `shortcutHandlers` (line 338) add `togglePalette: () => nyxUi.palette.toggle()`, landing with or before Task 7; inside the `app.whenReady().then(...)` at line 3730 call `nyxUi.memory.start()` and `nyxUi.tasks.start()` (each in its own try/catch) so no store read precedes ready; wire C13 `openRadial: (anchor) => nyxUi.radial.open(anchor)`.
3. `src/menu.js`: add `buildMiniModeMenuItem` and `buildDisplaySubmenu` to the returned object (line 477).
4. `src/prefs.js`: `nyxHistoryDays:{type:"number",default:30,validate:(v)=>Number.isInteger(v)&&v>=1&&v<=365}`; `src/settings-actions.js` update registry (near line 215): `nyxHistoryDays:requireNumberInRange("nyxHistoryDays",1,365)`.
5. `src/settings-i18n.js` and `src/i18n.js`: `shortcutLabelTogglePalette:"Toggle Nyx Command Palette"` in every language block (no fallback verified).
6. Contracts: C14 gains `chat.ask({text:string,source?:"palette"|"snip"})` (A1); C15 gains optional `input?:{placeholder:string}` (the palette collects one line and merges it into the payload as `text`); C13 types `anchor` as `{x:number,y:number}`; new C16 records the `memory` domain (Tasks 1 to 3) so A1 calls `observe` and uses `recallCandidates()` for `/api/recall`; A2's settings surface honours `?section=memory` and mounts `MemoryManager`.
7. At G5, when `minicpm-chat.js` is deleted, replace its 10 s interval with an unref'd 10 s interval in `main.js` calling `require("./nyx-tools").tickBound()`.

## Questions only the owner can answer

1. Is `Ctrl+Shift+Alt+Space` acceptable for the palette, or does another global hotkey tool you run use it?
2. After migration the old `nyx-reminders.json` stays on disk in plaintext. Delete it at G5, or as soon as the tasks are in the vault?
3. Should "Auto-approve all agent permissions" stay out of the radial More list (it remains in the tray and Settings behind its confirm dialog)?
