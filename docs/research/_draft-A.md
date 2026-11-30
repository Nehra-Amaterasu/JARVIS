# Package A (plan row V7): Aankhen's 3D plan and Teach

## 2026-11-30: the 3D plan as the main thing of Presence, Teach re-planned around making a recording

### The question

The owner's 28 Nov review, point 7: "The 3D plan is too small and confusing to read. In Teach he wants to make a recording, and
the phone recording system; Teach needs to be better planned." Plan row V7: the plan large and legible as the main thing; Teach
re-planned around making a recording and the phone recording flow. UI lane only; the engine was read, never edited.

### Causes, measured before any change

Built app (dist-e2e) under the v3 look, every route answered by invented rows (`e2e/aankhenHarness.ts`), `/ws/aankhen` a mocked
socket sending live (hardware-source) frames. Numbers from `e2e/aankhen-plan-teach.spec.ts`, phase `before`.

| Presence at 1366 x 768 | Before |
| --- | --- |
| The plan (the isometric FloorPlan, the "3D plan") | 274 x 111 px, in the THIRD tray (ROOM), 966 px from the left of the first tray |
| Share of the 1286 x 604 content area | 3.9 % |
| Smallest label on it | 6.2 px (an 11 px font in a 486 px viewBox drawn 274 px wide) |
| Labels drawn | 2 ("ESP32", "router"); the 5 zone rings had no name (names only after the drill), the 3 furniture boxes none |
| Legend | none |
| Prediction mark on the plan | none (the plan never showed where movement is predicted) |
| Overlap | the 5 rings are circumscribed circles (a ring is wider than its zone), so they overlapped each other |
| At 390 x 844 | the plan sat in the third tray, a closed sheet: 0 x 0 px until a pill was pressed |
| The 3D twin (behind the 3D key) | 529 x 216 px (14.7 %) in the first tray; its CSS2D labels 9 to 9.5 px; no keyboard path to orbit (OrbitControls, mouse only); its link rings shimmer with no reduced-motion branch |

| Teach at 1366 x 768 | Before |
| --- | --- |
| What it showed | tray 1 TEACH: the desk with three tabs (Mini drill, Phone, Train), the Mini drill tab open: a tile grid of places and Start at the foot; tray 2 PROGRESS: four rings, what is left; tray 3 CHECKS: the learned model |
| What to record | not shown: nothing said what to record or for how long |
| Routes called on load | GET minidrill, readiness, train2, zones |
| Engine routes never called | POST drill/plan (the "what to record" list), GET drill, drill/start, confirm, stop, record, sample, recal; GET/POST teach, teach/start, teach/label, teach/stop, learn/train; every phone and remote route; esp32-link (called elsewhere, Console) |
| Presses to a labelled recording | 2 (Start opens an unlabelled recording, then a place tile), with nothing in between saying what to do |
| Signal while recording | not shown in Teach: no word on whether the board's frames arrive |
| Requests in 6 s at rest | 0 (Presence 0, Teach 0); while recording 7 (the 1 s mini drill read) |

### What each engine route is (read in app/jarvis_app, read only)

