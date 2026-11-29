# Package H (plan row V13): the review desk that shows only the exceptions

## 2026-11-29: built on branch ui/held-desk (UI only)

**Question.** The owner accepted 65 questions on 13 papers unread on 28 Nov. Moving Accept from Enter to A fixed the key, not the
cause: he should not page through every pending question at all. The engine now says, per pending question, whether acceptance by
rule (R-70) would take it or what holds it back (R-06 `held`, wave EW14 W2). How does the review desk lead with those exceptions,
using only the engine's numbers, without a bulk accept?

**The engine's shape, as read in `app/jarvis_app/routes_ww_pyq.py` (R-06 handler, `HELD_REASONS`, `held_reason`).**

- Every pending row carries `held`: `""` when the rule would take it, else the first reason, one of nine sentences ("a solution
  sheet", "split from a solution sheet", "notes, not a paper", "not from a text layer", "40 characters or fewer", "not a question",
  "no subject", "no marks", "no unit and topic"). Accepted and rejected rows carry `null`.
- `held=1` / `held=0` filter; `total` follows the filter; `held_counts` counts reasons over the whole filter.
- What surprised me:
  - `held_counts` is computed AFTER the `held` filter. With `held=0` it is always `{}`, so it cannot give both numbers. One call
    with `status=pending` and no `held` gives everything: `total` (every pending question) and `held_counts` (the held ones by
    reason); the rule would take `total - sum(held_counts)`. Both are the engine's counts. One call, not two, because R-06 took
    1.8 to 2.2 s a call on his real store (plan row V14).
  - The design plan's EW14 line lists eight reasons; the code has nine ("split from a solution sheet" was added). The UI does not
    keep its own list: it prints whatever reason the engine sends, so a tenth one needs no UI change.
  - There is no filter by reason. Pressing a reason therefore filters the rows this desk loaded and says "This page only".
  - "No questions match." is WAITING with `total: 0` and `held_counts: {}`: the counts travel with WAITING, and the desk uses them to
    say "nothing held back".
  - Nothing in the engine tells an old engine apart except the missing keys; the desk reads the rows (`held` absent on every row)
    and the totals answer (`held_counts` absent).

**What changed (app/ui only).**

- `src/ww/study/adapters/pyqHeld.ts` (new): `heldTotals()` mapper and `createHeldClient().totals(paperId)`: GET R-06
  `status=pending&limit=1[&paper=]`. Engine state and sentence passed through; a 400 is its own sentence as FAULT; gate off or no
  token makes no call. `supported: false` when `held_counts` is absent.
- `ports.ts` `QuestionRow.held`, `pyqMap.ts` `EQuestion.held` and `questionRow` pass `held` word for word (absent stays absent).
- `review/reviewModel.ts`: `ReviewItem.held`; a `scope` (the ids shown) with a `scope` action; stepping, the next pending question
  after a decision, Next uncertain, Merge and the pending count stay inside it; a split part joins its half's scope. `shown()`.
- `review/ReviewDesk.tsx`:
  - when the rows carry `held` and a totals source is given, the desk opens on **Held back**; a segmented filter Held back (n) /
    The rule would take (n) / All pending (n), numbers from the engine's totals only (no number until they arrive, none on a FAULT);
  - a summary line of `reason: n` keys; pressing one narrows the loaded rows and says "This page only ... of the n it counts";
  - "k of the n held back are loaded on this desk" when the loaded rows and the engine disagree;
  - each question shows "Held back by the rule: <reason>." as text beside it (or "The rule would take this one; it waits for your
    A all the same."), and the box's accessible name carries the reason;
  - no bulk accept in that mode: "Accept all certain" is not drawn and Shift+A takes nothing; when the rule would take any, one
    sentence names the switch on the Prepare face;
  - A accepts, Enter does nothing (unchanged); after each write (accept, reject, undo, edit) lands, the totals are read once more;
    no timer (the source is held in a ref so a parent's new arrow does not re-ask);
  - opened at one question (a Strata cell) it opens on All pending, so that question is on screen;
  - an older engine: the desk is as before (all questions, Accept all certain) with one line: "This engine does not say what the
    rule holds back, so the desk shows every question as before."; a refusal prints the engine's reason as it is.
- `papers/PaperDesk.tsx`: passes `heldTotals` (the paper under review) and returns the decide promise so the re-read waits for the
  write; a desk handed fixture `data` asks nothing. New optional prop `heldBack` for tests.
- `review/review.css`: the held line (one 44 px line at 1366 px; reasons scroll sideways in their own row; pressed reason is the
  kit's pressed relief plus `aria-pressed`, no colour); the page column scrolls its own body; the action bar is sticky at the foot
  of the work column (with the held line, Accept / Edit / Reject were cut in half at 1366x768); at 390 px the scrim scrolls from
  the top (measured: the desk was 1508 px tall in a 596 px scrim that centred it, so its head, the held line and Close sat 456 px
  above the tray, out of reach; this was true before this package too).

**Test runs (all in the worktree, 29 Nov).**

| Run | Result |
| --- | --- |
| `npx tsc -b` | clean |
| `npx vitest run src/ww/study` | 32 files, 566 passed (543 before; 15 new in `review/__tests__/held.test.tsx`, 8 in `adapters/__tests__/pyqHeld.test.ts`) |
| `npx vitest run` (whole UI) | 215 files passed, 1 skipped; 4,426 passed, 3 skipped |
| `e2e/held-desk.spec.ts` + `e2e/y01-papers.spec.ts`, plain sandbox 9071 / preview 5471 | 14 passed, 1 skipped (the seeded case) |
| `e2e/held-desk.spec.ts`, `WW_SANDBOX_SEED=study` | the no-mock case passed; the seed answers 14 pending, `held_counts` {"no unit and topic": 3, "no subject": 11}; the desk's paper showed Held back (1), All pending (1), "no unit and topic: 1", equal to R-06 for that paper |

Pictures: `%TEMP%/ui-held-shots/` held-1366, held-390, reason-1366, take-1366, take-390, empty-1366, empty-390, old-engine-1366,
seeded-held-1366.

**Not verified.**

- On his real store (about 135 items, R-06 at about 2 s a call): the desk asks one extra R-06 call on open and one after each
  write; the wait is not measured on his PC.
- The no-mock check compares one seeded paper only; the seed has no pending question the rule would take, so "The rule would
  take" was not seen non-zero against the real engine (it was, mocked).
- The 390 px scrim fix was checked on the mocked desk and Y01's own 390 px spec, not on a real phone.
- The whole browser suite was not run (the integrator runs it).
- The kit's Segmented draws the chosen option filled with the accent under Moss (as on the Prepare face); not changed here.

**Asks of the engine lane.** None blocking. Would help: a `reason=` filter on R-06 (so a reason key filters the engine's list and
not only the loaded page), and `held_counts` also under `held=0` or a separate `take_count`, so the totals need not be derived by
subtraction.
