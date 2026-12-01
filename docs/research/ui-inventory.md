# UI inventory: what is unbuilt, placeholder, gimmick or working

## 2026-12-01: three Study sentences that said something untrue

**Question.** The engine lane's check of the real store on 30 Nov (board request 34) named three places where a Study screen said
something the engine had not said. Why did each happen, and what is the smallest change that makes the screen say what is true?

**Findings.**

- **The review desk kept a refused question as accepted.** `ww/study/review/ReviewDesk.tsx` applied a decision on screen first and
  never read the engine's answer; its one message line is for screen readers only. The engine answers 400 "Give its marks first." to
  an Accept on a question without marks, so the desk showed "accepted" while the bank had nothing. The desk still answers at once, but
  a write the engine does not take now puts the question back as it was (a `restore` action in `reviewModel.ts`) and prints the
  engine's sentence on the strip under the header. The same check covers "Accept all certain".
- **The Coverage grid asked for a first paper beside "49 papers on file".** `PaperStrata.tsx` has one empty state for two cases: no
  paper at all, and papers that give no dot (a dot needs a question read from a paper that carries a year). With papers on file it now
  prints their count and what a dot needs.
- **A draft the owner's switch let stand said "Accepted by you".** The engine writes `accepted_by: "policy"` on such a draft; the
  mapper in `adapters/pyqExtras.ts` dropped the field. It is kept now, and the card says "Stands by your switch, not checked".

**Numbers.** Unit tests: 4,528 passed, 3 skipped, 1 failed (9 new tests in 2 files). The one failure is
`ww/focus/__tests__/views.test.tsx`, a test whose first track depends on the date; it fails the same way on the commit before this
change. `tsc -b` clean. No browser run: the three changes are covered by unit tests and the whole browser suite takes 28 minutes.

**Not done, and why.** The desk under the review is read again once, when a review that wrote something closes, not after every
write: the counts are covered while the review is open, and one read is up to 3,000 questions. The settle rule's sentence and its one
Undo key (routes R-92, R-93) are not on a screen yet. Not checked on the owner's real store: the served UI is rebuilt only when the
app is closed.

**What it changed.** Plan 08 row V25.

## 2026-11-30: inventory of unbuilt, placeholder and gimmick surfaces

**Question.** After the owner's 30 Nov direction (finish, do not rebuild; colour work stopped; slimmer keys that keep the raise;
frosted dialogs and drawers; finished side bar and nav bars; real window resize; reuse the Core face's dot matrix where a real value
exists; regroup the Console; remove the stock picture behind the room key), which surfaces of the two apps are unbuilt, placeholder,
gimmick, old look or working, and what should the build queue be? This answers rows V17 to V23 of plan 08 (round of 28 Nov).

**Method.** Read only. Walked the route and nav tables first (`app/ui/src/shell/ids.ts`, `shell/views/*.view.ts`,
`shell/v3/subprojects.ts`, `shell/hosts.ts`, `App.tsx`), then each registered view's v3 branch, its data hook or port, and the CSS
of the kit. Every claim below carries a file and line under `app/ui/src/` unless another root is given. Nothing was built, run or
measured in a browser; "inference" marks what was read from code and not seen on screen. No source file was changed.

**Status words.**
- WORKING: wired to a real route and drawn under the v3 look.
- PLACEHOLDER: a static plate, a WAITING or PLANNED line with no route, or a control that looks live but saves nothing.
- GIMMICK: decoration with no function (stock picture, decorative layer).
- UNBUILT: a nav entry or plan row exists, the screen or its data path does not.
- OLD LOOK: works, but a pre-v3 component mounted inside a v3 view.

A view can carry two words: the word that matters for the queue comes first.

### 0. The frame that actually opens

- `App.tsx:28` picks `AppV2` only when `shellV2Enabled()`; `shell/flag.ts:1-3` says the flag is OFF by default and is read from the
  fragment `shell=v2` or localStorage `app.shell`. The desktop host opens `http://127.0.0.1:{port}/#t={token}` with no shell flag
  (`app/jarvis_app/desktop.py:123`). So a fresh profile, or cleared storage, opens the legacy frame (`AppLegacy`, `App.tsx:104-133`:
  title bar, dock, `pages/*`, Mission) with a "new UI" key in its dock (`components/Shell.tsx:118`).
- Under the v2 flag, `shell/ShellV2.tsx:77` hands every render to `ShellV3` because the v3 look is on by default (`shell/look.ts`).
- Under v3 there is no key back to the classic frame: More holds only the view's own rows (`shell/v3/ShellV3.tsx:445-447`).
- Inference: the owner's profile has `app.shell=v2` stored (he reviews v3 pages). The legacy frame is still the default for anyone else
  and still ships: `pages/Core`, `Yaadash`, `Aankhen`, `Limbs`, `Connect`, `System` (`pageLoaders.ts:16-23`) and `germoney/MissionRoot`
  (`pageLoaders.ts:25-27`). All of it is OLD LOOK.

### 1. Surface table

