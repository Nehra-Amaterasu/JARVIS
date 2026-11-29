# Draft T (plan row V10, package T): the Tree rebuilt as a real graph

Chat: The System / UI lane. Builder notes, folded into the research file by the integrator.

## 2026-11-29: the question

The owner's 28 Nov review said the Tree regressed: rows instead of a tree, no wheel; no links between skills; a click makes a
node jump; names vanish when zoomed out; locked and untouched skills cannot be read; no way to add his own skills. What caused
each, and what replaces it.

## What I found

### Why a click moved the node (item 3)

- `TreeStage.ensureVisible` ran on every selection (`useEffect` on `openId`). It called `frameBranch(b, max(k, 1.15))` whenever
  the clicked node's centre was within 28 px of ANY stage edge. A node in the top row at the first view sits within 28 px of the
  top, so its click re-framed the branch and forced the zoom up to 115 %: the node slid away from under the pointer.
- Reproduced before any change in `src/ww/tree/__tests__/regress.click.test.tsx` (happy-dom, reduced motion so the move is
  synchronous): the `<g>` transform went from none to `translate(-367.3,-171.7) scale(1.1500)` after one click. Run on the old
  code: 1 failed (the bug).
- The 27 Nov fix (299b236) had removed the unconditional re-frame, but kept the "comfortably inside" rule, so clicks near an edge
  (and every click on a phone-width stage under 400 px, which centres on the node) still moved the canvas. A branch plate click
  called `toBranch`, which always re-framed.

### How the rows replaced the wheel (items 1 and 2)

- The classic page (`germoney/game/tree.ts` layout, `TreeCanvas`) drew a layered DAG with real prerequisite edges.
- f0ae2cc (T01) rebuilt the Tree under the new shell as three scales; one tree was laid out by `layout.ts` as one ROW per branch
  (hub at the left, then seed, skills, capstone running right, hubs hung on a vertical bus). The ten trees were a ring of seeds
  (`GroveRing`); under the v3 look (21 Nov) that ring became a grid of cards ("the ring would need 920 px"). So the wheel
  disappeared and every tree read as a table of rows.
- The authored data (`trees/*.tree.ts`) had no field for a link between skills: a node's only edge was its prerequisite in the
  same branch, so nothing could connect across branches.

## What I changed

- **One graph** (`graph.ts`): you -> tree -> branch -> seed -> skill -> capstone, plus his own skills and the links. 463 nodes in the
  grove (10 trees, 113 branches, 339 skills, the root), 462 parent edges, 52 links.
- **One layout engine** (`layout.ts`): a tidy tree (leaves get slots in preorder, a parent sits mid-children) drawn two ways from the
  same slots: WHEEL (trees or branches as sectors, depth as radius, branch names on the rim along their spoke) and TREE (left to right,
  root at the left; tree and branch columns 360 units, skill columns 180, rows 52). Positions are a function of the graph only.
- **Links** (`trees/schema.ts` `links?: LinkSrc[]`, `ln(from, to, why)`): 52 authored links, each with its reason, 30 of them across
  trees. `tree.count.test.ts` checks every id exists, no self link, none duplicates the chain prerequisite, each has a reason. Drawn
  as one dotted path, quieter than the solid step edges; a selection lights its own edges and its linked nodes (an ink ring).
- **Click** (`GraphStage.tsx`): select and open only; no camera call on the click path. Only the keyboard and the tray's chips may
  bring an off-stage node into view.
- **Names** (`layout.planLabels`): planned in screen px for the zoom in hand, 12 px at every zoom, drawn in a layer outside the zoomed
  group (`viewport.labels`, moved and scaled with the view between rests, re-planned at rest). Order: pinned (selected, hovered,
  focused), trees, root, branches, then skills by connections. A name is drawn only whole inside the stage, meeting no other name and
  no node mark; each name tries up to four spots. In the grove's wheel a tree's name sits on the rim while a slot is under 18 px.
