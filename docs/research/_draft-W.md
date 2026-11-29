# Day section, package W: the week kept and editable, the month in words, one add step, scrolling trays, Plan the day recomposed

## 2026-11-30: the question

Row V6 of the owner's 28 Nov page-by-page review, the Day section. His words, condensed: "The week looks empty; earlier days' data
should be kept and shown. The month marks a day with a marker: use a better method. Adding information is hard. Scrolling faults
everywhere: timetable, margins, attendance, counters. In planning I want to see the whole week's plan and edit it myself." And for Plan
the day: "Fix the composition." What made each of these true, what was changed, and what the browser measures now.

### What we found (causes)

Measured on the built app (dist-e2e) under the v3 look, with invented rows answered by page.route and the clock fixed to Thursday 26 Nov
2026 (`e2e/dayWeekHarness.ts`). Pictures before the change: `%TEMP%/ui-week-shots/before-*.png`.

- **The week looked empty for two reasons.** (1) The PLAN tray was 650 px wide at 1366 x 768 (ratio 2.2 : 1 : 1 with the 64 px rail),
  under the 700 px the seven-column form needs, so Week drew ONE day (today) under seven day chips. (2) The earlier days had nothing to
  draw: the only day source of Week is the Day port, and its only adapter (`adapters/null.register.ts`) answers WAITING. Yet what the
  owner did was already on the client: `usePlan` holds `/api/mission/state`, whose `events` keep the last 300 plan events (time
  logged, contracts finished, learning entries, quest sessions), and whose `rotation` and `schedule` are the weekly settings the engine
  builds every day's blocks from (`germoney.build_day`). Week read only the study minutes of the log events and nothing else.
- **The month's marker.** A cell drew up to four small shapes (one per kind) and a stipple strip of minutes; the day's content was in
  the button's name for a screen reader but not on the screen. Exams and deadlines came only through the port's `intake`, which answers
  WAITING, so no exam showed although the date sheet (`/api/mission/exams`) and the plan's deadlines were loaded.
- **Adding was hard (steps, before).** Week: press "Plan a block", a drawer opens with a capture line pre-typed "remind me today ", type
  in its grammar to change the day, Enter: 2 presses, 1 drawer, a grammar to know, and the line was "understood, nothing saved".
  Month: right-click or long-press a day, a menu of three entries opens, "Add intent" sends an op with no text at all: 2 presses, 1 menu,
  no field. Today: the dock's Capture mode saves only "water"; the real add (meal, anime, ...) was behind "Plan the day" in the second
  tray: press it, a drawer opens, choose the kind, type, press Add: 3 presses, 1 drawer.
- **Scrolling.** Week's TIMETABLE drew 4 of 9 classes (`RACK_ROWS = 4`) and MARGINS 3 of 14 subjects (`MARGIN_ROWS = 3`), the rest
  behind an "All N" drawer: the tray body (which the shell made scrollable on 28 Nov, V1) had nothing to scroll, so a long day could not
  be read in place. Today's FOLLOW-UPS tray already scrolled (scrollHeight 756 against 566), the counters opening in place.
