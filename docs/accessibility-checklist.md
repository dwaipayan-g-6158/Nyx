# Accessibility checklist

A list to walk through by hand before a release, on a real screen. Automated checks cover part of it and do not replace it. Nothing in this list has been signed off by a person using a screen reader yet; record the result of each run in `docs/superpowers/LEDGER.md`.

What the tools already check:

- `node scripts/nyx-capture/a11y.cjs --port 9333 --label <name>` runs every axe rule (WCAG 2.0 A and AA, WCAG 2.1 AA, including colour contrast) in each open Nyx window, in dark then light. With forced colours it saves a screenshot, presses Tab and requires the focus to land on an element with a visible focus indicator. With reduced motion it requires that no animation loops. It prints `a11y: <n> surfaces, <b> blocking`. Commands are in [`docs/superpowers/plans/gates.md`](superpowers/plans/gates.md).
- The Vitest suites in `clawd-on-desk/nyx-ui` include axe checks for the chat and the setup wizard (`npm --prefix clawd-on-desk run test:ui`). jsdom has no layout, so contrast and focus rings are judged only by the script above.

## Keyboard

- [ ] Tab reaches every control in each window (chat, Settings, command palette, radial menu, gallery, drop card, setup wizard, call offer and recording indicator, call briefs) in a sensible order, and the focus ring is visible in light, dark and high contrast.
- [ ] `Esc` closes each window, except where it first cancels something: an open menu or dialog, a shortcut being recorded, the chat's find bar, voice input, a reply being written or speech (the chat ends voice, a reply and speech in that order before it closes). The setup wizard ignores `Esc` on purpose; confirm it still offers a visible way to leave or finish.
- [ ] Command palette: `Ctrl+Shift+Alt+Space` opens it, typing filters, the arrow keys and `Enter` run an action, `Esc` closes it.
- [ ] Radial menu: the arrow keys move around the ring, `L` switches to the list, `Esc` closes it.
- [ ] Chat: `Enter` sends, `Shift+Enter` adds a line, `Ctrl+Shift+M` and `Ctrl+Shift+Space` work from another app, and the message actions (Copy, Read aloud, Regenerate) can be reached with Tab.
- [ ] Settings > Shortcuts: **Change** can be started and finished with the keyboard, `Esc` cancels, and **Reset** works.
- [ ] Nothing can be done only with a mouse: starting a call brief recording, **Stop**, **Add to tasks**, delete a call.

## Screen reader

Run Narrator (`Win+Ctrl+Enter`) and walk the same windows.

- [ ] Every control has a name: icon-only buttons (close, the delete button of a call, **Not now**, the message actions) are announced with what they do, not as "button".
- [ ] State is announced: switches say on or off, the chat header says Ready, Waking up or Offline, a selected call in the list is announced as selected.
- [ ] The recording indicator is announced as the call recording, with the elapsed time, and the microphone level meter has a name.
- [ ] Errors and notices (engine offline, a brief that failed, a reminder) are announced without moving focus away from what you were doing. Record which ones are not.
- [ ] The call brief reads in a sensible order: summary, commitments (who, when, the quote), metrics, email, transcript.

## High contrast

- [ ] Turn on **Settings > Appearance > High contrast** and open every window: text and borders are clearly stronger and nothing disappears.
- [ ] Turn on a Windows contrast theme (Settings > Accessibility > Contrast themes) and open every window: text, borders, focus rings and selected states remain visible. `a11y.cjs` saves screenshots of this under `<out>/<label>/forced-colors/`; look at them.
- [ ] The pet's overlays and speech bubbles remain readable on a light and on a dark desktop.

## Reduced motion

- [ ] Turn on **Settings > Appearance > Reduce motion** (and, separately, the Windows animation setting): transitions and animations in Nyx windows are off.
- [ ] Record whether the pet's mood overlays (glow, bob, particles, waveform) and idle behaviours follow this setting, and file anything that does not.
- [ ] No window flashes more than three times in one second.

## Display scaling

- [ ] At 100, 125, 150 and 200 percent display scaling, no text is cut off, buttons are not overlapped, the chat window can still be resized, and the Settings window can still scroll to every section.
- [ ] On two monitors with different scaling, the pet, the radial menu, the recording indicator and notice bubbles open on the monitor the pet is on and are the right size.
- [ ] Text scaling (Windows Settings > Accessibility > Text size) up to 200 percent keeps the chat and Settings usable.