- **Any node opens** (`NodeDrawer`, `Drawers.tsx`): state in words (Untouched, Locked: what unlocks it, In progress, Mastered, Claimed),
  what it is, "No evidence yet", what it also uses and what uses it (with the reason). Trees, branches and the root open too.
- **His own skills** (`custom.ts`): localStorage `ww.tree.custom.v1` in try/catch; "Kept on this device only. The engine does not
  store skills yet." on the form and the tray; progress is the count of dated entries he logs; a PLANNED line says proposals from his
  accounts and goals need the engine.
- **Views**: a segmented Wheel / Tree in the toolbar, remembered in localStorage `ww.tree.view`; the stage remounts on a switch, so
  there is no animated morph (reduced motion or not).
- Removed: `TreeStage.tsx` (rows), `TraceEdge.tsx`, `GroveRing.tsx`, and their tests `click.test.tsx`, `stage.test.tsx`.

## The numbers (29 Nov)

- Item 3, before: `regress.click.test.tsx` on the old stage failed (transform none -> `translate(-367.3,-171.7) scale(1.1500)`).
- Item 3, after: Chromium, 6 clicks per view (the node nearest each stage edge, the middle one, one again), Engineering zoomed in:
  the most any node's mark centre moved: 0.00 px, wheel and tree, at 1366x768 and 390x844.