The id table has 10 sections and 36 views (`shell/ids.ts:19-30`); all 36 have their own registration file in `shell/views/`, so the
`hosts.ts` fallbacks (legacy page, frame, "not built" plate, `shell/hosts.ts:24-66`) are reached only in tests. The spine groups them
as JARVIS (core, room, console), Aankhen (senses), Yadaash (memory) and Well Wisher (day, focus, study, tree, career), plus two extra
rows: Agents (planned) and Setup (`shell/v3/subprojects.ts:43-56`).

#### JARVIS, Aankhen, Yadaash

| Place | What it is (trays) | Status | How decided |
| --- | --- | --- | --- |
| core.talk | the dot-matrix face, conversation, voice path, health (`jarvis/core/CoreTalk.tsx:403-476`) | WORKING | v3 branch mounts `CoreOrb`; the hill-ring art `art.core.hill-ring` is only in the legacy `Stage` (`CoreTalk.tsx:228`, used at `:503`), not under v3 |
| core.sound | PLAY, SOURCE, RECENT (`jarvis/sound/SoundView.tsx:107-115`) | WORKING, UNBUILT parts | "Play a track by name" disabled, "Local music library" built but unverified (`jarvis/planned.ts:26,29`); alarms, timers, playlists, films (row V4 "Deck") have no screen |
| room.switches | wall box faceplate, day ring, board and log (`jarvis/room/RoomSwitches.tsx:51-97`) | WORKING, GIMMICK | a third-party product picture `art.room.faceplate` is drawn under the faceplate (`room/Faceplate.tsx:20,204`, `room.css:78` at 0.22 opacity, screen blend); the empty stamp says "Connect the board in Console" with no link (`RoomSwitches.tsx:67`) |
| room.rules | RULES, MODES, LOADS (`room/RoomRules.tsx:114-116`) | WORKING, PLACEHOLDER parts | Away mode and Energy use "coming", Modes at set times "roadmap" (`jarvis/planned.ts:50-56`) |
| senses.presence | ROOM plan or 3D twin, SIGNAL, READING (`senses/PresenceView.tsx:333-382`) | WORKING, GIMMICK | rebuilt 30 Nov; a dithered third-party picture `art.senses.spindle` sits behind the presence core and its "Teach it my room" key (`PresenceView.tsx:167,180`; `senses.css:240`) |
| senses.signal | SPECTRUM, MOTION, LEDGER (`senses/SignalView.tsx:140-142`) | WORKING | "More links" coming (`jarvis/planned.ts:41`) |
| senses.teach | RECORD, PHONE, MODEL (`senses/TeachView.tsx:106-113`) | WORKING, PLACEHOLDER tray | the PHONE tray has five WAITING lines with no route: relabel a stretch, list recordings, phone Teach screen, narration Start, phone as transmitter (`senses/TeachPlan.tsx:193,207,246,251,263`); "Measure my room" and "First light" open classic sheets (`TeachView.tsx:83-88`, OLD LOOK) |
| memory.recall | ASK, FOUND, HOLDS (`memory/Recall.tsx:275-301`) | WORKING | "Reminder alerts" coming (`memory/Reminders.tsx:102`) |
| memory.beliefs | REVIEW, LEARNED, CONFIRMED (`memory/Beliefs.tsx:146-184`) | WORKING | v3 prop passed (`memory/MemoryBeliefs.tsx:7`); contents not checked in depth |
| memory.people | FIND, PERSON, BASIS (`memory/People.tsx:91-116`) | WORKING | as above |
| memory.keep | EXPORT, DELETE, RECORDS (`memory/Keep.tsx:202-212`) | WORKING | "Delete a whole namespace" disabled (`Keep.tsx:157`) |
| console.health | FIX FIRST, DETAIL, ACTIVITY with 4 tabs (`console/Health.tsx:94-176`) | WORKING | live rows, fix keys, jobs; dock mode Command (`Health.tsx:65-71`) |
| console.events | LOG, SOURCES, NOTES (`console/Events.tsx:138-152`) | WORKING, near-empty tray | NOTES is one sentence (`Events.tsx:136,149`); the stream keeps 80 events (`Events.tsx:136`) |
| console.connections | CONNECT (6 tabs), DETECTED, STATUS (`console/Connections.tsx:112-127`) | WORKING, OLD LOOK | four of six tabs mount classic cards: Modules, Exports, Phone, Remarks (`Connections.tsx:191-196`); STATUS holds only five counts (`:56-60,123`) |
| console.hardware | REPORT, SWITCH, SETTINGS (3 tabs) (`console/Hardware.tsx:143-225`) | WORKING, OLD LOOK | Wi-Fi link and Firmware are the classic cards (`Hardware.tsx:248-251`); the classic Firmware card has its own Settings/Source tabs (`components/FirmwareCard.tsx:65-69`); the relays repeat Room (`Hardware.tsx:187`) |
| console.crew | STAFF, SAID, ROUTE (`console/Crew.tsx:112-140`) | WORKING, PLACEHOLDER tray | ROUTE draws the planned registry as plates (`Crew.tsx:134`, `console/model.ts:314`); agents that act are `jarvis.agents` "coming" (`jarvis/planned.ts:23`) |
| spine: Agents | a row that opens the planned pose (`shell/v3/subprojects.ts:49`) | PLACEHOLDER | runs nothing, says so |