- **Plan the day.** The sheet stacked the Life page's three cards (Add to day, Quest, Attendance) as they sit on that page's grid. In the
  440 px sheet: the five-way kind switch ran past the right edge ("Reel" cut at the screen's edge), the Quest card's empty text and the
  Attendance card's head were drawn over each other, nothing said what the day already held, and there was no key to finish.

### What we changed

- **`week/kept.ts` (new, pure):** `keptRows` turns each kept event the owner did (log, contract, learning, quest, ship, cert) into a done
  row, LIVE; XP from a game and node changes are not rows. `scheduleRows` rebuilds each weekday from the rotation and the schedule exactly
  as `build_day` does (library block with the day's track, protected time, evening; on Saturday and Sunday one light block and the 18:00
  protected evening), and uses `/api/mission/today`'s own blocks for today. `keptDays` and `datedItems` give the Month its done marks and
  its exams and deadlines. Nothing new is fetched: `useKept()` reads the usePlan store, which reads once on open and after its own writes.
- **Week (`week/Week.tsx`):** PLAN takes three fifths (ratio 3 : 1 : 1), 745 px at 1366, so the seven columns show. The narrow form (the
  phone, a narrow window) lists all seven days one under another instead of one day under chips. A day head says what it holds in words
  ("2 done · 3 planned"); on a day already gone the done rows lead and the plan follows, said "was planned", never a word of failure.
- **Editing:** the one add line (`week/DayAdd.tsx`) with a day choice, the field and the Add key, Enter adds; a picked row of the day log
  shows Move, Done and Remove, which go through the Day port's existing ops (`move`, `done`, `delete`); `m` and the arrows still move. A
  row read from the kept log or the weekly schedule says where it changes ("comes from your weekly schedule; it changes in Settings")
  instead of offering keys that cannot work. A new row goes to `week/plan-store.ts`, because a `LogAction` carries no text: its null
  object answers WAITING, and while the day log answers WAITING the page says once, in one line: "Not kept yet: the day plan has no
  route in the engine, so adding, moving, done and remove save nothing." Every add says "Not saved: ..." and keeps the typed line.
- **Month:** under the v3 look a cell says its content in words, most important first: "Exam: <paper>", "Deadline: <name>",
  "2 done · 45 m", "7 planned"; the phone has short words ("Exam", "Due", "2 done", "7 to do"). Exams and deadlines come from the date
  sheet and the plan when the port's intake has none. Ink only, weight carries importance; the accent is not used. The older frame keeps
  its marks (it is the fixture the older tests are written against).
- **One add step:** the same add line in Today's START tray (under the start key), in Week's PLAN tray, and in Month's AHEAD tray (it
  follows the day last opened). Week also gives the dock an "Add" mode.
- **Scrolling trays:** under the v3 look the Week's TIMETABLE and MARGINS draw every row and the tray scrolls; a margin row stacks its
  name, meter and words in the 250 px tray (the names broke inside words beside a 130 px column); a free slot keeps its words on one line.
- **Plan the day (`today/PlanDay.tsx`, new):** one order, top to bottom: 1 Fixed today (the classes with their marks), 2 Planned (today's
  blocks, and the optional quest only when one is on), 3 Add (the add line, and a log line for the Life store with today's logged rows
  and a delete on each), then the one key, Done, pinned to the foot of the sheet. No card inside the sheet.

### The numbers

(Browser, `e2e/day-week.spec.ts`, 1366 x 768 and 390 x 844, invented rows; see "tests" for the run.)