| Route | Method | Fields the UI uses | Notes |
| --- | --- | --- | --- |
| `/api/aankhen/drill/plan` | POST `{minutes, zones?, fan?, seed?}` | `blocks[]: {idx, zone, activity, fan, seconds, kind: zone|empty, retry_of, prompt}`, `minutes` | "nothing started": a read in a POST. One plan per day by default (seed = day). Not GET as the briefing said. |
| `/api/aankhen/drill` | GET | (not used) `state, session, block, phase, remaining_s, done_blocks, passed, failed, history, waiting_for` | the guided drill's state; only lives while an in-app drill runs |
| `/api/aankhen/drill/start`, `/confirm`, `/stop` | POST | (not used) | the guided, spoken drill: the engine speaks each prompt and waits for ready/ok/redo answers; not wired here (see Decisions) |
| `/api/aankhen/drill/record`, `/sample`, `/recal` | POST/GET/POST | (not used) | the CLI's block-level API while the app holds the board |
| `/api/aankhen/drill/fan` | POST `{on}` | `ok, error` | the fan rocker (unchanged) |
| `/api/aankhen/minidrill` | GET | `recording, started, open{zone,name,t0,seconds}, spans[], dropped[{why}], seconds{zone}` | read once on mount, then every 1 s ONLY while recording (as before) |
| `/api/aankhen/minidrill/start` | POST `{fan}` | the view | records the real board; 400 unless the hub runs the ESP32 |
| `/api/aankhen/minidrill/tap` | POST `{zone|null}` | the view + `closed` | closes the open stretch, opens the next; null pauses |
| `/api/aankhen/minidrill/stop` | POST | the view with the last `closed` | saves the stretches (add_span) |
| `/api/aankhen/correct` | POST `{zone, seconds, confirmed}` | `name, seconds` | Right / No, I'm at (unchanged) |
| `/api/aankhen/narrate/sessions` | GET | `sessions[{day, session, folder, labelled}]`, `audio[]`, `job` | read once by the phone flow's step 6 and shared with "What is kept" |
| `/api/aankhen/narrate/label` | GET / POST `{audio, session}` | `job, summary` | the phone narration to labels (Whisper); polled 1.5 s only while a job runs (as before) |
| `/api/aankhen/train2` | GET / POST | `status, job, report.seconds[{name, have, need, missing}]` | "What is kept" reads `report.seconds`; Train unchanged |
| `/api/aankhen/teach`, `/teach/start|label|stop`, `/learn/train` (server.py) | GET/POST | (not used) | an older teach loop (labels desk/bed/walk/hallway/empty into recordings/teach-*.akr); the mini drill replaced it in the UI. Left unwired. |
| `/api/remote` | GET | `enabled, running, devices[], open_at[], urls[]` | read once by the phone flow's step 1 |
| `/api/remote/pair` | POST / DELETE | `code, url, qr_svg, expires_in` | on a press only |
| `/api/phone/*`, `/phone` | phone listener | (not callable from the desktop page) | the phone page: switches, Aankhen's reading (snapshot), talk, `POST /api/phone/hear` (voice turns for JARVIS). No Teach, no recording, no transmitter role. |
| `/api/esp32-link`, `/settings`, `/connect` | GET/POST | (not used here) | the board's Wi-Fi link; nothing about a phone transmitter |

**What "the phone recording system" is, exactly.** The engine's phone recording is the NARRATION drill (`aankhen/narrate.py`):
the laptop runs `python -m aankhen narrate record` (CLI only), which records the board and plays a sync chirp at the start and the
end; the owner walks his routine and says each place aloud into the phone's own voice recorder; the audio file is copied to the
laptop and `POST /api/aankhen/narrate/label` lines it up by the chirps and turns the words (Whisper) into labelled stretches. The
phone is a voice recorder there, not a sensor and not a radio transmitter. No route lets the phone act as a second Wi-Fi
transmitter, and no route lets the phone page start, tap or stop a recording. The UI adds no capture of any kind: it shows the
existing file-pick-and-label step and says the rest in words.

### What changed (files)

New:
- `app/ui/src/jarvis/senses/RoomPlan.tsx`: the plan, the mark, the note, the legend, label placement.
- `app/ui/src/jarvis/senses/TeachPlan.tsx`: the recording flow (4 steps) and the phone flow (6 steps).
- `app/ui/src/jarvis/senses/__tests__/plan-teach.test.tsx`: 14 unit tests.
- `app/ui/e2e/aankhenHarness.ts`, `app/ui/e2e/aankhen-plan-teach.spec.ts`: invented rows, the measuring part and 12 acceptance tests.