#### Well Wisher

| Place | What it is (trays) | Status | How decided |
| --- | --- | --- | --- |
| day.today | START, EVIDENCE (`ww/day/today/TodayV3.tsx:153,182`) | WORKING read, PLACEHOLDER write | the add line uses `WEEK_PLAN` (`TodayV3.tsx:26,163`), which is the null store: every add answers "nothing was saved" (`ww/day/week/plan-store.ts:21-27`); the reminders callout answers PLANNED (`today/callouts/reminders.callout.tsx:11`) |
| day.week | PLAN, TIMETABLE, MARGINS (`ww/day/week/Week.tsx:400-408`) | PLACEHOLDER write | "adding, moving, done and remove save nothing" (`Week.tsx:356`); add goes to the null plan store (`plan-store.ts:23-27`), move, done and delete go through the Day port, whose only adapter is the null one (`ww/day/adapters/null.register.ts:12`; `ww/day/ports.ts:133` globs `adapters/*.register.ts`, and only `null.register.ts` exists) |
| day.month | MONTH, AHEAD, READING (`ww/day/month/Month.tsx:355-368`) | WORKING part, UNBUILT data | study minutes from the plan log and today's classes are LIVE (`month/live.ts:11-36`); month, day, intents, logs, reminders answer WAITING and Google PLANNED (`null.register.ts:8-15`) |
| day.body | SESSION, WEEK, REMINDERS (`ww/day/body/Body.tsx:255-267`) | WORKING, PLACEHOLDER tray | gym sessions are live (`Body.tsx:293-303`); "Class reminders" is a PLANNED plate (`Body.tsx:215`); reminders come from the null Day port |
| day.close | CLOSE, TOMORROW, LOGGED (`ww/day/close/Close.tsx:231-239`) | PLACEHOLDER write | "Plan tomorrow" saves to `NULL_PLAN` (`close/plan.ts:12-16`); the close capture goes to the null port's `logs` (`null.register.ts:12`). Row V15 names this screen |
| focus.start | SET, LENGTH, RULES (`ww/focus/FocusStart.tsx:147-203`) | WORKING | "Study lights" disabled (`ww/plannedFeatures.ts:194`) |
| focus.session | TIMER, BLOCK, PARKED (`ww/focus/CrucibleSession.tsx:162-185`) | WORKING | |
| focus.rest | REST, HELD, LOG (`ww/focus/FocusRest.tsx:42-80`) | WORKING | "Rest sounds" roadmap (`plannedFeatures.ts:200`) |
| focus.drill | QUESTION, PROGRESS, SET (`ww/focus/DrillScreen.tsx:317-331`) | WORKING | on the legacy bank adapter (`ww/focus/adapters/legacyBank.register.ts`) |
| study.papers | COVERAGE, PAPERS, DRAFTS, plus faces "Prepare" and "Exam dates" (`ww/study/papers/PaperDesk.tsx:247-404`) | WORKING, OLD LOOK face | "Exam dates" lazily mounts the classic `ww/study/Papers.tsx` (`PaperDesk.tsx:33,248,279`); Prepare is row V8, building |
| study.practice | PAPER, NOTES (`ww/study/generator/GeneratorDesk.tsx:348-369`) | WORKING | CIE practice papers, Paste a paper, GATE tier, Drafted questions planned (`plannedFeatures.ts:153-166`) |
| study.plan | TODAY, SYLLABUS, EXAMS (`ww/study/plan/PlanBoard.tsx:277-292`) | WORKING | not checked in depth |
| study.library | faces Classroom, Intake, Library (`ww/study/intake/IntakeDeskView.tsx:18-38`) | WORKING | Classroom first since 30 Nov; the Library face is the classic `ww/study/Library.tsx` with its own v3 trays STUDY, CONCEPT, FINDINGS (`Library.tsx:190-193`) |
| study.dmat | PRACTICE, PROGRESS, RULES (`ww/study/dmat/DmatBoard.tsx:164-174`) | WORKING | |
| tree.tree | wheel and tree over one graph (`ww/tree/TreeView.tsx:1-6,184`) | UNBUILT data | no adapter file in `ww/tree/adapters/` (only README.md); the null port makes every node OPEN or LOCKED and every write key off (`ww/tree/ports.ts:58-77`). Mastery drawn now would be decoration |
| career.pipeline | APPLICATIONS, THIS APPLICATION, AHEAD (`ww/career/v2/Runway.tsx:264-266`) | WORKING | |
| career.certs | SHELF, ONE, STEPS (`career/v2/Certificates.tsx:91-93`) | WORKING | |
| career.abroad | COMPARE, CHECKLIST, DATES (`career/v2/Abroad.tsx:234-236`) | WORKING | |
| career.money | BRIDGE, COSTS, RATE (`career/v2/Money.tsx:158-160`) | WORKING | |
| career.ladder | RUNGS, GOALS, REVIEW; ROLES, GAPS, ADD A ROLE (`career/v2/Ladder.tsx:216-223`) | WORKING, PLACEHOLDER key | "Plan this gap" disabled: the Day port has no write route (`Ladder.tsx:191`) |
| app.setup | SECTIONS, PANE, UNSAVED over 18 panes (`ww/setup/SetupV3.tsx:68-89`, `shell/v3/ShellV3.tsx:219`) | WORKING, PLACEHOLDER pane | the Connections pane is three disabled keys, one saying College mail and Classroom wait on a test (`ww/setup/sectionsPlan.tsx:146-160`), while the Library's Classroom shelf already connects through 19 routes (`ww/study/adapters/gcr.ts:2,24,162`): a stale placeholder. Harvester carries two planned plates (`ww/setup/Harvester.tsx:92-93`). Appearance offers three themes (`sectionsPlan.tsx:242-244`) beside the palette in More: two colour controls, against V16 |
| app.new | the gallery of every merged component (`shell/ids.ts:57-58`) | WORKING (internal) | |

