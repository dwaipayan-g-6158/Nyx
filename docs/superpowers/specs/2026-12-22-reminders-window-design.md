# A Reminders window of its own (bug list 12)

Date: 2026-12-22. Branch: `feat/reminders-window`. Companion fix for bug list 14 (overlays off the taskbar) is on `fix/overlays-out-of-taskbar`.

## Intent

The radial menu's Reminders button opened the chat in Workspace size, so reminders were a side panel of the chat. The owner wants a Reminders window of its own, redesigned, with more features.

## Decisions (owner, 2026-12-22)

- All four features: smart quick add, edit and snooze, repeat, a grouped list with undo.
- A standard framed window with a taskbar button, like Settings and Call briefs.
- The chat's Workspace Tasks tab stays, on the same data. A repeating row shows a repeat icon instead of a checkbox there.
- Reminders stay on this PC: no model and no Claude.

## Approaches considered

1. **Reuse the chat's TasksPanel in a bigger window.** Cheapest, but it keeps the chat's one-line quick add, has no edit, snooze, repeat or grouping, and would still look like the chat.
2. **A new surface (`nyx-ui/src/surfaces/reminders`) on the existing tasks domain, extended.** Chosen. It follows the Call briefs and Settings pattern, reuses `createTasksApi` and the shared UI kit, and puts the new rules in the host (one parser, one scheduler) so the palette, the window and the legacy list agree.
3. **Toast action buttons (Snooze, Done) on the Windows notification.** Not possible here: Electron 41's `Notification.actions` is macOS only and there is no `handleActivation`. A clicked toast opens the window on the fired reminder instead.

## Design

- **Store** (`nyx-store-ops.js`): optional `repeat` (daily, weekdays, weekly, monthly), `repeatDay` (monthly, 1 to 31) and `snoozed` (epoch ms) on a task, written only when set. Version stays 3; old vaults validate unchanged.
- **Service** (`nyx-ui-tasks.js`): `add` takes a repeat; new `update`, `snooze`, `skip`, `restore`, `parse` and `openWindow`. `toggle` refuses a repeating task. `nextOccurrence` uses local calendar arithmetic so the wall clock survives DST, and never replays missed runs.
- **Scheduler**: a firing repeating task moves `due` to its next run in the same store write; `snoozed <= now` fires once and clears. More than three due at once still collapse to one toast. A toast click carries the fired ids to `openWindow`.
- **Parser** (`nyx-palette-text.js` `parseDue`): shared by the palette and the window's live preview through `tasks.parse`. A bare day word counts only at the end of the text or before "at <time>"; a bare "at N" needs am/pm or minutes; "next <weekday>" is not understood. Ordinary sentences stay text.
- **Window**: 560 by 660, resizable, centred, mica. A quick-add box with a preview line, quick times, a custom time and a repeat list; a "Due now" card; groups with inline edit, snooze, skip and delete; Undo for a few seconds; an unavailable state when the tasks domain throws.
- **Entry points**: the ring, the command palette (Open reminders), Settings > Reminders (Open Reminders) and a clicked reminder toast.

## Not covered

- Clicking a real Windows toast to open the window on the fired reminder (toast clicks cannot be driven safely from here).
- Toast action buttons; revisit after an Electron upgrade that supports them on Windows.
