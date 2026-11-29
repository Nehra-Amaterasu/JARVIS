## 2026-11-30: the Library opens on one workflow (connect, sync, read, send), accounts in one dropdown, every Classroom tray reachable (plan row V9)

**Question.** The owner's review of 28 Nov, point 10, of the Library: "The Classroom part cannot be scrolled. A new user would not understand the Library: better workflow. Classroom accounts as a dropdown." Plan row V9: one clear workflow for a new user (connect, pull, read, send to papers), accounts as a dropdown, the Classroom trays scroll. What made each true, what changed, and what the browser measures now.

### What we found (causes)

Measured on the built app (dist-e2e of this worktree at 82e08b4) under the v3 look, at 1366 x 768 and 390 x 844, with every `/api/mission/gcr` route answered by invented rows (`e2e/libraryHarness.ts`: 14 courses, 30 files, 18 assignments, 9 announcements, 8 calendar entries, accounts `main` LIVE and `college` WAITING). Pictures: `%TEMP%/ui-lib-shots/before-*.png`; numbers: `before-1366.json`, `before-390.json` (a one-off diagnostic spec, removed after the run).

- **Scrolling, the tray itself.** On the build the owner reviewed, a tray body did not scroll at all: `.s3-body` was a flex column with no overflow inside a tray with `overflow: hidden`. The shell fixed that on 28 Nov at 13:26 (commit 8445e7a, `shell-v3.css`, "THE TRAY BODY SCROLLS"), the same day as the review. On 82e08b4 every Classroom tray body scrolls at 1366: COURSES 3634 / 566 px (scrollHeight / clientHeight), FILES 2614 / 566, READER with a 40-paragraph note 1479 / 566, DUE 1342 / 566, ASSIGNMENT 824 / 566, and the last row of each is reachable.
- **Scrolling, what was still unreachable or buried.**
  - The announcements showed 3 of 9 and the calendar 5 of 8, then a line of text "and 6 more" with no key: the 4th announcement on and the 6th entry on could not be read anywhere. The faults of a sync were capped the same way (5, then "and N more").
  - In COURSES the list began under the fold: the face switch, the Files / Due switch, the link's state, two account rows of 108 px each with a key each, Sync now, Add account and Sync this course came first, so at 1366 the first course's top was at 655 px of a tray body that ends at 691 px. Nothing on screen said a list was there except a 24 px soft edge.
  - On the phone the first tray grows with its content (the column scrolls, by design): 14 course rows of 205 px made it 3,691 px tall, and the shell placed the Files and Reader pills after it (its fallback when a view places no `<PhonePeeks />`), so opening Files meant scrolling 3.7k px. The Files sheet had no way to change the course.
- **What a first-time user saw.** Study > Library opened on the Intake face: an empty ledger, "Waiting: Nothing brought in yet. Drop a folder, paste a list or import a calendar file above." The Classroom (the one source that brings files in without typing) was the third word of a segmented switch, or a plate at the bottom of the third tray (DOORS), on the phone behind a pill. Nothing said in what order to do things or what a step waits on.
- **Accounts.** Each account the engine lists was a row with its name, lamp, reason and its own key (Disconnect main, Connect college), and Add account was a separate key: 216 px for two accounts, on the plate and on the shelf.

### What we changed

- **The place opens on the Classroom face** (`intake/IntakeDeskView.tsx`): faces in the order Classroom, Intake, Library; `FIRST_FACE = 'classroom'`. Intake and the classic Library are one press away as before.
- **Four numbered steps at the top of the first tray** (`classroom/Flow.tsx`, new, `flow.css`, new): 1 Connect, 2 Sync, 3 Read, 4 Send to the paper desk. Each step has its name, a word for its turn (Done, Next, Waiting, Not available), one sentence of what it does or what it waits on, and its key where the key lives here. `flowSteps()` is pure and builds every sentence from the engine's answer: the state word, the names of the LIVE accounts ("Connected as main."), `synced_at` ("Last sync: 30 Nov 2026, 08:15."), the counts ("18 notes ready from 30 files", "Marked as papers so far: 6"). A step that cannot start says which step it waits on ("Waits on step 1: connect an account first.") instead of showing a key that would be refused. The step to do is the raised plate; the others are sunk wells; no colour says it. The engine's own line (state word and sentence) is always drawn in step 1, because a fixture sandbox says "Fixture mode" only there and fixture data is never shown as a real sign-in. The whole list keeps `data-component="classroom-link"`, with `classroom-counts`, `classroom-synced`, Sync now and Stop sync inside it, where the plate keeps them.
- **Accounts as one dropdown** (`classroom/LinkPanel.tsx`, `AccountPicker`): one native select labelled "Account" lists each account with its state in words ("main: connected", "college: not connected"; an engine that sends no list gets "Main account"), and "Add account…" is its last option, which opens the short-name field (same rule and refusal sentence as before) and Cancel. Only the picked account has a key: Disconnect for LIVE, Connect for WAITING or FAULT (aria-labels "Disconnect main", "Connect college"). The picked account's own lamp line is drawn only when it adds something to the link's line. The plate on the Intake face uses the same picker.
- **"and N more" is a key** (`MoreKey`): faults, announcements and calendar entries open in full in place ("and 6 more" / "Show fewer", `aria-expanded`), so their last row is reachable in the tray's own scroll.
- **The Read step happens in one tray**: Files has its own Course select ("Every course" and each course), bound to the same chosen course as the rows in the first tray; on the phone the Files sheet can change the course without the long list.
- **The phone pills sit above the course list**: the shelf places `<PhonePeeks />` after the steps and the Files / Due switch, so Files and Reader are reachable without scrolling past the courses.
- **Shorter sentences after pass 1**, and the counts and Sync now share one row.