#### Overlays and shared pieces

| Piece | Status | Evidence |
| --- | --- | --- |
| Palette (Ctrl+K), Shortcuts, What is coming | WORKING, opaque | `ShellV3.tsx:482-488`; `shell/shell.css:618-664` (`--surface-raised`, no blur) |
| Server offline sheet | WORKING, opaque | `ShellV3.tsx:489-496` |
| Twin settings, Measure, First light (CoreDrawer) | WORKING, opaque, classic insides | `jarvis/core/core.css:489-513`; `TeachView.tsx:82-89` |
| Well Wisher sheets and popovers | WORKING, opaque | `ww/kit/overlay.css:19-25,111-117` |
| v3 popovers (lamp pill, More, view chip) | WORKING, opaque by spec | `shell/v3/shell-v3.css:362-380` |

### 2. Ranked top 15 (importance to daily use)

Study and exam prep, day planning, Aankhen teach and presence, and console controls rank first, then finish work.

1. **Day plan writes do nothing** (Today add, Week add/move/done/remove, Close capture, Plan tomorrow). The screens look live and save
   nothing: `plan-store.ts:23-27`, `close/plan.ts:12-16`, `null.register.ts:12`, `Week.tsx:356`. Needs the engine's day-plan and log
   routes, then one adapter file each; no view change (`ports.ts:121-133`).
2. **Exam dates is the classic page inside v3** (`PaperDesk.tsx:33,279`); the owner named it (V15). Rebuild that face on the v3 trays.
3. **Aankhen to board link in one step.** The Wi-Fi link card is three levels down (Console, Hardware, SETTINGS tray, Wi-Fi link tab:
   `Hardware.tsx:192-197`), classic, and says nothing about which step failed (`components/Esp32LinkCard.tsx:58-105`). No link to it
   from Presence (`PresenceView.tsx:287-295`), Signal, Teach or Room (`RoomSwitches.tsx:67`). V20, V21.
4. **Console regroup** (section 5): 15 trays and 13 tabs over five views, two duplicates, two near-empty trays. V20.
5. **Teach PHONE tray**: five WAITING lines with no route (`TeachPlan.tsx:193-263`). Engine-gated; the UI part is to move the tray
   behind the record flow until a route lands, so the first screen is not half WAITING.
6. **Stock pictures out** (V22): `art.room.faceplate` under the Room faceplate (`Faceplate.tsx:204`) and `art.senses.spindle` behind
   the Presence core and its room key (`PresenceView.tsx:167`). Both are third-party pictures from the private art track. Replace with
   the room plan (`senses/RoomPlan.tsx`) or a dot glyph. One-line removals each.
7. **Slimmer keys** (V17): section 3. Seven separate key recipes, all 44 px tall.
8. **Setup Connections pane is stale**: says Classroom waits on a test while Classroom works (`sectionsPlan.tsx:147` vs `gcr.ts:162`).
   Replace with the real Classroom account status, or remove the pane.
9. **Tree has no data path**: null port only (`tree/ports.ts:58-77`). Ask the engine for the evidence route; until then keep the graph
   and do not draw mastery.
10. **Month shows only minutes and today's classes**; the rest is WAITING (`month/live.ts`, `null.register.ts:8-11`). Same engine
    gap as 1; V6 also asks for content-based day marks (section 4, candidate 11).
11. **Reminders are PLANNED in Today and Body** (`reminders.callout.tsx:11`, `Body.tsx:215`), yet a reminders route exists for the
    Classroom flow (`gcr.ts:72`, DELETE `/api/reminders/{id}`). Inference: a read route may exist; check with the engine lane.
12. **Classic cards inside Console**: Modules, Exports, Phone, Remarks, Wi-Fi link, Firmware (`Connections.tsx:192-195`,
    `Hardware.tsx:249-250`). Port them to v3 rows while regrouping (item 4).
13. **Frosted dialogs, drawers and side bar** (V18): every overlay is opaque (section 6). One shared `FrostedSurface` with the blur set
    inline, like `ShellV3.tsx:457`.
14. **Real window resize** (V2, V18): the host window is frameless with no resize handles in the page (`desktop.py:45-46`;
    `TopPlate.tsx:121-123` has only minimise, maximise, close). Needs host work plus edge grips.
15. **Sound becomes Deck** (V4): alarms, timers, playlists and films are UNBUILT; play-by-name is disabled (`jarvis/planned.ts:26`).
    Engine-gated; after 1 to 14.

