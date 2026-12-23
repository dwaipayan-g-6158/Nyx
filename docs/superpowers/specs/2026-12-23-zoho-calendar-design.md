# Meeting reminders from Zoho Calendar

Date: 2026-12-23. Branch: `feat/zoho-calendar`.

## Intent

The owner wants Nyx to remind them of their Zoho Calendar meetings and let them join from the reminder.

## Decisions (owner, 2026-12-23)

- Reminders are not Windows toasts (chosen from six mockups): a ring around the pet at 5 minutes, the pet coming to the pointer with the card (Join, Remind me at start) at 1 minute, and a spoken line at the start, off by default and naming no meeting.
- In a meeting only the ring shows. The Windows notification is the fallback for when the pet cannot reach the owner.
- The link is added in Settings by the owner; it is never kept in the repository or in chat.

## Approaches considered

1. **Private iCal link.** Chosen: no sign-in or registered app, and the feed carries the join links (mostly in `CONFERENCE`).
2. **Zoho Calendar API with OAuth.** Would allow narrower, faster reads, but needs a registered client and token storage. Not needed for reminders and Join.
3. **Copy meetings into the reminders list.** Rejected: 200-item cap, a vault write on every sync, and an older Nyx refuses a vault with an unknown task source.

## Design

- `nyx-calendar-feed.js` cuts the feed to the events that can matter, then lets `ical.js` read them. Join links are taken from `CONFERENCE`, `URL`, `LOCATION`, then `DESCRIPTION`, and only https meeting pages on known hosts pass.
- `nyx-calendar-link.js` stores the link encrypted in `nyx-calendar.dat`.
- `nyx-ui-calendar.js` (domain `calendar`) fetches without following redirects, refreshes every 15 minutes, runs the three stages and keeps meetings in memory.
- The ring (`nyx-pet-countdown.js`) is drawn in the pet's render window, so it follows every movement; it is fitted to the drawn art (the theme's content box, else the middle of the frame), not the click box.
- The visit is a second instance of the radial hop (`nyx-pet-hop.js`, `pickBeside`): pet life stands down while the pet is away, and the pet returns to where it was, so its saved home never changes.
- Decided by the builder: a locked PC counts as full screen; typing and a working agent do not stop the visit.
- Surface `meeting` opens without taking focus.

## Not covered

More than one calendar, choosing the lead time, RSVP status (declined meetings may remind), and faster than 15-minute updates.
