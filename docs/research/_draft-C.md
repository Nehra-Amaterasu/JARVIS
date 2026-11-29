## 2026-11-30: Console > Hardware and Crew, the switch tray, the settings tray, the staff and route lists (package C, plan row V5)

**Question.** The owner's 28 Nov review, point 5: "Console. Hardware: the terminal buttons and the settings panels. Crew: the route and the
staff lists are messed up." Plan row V5: the switch tray's terminal look, the settings tray overflowing, the staff list and the route list
broken. What exactly is broken, measured, and what makes each tray hold its content in the one v3 look (monochrome, colour as a signal,
soft keys, no hairline, trays that scroll)?

**How it was measured.** The built app (`dist-e2e`, v3 look by fragment) on the sandbox preview (sandbox 9111 with a scratch folder,
preview 5511), every Console route answered by `e2e/consoleHarness.ts` with invented rows: 8 relays (two with long names, one virtual,
one sent and not acknowledged, one the board never reported), the full Wi-Fi link card, 12 `config.h` fields, the pin map, 10 staff with
long names and roles, 12 narration lines, the 14-row planned registry. `e2e/consoleAudit.ts` reads, per tray: the body's and every inner
scroller's scroll and client sizes, boxes whose content is taller than they are while they hide it (`overflow: hidden`), elements drawn
outside the tray, sideways overflow, text cut by an ellipsis or a line clamp with no full text, buttons drawn as a terminal (mono face,
`[TAG]`, a rocker); per list: the left edge of each column across rows, overlapping cells in a row, and whether the last row can be
scrolled into view (scrolling only boxes a person can scroll). Pictures and numbers: `%TEMP%/ui-con-shots/{before,p1,p2,final}-*.png/json`.

### Causes, with numbers (before)

| # | Where | What | Number |
| --- | --- | --- | --- |
| 1 | Hardware, tray 2 (switches) | The relay rack (`.sp-rack`, `overflow: hidden`) clipped its own rows inside a tray body that also hid its overflow | 805 px of rows in a 459 px box; the last relay's bottom at 974 px against a visible bottom of 629 px: relays 6 to 8 could not be reached at 1366 |
| 2 | Hardware, tray 2 | The "terminal buttons": each relay was an `I ON / O OFF` rocker (radiogroup of two halves) with a chamfered `CH4` plate, mono words and an ASCII pulse; the commanded half was a large accent fill | 16 rocker halves flagged as terminal at both sizes; every relay name cut to "Fixture rela..." (ellipsis) |
| 3 | Hardware, tray 3 (settings), Firmware | The classic firmware card is a 2-column grid (`minmax(0,1fr) 300px`) and each `config.h` row a 3-column grid (`230px 170px 1fr`), in a 400 px tray: the form column was squeezed to about 80 px and the side column spilled out | 60 px of sideways overflow (scrollWidth 460 vs 400); the folder scrolled 4,420 px; the first setting's label drawn over the Build column |
| 4 | Hardware, tray 3, Pins | The pin map row is `1fr 7rem 8.5rem auto` with 12 px gaps; the test key and its reason took the rest | the relay names were one letter wide (a column of letters, picture `before-hardware-1366-settings-pins.png`); the pane 3,376 px tall for 8 relays |
| 5 | Hardware, tray 3 | The folder (tabs and pane) was one scroller, so the tabs scrolled away with the content; the Wi-Fi link's select was cut to "Auto: USB when plugged in, else" | tabs gone after any scroll |
| 6 | Phone (390 x 844), every sheet | `console-v3.css` set every tray body to `overflow: visible` under 700 px, so a sheet (fixed, `max-height`) drew its content past its own bottom with no way to scroll it | Firmware 2,400 px of content in a 460 px sheet body; Pins 1,040; Relays 906; Said 718; Route 1,100; Wi-Fi link 598 (all /460, none reachable) |
| 7 | Crew, tray 1 (staff) | `.jx-agent` under v3 was a 3-column grid holding 5 cells, so the Run key fell onto a new grid row in the lamp's 1 rem column | Run key's left edge at 0 px, the lamp's column, under every row; 3 names cut by an ellipsis at 1366, 3 names and 4 summaries cut at 390 |
| 8 | Crew, tray 1 | The classic box listed at most 8 members ("2 more on the staff") | 8 of 10 shown |
| 9 | Crew, tray 2 (said) | The agent tag column was 52 px, so `[FX-WA]` broke over two lines | every row |
| 10 | Crew, tray 3 (route) | The head's right-hand hint (`flex: none`) squeezed "[PLN] Route" to one character ("[" over "P"); an ASCII bar `[o=o>-----]`; plates with dashed, half-dashed and solid hairline borders | the `[PLN]` tag clipped sideways by its heading at both sizes |