Also decide (not ranked, a decision): the legacy frame is still the default without the stored flag (section 0). Either default the
flag on or retire `AppLegacy`; until then every OLD LOOK page above stays reachable.

### 3. Buttons (row V17)

**Where keys are defined: seven recipes, all 44 px tall.**

| Recipe | Where | Call sites (live code, no tests or gallery) | Visual height | Padding inline | Radius | Font |
| --- | --- | --- | --- | --- | --- | --- |
| `Button` (`.ww-btn`) | `shared/kit/Button.tsx:25-63`; CSS `shared/kit/clay.css:569-621,739-742` | 356 uses in 92 files | 44 (`min-height: var(--hit)`) for sm, md and lg alike, though the prop doc says "sm 36, md 40, lg 48" (`Button.tsx:9`) | 20 (sm 16, lg 28) | 999 (pill) | 14 (sm 13, lg 16) |
| `Segmented` (`.ww-seg`) | `clay.css:630-653` | 60 uses in 41 files | 44 option in a 4 px channel = 52 overall | 16 | 999 | 14 |
| v3 `Key` (`.v3-key`) | `shared/kit/v3/Keys.tsx:49-80`; CSS `shared/kit/glass.css:339-425` | 5 uses in 3 files (`LockedKey` 3) | 44, big 60 | 16, big 24 | 14, big 18 | 14, big 16 |
| shell key (`.s3-key`) | `shell/v3/shell-v3.css:77-99` | spine, top plate, dock | 44 | 16 | 14 | inherit |
| Console key (`.jx-key`, `ConsoleKey`) | `jarvis/console/console.css:109-139` | 15 uses in 8 files | 44 | 12 | 10 | 13 |
| Senses key (`.js-key`, `KeyBtn`) | `jarvis/senses/senses.css:68-81` | 20 uses in 5 files | 44 | 16 | 10 | 13 |
| Core key (`.jc-key`) | `jarvis/core/core.css:42-66` | Core and every CoreDrawer | 44 | 16 (sm 12) | 10 | 13 |

Plus the legacy `.btn` class: 201 uses in 50 files (136 of them `btn sm`), all in classic cards and pages.

**The raise and press today (v3 dark ground, `styles/design/v3/glass.css:74-75,115-117`):** rest
`-4px -4px 10px var(--hi), 6px 6px 14px var(--lo)`; hover `-5px -5px 13px, 8px 8px 19px` and `translateY(-1px)`; press
`inset 3px 3px 8px var(--lo), inset -3px -3px 8px var(--hi)`. `--hi` is white at 0.06 and `--lo` black at 0.6 on dark; white at 0.95 and
warm grey at 0.26 on light (`glass.css:216-217`). `.ww-btn` reads the same through `--elev-raised: var(--sh-raise)` (`glass.css:401-405`)
plus a 1 px rim. The press adds `translateY(1px) scale(.98)` (`clay.css:597`).

**Proposal (to measure on the specimen page before and after).** Keep `--hit: 44px` as the hit area; add a separate visual token.

| Token (new) | Desktop | Phone (`max-width: 700px` or `pointer: coarse`) |
| --- | --- | --- |
| `--key-h` (md) | 32 px | 40 px |
| `--key-h-sm` | 28 px | 36 px |
| `--key-h-lg` | 40 px | 44 px |
| `--key-px` inline padding md / sm / lg | 12 / 10 / 18 px | 14 / 12 / 20 px |
| `--rad-key` | 10 px (pill keys stay 999) | same |
| type | 13 px (sm 12, lg 14), weight 600 | 14 px |
| rest shadow `--sh-raise` | `-2px -2px 6px var(--hi), 3px 3px 8px var(--lo)` | unchanged |
| hover `--sh-raise-hover` | `-3px -3px 8px var(--hi), 4px 4px 11px var(--lo)`, lift 1 px | |
| press `--sh-press` | `inset 2px 2px 5px var(--lo), inset -2px -2px 5px var(--hi)`, down 1 px, scale .98 | |
| Segmented | channel padding 3 px, option = `--key-h`, so 38 px overall instead of 52 | |

Why these numbers: the shadow offsets today are about 14 to 32 percent of a 44 px key; scaling them by 0.6 to 0.65 keeps the same
proportion on a 32 px key, so it still reads as raised and pressed rather than flat. The hit area stays 44: give each key
`position: relative` and an `::after { content: ''; position: absolute; inset: calc((var(--key-h) - var(--hit)) / 2) 0; }` (6 px above
and below a 32 px key). `::before` is already taken by the hover shadow of `.ww-btn` and `.k-*` (`clay.css:86-90,588-591`) and by the
lit dot of `.v3-key` (`glass.css:392-399`), so the hit pad must be `::after`. Two keys closer than 12 px vertically would share hit
area: keep `grouped` keys (`Button.tsx:20-21`) at full 44 px, and keep the phone at 40 px visible.