- Stage at 1366x768: 601 x 462 px (the key row on one line; it was 601 x 418 with the key on two lines and a note).
- Names at the fit zoom, Chromium, no two boxes intersecting (getBBox turned by the text's own rotation, separating-axis test):
  - 1366, wheel: grove 27 names, 10 of 10 tree names; Academic core 14 names, 14 of 14 branch names; zoomed x2.2: 16 skill names.
  - 1366, tree: grove 35 names, 10 of 10 tree names; Academic core 16 names, 14 of 14 branch names; zoomed x2.2: 10 skill names.
  - 390, wheel (stage 334 x 364): grove 19 names, 8 of 10 trees; Academic core 11 of 14 branch names.
  - 390, tree: grove 25 names, 9 of 10 trees; Academic core 11 of 14 branch names.
- Keyboard: Page Down reached 41 of Money's 41 nodes (both sizes); arrows move; Enter opens; the focus ring is 2 px solid.
- Pan frame on the full grove (463 nodes in the DOM), 120 frames, CDP Performance.getMetrics: 7.79 ms a frame of main-thread task
  time, of which the measuring loop alone is 1.68 ms, so one pan frame costs about 6.1 ms (runs: 5.27, 6.62, 6.12 ms). Under 8.
- DOM: the grove's wheel at fit draws 703 SVG elements in happy-dom (463 nodes, 5 edge paths, the names).
- Final browser run (after the last change): tree-graph 11, t01-tree 3, tree-click 3, tree-focus 9, cp2-ww-pages 4: 30 passed,
  0 failed, 2.4 min, ports 9081 and 5481. Pan frame in that run: 5.82 ms (7.64 a frame minus 1.82 for the measuring loop).
  Names in that run: 1366 wheel grove 27 (10 of 10 trees), Academic core 14 of 14 branches, x2.2 zoom 29 skill names; 1366 tree
  grove 35 (10 of 10), Academic core 14 of 14; 390 wheel grove 8 of 10 trees, Academic core 11 of 14; 390 tree 9 of 10, 11 of 14.

- Final unit run: `npx vitest run --maxWorkers=3` 214 files passed, 1 skipped; 4,442 tests passed, 3 skipped, 0 failed.
  `npx tsc -b` exit 0.

## Design passes (pictures in %TEMP%/ui-tree-shots)

1. First picture: the wheel read as a wheel, but the key took two lines and a note (stage 601 x 418), and the counts fell short.
   Key made one line of 11 px words, the note dropped (the tray's lamp says WAITING): stage 601 x 462.
2. Second: a chosen locked node read as a dotted green blob (the state's dash ran into the halo); the chosen name ran under the zoom
   keys; the own-skill tray's head was scrambled by an older v3 grid rule; far-zoom glyphs were 2 px of noise. Fixed: one solid accent
   ring outside the mark, the mark keeps its state drawing; names try spots inside the stage first; the plain head wins the grid; under
   45 % zoom a skill is its outline, filled when it holds evidence.
3. Third: branch dots outweighed the skills (r 9, dark); a phone's chosen name ran off the stage. Branch mark r 6; wheel names may sit
   beside the mark. Enter on a far-zoom node dropped the keyboard focus (the path became a group to carry its ring): the stage puts
   focus back after the render (caught by tree-click.spec at 1366 and 1920).

## Tests changed, and why

- Removed `__tests__/click.test.tsx` and `__tests__/stage.test.tsx`: they tested the rows stage (`TreeStage`, row layout, hub plates,
  the tint), which acceptance item 1 removes. Their still-true parts (six states by shape, labels never cut, nearest neighbour) are in
  `__tests__/graph.test.tsx`.
- `__tests__/treeview.test.tsx` rewritten: the Grove ring (ten seed buttons, arrows round the ring) is gone; the grove is the graph.
  The drawer tests kept; the empty-evidence line now starts "No evidence yet." before the lamp word.
- `e2e/t01-tree.spec.ts` and `e2e/tree-click.spec.ts` rewritten for the graph with the same intent (keyboard path, 44 px, nothing
  clipped, idle 0 frames, click moves nothing, tray fills, no tint). `e2e/cp2-ww-pages.spec.ts`: a tree opens from the Tree list
  (a click on a node only selects it now). `tree.count.test.ts` gained the link checks.

## Requests for the engine lane (route shapes; nothing here is built)

- His own skills (today device-only, localStorage `ww.tree.custom.v1`):
  `GET /api/mission/tree/custom` -> `{ skills: CustomSkill[] }`;
  `POST /api/mission/tree/custom` `{ name, branch, parent|null, links: string[], goal }` -> `{ skill }`;
  `PATCH /api/mission/tree/custom/{id}` (any of those fields); `DELETE /api/mission/tree/custom/{id}`;
  `POST /api/mission/tree/custom/{id}/log` `{ at: 'YYYY-MM-DD', note }` -> `{ log }`; `DELETE /api/mission/tree/custom/{id}/log/{entryId}`.
  `CustomSkill = { id, name, branch, parent, links, goal, created, log: { id, at, note }[] }`. The UI would import the device rows once.
- Evidence (the `TreePort` of `ports.ts`, unchanged): `GET /api/mission/tree/evidence` -> `{ state, reason, records: EvidenceRecord[] }`;
  `POST /api/mission/tree/evidence` `NewEvidence` -> `{ ok } | { ok: false, reason }`; `DELETE /api/mission/tree/evidence/{id}`. Lands as
  one `adapters/*.adapter.ts` file.
- Links: authored in `trees/*.tree.ts` today. If the engine should own them: `GET /api/mission/tree/links` -> `{ from, to, why }[]`.
- Proposed skills from his accounts and goals: `GET /api/mission/tree/proposals` -> `{ state, reason, proposals: { name, branch, why,
  source: 'publishing' | 'code hosting' | 'professional network' | 'goal' }[] }`, PLANNED until those accounts are connected. The form
  shows one PLANNED line and proposes nothing.

## Not verified

- Two-finger pinch on a real touch screen: written (viewport.ts, two pointers, the midpoint stays under the fingers), not driven in a
  test. Ctrl+wheel (a trackpad pinch) and the + / - keys are what the specs exercise.
- 1920x1200 was run by tree-click.spec only (key row, whole graph, clicks, Enter); the name counts were measured at 1366 and 390.
- Contrast per palette: names and keys use --ink-1 / --ink-2 on the tray (8.5 to 1 and more by the palette tests); not re-measured
  for each of the six palettes here. Only the default palette was photographed.
- The pan frame cost is CDP TaskDuration on this laptop with the dev tools protocol attached; a slower machine will be slower.
- The grove at 390 px names 8 or 9 of 10 trees at the fit zoom, not all; one tree names 11 of 14 branches there; the rest show
  when zoomed in or panned (not counted). The laptop names all of them.