Changed:
- `PresenceView.tsx`: under v3 the trays are ROOM (plan or 3D twin, the note, the legend, the prediction strip), SIGNAL (source,
  sensing, fan, terrain, link) and READING (arc, motion tape), ratio 2.2 : 1 : 1; the strip under the plan names what the plan
  names; the fan control moved to the SIGNAL tray; key 3 swaps plan and twin, M does nothing under v3 (both forms are shown).
  The older look is unchanged.
- `TeachView.tsx`: under v3 the trays are RECORD, PHONE, MODEL (Train, four steps, what is left with Measure my room and First
  light, the learned rows), ratio 1.9 : 1.15 : 1. The older look is unchanged.
- `TeachDesk.tsx`: `PhoneRecording` and `TrainTab` exported, each with a `primary` switch (one accent key per view) and the
  sessions handed up once.
- `TwinStage.tsx`: the twin's host is focusable; arrows turn it (Shift for bigger steps), plus/minus zoom, 0 or Home resets.
- `twin/SpatialTwin.ts`: `orbitBy`, `zoomBy`; reduced motion holds the link rings steady and stops the flow along the link.
- `lib/teachTrain.ts`: `planDrill`, `DrillBlock`, `rowStatus`, `clock`, `signalWords`.
- `senses-v3.css`: the `aan3-` rules (prefix grep-checked unused under app/ui/src before use); the twin's labels at 11 px.

### Measurements after (phase final)

| | Before | After |
| --- | --- | --- |
| Plan at 1366 x 768 | 274 x 111 px, tray 3, 3.9 % | 615 x 352 px, tray 1 (651 px, the widest; trays 2 and 3 at 296), 27.9 % |
| Smallest label | 6.2 px | 11 px (zone names 13 px, board/router 12 px, PREDICTING 11 px caps) |
| Zones named | 0 of 5 | 5 of 5, plus ESP32 board and Router, furniture named when not a zone |
| Overlapping labels | rings overlapped | 0 (greedy placement; tests read `data-clear`) |
| Legend | none | one line pair: zone, board, router, the one Wi-Fi link, furniture, predicted movement |
| Mark | none | ring and dot with PREDICTING, the place and the engine's confidence; no board: no mark and "No board connected: no position is predicted."; simulated: "SIMULATED · PREDICTING" and "SIMULATED frames: the mark is generated, not measured." |
| Plan at 390 x 844 | 0 x 0 (closed sheet) | 334 x 288 px, first in tray 1 (only the view keys and the note above it), 46.7 % |
| 3D twin at 1366 | 529 x 216 px, labels 9 to 9.5 px | 615 x 404 px in tray 1, labels 11 px, keyboard orbit |
| Presses to a labelled recording | 2 | 1 (the plan's first place row is chosen when the plan arrives; Start opens the stretch on it) |
| Requests in 6 s at rest | Presence 0, Teach 0 | Presence 0, Teach 0 |
| Requests in 6 s while recording | 7 (GET minidrill) | 7 (GET minidrill) |
| One-off reads on opening Teach | minidrill, readiness, train2, zones | + POST drill/plan (a read), GET narrate/sessions (was read when the Phone tab opened), GET /api/remote |

### Test changes

- j03-senses: no selector changed. It runs under the older frame (`VITE_LOOK_DEFAULT=off`), whose markup this package did not touch.
- New unit file (14 tests) and new browser spec (14 tests: 2 measuring, 12 acceptance).

### Runs

All browser runs: built preview on 5521, sandbox on 9121, scratch `%TEMP%/jarvis-aan-e2e`, one worker; nothing on 8777 or 8778.

- `npx tsc -b`: clean.
- `npx vitest run` (whole suite): 218 files passed, 1 skipped; 4,506 tests passed, 3 skipped, 0 failed (main had 4,492; +14 here).
- `e2e/aankhen-plan-teach.spec.ts`: 14 passed (2 measuring, 12 acceptance), run before the last wording fix and again after it.
- `e2e/j03-senses.spec.ts`: 38 passed, no selector changed.
- `e2e/design-reset.spec.ts`, `e2e/gallery.spec.ts`, `e2e/surfaces.spec.ts`: 107 passed, 0 failed.
- Pictures (outside the repository): `%TEMP%/ui-aan-shots/before-*.png`, `p1-*`, `p2-*`, `p3-*`, `final-*`, numbers in `<phase>-measure.json`.

Design passes. Pass 1 (p1) found: the drawing used about 200 px of a 615 x 241 box (a 1.8 m shelf set the scale), "Predicting:
desk" wrapped one letter a line, the strip named the raw top zone while the plan said "not sure where", the arc in tray 3 drew
over its words, two accent keys at once in Teach (Start and Train, then Stop and Label it). Pass 2 (p2/p3) fixed those (heights at
0.55, the strip a wrapping row naming what the plan names, the fan to the signal tray, a shorter legend, Train and Label it plain
keys) and then found the prediction said three times, a tinted accent wash under the mark, lower-case furniture names and "Now:
Next: ..."; the final set fixes those.

### Engine requests (exact route and field)

1. `POST /api/aankhen/drill/plan`: add `done: bool` (or `kept_s`) per block, from the labelled recordings of earlier days, so
   "Done" is not "in this recording only".
2. A list of recordings: `GET /api/aankhen/recordings` -> `[{kind: minidrill|drill|narrate, day, folder, spans, seconds, labelled}]`
   (today only narration sessions are listed, by `/narrate/sessions`).
3. Relabel a saved stretch: `POST /api/aankhen/minidrill/relabel {recording, t0, zone}` (today a stretch keeps the place tapped).
4. Start and stop a narration session from the app: `POST /api/aankhen/narrate/record {action: start|stop, fan?, note?}` returning
   `{recording, folder, started}` (today only `python -m aankhen narrate record`).
5. A Teach screen on the phone page: phone-listener routes `GET /api/phone/minidrill`, `POST /api/phone/minidrill/tap {zone|null}`,
   `POST /api/phone/minidrill/start|stop`, so the phone is "the thing he taps while walking".
6. The phone as a second radio transmitter: no route exists (`/api/esp32-link` knows one board link); it needs an engine design
   first (which device sends, at what rate, how the board receives it).

### Decisions taken on the owner's behalf

- The "3D plan" is read as the isometric floor plan (the default Plan form of the ROOM tray, which looks 3D). The WebGL twin stays
  behind a "3D" choice in the same big tray, larger, with 11 px labels and keyboard orbit.
- Zone outlines are the zones' own polygons from room.json, with names always shown (a map label, not a claim that anyone is
  there); before, rings were unnamed until the drill. The probability brightening still waits for the readiness check.