**What would not follow a token change.** 325 declarations of a 36 to 60 px height or min-height in CSS (largest: `shell-v3.css` 19,
`room.css` 17, `senses.css` 16, `generator.css` 13, `core.css` 13, `papers.css` 12, `memory.css` 12, `career/v2/t2-views.css` 11).
Key ones: `.jx-key`, `.js-key`, `.jc-key`, `.s3-key` hard-code `min-height: 44px` (above); `.jr-kit .ww-btn { min-height: 44px;
padding: 0 14px }` and `.jr-gate .ww-btn` (`room.css:53,294`); `.v3-key[data-size='big'] { min-height: 60px }` (`glass.css:379`);
`.js-key-icon` and `.s3-iconkey` `width: 44px` (`senses.css:81`, `shell-v3.css:98`); the palette field input `height: 44px`
(`shell.css:687`); inline TSX `components/AwayModeCard.tsx:56,295` and `pages/Aankhen.tsx:556`. `--hit` itself is defined three
times (`styles/design/clay/primitive-scale.css:43`, `styles/design/v3/glass.css:171`, `ww/design/component.css:25`); 87 places read it,
which is why the proposal adds `--key-h` instead of lowering `--hit`.

### 4. Glyph matrix (row V19)

**How the Core face is built.** `jarvis/core/face.ts` holds a fixed 19 x 19 grid clipped to a circle, 277 dots (`face.ts:23-27`,
`FACE_CELLS` at `:39-49`), and one pure function per mode that fills a `Float32Array` field and an accent field (`faceField`). Levels come
only from a fresh mic or speaker frame (`orbLevel` `measured`), with attack 60 ms and release 280 ms (`face.ts:64-77`). `facePaint.ts`
paints a field onto one 2D canvas: the unlit grid in one fill, lit dots bucketed into 8 alpha steps per ink, so at most 2 x 8 + 1 fills
a frame (`facePaint.ts:8,21-70`); inks are read from token probes, no literal colour (`:11-18`). `CoreOrb.tsx` runs one
`requestAnimationFrame` loop capped at 30 fps (`CoreOrb.tsx:27`), no React render per frame, and stops when hidden, off screen
(IntersectionObserver), paused, in reduced motion or calm (`:11-14,29-40,226`). `FaceStill.tsx` draws one still with no loop.

**Reusable as is?** No. `paint()` imports `FACE_CELLS` and `FACE_N` (`facePaint.ts:3,23,36`), so grid size and the circle mask are
fixed, and the formations are keyed by Core's eight modes. What is reusable: the paint algorithm (alpha bucketing, token inks), the loop
rules, and the honesty rule. The kit already has a small SVG dot renderer, `DotGlyph` (`shared/kit/v3/Art.tsx:34-58`), with
`StateFigure`, `EmptyPose`, `DotLevel` and `DotRing` that light dots only for LIVE or SIMULATED finite values (`Art.tsx:223-226`).
Outside `Art.tsx` and tests they have 6 call sites in 4 files. Proposal: one `DotField` canvas component (props `cols`, `rows`, optional `mask`,
`field: Float32Array`, optional `accent`, `still`) generalised from `paint()` for anything over about 300 dots or anything live;
`DotGlyph` (one SVG circle per cell) for small still figures.

**Places where a glyph would carry a real value.**

| # | Component | Real value it would show | Source |
| --- | --- | --- | --- |
| 1 | Console Hardware SWITCH list | each relay: commanded on/off and board-confirmed vs sent | `console/Hardware.tsx:53-56,102-104`; `console/rows.tsx:100` |
| 2 | Room faceplate keys | eight channels: asked, confirmed at, unavailable | `room/model.ts:12,71`; would also replace the stock picture (V22) |
| 3 | Presence link row | frames per second, loss percent, age of last frame | `senses/model.ts:260-270`; `senses/forms.tsx:18` |
| 4 | Presence channel matrix | 51 subcarrier amplitudes as quarter fills | `senses/model.ts:277-281`; `forms.tsx:61` (already a dot row, could move onto `DotField`) |
| 5 | Teach four steps | room measured 0/1, quiet baselines n/2, drill days n/gate, held-out 0/1 | `senses/model.ts:329-341` |
| 6 | Presence plan zones | per-zone belief, only when zones are trusted | `PresenceView.tsx:231-233`; `lib/belief` |
| 7 | Console Health FIX FIRST | one state figure per row (fault, waiting, live) | `console/Health.tsx:101-113` |
| 8 | Console Health GPU | VRAM fraction as a dot ring | `Health.tsx:125`; `console/parts.tsx:147` |
| 9 | Console Events | 48-bucket event density, and per-source counts (today an ASCII bar) | `console/model.ts:425`; `Events.tsx:41,126` |
| 10 | Console Connections STATUS | counts by status: connected, installed, available, missing, planned | `console/model.ts:362`; `Connections.tsx:56-60` |
| 11 | Day Month cells | study minutes per day as dot density (V6: content, not a marker) | `ww/day/month/live.ts:26-31` |
| 12 | Day Body water | glasses logged of goal | `ww/day/body/WaterGauge.tsx:16` |
| 13 | Focus session | minutes elapsed of length (Start already draws one dot per 5 minutes) | `ww/focus/FocusStart.tsx:4` |
| 14 | Every empty or waiting line | lamp state and reason as `EmptyPose` instead of a text line | `console/rows.tsx:64`; `Art.tsx:192-205` |
| 15 | Senses motion tape | seven days of seen / paused cells | `senses/model.ts:252-256` |

