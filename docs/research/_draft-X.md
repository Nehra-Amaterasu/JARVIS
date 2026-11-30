## 2026-11-30: package X (plan row V15): no tint over the screen; Exam dates and Plan tomorrow rebuilt under v3

### The question

The owner, 30 Nov, his whole message: "i dont like ui, its gimiicky tints over screen. exam dates screen, plan tomorrow scree, fix
them. make ui". Redirect the same day (through the coordinator): colour is decided last, so no palette design work; JARVIS defaults to a
plain black look and Well Wisher to a plain white one, true neutral greys, no hue in grounds, trays, controls or scrims; the rebuild of
the two screens matters most; the kit's buttons are too fat (slimmest kit size there, 44 px hit area on a phone, the kit itself
unchanged); frosted glass behind drawers is wanted (a neutral blur, never a coloured wash; set inline).

### How it was measured

A new spec, `app/ui/e2e/no-tint.spec.ts` with `e2e/noTintHarness.ts`, on the built app (dist-e2e, `look=v3`, sandbox 9131, preview
5531, one worker, every route the screens read mocked with invented rows). Five screens (Study > Papers "Exam dates" face, Day > Close
with "Plan tomorrow" open, Day > Today, Core > Talk, Console > Health) at 1366 x 768 and 390 x 844, each on its own ground and on the
other (the other ground is forced with `data-ground` on `<html>`, a test-only switch glass.css already honours). For each picture: the
computed ground, tray, raised key, ink and primary-key fill with their HSL saturation; real pixels from the screenshot (ground beside
the first tray, the tray's top corner, a key at rest, the sheet, the dimmed screen); the share of all pixels within RGB distance 40 of
the accent (and of the primary key's fill when that is a colour); the share of pixels with HSL saturation over 20 percent ("chroma");
the open scrim's colour and filter. Pictures: `%TEMP%/ui-tint-shots/{before,p1,final}-<screen>-<ground>-<width>.png` (60 files) and
one readings JSON per screen and set.

### Inventory: what put colour over or under the screen (before)

| Where | What | Effect |
| --- | --- | --- |
| `app/ui/src/shell/v3/palettes.ts:193` | `DEFAULT_PALETTE = 'moss'` | the whole app on a green ground |
| `palettes.ts` MOSS (lines 80-98) | dark ground `#0f130d` / tray `#171c14` / key `#20261c` / ink `#eef1e4`; light `#e3e7d9` / `#f0f3e9` / `#f6f8f1` / `#12160e` | HSL saturation 15 to 33 percent on every surface |
| `palettes.ts` MOSS light `lo` / `lot` | `rgba(58, 70, 40, .26 / .32)` | the soft-key shadows themselves were green |
| `styles/design/v3/glass.css:390` (section 5) | `--accent-fill: var(--accent)` | every primary key a slab of accent (Today's "Start a block": 2.2 percent of the screen olive) |
| `jarvis/core/core-v3.css:159` | `.jc3-wake { background-color: var(--accent) }` | Core's "Wake JARVIS" filled with the accent |
| `shell/v3/shell-v3-tokens.css:22` | `--accent-hi: var(--accent)` | the old kit's primary hover in accent |
| `styles/design/clay/semantic.css:50,89` (`--p-scrim-light` `rgb(23 23 23 / .55)`, `--p-shadow-black-62`) | the drawer scrim | a 55 to 62 percent grey film over the whole screen behind every drawer |
| `shell/v3/shell-v3-tokens.css:25,36` | `--s3-scrim` `rgba(0,0,0,.45)` dark, `rgba(22,22,20,.32)` light | a warm grey film behind the shell's phone sheets |
| `shell/shell.css:553,585` | `--accent-wash: color-mix(accent 12 %)` | defined, read by no stylesheet (grep: no `var(--accent-wash)`): inert |
| `ww/design/themes/workspace.css:25-28` | surfaces mixed with the accent | overridden under the shell (`.s2 .ww-centre { --tint: 0% }`): inert |
| `shell/v3/shell-v3.css:547` | `linear-gradient` | a mask for the tray's soft edge, not a colour: kept |
| `shared/kit/glass.css:58` | `backdrop-filter` on the ground | opaque in a browser (`data-window` not translucent): no tint |
| `shell-v3-tokens.css:63` `--acc-soft` | ink at 8 percent | neutral: kept |
| Exam dates (`ww/study/Papers.tsx` inside the desk) | `Banner` and `Planned` boxes | 1 px hairline boxes (the tentative note, the missing-sheet note) |

The palettes as data (HSL saturation in brackets, ground / tray / key / ink):

| Palette | Dark | Light |
| --- | --- | --- |
| Amber | #0c0c0d (4.0) / #161617 (2.2) / ink #ededea (7.7) | #f1f0ec (15.2) / #faf9f6 (28.6) / ink #161614 (4.8) |
| **Neutral (new default)** | #0e0e0e (0) / #171717 (0) / #212121 (0) / #ededed (0) | #efefef (0) / #f9f9f9 (0) / #fdfdfd (0) / #161616 (0) |
| Moss (old default) | #0f130d (18.8) / #171c14 (16.7) / #20261c (15.2) / #eef1e4 (31.7) | #e3e7d9 (22.6) / #f0f3e9 (29.4) / #f6f8f1 (33.3) / #12160e (22.2) |
| Steel | #0b0d10 (18.5) / #14171c (16.7) / #1d2128 (15.9) / #e8ecf1 (24.3) | the dark set |
| Signal | #050505 (0) / #101010 (0) / #191919 (0) / #f3f3f1 (7.7) | #efefed (5.9) / #fafaf9 (9.1) / #ffffff (0) / #0b0b0b (0) |
| Navy | #0a1120 (52.4) / #111a2c (44.3) / #19233a (39.8) / #f2ede3 (36.6) | #efeae0 (31.9) / #faf7f1 (47.4) / #fdfbf7 (60.0) / #0f172a (47.4) |
| Press | #161412 (10.0) / #1f1c19 (10.7) / #282521 (9.6) / #ede7da (34.5) | #e6e2d7 (23.1) / #f3f0e8 (31.4) / #f8f6f0 (36.4) / #1a1712 (18.2) |

(HSL saturation runs high on near-white and near-black colours with a small channel spread, which is why a sage paper reads 22 percent:
the eye sees it as "a tint over the screen", which is what he said.)

### What changed (files)

New:
- `app/ui/src/ww/study/papers/ExamDates.tsx`, `exam-dates.css` (prefix `exd-`, unused elsewhere under src before this package)
- `app/ui/e2e/no-tint.spec.ts`, `app/ui/e2e/noTintHarness.ts`
- this file

Changed:
- `shell/v3/palettes.ts`: a NEUTRAL palette (the default): JARVIS's dark ground is a true near-black, Well Wisher's light ground a true
  white/light grey; every ground, tray, key, well and ink has three equal channels; shadows are black and white at an alpha. Its primary
  key is ink (`fill`, a new optional field): a light key on black, a dark key on white. The accent left is a small blue signal (dark
  `#5aa0ff`, light `#1f5fd1`): only lamps, the selected dot, a switch, a live value. Moss and the others stay as opt-in choices, untouched.
- `shell/v3/palette-css.ts`: `--accent-a` is `fill ?? accent`; the contrast pairs read the fill. `styles/design/v3/palettes.css`
  rewritten from the module (never by hand).
- `styles/design/v3/glass.css`: `--accent-fill` reads `--accent-a` (equal to `--accent` in every other palette, so nothing else moves);
  `--scrim` is `--v3-scrim`: black at .4 on the dark ground, .18 on the light (was 23,23,23 at .55).
- `shell/v3/shell-v3-tokens.css`: `--accent-hi` reads `--accent-a`; `--s3-scrim` is the same neutral `--v3-scrim` (the warm light one removed).
- `jarvis/core/core-v3.css`: the Wake key reads `--accent-a`.
- `shared/kit/Drawer.tsx`: under the v3 look the scrim is frosted: `backdrop-filter: blur(10px) saturate(0)`, set inline (the build strips
  it from CSS); saturate(0) drains the colour behind it, so it can never read as a coloured film.
- `ww/day/close/Close.tsx`, `close.css`: the Plan tomorrow drawer rebuilt (below).
- `ww/study/papers/PaperDesk.tsx`: under v3 the "Exam dates" face lazy-loads `ExamDates` (the old `Papers` page stays for the old frame);
  the first tray's job reads EXAM DATES on that face.
- `shell/v3/README.md`, `gallery/entries/v3-palettes.tsx` (seven sets), `__tests__/v3/palettes.test.ts`.

How the stored choice is handled: only the picker and the `palette=` fragment ever write `app.palette`. Nothing stored (everyone on the
old default) lands on Neutral; anyone who chose a palette, Moss included, keeps it. No stored value is rewritten.

### Job 2: Exam dates (before, measured on the 30 Nov build 0a6cdf7's code, picture `before-exam-dates-*`)

Wrong before: the old Papers page drawn inside the v3 tray without its frame's tokens: each paper row ran together as one line of text
("Fixture paper threeEnd14 Dec18 d"); the five rows in the engine's order (18 days above 6 above 33 above 2); the stage strip printed as
"●Bank0○Paper○Marks?Proficiencynot measured"; the tentative note and the missing-sheet note in 1 px hairline boxes; the detail cut at the
tray's foot (Practice below it, 1366 x 768); on the light ground 34.6 percent of the pixels coloured (sage), 42.6 at 390.

Now: one column in the first tray (job EXAM DATES): a summary sentence ("5 papers ahead; the next is Fixture paper two, in 2 days. Dates
marked tentative can move until the final sheet."), the kind filter, the list on ONE grid (date and time | paper and its kind |
days left in words: "today", "tomorrow", "in 6 days", "passed"), soonest first with its days in bold ink; the chosen row is the lit key
step with a 6 px accent dot. Below it the chosen paper: facts (Covered, Aim, Length, Marks) as four wells, the five stages in words,
topics by unit (the same topic chips, one tap moves a topic on), sheets, and Practice (question level, bank line, Practice paper, Add
questions, Open in Reader, New seed, saved line, queue line). A paper with no date says "no date" / "not dated" and the summary counts
it; no date is invented. Every reading and action of the old page is kept; its stage strip, banner and planned box are words now.

Requests, byte for byte, for open, pick the 2-day paper, tap its first topic, filter to CIE (sorted):
`GET /api/mission/bank/sub-p2`, `GET /api/mission/bank/sub-p3`, `GET /api/mission/exams`, `GET /api/mission/harvest/queue`,
`GET /api/phone/ww/harvest?subject=sub-p2`, `GET /api/phone/ww/harvest?subject=sub-p3`,
`POST /api/mission/exams/sub-p2/topic {"key":"sub-p2-t0","state":"learned"}`: identical on the old build (`before-exam-requests.json`)
and the new (`p1-`, `final-exam-requests.json`); the spec asserts the list.

Kept as it was: the store preselects the engine's first paper (`studyStore.loadExams`), so in the fixture (deliberately out of date
order) the chosen paper is the third row; with the engine's real date-ordered list it is the first. Changing it would change the requests.

### Job 3: Plan tomorrow (before, picture `before-plan-tomorrow-*`)

Wrong before: the tray's narrow width made the page call itself a phone, so at 1366 x 768 the drawer rose from the bottom across the
whole window, 85 percent high; each line a sage card of three full-width fields stacked (When, I will, For), 287 px a line; line 3 and
"Save the plan" below the fold at both sizes (no key on screen at first look); a 55 percent grey film over the rest; 59.8 percent of the
pixels coloured at 1366 light.

Now: the family of "Plan the day" (same sheet, `dy-sheet` 560 px, the `pday-` sections and pinned foot, the `dadd-` 44 px wells): a side
sheet from 700 px of window up, a bottom sheet below; three numbered lines, each on one grid When | I will | Minutes (at a phone's width
When on its own row); an example only on line 1; Cancel and "Save the plan" pinned at the foot, on screen at both sizes; Enter moves to
the next field and saves on the last; Escape closes; focus returns to the key that opened it; the store's answer is said in the foot.
Saved exactly as before: `PLAN_STORE.save(tomorrow, planRows(drafts))` (the null intent store: "nothing was saved"); no request.

Buttons (the redirect): both screens use the kit's `size="sm"`, drawn 36 px tall with the kit's soft raise and press, and a transparent
6 px layer above and below (the kit's own `::after` hit recipe), so the press area is 48 px; the kit itself is unchanged. Inputs stay
44 px; list rows in Exam dates 48 px.

### Before and after (default palette, both grounds; accent share / chroma share of the screen)

| Screen, ground, width | Before | After (final) |
| --- | --- | --- |
| Exam dates light 1366 | 0.009 % / 34.6 % | 0.014 % / 0.30 % |
| Exam dates dark 1366 | 0.009 % / 0.71 % | 0.011 % / 0.27 % |
| Exam dates light 390 | 0 % / 42.6 % | 0.007 % / 0.13 % |
| Plan tomorrow light 1366 | 0 % / 59.8 % | 0 % / 0 % |
| Plan tomorrow light 390 | 0 % / 54.4 % | 0 % / 0 % |
| Today light 1366 | 2.24 % / 27.6 % | 0.048 % / 0.50 % |
| Today light 390 | 4.12 % / 31.9 % | 0.079 % / 0.10 % |
| Today dark 390 | 4.15 % / 5.4 % | 0.079 % / 0.10 % |
| Core dark 1366 | 1.17 % / 1.8 % | 0.008 % / 0.23 % |
| Core dark 390 | 2.21 % / 2.7 % | 0 % / 0 % |
| Console Health dark 1366 | 0.48 % / 1.2 % | 0.018 % / 0.47 % |

Pixel samples, before: light ground 227,231,217 (22.6 % HSL saturation), tray 240,243,232 (31.4 %), key 246,248,241 (33.3 %); dark
ground 15,19,13 (18.8 %), tray 22,27,19 (17.4 %), key 32,38,28 (15.2 %). After, every sample on every screen and ground: equal channels,
0 % (light ground 239 or 246, tray 249, key 253; dark ground 14 to 20, tray 21 to 22, key 33). Scrim: before rgba(23,23,23,.55) with no
blur; after black at .18 (light) / .4 (dark) with `blur(10px) saturate(0)`.

### Two design passes

p1 (judged against "would a top studio ship this; does anything read as tint or slop"): in the plan drawer each line's legend was drawn
UNDER its fields (a grid fieldset does not grid its legend) and the same grey example sat in all nine fields, reading as filled rows:
fixed (the grid inside the fieldset, the example on line 1 only). Then the redirect: keys slimmed to 36 px, the scrim frosted. Exam
dates p1 held. Final pictures: `final-*`.

### Tests

- Changed: `src/__tests__/v3/palettes.test.ts`: "six names" became seven (Neutral added) and the default is asserted `neutral`; a new
  case asserts the default's ground, tray, keys, well, inks and primary fill have equal channels on both grounds and its light and
  shade carry no hue, and that its fill is not its accent. Reason: the intended default changed.
- Changed: `src/__tests__/v3/tokens-v3.test.ts:267`: the role `--accent-fill` maps to `var(--accent-a)`, not `var(--accent)`. Reason:
  the primary key's fill is its own token now (ink under Neutral; equal to the accent in every other palette).
- Not changed (still pass with the new token wiring): `close.test.tsx` and `review.test.tsx` (they find `.cl-drawer`, `.cl-row input`,
  `[data-act="save-plan"]`, which the rebuild keeps), `e2e/l03-day.spec.ts` (labels "I will", "Save the plan" kept).
- New: `e2e/no-tint.spec.ts` (13 assertion tests, plus 6 picture and 1 request tests run with `TINT_SET`).

Runs (this machine was shared with another browser run on 9121/5521 during part of this):
- `npx tsc -b`: clean.
- `npx vitest run` (whole suite): 4,505 passed, 1 failed, 3 skipped (218 files); the one failure was the role expectation above,
  updated and rerun alone: tokens-v3 42 of 42 passed. Two shell lazy-chunk tests (reviewFixes, shellV3) timed out once in an earlier
  partial run under load and passed alone (49 of 49).
- Browser, one worker, ports 9131/5531: `no-tint` + `design-reset` + `gallery` + `surfaces` + `palettes` + `shell-v3` + `l03-day` +
  `y03-study`: 208 passed, 0 failed, 7 skipped (the `TINT_SET` picture and request tests) in 12.3 min, on the final build (slim keys,
  frosted scrim, 6 px hit layer).
- Picture sets: `before` (old build), `p1`, `final`: 7 passed each.

### Engine requests

None added. Exam dates sends the same requests as before (above); Plan tomorrow sends none (the null intent store); the palette and the
scrim are CSS.

### Decided on the owner's behalf

- The neutral default's one remaining colour is a small blue signal (lamps, the selected dot, ON switches); colour is to be decided
  later, and it is one line in `palettes.ts`.
- The primary key is ink, not colour (Neutral only).
- The frost is `blur(10px) saturate(0)` under the neutral dim, on every drawer of the v3 look (it is the kit Drawer's scrim).
- Exam dates' detail stays under the list in the first tray (the second and third trays keep Papers on file and Drafts).
- The Close page's "Plan tomorrow" key is slimmed too (it opens the drawer).

### Not verified

- The real desktop window (translucent host, real wallpaper): only a browser was used, where the ground is opaque.
- The owner's real exam data and real Day data: invented rows only.
- Other screens than the five pictured under the new default (the token change touches every screen).
- High contrast and forced colours with the Neutral palette beyond what the existing specs cover.
- Leftovers seen but not in scope: the Close page's "Today in one look" plate draws a dashed rule under its head; Core's Voice Path list
  sits in a 1 px framed box; Papers' "Drop a paper here" has a dashed line. Each is a hairline the owner has rejected elsewhere.