New class prefix: `lbw-` (library workflow): `lbw-wrap, lbw-flow, lbw-step, lbw-n, lbw-main, lbw-name, lbw-turn, lbw-say, lbw-vis, lbw-link, lbw-acct, lbw-acct-row, lbw-acct-pick, lbw-acct-state, lbw-row, lbw-more, lbw-course, lbw-head, lbw-h`. No `lbw-` name existed under `app/ui/src` before (grepped 30 Nov). The `cr-` names are shared with the Career page, so none were added.

### Measured (spec `e2e/library-flow.spec.ts`, 11 tests, all passed; invented rows)

1. **Causes:** above.
2. **Every tray scrolls its own body, last row reachable** (scrollHeight / clientHeight, scroller):
   - 1366 x 768: courses 3746 / 566 (`.s3-body`), files 2691 / 578, reader 1479 / 578, due 1342 / 578, assignment with all 9 announcements and 8 calendar entries open 1399 / 578; last row reachable in all five.
   - 390 x 844: courses 3866 / 596 (the page column `.s3-zones`, by the shell's phone design), files 2675 / 460, reader 2371 / 460, due 1342 / 460, assignment 1569 / 460 (sheet bodies); last row reachable in all five, its bottom above the tab bar and the dock (last course at 690 px, floor 714 px).
3. **Workflow:** the place opens with the Classroom radio checked and the four steps first, in order top to bottom. Nothing connected: step 1 "Next" with "Pick an account, then Connect. Google asks you to approve in your browser; the app can then read your Classroom courses and files."; steps 2 to 4 say "Waits on step 1: connect an account first." and "Waits on step 2: sync first." At 1366 all four steps are on screen with no scroll (step 4 ends at 656 px, the tray body at 691 px). Switched off: step 1 PLANNED with the engine's sentence and no key or select anywhere in the steps. Connected and synced: "Connected as main.", "Last sync: 30 Nov 2026, 08:15.", "18 notes ready from 30 files. Pick a course and a file in Files, then Read note.", "Waits on step 3: choose a file. Marked as papers so far: 6."; counts "14 courses, 30 files, 18 notes, 6 papers, 1 fault".
4. **Accounts:** one combobox named "Account"; options `main: connected`, `college: not connected`, `Add account…`; one key in the picker (Disconnect main); ArrowDown moves to college and the key becomes Connect college; Tab reaches the key and Enter sends `POST /connect {"account":"college"}`; Add account shows the field, refuses "Bad Name!" with the rule sentence, Enter on "lab-2" sends `POST /connect {"account":"lab-2"}`. Every option fits its box: widest 141 px of 151 px room at 1366, 148 px at 390.
5. **Nothing lost** (each checked in the spec, both sizes):
   - stale copy and Also in: on the file row and in the reader (FILES tray, unchanged);
   - a stopped sync: "Stopped. Stopped after 3 of 14 courses ..." in step 2, and all 7 faults behind "and 2 more";
   - the due panes (DUE list, ASSIGNMENT detail, counts, Open / All) and a reminder made and removed (`DELETE /api/reminders/...`): Due view, unchanged except the "and N more" keys;
   - the export door: Send to paper desk on a paper shows the engine's sentence (READER tray, unchanged), and step 4 turns Next once a file is chosen;
   - Sync this course: first tray, above the course list; subject mapping and the include switch: each course row, unchanged;
   - the Intake desk with its Classroom plate (now with the same dropdown) and Open the shelf: the Intake face; the classic Library (concept, node, findings): the Library face.
6. **No timer polling:** opening reads `GET /status`, `GET /courses`, `GET /files` once; 0 requests in the next 6 s idle. No timer was added: `__tests__/timers.test.tsx` passes unchanged (it scans every study source, so it covers `Flow.tsx`).
7. **Reduced motion** leaves 0 running animations; no sideways page scroll at 390 (scrollWidth minus clientWidth 0) in every test; nothing under the tab bar (item 2).

### Design passes

- **Pass 1** (`p1-*`): step 1 said the state three times when LIVE (its sentence, the link's lamp line, then the same lamp line again for the picked account); step sentences ran two or three lines; at 1366 nothing below step 3 was visible and the course list was two screens down; the "and N more" key stretched the full width of its list and read as the main action; on the phone the Files sheet could not change the course.
- **Pass 2** (`p2-*`): shorter sentences; counts and Sync now on one row; a course select at the head of Files; the picked account's line only when it adds something; the "and N more" key at its own width. Found: "college: not connected" was cut to "not connecte" inside the select (189 px beside its key), and with nothing connected step 4 ran 6 px under the tray's edge.
- **Final:** the select's inline padding is 10 px before the words and 4 px before the arrow (the kit's 16 px each side was the 18 px short), with a spec check that every option fits; a lone account in the link's state no longer repeats the link's line. Pictures: `library-*`, `workflow-empty-*`, `workflow-off-*`, `accounts-*`, `accounts-add-*`, `tray-*-end-*`.

### Test changes

- New: `app/ui/e2e/library-flow.spec.ts` (11 tests), `app/ui/e2e/libraryHarness.ts` (invented rows), `app/ui/src/ww/study/classroom/__tests__/flow.test.tsx` (11 tests).
- `classroom.test.tsx`: the plate's keys per state lose "Add account" (an option now); the accounts block tests the dropdown (labelled select, options in words, one key for the picked account, Add account and Cancel, an engine with no list); the faults key opens the rest; the face test checks the order Classroom, Intake, Library and that the place opens on Classroom with its four steps.
- `due.test.tsx`: the announcements' "and 1 more" key opens the fourth.
- `classroom-shelf.spec.ts`: Add account is picked from the dropdown instead of a key.
- `intake-store.spec.ts`, `real-intake.spec.ts`: press the Intake face after opening the place (it opens on Classroom now). `real-intake` needs the seeded sandbox and was not run.

### Runs (builder, worktree ui-lib, 30 Nov)

- `npx tsc -b`: clean.
- Unit, whole suite: 216 files passed, 1 skipped; 4,480 tests passed, 3 skipped (main: 4,463; +17 new or rewritten here).
- Browser, one worker, sandbox 9101, preview 5501: `library-flow` 11 passed; `classroom-shelf`, `classroom-due`, `y03-study` 39 passed; `design-reset`, `gallery`, `surfaces`, `intake-store` 111 passed. 0 failed.

### Engine requests

None. Every word on the steps comes from routes that exist: G-01 (state, reason, accounts, scopes, synced_at, counts, job), G-02 and G-03 with an account name, G-04, G-05, G-14, G-06 to G-13, G-15 to G-19. The words were checked against the engine's code (read only, `app/jarvis_app/routes_ww_gcr.py` lines 418 and 451): `papers` counts the files whose kind is paper, so step 4 says "Marked as papers so far", and `notes` counts the files that have a note, so step 3 says "N notes ready from M files". How many were already sent to the paper desk has no count in G-01; step 4 does not claim one.

### Not verified

- The owner's real Classroom, accounts and files: only invented rows of the same shape, through mocked routes. `real-classroom.spec.ts` was not run (it needs the seeded sandbox and the brief said not to); it reads `classroom-link`, `classroom-counts`, `classroom-synced` and the sync keys, which the steps keep inside `classroom-link`.
- Whether the owner's "cannot be scrolled" was only the tray body fixed at 13:26 on 28 Nov: his build at review time is not known here.
- The older frame (look=off) was not pictured by this package; `classroom-shelf` and `classroom-due` run it.
- At 1366 x 768 with everything connected, step 4's last line sits at the tray's soft edge and the Files / Due switch is one scroll down the first tray (it was the second control before).
- The five palettes other than the default; light and dark grounds were not pictured separately.
- Opening the place on Classroom instead of Intake is a product choice made here from the review; it is one constant (`FIRST_FACE`) if the owner wants Intake first.