**Where no real value exists, so a glyph would be decoration:** Tree mastery (null port, `tree/ports.ts:58`); Day and Body reminders
(PLANNED, `reminders.callout.tsx:11`, `Body.tsx:215`); the Crew route (a count of planned registry rows, `Crew.tsx:51-52`, real but
not a measurement); Sound library (unverified, `jarvis/planned.ts:29`); any background or tray ornament.

### 5. Console map (row V20)

**Current tree (depth: section > view > tray > tab > card > sub-tab).**

- Console (spine, under JARVIS with Core and Room: `subprojects.ts:44`)
  - Health: FIX FIRST (fault-first rows) / DETAIL (selected row, GPU dial, timings, three fix keys) / ACTIVITY (command answers, then
    tabs Jobs, Log, Wakes, Replies) (`Health.tsx:94-176`)
  - Events: LOG (filter, paged list) / SOURCES (counts, press to filter) / NOTES (one sentence) (`Events.tsx:138-152`)
  - Connections: CONNECT (tabs Brain, Detail, Modules, Exports, Phone, Remarks) / DETECTED (integration list) / STATUS (five counts)
    (`Connections.tsx:47-50,112-127`)
  - Hardware: REPORT (board rows, USB ports, Scan) / SWITCH (relays) / SETTINGS (tabs Wi-Fi link, Firmware, Pins; Firmware's classic
    card has its own Settings and Source tabs and a Tool output fold) (`Hardware.tsx:67,143-225`; `FirmwareCard.tsx:65-69,115-116`)
  - Crew: STAFF / SAID / ROUTE (`Crew.tsx:112-140`)

Counts: 5 views, 15 trays, 13 tabs inside trays, 6 classic cards, deepest path 6 levels (Console, Hardware, SETTINGS, Firmware,
Source, Tool output).

**Duplicates and near-empty.**
- Relays: Hardware SWITCH (`Hardware.tsx:179-189`) and Room Switches (`RoomSwitches.tsx:59-69`) send the same command
  (`Hardware.tsx:262`, the note at `:187` says so).
- Logs: Health ACTIVITY Log and Wakes and Events LOG are two readings of what JARVIS did; Events keeps 80 events (`Events.tsx:136`).
- Phone: Console Connections Phone tab (`Connections.tsx:194`), Setup Phone pane (`ww/setup/SetupPage.tsx:202`,
  `sectionsPlan.tsx:217-238`) and Teach PHONE tray (`TeachView.tsx:110`): three places for one device.
- Brain: Connections Brain tab (`Connections.tsx:144-186`) and the GPU and BRN rows in Health DETAIL (`Health.tsx:125-132`).
- Near-empty trays: Events NOTES (one sentence), Connections STATUS (five numbers), Crew ROUTE (planned items only).

**Proposed regrouping (two levels at most: section, then view; no tabs inside a tray).**

| View | Holds | Comes from |
| --- | --- | --- |
| Status | faults first with detail and fix keys; jobs; a single activity list (log, wakes, replies, events) with the Events filter | Health + Events |
| Board | the board link card first (link chosen, address tried, which step failed and the one fix: V21), board report, USB scan, firmware, pins | Hardware REPORT + SETTINGS; relays leave for Room |
| Brain | model choice and restart, voice modules, unprompted remarks, wake word (planned) | Connections Brain, Modules, Remarks |
| Links | detected integrations with detail, exports, phone pairing (one place; Setup Phone and Teach link here) | Connections Detected, Exports, Phone |
| Crew | staff and what they said; the route moves to "What is coming", which already exists (`ShellV3.tsx:484-488`) | Crew |

**Where Aankhen should link straight to the card it depends on.** Presence SIGNAL tray, beside the link vitals
(`PresenceView.tsx:287-295,368`); Signal LEDGER tray (`SignalView.tsx:142`); Teach RECORD when frames are not arriving; Room's empty
stamp (`RoomSwitches.tsx:67`). Today the Hardware tab is local state (`Hardware.tsx:59`, `useState(initialTab)`), so no hash can open
the Wi-Fi link tab; the hash router knows only `#section/view` (`subprojects.ts:115-129`). Either make the link card its own view
(`#console/board`) or extract it as one component drawn in both places.

### 6. Frosted glass, nav, resize, the stock picture (rows V18, V22)

**Where the pieces are.** Side bar: `shell/v3/Spine.tsx` (and the phone `TabBar`), styles `shell-v3.css:107-260,576-597`. Top bar:
`shell/v3/TopPlate.tsx` (drag region and window keys at `:64,121-123`), `shell-v3.css:292-461`. Dock: `shell/v3/Dock.tsx`,
`shell-v3.css:468-489`. Popovers: `shell/v3/Popover.tsx`, `shell-v3.css:362-398`. Tray sheets on the phone: `shell/v3/Sheets.tsx`,
`shell-v3.css:616-641`. Palette, shortcuts, roadmap and offline sheets: `shell/shell.css:618-705`. Drawers: `jarvis/core/CoreDrawer.tsx`
with `core.css:489-517`; `shared/kit/Drawer.tsx`; `ww/kit/Drawer.tsx` with `ww/kit/overlay.css:19-117`; `ww/day/drawer/DayDrawer.tsx`;
`ww/day/ledger/LedgerDrawer.tsx`; `ww/overlays/*`. Dialog: `.k-dialog` (`clay.css:491-502`).