### What changed (files)

- `app/ui/src/jarvis/console/rows.tsx` (new): the v3 rows. `SwitchList` (one row per relay: name, "Channel N, Wi-Fi", what the board said
  in words, ONE kit `Key` that is a toggle lit when commanded on; a virtual relay gets the kit `LockedKey` and sends nothing), the pure
  `switchReading` (On / Off "the board confirmed", "Not answering: the board has not reported this relay", "Sent on, the board still says
  off", "Sending on, waiting for the engine to answer", "Planned: a virtual switch"), `StaffList`, `SaidList`, `RouteList`, `ReportList`,
  `SubHead`, `StateLine`, `EmptyLine`, `placeName` ("core.sound" reads "Core / Sound").
- `app/ui/src/jarvis/console/console-rows.css` (new): every rule under `:root[data-look='v3'] .jx3.cnr`; prefix `cnr-` (grep showed it
  unused under `app/ui/src`). One grid per list, rows on it by `subgrid`; the trays scroll their own body (the shell's soft edge); the
  settings tabs stay put and the pane under them scrolls (its own soft edge through `useScrollEdges`); the classic cards inside the pane
  get one column (`.firmware-body`, `.cfg-row`, `.kv`), wrapping key rows, the select at full width, the pin map in its stacked layout,
  the test key's reason under the key, the status pill as the kit's tag chip; on the phone the sheets scroll their body.
- `app/ui/src/jarvis/console/Hardware.tsx`: the v3 branch rebuilt on those rows; Scan and Compile are kit Keys (Compile is a `LockedKey`
  "arduino-cli was not found" when it is missing); `onRelay` may return a promise of the refusal sentence; the row shows "Sending" until
  the engine answers and then until the next relay list arrives (no timer: the existing 120 ms reload or the 3 s poll). The live `relay()`
  sends the same request as before and returns the sentence it already toasted.
- `app/ui/src/jarvis/console/Crew.tsx`: the v3 branch rebuilt on those rows; every member is listed (no cap of 8 under v3).
- `app/ui/src/jarvis/console/console-v3.css`: removed the v3 rules of the old Hardware and Crew markup, which no longer exists.
- The older frame (look off) is unchanged: same markup, rocker, rack and plates, so its unit tests and the jury page are untouched.

### Measurements after (final run)

| Check | 1366 x 768 | 390 x 844 |
| --- | --- | --- |
| Relays: rows, last row reachable | 8, yes (639 vs 691) | 8, yes (560 vs 629) |
| Relays: name column / key column left edges | 1 value / 1 value (10 / 280 px) | 1 / 1 (10 / 248) |
| Terminal-looking buttons in any Hardware tray | 0 | 0 |
| Settings, Wi-Fi link / Firmware / Pins: last row reachable | yes / yes / yes | yes / yes / yes |
| Settings pane sideways (scrollWidth vs clientWidth) | 403 / 403 | 356 / 356 (sheet body) |
| Firmware pane height (was 4,420, squeezed) | 2,175 px, one column | 2,319 px in a scrolling sheet |
| Pin names | at least 120 px wide (asserted) | at least 120 px |
| Staff: rows shown | 10 of 10 | 10 of 10 |
| Staff: main / side column left edges | 1 / 1 (10 / 363 px) | 1 / 1 (10 / 236) |
| Route: rows, aligned, last reachable | 14, 1 / 1 column edges, yes (686 vs 691) | 14, yes (624 vs 629) |
| Elements outside a tray, sideways, cut text, hidden-tall boxes (all trays) | 0, 0, 0, 0 | 0, 0, 0, 0 |
| Page | 1366 x 768, no scroll | 390 wide, no sideways scroll |

The relay key sends exactly what the rocker sent, proved by the spec's captured requests: `POST /api/limbs/fx2 {"action":"on"}` and
`POST /api/limbs/fx1 {"action":"off"}`, nothing for a second press while the first is in flight, nothing for the virtual relay. At rest for
6 s the view asked for the relay list on its 3 s poll only and sent nothing.

### Tests

- New `e2e/console-rows.spec.ts` (19 tests: 4 measuring and picturing, 3 picturing Health, Events and Connections, 12 asserting): switches
  on one grid with soft keys and no rocker at both sizes; every settings tab inside its tray, last row reachable, tabs kept at the top,
  pin names whole, firmware one column; a press sends the same request, shows Sending until the answer, a second press sends nothing, a
  refusal is a sentence ("Refused: ..."), a virtual relay sends nothing; Tab reaches every key and the tab list with a visible focus; under
  reduced motion no animation runs in the view; no new polling at rest; the staff one row per member, aligned, all reachable, long names
  whole; the route one row per item, aligned, reachable, arrow keys and Home/End move, Enter opens "What is coming"; Run calls
  `/api/crew/{id}/run`.
- New `e2e/consoleHarness.ts` (the invented rows and the recorded relay route) and `e2e/consoleAudit.ts` (the page-side measurements).
- New `src/jarvis/console/__tests__/rows-v3.test.tsx` (12 tests, the look mocked to v3): `switchReading` words, `placeName`, the key per
  relay lit when commanded on, Sending and the refusal, the wait for the next relay list, the locked virtual relay, the folder kept, every
  staff member with chip and Run, the route rows, the simulated narration line.

### Runs

All on the final code, one Playwright worker, sandbox 9111 with a scratch folder, preview 5511 (both stopped after).

- `npx tsc -b`: clean.
- `npx vitest run`: 217 files passed, 1 skipped; 4,492 tests passed, 3 skipped, 0 failed (includes the 12 new).
- `e2e/console-rows.spec.ts` (16 then the 3 picture tests) and `e2e/j05-console.spec.ts` (32): 48 passed in 2.8 min, then 3 passed; 0 failed.
- `e2e/design-reset.spec.ts`, `e2e/gallery.spec.ts`, `e2e/surfaces.spec.ts`, `e2e/v3-kit.spec.ts`: 130 passed, 1 failed in 8.1 min. The
  failure was gallery "opens every entry in turn" timing out on the entry L03 (a Day entry, body intercepting the click) while the machine
  was loaded; re-run alone it passed in 22.7 s. No Console file is in that entry.

### Engine requests

None. Every word the rows print comes from fields the routes already send (`/api/limbs` devices: `state.on`, `hardware_on`, `confirmed`,
`link`, `channel`; `/api/crew`: agents and events; the planned registry). There is no route field for "when the board last reported a
relay", so the age of a confirmation is not printed (the classic rack showed "board confirmed" with no time either).

### Decided on the owner's behalf

- The user-facing names stay as the code has them: the view is "Crew", its trays STAFF, SAID and ROUTE. The plan's glossary ("Router and
  tools" until real agents exist) is not applied here: the tray lists the staff the engine reports, which is not plainly wrong.
- Under the v3 look every staff member is listed (the cap of 8 was for the fixed classic box; the tray now scrolls).
- The refusal is shown in the row AND still toasted (the toast was the old behaviour; nothing is lost).
- The classic Wi-Fi link and firmware cards are kept as they are inside the pane (their keys, fields and the flash plan dialog), laid out
  in one column; restyling their buttons into the v3 kit is left for a later row (they are not the switch tray's keys).
- A relay row says what the board reported; the per-row "last seen" time and the ASCII pulse of the rack are dropped (decorative; the
  words "the board confirmed" carry the same fact).

### Not verified

- The real board and the real relays: every press here went to a mocked route; nothing was sent to the running app (port 8777) or to a
  board, on purpose.
- The desktop window (WebView2) and its glass: pictures are Chromium in Playwright.
- The light ground and the five other palettes for these two views (pictured under the default palette, Moss, dark ground only).
- A screen reader's reading of the new rows (the accessible names are asserted, not listened to).
- Health, Events and Connections were pictured and their spec passes, but their own terminal look (bracket tags, mono rows) is out of
  this package and unchanged.
