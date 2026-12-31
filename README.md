# ⏱ Tiny Clock Machine

https://colinleverger.github.io/tiny-clock-machine/

A tiny **static** punch clock (no backend). One button: clock in when you
arrive, clock out and back in around lunch, clock out when you leave. It
keeps the punches in your browser and shows how long you actually worked —
today, this week, the last few weeks, all time.

Sibling of [Tiny Tab Maker](https://github.com/ColinLeverger/tiny-tab-maker):
same recipe, plain HTML/CSS/JS, hosted on **GitHub Pages**, installable as a
**PWA**, works offline after the first visit, follows the system's light or
dark mode.

## ⚠️ Honest disclaimer

It is shaped around one person's day (mine): day shifts, one lunch break,
no night work. A session **never crosses midnight** on purpose, so a
forgotten clock-out does not swallow the next morning: it shows up as
"⚠ open" in the history and you type the time you actually left.

It is a weekend tool, not a product. Fork it, bend it.

## Quick start

No build step.

```bash
python3 -m http.server 8000      # then http://localhost:8000
# or just open index.html
```

On a phone: open the Pages URL, **Add to Home Screen**. That is the PWA.

## Using it

Four tabs at the bottom: **Today** (the button, today's sessions),
**History** (one month at a time), **Trends** and **Settings**. Settings and
time off never sit below the data, however many weeks pile up.

- **Clock in / Clock out** — the big button stays at the bottom, within thumb
  reach and above the iPhone home indicator. It is green when you are out,
  red when you are in. Today's total is the main number, with your current
  state and the time you can **leave** to meet the daily target. The button
  moves out of the way while a form input is focused. Forgot the whole day? The
  first press after **14:00** (device local time) records a typical day —
  09:00–12:00, 14:00–now — so that press is your evening clock-out. The button
  says **Record typical day** and shows the hours before you tap. A day
  never ends after the **Day ends** time (in *Settings*, 18:30 by
  default): a press at 20:40 says **Clock out at 18:30**. A forgotten
  clock-out is not two extra hours. Fix the times in the day editor if they
  were off.
  Every press shows what it recorded for a few seconds, with an **Undo**
  button: a mis-tap, or the whole typical day, comes back out in one tap.
- **Tiles** — this week (against its target, less marked time off), which
  opens the history, and the **balance**: hours worked minus the target,
  summed over every closed day with work. "Day" means a day with at least one
  closed session. The balance tile opens *Settings*, where **Count balance
  from** sets its first day: an all-time balance stops meaning anything after
  a year.
- **Trends & weekly review** — this week's worked hours, the Monday–Friday
  target adjusted for marked half days and days off, and remaining hours.
  Compare with last week through the same weekday and local time (a later
  clock-out in that week is clipped to the comparison time). Missing records
  can affect comparisons; no earlier punches means comparison unavailable.
  Choose the last **4, 12 or 26 full calendar weeks**. Calendar averages
  include empty weeks; averages over weeks with work and worked days are
  labelled separately. The period total is compared with the preceding
  equally long period. The chart includes those completed weeks plus the
  running week, with dashed ticks for each week's adjusted target. Tap a
  bar, use Enter/Space, or choose a week in the dropdown, then tap a day to
  open it in the history.
- **Typical day** — median start, finish and total daily break in the selected
  full-week period, using completed days without review flags. The sample
  size is shown; confirmed days without breaks count as zero break. These
  are recorded work patterns, not measures of productivity.
- **Needs review** — a shortcut above today's sessions opens a queue at the top
  of *History*, covering
  all recorded days with missing punches, typical-day estimates, capped
  clock-outs, manually added times or a possible forgotten break. Tap a day
  to correct it, then **Confirm day’s times** when the times are right.
  Confirmation preserves the original origin and clears estimate/break
  flags; missing punches still need correction. Ordinary new punches are
  labelled recorded; older punches have unknown origins, because earlier
  versions did not save that information. Unknown does not automatically
  mean incorrect. Totals include running sessions and estimates, so review
  flags matter before relying on the numbers. Current target settings apply
  to historical comparisons; target changes are not versioned.
- **Target** — hours per week, in *Settings* (default 39). A fifth of it
  is the daily target behind *leave at*, the week's ± and the balance. Today
  is left out of the balance until the following day. A day without work costs
  nothing, so holidays and sick days need no bookkeeping — the balance
  answers "do I work more than a normal day on the days I work", not "how
  many days off have I banked".
- **Holidays, days off, half days** — in *History*, open a week (the arrows
  go to future months too) and press **Mark week off**: Monday to Friday are
  marked in one tap, with an **Undo**. On a partly worked week the button
  marks only the empty weekdays, so a worked or half day is never turned into
  leave. **Clear N days off** takes them back. For a single day, tap it and
  choose **Normal day**, **Half day off** or **Day off**.
  A *half day* expects half the daily target, so four hours on it count
  +0h06 instead of −3h48, and it counts even with no work: the other half
  was due. A *day off* expects nothing, so any work on it is all extra. The
  line under the month name counts the days off of the month and the year.
- **Days off left** — in *Settings → Days off*, enter the days you have on 1
  January and the total by 31 December, both before taking any. The difference
  is earned evenly each month (a share cut to two decimals, as payroll does)
  and rounded down to the half day; the preview
  shows every month, to check against a payslip. The **Days off left** tile
  on *Today* shows what is left at the end of this month and of December (next
  year's, until a first allowance starts). *History* shows, under
  the month, the days left at its end, and warns when what is planned
  runs ahead of what is earned. Each year has its own two numbers.
- **Public holidays** — those of metropolitan France are days off by
  themselves from 2027 on, with nothing to import and no end date: they are
  calculated (`holidaysOf` in `js/clock.js`) and tested against the official
  [calendrier.api.gouv.fr](https://calendrier.api.gouv.fr/jours-feries/metropole.json)
  list up to 2031. A change in the law means an edit there. They are counted apart from your own
  days off. Working one, such as a solidarity day? Tap it and choose **Normal
  day**.
- **Dot on the app icon** (in *Settings*) — a dot on the home-screen icon (and in the tab title)
  while you are clocked in, so a glance at the phone at 21:00 says you
  forgot. Installed app only; iOS and Android draw it once you allow
  notifications, which is all that button asks.
- **Today's sessions** — one row per session, under a 06:00–20:00 bar with
  one block per session: a long single block is a forgotten lunch, hatched is
  still open, the thin tick is the day-end cap.
- **History** — one month at a time, every week of it, one line per weekday
  with its bar and total; days without a record show too. The latest day
  comes first; days and weeks still to come follow under a label. **Go to date**
  jumps to any day, weekends included. Tap a day to correct it: time inputs
  save automatically, **Delete** removes a session (with an **Undo**), **Add
  lunch 12:00–14:00** splits a session, and **+ Add 09:00–17:00** fills a day
  you forgot entirely. Editors and focus stay in place during the 30-second
  counter refresh. A day of more than six hours with no break is flagged
  *No break?*, since that is nearly always a forgotten lunch.
- **⇅ Export / import** — JSON is everything: `{ "events": [{ "k": "in"|"out",
  "t": ms, "source": "recorded" }], "settings": { "target", "end", "since",
  "leave2027": [first, last] }, "days": { "YYYY-MM-DD":
  "off"|"half"|"work" } }`. Import merges and de-duplicates, it never wipes what is
  already there; an older export that is a bare list still imports. CSV is
  one row per day (date, mark, first in, last out, break, worked, vs target)
  with hours as decimals, review flags and punch origins, for a spreadsheet.
  JSON retains optional per-punch `source` and `reviewed` fields through
  import, export and GitHub sync; older exports remain compatible.
- **☁ GitHub backup** — see below. The footer tells you how many punches the
  browser holds, whether they are backed up, and when you last exported.

## Punch from a tag or a shortcut

Opening the app with `?punch` in the URL presses the button once and drops
the parameter:

    https://colinleverger.github.io/tiny-clock-machine/?punch

Write that URL on an NFC tag stuck to the desk, make it an iOS Shortcut
(*Open URLs*, then Siri or a location automation), or on Android long-press
the installed icon: it has a **Punch** shortcut. A second open within a
minute is treated as a double tap and ignored. The tab shows the result for
a second, pushes the backup, then **closes itself** — in Chromium browsers
(Brave, Chrome, Edge) and Firefox, which let a page close a tab that has no
history; Safari keeps it open.

**Arriving and leaving.** `?punch` toggles, so an automation that fires twice
would undo itself. Use the two one-way links instead; they record nothing when
you are already in, or already out:

    https://colinleverger.github.io/tiny-clock-machine/?punch=in
    https://colinleverger.github.io/tiny-clock-machine/?punch=out

On an iPhone: *Shortcuts → Automation → Arrive*, choose the workplace, then
*Open URLs* with the first link; the same with *Leave* and the second one. iOS
may ask for a confirmation, and opening a page needs an unlocked phone. A
`?punch=out` never records a typical day, so passing by on a day off leaves no
trace; lunch stays manual if you do not leave the building.

Which browser opens the URL is a phone setting, not the app's: the tag and
*Open URLs* use the **default browser** (Settings → your browser → Default
Browser App on iOS). To force one from a Shortcut regardless, open
`brave://open-url?url=https://colinleverger.github.io/tiny-clock-machine/?punch`
(same idea for `googlechrome://` or `firefox://open-url?url=`).

The browser that opens the URL must be the one holding your punches, or
share them through the backup. On iOS a Shortcut or a tag never opens the
home-screen app, and the browser and the app have separate storage: connect
both to the GitHub backup below, the browser pushes the punch and the app
takes it the next time it comes to the front.

## GitHub backup (free, no server)

Browser storage is a strong default, not a guarantee: deleting the
home-screen icon, replacing the phone, or clearing Safari data loses it. The
backup pushes the log, the settings and the day marks to one file in a
**private** repository you own, using the GitHub Contents API. In a new, empty
repository that file is **encrypted on the device** (see below).

1. Create a private repository (initialise it with a README so `main` exists).
2. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new)
   restricted to that repository with **Contents: read and write**, nothing else.
   Give it the longest expiry GitHub allows (one year): once it expires every
   push fails, and the warning under the button is the only thing that says
   so. Reconnect with a new token when that happens.
3. In the app, open *Settings → ☁ GitHub backup*, enter `owner/repository` and the
   token, **Connect**. The app shows a **recovery code** once: put it in a
   password manager, then confirm. On every other device, enter the same
   repository, a token and that code; the two copies are merged.

### Encryption

- **What**: AES-256-GCM through WebCrypto, one random 256-bit key, a new IV per
  push, padded to 4 KB so the size does not count punches. It is symmetric,
  so there is no key exchange for a quantum computer to break.
- **The key** is stored in IndexedDB as a non-extractable `CryptoKey`. The
  recovery code is the only other copy. Lose it and every device, and the
  backup is unreadable for good.
- **Sent about once a day**, at the first opening after a random time between
  9:00 and 20:00: a commit two seconds after each punch would give the hours
  away. Changes from another device therefore show up later; **↻ Sync now**
  sends or fetches at once. The time of that one commit stays visible.
- **It does not cover** the punches in this browser's localStorage, a script
  running on the same origin, or a modified version of the app itself.
- A file that is not encrypted, or does not decrypt, is refused and never
  overwritten.

**Moving from a plain backup**: its git history keeps the old punches, so use a
new repository. Export a JSON, *Disconnect* (the punches stay in the browser),
connect the new repository, then do the same on each device with the code.
Check the restore in a private window before deleting the old repository.
A repository that already holds a plain file keeps working, in clear.

### How it syncs

With a plain file, each change is pushed two seconds later (or when the app goes to
the background) as a commit to `tiny-clock.json`. A fresh browser with the
same repo and token **loads the file back on start**. A browser with nothing
unsaved checks GitHub whenever it comes to the front and takes the newer
copy, so punches from another device show up by themselves. The file sha is sent
with every push. If another device wrote in between, the push is refused and
the two copies are merged three ways against the copy this device last
pushed: punches added on either side are kept, a punch deleted or moved on
one side stays deleted or moved, and the merge is pushed. If both devices
moved the same punch, both times are kept and the extra one shows up as an
open or orphan row to fix by hand. Settings and day marks are
merged the same way, key by key: a day off cleared on one device stays
cleared, and if both changed the same key, this device wins. **⬆ Push** (overwrite GitHub with this
device) and **⬇ Pull** (replace this device with GitHub) stay for the rare
case where the retry is refused too. When a push has been failing for a
day, or never worked, a warning appears under the button with GitHub's
answer.

The token lives in this browser's localStorage, next to the punches. It can
only touch that one repository. Revoke it on GitHub if the phone goes
missing. One caveat: localStorage is per origin, and GitHub Pages serves
every project of an account from the same origin (`user.github.io`), so a
script running on any other page of that account, including third-party
libraries those pages load from a CDN, can read the token. What it gets is
read and write access to that one private repository and its punch log,
which the git history restores. If that is too much, serve the app from a
domain of your own (a `CNAME` file in the repo) so it gets its own origin.

**What the file holds.** Everything set in the app is in one object,
`settings` (weekly target, day end, balance start, days off per year), next to
`days` (time off) and `events` (punches), one entry per line so the git
history of the file reads as what changed. The browser keeps the same object
under `tcm-settings`. The token and the last export date stay in the browser.
A page left open checks GitHub every 30 seconds, and looks for a new version of
the app when it comes back to the front. A setting unknown to an older version
is not lost: a device that still has it sends it back.

## Privacy

Punches live in `localStorage` of the browser you use. Nothing leaves the
device unless you connect the GitHub backup, and then only to your own
private repository. Nothing is committed here (`.gitignore` covers the
export filename). Safari evicts storage of web pages not used for a week;
an installed home-screen app is exempt from that rule, but not from a
deleted icon or a lost phone. Connect the backup, or export now and then.

## Layout

```
index.html            page, styles and app code (one file)
js/clock.js           pure maths: events -> sessions -> days -> weeks
js/crypto.js          encryption of the GitHub copy, key storage
js/sync.js            GitHub Contents API backup (push after change, pull when empty)
tests/                node --test tests/*.test.js
sw.js                 offline cache, stamped with the commit SHA on deploy
manifest.webmanifest  PWA install
icons/                app icons
.github/workflows     runs the test, deploys to GitHub Pages on push to main
```

## UI checks

Run `node --test tests/*.test.js` for clock, sync and encryption logic. With the local server running, open `http://localhost:8000/tests/ui.html`
for browser checks covering punches, Undo, time edits, lunch splits, deletion,
focus preservation, chart and period selection, review navigation and confirmation,
narrow widths and larger text. Fixtures
use in-memory storage and leave your punches untouched. Check the installed
PWA on a real iPhone for safe areas, the native time picker and keyboard behavior.

## Licence

MIT, see [LICENSE](LICENSE).