**Blur today.** Only the shell ground is frosted, and its blur is set inline: `ShellV3.tsx:456-457` with `--glass-filter: blur(48px)
saturate(0.6) brightness(0.7)` dark, `brightness(1.25)` light (`styles/design/v3/glass.css:65,208`), and only when the host window is
translucent (`ShellV3.tsx:452`). The kit's `.v3-ground` sets it in CSS (`shared/kit/glass.css:52-60`). Every popover, sheet, drawer
and dialog is opaque: popovers by spec (`shell-v3.css:362`), sheets and the palette on `--surface-raised` (`shell.css:625-647`),
CoreDrawer on `--surface-ground` (`core.css:508`), Well Wisher sheets on `--surface-3` (`overlay.css:25,117`). The old Aankhen tiles
the owner likes are `styles/aankhen.css:119-151`: 12 px blur, saturate 185 percent, a thin fill, a lit 1 px rim drawn with a masked
pseudo-element, a refract tier, and a flat fallback when frames drop or reduced transparency is asked.

**On the stripped declaration.** Not confirmed for this Vite build: `app/ui/dist/assets` (age not checked) has the property in nine
CSS chunks and the unprefixed form in three of them. Setting it inline, as `ShellV3.tsx:457` does, is the safe path
either way. Inference: the stripping note comes from another project's Turbopack build.

**Fixed sizes and breakpoints that a free resize meets.**
- Host window: frameless, 1440 x 900 start, minimum 1120 x 720, `easy_drag` off (`app/jarvis_app/desktop.py:45-47`). No page code
  starts a resize (no resize call or edge grip anywhere under `app/`), so edges and corners cannot resize: row V2 needs host work.
- Spine 184 px, rail 64 px (`shell-v3.css:30,208`), folding by itself under 1420 px (`ShellV3.tsx:85`); top plate slim under 760 px
  tall (`ShellV3.tsx:87`); phone layout at 700 px (`shell-v3.css:207,256,576`); top plate container query at 1060 px (`:457`).
- Trays are `a fr b fr c fr` with no `minmax` (`Zones.tsx:42`, `shell-v3.css:499`), while the comments assume a 288 px minimum third
  tray (`ShellV3.tsx:78-84`); between 701 and about 1120 px wide (a browser, or a host minimum lowered later) trays can fall under it.
- Fixed panels: CoreDrawer 560 px (`core.css:492`), sheet 580 px (`shell.css:638`), palette 640 px, the presence art box 260 x 196
  (`senses.css:240`), Events rows assumed 26 px (`Events.tsx:19`), Focus Start switches at 1100 px (`FocusStart.tsx:58`), Presence and
  Room ratios tuned to 1366 x 768 (`PresenceView.tsx:334-339`, `room.css:7`).
- 92 `@media (min|max-width: Npx)` rules in 57 CSS files; the legacy `styles/*` (20) and `germoney/*` (12) hold 32 of them.

**The stock picture (V22).** Two third-party pictures from the private art track (`app/ui/src/art/private-local/`, git-ignored by
`app/ui/src/art/.gitignore:2`), both drawn at 0.22 opacity with a screen blend:
- `art.senses.spindle.png`, behind the Presence core panel that holds the "Teach it my room" key (`PresenceView.tsx:167,180`;
  `senses.css:240-243`; id in `senses/model.ts:380`). This is the one in Aankhen.
- `art.room.faceplate.webp`, under the Room wall-box faceplate and its keys (`room/Faceplate.tsx:20,204`; `room.css:78-81`). Inference:
  if "the room button" meant Room's keys, it is this one.
Both are listed as centrepieces (`art/centrepieces.ts:8-9`) and as `private-only` with no licence in `art/art-manifest.json:98-115`.

### 7. Not checked

- Nothing was opened in a browser or the app; no screenshot, no measurement of sizes, scroll or contrast.
- Memory Beliefs and People, Study Plan, Ledger and Tonight views, Career views: trays read, behaviour not traced.
- Sound in depth (`jarvis/sound/*`): only the planned registry and tray names.
- Mission (`germoney/*`) and the legacy `pages/*`: only that they are the legacy frame.
- Whether the owner's stored profile really has `app.shell=v2` (inferred from his review of v3 pages).
- The engine side of every WAITING: whether a route exists that the UI simply does not call (reminders flagged as possible).
- `shared/kit/Drawer.tsx`, `ww/kit/Drawer.tsx`, the Day and ledger drawers: backgrounds read from the kit CSS only.
- Call-site counts are text matches on `.tsx` files (excluding tests, gallery, `_kitchen`, `_lab`); a re-export or alias may be missed.

**What it changed.** The queue for wave V is ordered by section 2, not by page: the Day write path first (engine request plus adapter
files), then Exam dates, the Aankhen-to-board link with the Console regroup, the two stock pictures, and the key token, before any
further page rebuild.