- With untrusted zones the strip under the plan says "Predicting: in the room, not sure where", as the plan and the twin do, so
  Right is off with its reason; "No, I'm at..." still labels where he is. Before, the strip named the raw top zone while the twin
  said "not sure where".
- A recording for a chosen plan row uses the mini drill (start + tap on one press), not the engine's guided spoken drill
  (`/drill/start`, `/confirm`), which runs the whole plan in order with spoken prompts and its own quality checks; wiring that is
  a larger job (its phases, confirm answers, a poll while it runs) and is left for the owner to ask for.
- The fan rocker moved from the prediction strip to the SIGNAL tray under v3.
- The phone flow describes the narration as it exists (the phone's own voice recorder, outside JARVIS). This is a microphone
  recording made by the phone; the UI adds none and proposes none, but the owner should know the engine's phone flow is audio.

### Not verified

- The real board, a real mini drill recording, a real narration labelling: every number above is from invented rows and a mocked
  socket in the sandbox preview, never from port 8777.
- The real room.json: label placement was checked on the six-zone fixture and the three-zone gallery room; a room with many more
  zones may push optional furniture names off (they are dropped, never overlapped) or move zone names onto leader lines.
- The 3D twin's look in a real GPU session beyond the WebGL context the test opens; reduced-motion shimmer is read from code, not
  measured on screen.
- The phone pairing QR on a real phone.