- Week, earlier days: Mon 23 shows 2 done rows, Tue 24 2, Wed 25 1 (5 kept rows; the XP event is not drawn); every one of the 7 days
  shows its plan: 3 planned on each weekday, 2 on Saturday and Sunday, today 4 in its column of 6 (15 planned with today's classes).
  Seven distinct column positions at 1366 (desk form), seven stacked sections at 390. Before: 1 day drawn, 0 earlier rows.
- Editing on the real app: 0 writes to `/api/mission/*` while adding, picking and pressing m; the add says "Not saved: the day plan has
  no route in the engine yet, so nothing was saved." and keeps the line. On the bench port that takes rows (SIMULATED): add to Fri 20,
  Move to Sat 21, Done, Remove, each seen in the week.
- Month cell words at 1366: Mon 23 "2 done · 45 m", Tue 24 "2 done · 30 m", Thu 26 "3 done · 25 m | 7 planned", Mon 30
  "Exam: Fixture paper two"; at 390: "2 done", "2 done", "3 done | 7 to do", "Exam". 0 kind marks in the cells; 7 of 7 word lines in
  an ink colour, 0 in the accent.
- Add step: Today, Week, Month at 1366 and Today, Week at 390: the field is visible when the view opens, 2 actions (the field, Enter),
  0 dialogs. Before: Week 2 presses and a drawer and a grammar; Month 2 presses and a menu and no field; Today 3 presses and a drawer.
- Trays (scrollHeight / clientHeight, then the last row inside the scroller after scrolling to the end): 1366: timetable 1134 / 566,
  margins 1226 / 578, follow-ups 1112 / 578; 390 (the sheet scrolls): timetable 1103 / 564, margins 1235 / 564, follow-ups 1221 / 564.
  Before at 1366: timetable 4 of 9 rows drawn, margins 3 of 14.
- Plan the day: Done on screen at the top and at the end of the scroll at both sizes; 0 parts past the sheet's edge; horizontal scroll
  0; no two sections overlap; sheet 560 px at 1366, 390 px at 390.
- Reads: 5 reads of state, today and attendance on open, 0 more in 6 s idle; 0 animations running under reduced motion.

### Design passes

- **Pass 1** (pictures `p1-*`): the seven columns showed, but a day head shrank in its fixed-height column and its words were drawn
  under the first block; the past days led with three "was planned" rows and the done rows fell below the fold; the week keys wrapped
  under the title and took 56 px from the columns; the month at 390 ran its words past the cell; the Plan the day foot let a row show
  under the Done key (the sheet body's 24 px foot padding).
- **Pass 2** (pictures `p2-*` and the spec's): the head never shrinks (`flex: none`); on a day gone the done rows lead; the keys stay on
  the title's line in the desk form; the month has short words for the phone and ellipsis inside the cell; the Done foot covers the
  padding; a margin row stacks in the narrow tray; the summary says "3 planned" on every day (the block itself says "was planned").
- **Pass 3** (final pictures): the free-slot words kept on one line; the quest's empty card replaced by one quiet line (its card was a
  box inside the sheet).

### Tests changed and why

- `week/__tests__/copy.test.tsx` was not edited; four new comments first used "missed" and "behind" (banned words of 20.6.7) and were
  reworded.
- `e2e/day-week.spec.ts` and `e2e/dayWeekHarness.ts` (new): the acceptance list above. `week/__tests__/kept.test.tsx` (new): kept
  rows, the schedule, the words of a day, the month's words, the add line on the null store, and add, move, done and remove on the bench
  port.
- `e2e/l03-day.spec.ts` was not edited; its intent held two changes: the foot line keeps the sentence "Press m on a planned block to move
  it." whole, and in the older frame the week grid now scrolls inside its own well (the add line and the not-kept line had made the 664 px
  canvas 4 px too short).
- Runs (30 Nov): `npx tsc -b` clean; `npx vitest run --maxWorkers=3` 215 files passed, 1 skipped, 4,463 tests passed, 3 skipped.
  Browser, one worker, ports 9091 and 5491: day-week, l01-month, l03-day, l04-today, day-fixes, design-reset, surfaces, shell-fixes,
  palettes and gallery: 200 passed, 2 failed (both l03-day, fixed as above), 1 skipped; then l03-day and day-week again: 37 of 37.
- The gallery's L03 entry gains a state at the end ("Week, kept rows and the schedule, editable"), so the indices `l03-day.spec.ts`
  uses are unchanged.

### Requests for the engine lane (route shapes)

The Day port's `logs` carries `{op, date, id?, to?}` and no text, and no adapter is registered, so nothing the owner adds, moves, marks
done or removes in the week is kept. One route family would make every key of this package real (an adapter fills `DayPort.day`,
`DayPort.logs` and `WeekPlanStore.add`; no view changes):

- `GET /api/mission/day/plan?from=YYYY-MM-DD&to=YYYY-MM-DD` -> `{rows: [{id, date, time: "HH:MM"|null, text, kind, status: "planned"|"done"|"carried"}]}`
- `POST /api/mission/day/plan` `{date, time?, text, kind?}` -> `{ok, row}` (the add)
- `PATCH /api/mission/day/plan/{id}` `{date?}` (move) or `{status: "done"|"planned"}` (done, undo) -> `{ok, row}`
- `DELETE /api/mission/day/plan/{id}` -> `{ok}`, kept for an undo like `/life/item/restore`

Stored in the plan state under the plan's lock (as `life` is), so voice, phone and window agree. Until then the views say "Not saved".

### Not verified

- The real engine's events for the owner's own week were not looked at (privacy): the rows were proved on invented events of the same
  shape as `germoney._event`.
- `scheduleRows` mirrors `build_day` as read on 30 Nov; exam mode changes the label of today's library block (today uses the engine's
  own blocks, so today is exact) but a coming day in exam mode shows the plain track label.
- The add, move, done and remove keys are proved only on the bench port; on the real app they say "Not saved" until the route exists.
- The seeded real-route spec (`e2e/real-day.spec.ts`) needs `WW_SANDBOX_SEED=study` and was not run (it reads the counters, which this
  package did not change). There is no 390 x 844 "before" picture of Plan the day (that probe failed to reach the key in the sheet).
- Exam mode on a coming day, and the Body and Close views, were not re-pictured.
