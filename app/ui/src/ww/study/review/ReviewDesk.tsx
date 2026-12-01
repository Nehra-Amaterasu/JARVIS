// ReviewDesk (package Y01, spec 20.7.2 and 21.3.2 S2): turn a paper into reviewed questions without anything entering the bank
// unseen. Left, the page with the reader's boxes (the selected box has four 44 px corner handles; Shift+arrow moves an edge
// 4 px). Right, the run's real trace, the crop with its text layer, the fields each with its RULE, MODEL or HAND chip, and the
// actions: Accept (A), Edit (E) and Reject (Backspace, undo for 10 s) stand on the row; Merge with previous (M), Split (S),
// Next uncertain (N) and the two view switches (T, R) are behind one "More" key (the keys themselves work either way, 14 Nov jury).
// The run's trace is one line that opens (it was a 130 px terminal and the loudest thing on the desk).
// The one warm fill is "Accept all certain and review the rest": it takes only a RULE tag at margin 0.5 or more with its marks
// found. J and K step, T puts the text beside the crop, R opens the rubric strip, Esc closes. The state is a pure reducer
// (reviewModel.ts); the desk is optimistic (it answers at once) and tells the port after.
//
// V13, what the rule held back: on 28 Nov he accepted 65 questions on 13 papers unread in ten minutes. When the engine says, per
// pending question, what acceptance by rule holds back (R-06 `held`, wave EW14), the desk opens on those exceptions only, each with
// the engine's reason as text beside it, and keeps "the rule would take" and "all pending" one press away. The numbers are the
// engine's totals for the whole paper (`heldTotals`, asked once on open and once after each of his writes, never on a clock), not a
// count of what was loaded. In that mode the desk has no bulk accept: taking the rule's list is the switch on the Prepare face.
// An older engine sends no `held`, and the desk is exactly as it was, with one line saying so.
import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button, PrimaryButton, Segmented, Switch } from '../../../shared/kit'
import { Lamp, readingOf, type LampState } from '../../../shared/lamp'
import { ExtractionTrace, eventClock } from '../papers/ExtractionTrace'
import { LampWord } from '../../left/LampWord'
import { COPY, FOOTER } from '../papers/copy'
import { countText } from '../papers/stats'
import type { Decision, QuestionRow, TagSource, Topic, TraceEvent, QType } from '../ports'
import { CropCard } from './CropCard'
import { RubricChips } from './RubricChips'
import { TagChip } from './TagChip'
import { dragCorner, moveEdge, EDGE_STEP_PX, type ArrowKey, type Box, type Corner } from './cropModel'
import { certain, initialReview, pending, reduceReview, rubricSum, shown, UNDO_MS, type ReviewAction, type ReviewItem } from './reviewModel'
import { provenanceWords } from '../adapters/pyqMap'
import type { HeldTotals } from '../adapters/pyqHeld'
import type { ClientReply } from '../adapters/types'

/** Which pending questions the desk shows when the engine says what the rule holds back. */
export type HeldFilter = 'held' | 'take' | 'all'

/** The ids a filter shows, from each question's own `held` as the engine read it (a reason narrows "held" to that reason). */
export function heldScope(items: readonly ReviewItem[], filter: HeldFilter, why: string | null): string[] {
  return items.filter((i) => {
    if (typeof i.held !== 'string') return false
    if (filter === 'held') return i.held !== '' && (!why || i.held === why)
    if (filter === 'take') return i.held === ''
    return true
  }).map((i) => i.id)
}

/** Where acceptance by rule lives, said whenever the rule would take any question here. */
export const RULE_SWITCH = 'Acceptance by rule is the switch on the Prepare face, under Acceptance by rule; this desk accepts one question at a time.'
export const TOO_OLD = 'This engine does not say what the rule holds back, so the desk shows every question as before.'

export interface ReviewDeskProps {
  questions: readonly QuestionRow[]
  topics: readonly Topic[]
  /** The run's events, exactly as they happened. */
  events: readonly TraceEvent[]
  /** The state of the source of the questions. A fixture is SIMULATED and is stamped so. */
  state?: LampState
  reason?: string
  paperLabel?: string
  /** The rendered page image. Absent and not SIMULATED: the page is drawn hollow ("page image not rendered"). */
  pageImg?: string
  /** The reader could not read photos (the OCR tool is not installed): a FAULT line with what to do. */
  ocrMissing?: boolean
  /** The local model is busy: tags come from rules only (WAITING). */
  modelBusy?: boolean
  /** Told of every decision after the desk has applied it. A promise is the write: the held totals are read again once it settles. */
  onDecide?: (d: Decision) => void | Promise<unknown>
  /** Told once each write has been answered, taken or refused: the owner of the counts reads the engine again. */
  onWritten?: () => void
  /** The engine's totals of what the rule holds back on this desk's paper (V13). Absent: the desk never speaks of it. */
  heldTotals?: (signal?: AbortSignal) => Promise<ClientReply<HeldTotals>>
  /** Told when a crop box was released after a move. */
  onCrop?: (qid: string, bbox: Box) => void
  onDraftPoints?: (qid: string) => void
  onClose?: () => void
  /** A dialog over the desk (focus is trapped, Esc closes) or an embedded panel (the gallery). */
  modal?: boolean
  undoMs?: number
  now?: () => number
  /** Draw the text beside the crop and the rubric strip from the start (the gallery shows both). */
  defaultSideBySide?: boolean
  defaultRubric?: boolean
  defaultEditing?: boolean
  /** Open at this question (a Strata cell opens its question here). */
  startId?: string
}

/** What a write's answer says when it was not taken: the engine's own sentence, or null when it was taken (or the caller answers nothing). */
export function notSaved(r: unknown): string | null {
  if (!r || typeof r !== 'object' || !('state' in r)) return null
  const { state, reason } = r as { state?: unknown; reason?: unknown }
  if (state === 'live' || state === 'simulated') return null
  return typeof reason === 'string' && reason ? reason : 'the engine gave no reason'
}

/** The page in page units. Boxes are kept in these and drawn in percent, so the page can be any width (460 px at full size). */
export const PAGE = { w: 500, h: 480 } as const
const FALLBACK_SCALE = 0.92
const FIELD_WORD: Record<string, string> = { marks: 'Marks', topic: 'Topic', type: 'Type', unit: 'Unit' }
const TYPES: { id: QType; label: string }[] = [
  { id: 'numerical', label: 'numerical' }, { id: 'derivation', label: 'derivation' }, { id: 'short', label: 'short answer' }, { id: 'mcq', label: 'multiple choice' },
]
const isEntry = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"]')

/** The run's trace as ONE line: the newest event with its lamp and word, how many there are, and a key that opens the whole log. Real
 *  events only (nothing is invented to fill the line); with none it says there is no run. */
function TraceLine({ events }: { events: readonly TraceEvent[] }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const last = events[events.length - 1]
  const Chev = open ? ChevronDown : ChevronRight
  return (
    <div className="rv-trace" data-open={open ? 'true' : undefined}>
      <button type="button" className="rv-trace-line" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        {last ? (
          <>
            <LampWord state={last.state} />
            <span className="rv-trace-clock">{eventClock(last.at)}</span>
            <span className="rv-trace-text">{last.text}</span>
          </>
        ) : <span className="rv-trace-text">No run yet: the trace lists what the reader did, and nothing else</span>}
        <span className="rv-trace-n">{events.length} {events.length === 1 ? 'event' : 'events'}</span>
        <Chev size={16} aria-hidden="true" />
      </button>
      <div id={id} hidden={!open}>{open && <ExtractionTrace events={events} max={6} />}</div>
    </div>
  )
}

function Field({ name, chip, children }: { name: string; chip: TagSource; children: ReactNode }) {
  return (
    <div className="rv-field" data-field={name}>
      <span className="rv-field-name">{FIELD_WORD[name] ?? name}</span>
      <span className="rv-field-val">{children}</span>
      <TagChip source={chip} />
    </div>
  )
}

export function ReviewDesk({
  questions, topics, events, state = 'live', reason, paperLabel, pageImg, ocrMissing, modelBusy, onDecide, onWritten, heldTotals, onCrop, onDraftPoints, onClose,
  modal, undoMs = UNDO_MS, now = Date.now, defaultSideBySide, defaultRubric, defaultEditing, startId,
}: ReviewDeskProps) {
  // the engine sends `held` on its rows (wave EW14): the desk opens on what the rule held back. A desk opened at one question (a
  // Strata cell) opens on every pending question instead, so the question he pressed is on screen.
  const rowsSayHeld = useMemo(() => questions.some((q) => q.held !== undefined), [questions])
  const [totals, setTotals] = useState<ClientReply<HeldTotals> | null>(null)
  const engineTooOld = !!heldTotals && questions.length > 0 && (!rowsSayHeld || (totals?.data != null && !totals.data.supported))
  const heldOn = !!heldTotals && rowsSayHeld && !engineTooOld
  const [filter, setFilter] = useState<HeldFilter>(() => (startId ? 'all' : 'held'))
  const [why, setWhy] = useState<string | null>(null)
  const [rs, dispatch] = useReducer(reduceReview, null, () => {
    const s0 = initialReview(questions)
    const s1 = heldTotals && rowsSayHeld ? reduceReview(s0, { type: 'scope', ids: heldScope(s0.items, startId ? 'all' : 'held', null) }) : s0
    return startId && s1.items.some((i) => i.id === startId) ? { ...s1, cursorId: startId } : s1
  })
  // the filter decides the scope; a decision does not (an accepted question stays where he left it until he changes the filter)
  useEffect(() => {
    dispatch({ type: 'scope', ids: heldOn ? heldScope(rs.items, filter, why) : null })
  }, [heldOn, filter, why]) // eslint-disable-line react-hooks/exhaustive-deps

  // the totals: once when the desk opens, and once after each write he made (reread), never on a clock (plan row V14)
  // (the source is held in a ref: a caller that passes a new arrow on each render must not make the desk ask again)
  const source = useRef(heldTotals)
  source.current = heldTotals
  const reading = useRef<AbortController | null>(null)
  const reread = useCallback(() => {
    const read = source.current
    if (!read || !rowsSayHeld) return
    reading.current?.abort()
    const ctl = new AbortController()
    reading.current = ctl
    void read(ctl.signal).then((r) => { if (!ctl.signal.aborted) setTotals(r) })
  }, [rowsSayHeld])
  useEffect(() => { reread(); return () => reading.current?.abort() }, [reread])
  const [side, setSide] = useState(!!defaultSideBySide)
  const [rubric, setRubric] = useState(!!defaultRubric)
  const [editing, setEditing] = useState(!!defaultEditing)
  const [draft, setDraft] = useState<{ stem: string; marks: string; topicId: string; type: QType } | null>(null)
  const [boxes, setBoxes] = useState<Record<string, Box>>({})
  const [say, setSay] = useState('')
  const [refused, setRefused] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const moreId = useId()
  const root = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; corner: Corner; x: number; y: number; box: Box; scale: { x: number; y: number } } | null>(null)
  const sheet = useRef<HTMLDivElement>(null)
  // screen px per page unit on each axis, read when a move starts: the page is as wide as its column lets it be, and on a phone it is taller than 500 by 480
  const scaleOf = () => ({ x: (sheet.current?.clientWidth || PAGE.w * FALLBACK_SCALE) / PAGE.w, y: (sheet.current?.clientHeight || PAGE.h * FALLBACK_SCALE) / PAGE.h })

  const cur = rs.items.find((i) => i.id === rs.cursorId) ?? null
  const list = shown(rs)
  const waiting = pending(rs)
  // no bulk accept while the engine says what the rule holds back: the rule's list is taken on the Prepare face, not here
  const sure = heldOn ? [] : certain(rs)
  const done = list.length - waiting.length
  const topic = (id: string) => topics.find((t) => t.id === id)
  const sameFile = useMemo(() => list.filter((i) => i.paperId === (cur?.paperId ?? list[0]?.paperId)), [list, cur?.paperId])
  const boxOf = (i: ReviewItem): Box => boxes[i.id] ?? i.crop.bbox ?? [20, 12 + sameFile.indexOf(i) * 66, 460, 56]

  // an open edit follows the question under the cursor
  useEffect(() => {
    if (editing && cur) setDraft({ stem: cur.stem, marks: cur.marks === null ? '' : String(cur.marks), topicId: cur.topicId, type: cur.type })
    else setDraft(null)
  }, [editing, cur?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // the undo window is one timer that exists only while a reject can still be taken back
  useEffect(() => {
    if (!rs.undo) return
    const t = setTimeout(() => dispatch({ type: 'expire', now: now() + undoMs + 1 }), Math.max(0, rs.undo.until - now()))
    return () => clearTimeout(t)
  }, [rs.undo, now, undoMs])

  useEffect(() => { if (modal) root.current?.focus() }, [modal])

  // 30 Nov: the engine answered 400 "Give its marks first." to an Accept and the desk went on showing the question accepted, because it
  // never read the answer and its one message line is for screen readers. The desk still answers at once, but a write the engine did
  // not take puts the question back as it was and prints the engine's words on the strip.
  const settle = (asked: readonly ReviewItem[], answers: readonly (string | null)[]) => {
    const bad = asked.filter((_, k) => answers[k] !== null)
    bad.forEach((item) => dispatch({ type: 'restore', item }))
    if (bad.length) {
      const line = `${asked.length === 1 ? `${bad[0].number} was not saved` : `${bad.length} of ${asked.length} were not saved`}: ${answers.find((x) => x !== null)}`
      setRefused(line)
      setSay(line)
    }
    onWritten?.()
    // a write changes what the rule holds back: the totals are read once more after it lands
    if (heldOn) reread()
  }
  const act = (a: ReviewAction, d?: Decision, spoken?: string) => {
    const before = d ? rs.items.find((i) => i.id === d.qid) : undefined
    dispatch(a)
    if (d) {
      setRefused(null)
      const w = onDecide?.(d)
      // merge and split write nothing yet (the engine has no route), so there is no answer to wait for
      if (d.kind !== 'merge' && d.kind !== 'split') void Promise.resolve(w).then(notSaved, () => 'the app did not answer').then((no) => settle(before ? [before] : [], [no]))
    }
    if (spoken) setSay(spoken)
  }
  const accept = () => { if (cur && cur.status !== 'accepted' && !cur.notQuestion) act({ type: 'accept' }, { kind: 'accept', qid: cur.id }, `Accepted ${cur.number}. ${Math.max(0, waiting.length - 1)} waiting.`) }
  const reject = () => { if (cur && cur.status !== 'rejected') act({ type: 'reject', now: now() }, { kind: 'reject', qid: cur.id }, `Rejected ${cur.number}. Undo within 10 seconds.`) }
  const undo = () => { if (rs.undo) act({ type: 'undo', now: now() }, { kind: 'undo', qid: rs.undo.id }, 'Rejection undone.') }
  const merge = () => { if (cur) act({ type: 'merge' }, { kind: 'merge', qid: cur.id }, `Merged ${cur.number} with the question before it.`) }
  const split = () => { if (cur) act({ type: 'split' }, { kind: 'split', qid: cur.id, at: Math.floor(cur.stem.length / 2) }, `Split ${cur.number} in two. Set the marks of each part.`) }
  const next = () => dispatch({ type: 'nextUncertain' })
  const acceptCertain = () => { if (sure.length) { const took = sure; setRefused(null); void Promise.all(took.map((i) => Promise.resolve(onDecide?.({ kind: 'accept', qid: i.id })).then(notSaved, () => 'the app did not answer'))).then((no) => settle(took, no)); setSay(`Accepted ${sure.length} certain. ${waiting.length - sure.length} left to review.`); dispatch({ type: 'acceptCertain' }) } }
  const save = () => {
    if (!cur || !draft) return
    const marks = draft.marks.trim() === '' ? null : Number(draft.marks)
    const patch = { stem: draft.stem, marks: Number.isFinite(marks as number) ? marks : null, topicId: draft.topicId, type: draft.type }
    act({ type: 'edit', patch }, { kind: 'edit', qid: cur.id, patch }, `Saved ${cur.number}. It is still waiting for Accept.`)
    setEditing(false)
  }

  // ------------------------------------------------------------------ keys
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Tab' && modal && root.current) {
      const f = [...root.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select, textarea, [tabindex="0"]')].filter((x) => x.offsetParent !== null)
      if (f.length) {
        const first = f[0], last = f[f.length - 1]
        if (e.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
      }
      return
    }
    if (e.key === 'Escape') {
      if (more) { e.stopPropagation(); setMore(false); return }
      if (editing) { e.stopPropagation(); setEditing(false); return }
      if (modal) { e.stopPropagation(); onClose?.() }
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || isEntry(e.target)) {
      if (e.key === 'Enter' && e.ctrlKey && editing) { e.preventDefault(); save() }
      return
    }
    // a handle takes Shift+arrows itself
    if ((e.target as HTMLElement).dataset?.handle) return
    const k = e.key
    if (e.shiftKey && k === 'A') { e.preventDefault(); if (!heldOn) acceptCertain(); return }
    if (e.shiftKey) return
    // 28 Nov: Enter accepted a question, and the owner walked 65 questions on 13 papers into his real bank in ten minutes
    // by pressing it without reading. Accept is a letter of its own now, like every other decision on this desk; Enter on
    // the desk does nothing (a focused Accept button still takes Enter and Space, as any button does).
    if (k === 'a' || k === 'A') { e.preventDefault(); accept() }
    else if (k === 'Backspace') { e.preventDefault(); reject() }
    else if (k === 'e' || k === 'E') { e.preventDefault(); setEditing((v) => !v) }
    else if (k === 'm' || k === 'M') { e.preventDefault(); merge() }
    else if (k === 's' || k === 'S') { e.preventDefault(); split() }
    else if (k === 'n' || k === 'N') { e.preventDefault(); next() }
    else if (k === 'u' || k === 'U') { e.preventDefault(); undo() }
    else if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); dispatch({ type: 'step', by: 1 }) }
    else if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); dispatch({ type: 'step', by: -1 }) }
    else if (k === 't' || k === 'T') { e.preventDefault(); setSide((v) => !v) }
    else if (k === 'r' || k === 'R') { e.preventDefault(); setRubric((v) => !v) }
  }

  // ------------------------------------------------------------------ crop handles
  const commit = (i: ReviewItem, b: Box) => onCrop?.(i.id, b)
  const onHandleKey = (e: KeyboardEvent, i: ReviewItem, corner: Corner) => {
    if (!e.shiftKey || !e.key.startsWith('Arrow')) return
    e.preventDefault()
    e.stopPropagation()
    setBoxes((b) => ({ ...b, [i.id]: moveEdge(boxes[i.id] ?? boxOf(i), corner, e.key as ArrowKey, EDGE_STEP_PX / (e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? scaleOf().x : scaleOf().y), PAGE) }))
  }
  const onHandleUp = (e: KeyboardEvent, i: ReviewItem) => { if (e.shiftKey || e.key === 'Shift' || e.key.startsWith('Arrow')) commit(i, boxes[i.id] ?? boxOf(i)) }
  const down = (e: RPointerEvent, i: ReviewItem, corner: Corner) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    drag.current = { id: i.id, corner, x: e.clientX, y: e.clientY, box: boxOf(i), scale: scaleOf() }
  }
  const moveDrag = (e: RPointerEvent) => {
    const d = drag.current
    if (!d) return
    setBoxes((b) => ({ ...b, [d.id]: dragCorner(d.box, d.corner, (e.clientX - d.x) / d.scale.x, (e.clientY - d.y) / d.scale.y, PAGE) }))
  }
  const upDrag = () => {
    const d = drag.current
    drag.current = null
    if (d) onCrop?.(d.id, boxes[d.id] ?? d.box)
  }

  const fixtureOnly = state === 'simulated' && !pageImg
  const sum = cur ? rubricSum(cur) : null
  const pend = waiting.length

  // ------------------------------------------------------------------ what the rule held back, in the engine's numbers
  const t = totals?.data && totals.data.supported ? totals.data : null
  const counted = (n: number | null | undefined) => (t && typeof n === 'number' ? ` (${n})` : '')
  // what is still pending here, so a question he accepted a moment ago is not counted against the engine's fresh total
  const loadedHeld = rs.items.filter((i) => i.status === 'pending' && typeof i.held === 'string' && i.held !== '').length
  const loadedWhy = why ? rs.items.filter((i) => i.status === 'pending' && i.held === why).length : 0
  const totalsFault = totals && !t && totals.state !== 'live' && totals.state !== 'simulated' ? totals : null
  const emptyWords = !heldOn ? COPY.nothingToReview
    : filter === 'held' ? (t && t.held === 0 ? 'Nothing is held back: the rule would take every pending question here.' : t ? 'None of the questions held back is loaded on this desk.' : 'Nothing is held back among the questions loaded here.')
    : filter === 'take' ? 'The rule would take none of them: every pending question here is held back for a reason.'
    : COPY.nothingToReview
  const heldBar = heldOn && (
    <div className="rv-held" data-filter={filter}>
      <div className="rv-held-row">
        <Segmented<HeldFilter>
          variant="choice"
          label="Which pending questions"
          value={filter}
          onChange={(f) => { setFilter(f); setWhy(null) }}
          options={[
            { id: 'held', label: `Held back${counted(t?.held)}` },
            { id: 'take', label: `The rule would take${counted(t?.take)}` },
            { id: 'all', label: `All pending${counted(t?.pending)}` },
          ]}
        />
        {t && t.reasons.length > 0 && (
          <div className="rv-why-list" role="group" aria-label="Held back, by the rule's reason">
            {t.reasons.map((r) => (
              <button key={r.reason} type="button" className="rv-why-key" aria-pressed={why === r.reason} data-reason={r.reason}
                onClick={() => { setFilter('held'); setWhy(why === r.reason ? null : r.reason) }}>
                {r.reason}: {r.n}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="rv-held-say" data-held-say="">
        {totalsFault ? (
          <span className="rv-note" data-state={totalsFault.state}><Lamp reading={readingOf({ state: totalsFault.state, reason: totalsFault.reason })} /><span>{totalsFault.reason}</span></span>
        ) : why ? (
          <span data-page-only="">This page only: the engine does not filter by reason, so these are the {loadedWhy} loaded here of the {t?.reasons.find((r) => r.reason === why)?.n ?? loadedWhy} it counts for "{why}".</span>
        ) : t && filter === 'held' && loadedHeld !== t.held ? (
          <span data-partial="">{loadedHeld} of the {t.held} held back are loaded on this desk.</span>
        ) : null}
        {t && (t.take ?? 0) > 0 && <span data-rule-switch="">The rule would take {t.take}. {RULE_SWITCH}</span>}
      </p>
    </div>
  )

  return (
    <div
      ref={root}
      className="rv-desk"
      data-component="review-desk"
      data-state={state}
      role={modal ? 'dialog' : 'region'}
      aria-modal={modal ? true : undefined}
      aria-label={`Review desk${paperLabel ? `: ${paperLabel}` : ''}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <header className="rv-head">
        <div className="rv-title">
          <h2>Review desk</h2>
          <span className="rv-sub">{paperLabel ?? 'No paper chosen'}</span>
        </div>
        <span className="rv-count" aria-label={`${done} of ${list.length} reviewed`}>
          <b>{countText(done, list.length)}</b> reviewed
        </span>
        <span className="rv-lamp">
          <Lamp reading={readingOf({ state, reason })} />
        </span>
        {!heldOn && <PrimaryButton
          claimId="review-accept-certain"
          rank="overlay"
          when={sure.length > 0}
          className="rv-primary"
          onClick={acceptCertain}
          disabledReason={sure.length === 0 ? (pend === 0 ? COPY.nothingToReview : 'No question is certain yet') : undefined}
          title={COPY.acceptCertainHint}
          aria-keyshortcuts="Shift+A"
        >
          {COPY.acceptCertain}{sure.length ? ` (${sure.length})` : ''}
        </PrimaryButton>}
        {modal && <button type="button" className="rv-close" aria-label="Close the review desk" onClick={onClose}>×</button>}
      </header>

      {(heldBar || ocrMissing || modelBusy || rs.undo || engineTooOld || refused) && (
        <div className="rv-row2">
          {heldBar}
          {(ocrMissing || modelBusy || rs.undo || engineTooOld || refused) && (
            <div className="rv-strip" role="status">
              {refused && <span className="rv-note" data-state="fault" data-refused=""><Lamp reading={readingOf({ state: 'fault', reason: refused })} /><span>{refused}</span></span>}
              {engineTooOld && <span className="rv-note" data-too-old=""><span>{TOO_OLD}</span></span>}
              {ocrMissing && <span className="rv-note" data-state="fault"><Lamp reading={readingOf({ state: 'fault', reason: COPY.ocrMissing })} /><span>{COPY.ocrMissing}</span></span>}
              {modelBusy && <span className="rv-note" data-state="waiting"><Lamp reading={readingOf({ state: 'waiting', reason: COPY.rulesOnly })} /><span>{COPY.rulesOnly}</span></span>}
              {rs.undo && <span className="rv-note rv-undo"><span>{COPY.rejected}</span><Button size="sm" onClick={undo} aria-keyshortcuts="U">{COPY.undo}</Button></span>}
            </div>
          )}
        </div>
      )}

      <div className="rv-body">
        <section className="rv-page" aria-label="The page and the boxes the reader found">
          <div ref={sheet} className="rv-sheet" data-fixture={fixtureOnly ? 'true' : undefined}>
            {pageImg ? <img src={pageImg} alt="The page as printed" draggable={false} /> : fixtureOnly ? (
              <svg className="rv-fake" viewBox={`0 0 ${PAGE.w} ${PAGE.h}`} aria-hidden="true">
                {Array.from({ length: 30 }, (_, i) => <rect key={i} x="30" y={28 + i * 18} width={140 + ((i * 53) % 280)} height="6" rx="3" />)}
              </svg>
            ) : <div className="rv-hollow">page image not rendered</div>}
            {fixtureOnly && <span className="pp-stamp rv-page-stamp">SIMULATED</span>}
            {sameFile.map((i) => {
              const [x, y, w, h] = boxOf(i)
              const sel = i.id === rs.cursorId
              return (
                <div key={i.id} className="rv-boxwrap" style={{ left: `${(x / PAGE.w) * 100}%`, top: `${(y / PAGE.h) * 100}%`, width: `${(w / PAGE.w) * 100}%`, height: `${(h / PAGE.h) * 100}%` }}>
                  <button type="button" className="rv-box" data-sel={sel ? 'true' : undefined} data-status={i.status} onClick={() => dispatch({ type: 'go', id: i.id })} aria-label={`${i.number}, ${i.status}${heldOn && i.held ? `, held back: ${i.held}` : ''}${sel ? ', current' : ''}`} aria-current={sel ? 'true' : undefined}>
                    <span className="rv-box-no">{i.status === 'accepted' ? '✓ ' : i.status === 'rejected' ? '× ' : ''}{i.number}{i.notQuestion ? ', not a question' : ''}</span>
                  </button>
                  {sel && (['tl', 'tr', 'bl', 'br'] as Corner[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="rv-handle"
                      data-handle={c}
                      aria-label={`Crop handle, ${{ tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' }[c]}. Shift and arrows move an edge 4 pixels.`}
                      onKeyDown={(e) => onHandleKey(e, i, c)}
                      onKeyUp={(e) => onHandleUp(e, i)}
                      onPointerDown={(e) => down(e, i, c)}
                      onPointerMove={moveDrag}
                      onPointerUp={upDrag}
                    />
                  ))}
                </div>
              )
            })}
          </div>
        </section>

        <section className="rv-work" aria-label="The question under review">
          <TraceLine events={events} />
          {cur && list.includes(cur) ? (
            <>
              {/* the engine's reason, word for word, as text beside the question (never a colour alone) */}
              {heldOn && typeof cur.held === 'string' && (
                <p className="rv-held-why" data-held={cur.held}>
                  {cur.held ? <><b>Held back by the rule:</b> {cur.held}.</> : 'The rule would take this one; it waits for your A all the same.'}
                </p>
              )}
              <CropCard
                img={cur.crop.img}
                bbox={boxOf(cur)}
                text={editing && draft ? draft.stem : cur.crop.text}
                textStatus={cur.crop.textStatus}
                editing={editing}
                onText={(v) => setDraft((d) => (d ? { ...d, stem: v } : d))}
                onVerify={(v) => dispatch({ type: 'verify', verified: v })}
                sideBySide={side}
                compact={rubric}
                simulated={state === 'simulated'}
                ocr={cur.ocrConfidence != null || cur.wholePage ? { confidence: cur.ocrConfidence ?? null, wholePage: cur.wholePage } : undefined}
                label={`${cur.number} of ${topic(cur.topicId)?.label ?? 'topic'}`}
                chips={<><TagChip source={cur.tag} label={`margin ${cur.margin.toFixed(2)}`} />{cur.hand?.includes('stem') && <TagChip source="HAND" label="text" />}</>}
              />
              {rubric ? (
                <div className="rv-rubric-strip">
                  <RubricChips points={cur.rubric} awarded={[]} onToggle={() => undefined} label={`Rubric points of ${cur.number}`} />
                  <RubricAdd onAdd={(text, marks) => dispatch({ type: 'addPoint', text, marks })} />
                  <div className="rv-sumrow">
                    <p className="rv-sum" data-ok={sum?.ok ? 'true' : undefined}>
                      {sum && sum.total !== null ? COPY.rubricSum(sum.sum, sum.total) : 'Set the marks first: points must sum to them'}
                    </p>
                    <Button size="sm" onClick={() => cur && onDraftPoints?.(cur.id)} disabledReason={onDraftPoints ? undefined : COPY.draftWaiting}>{COPY.draftPoints}</Button>
                  </div>
                </div>
              ) : (
                <div className="rv-fields">
                  <Field name="marks" chip={cur.hand?.includes('marks') ? 'HAND' : 'RULE'}>
                    {editing && draft ? <input className="rv-input" inputMode="numeric" aria-label="Marks" value={draft.marks} onChange={(e) => setDraft({ ...draft, marks: e.target.value })} /> : cur.marks === null ? <em className="rv-miss" data-marks={cur.marksNotPrinted ? 'not-printed' : 'missing'}>{cur.marksNotPrinted ? 'marks not printed' : 'not found'}</em> : cur.marks}
                  </Field>
                  <Field name="topic" chip={cur.tag}>
                    {editing && draft ? (
                      <select className="rv-input" aria-label="Topic" value={draft.topicId} onChange={(e) => setDraft({ ...draft, topicId: e.target.value })}>
                        {topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </select>
                    ) : topic(cur.topicId)?.label}
                  </Field>
                  <Field name="unit" chip="RULE">{topic(cur.topicId)?.unit}</Field>
                  <Field name="type" chip={cur.hand?.includes('type') ? 'HAND' : 'RULE'}>
                    {editing && draft ? (
                      <select className="rv-input" aria-label="Question type" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as QType })}>
                        {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                      </select>
                    ) : TYPES.find((t) => t.id === cur.type)?.label}
                  </Field>
                  {(cur.notQuestion || provenanceWords(cur)) && (
                    <p className="rv-prov" data-prov="">
                      {cur.notQuestion && <span data-notq="">Not a question, judged by {cur.notQuestionBy === 'rule' || !cur.notQuestionBy ? 'the rule' : `the model ${cur.notQuestionBy}`}: it is kept out of acceptance. </span>}
                      {provenanceWords(cur) && <span>{provenanceWords(cur)}.</span>}
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="rv-none" data-empty={heldOn ? filter : undefined}><p>{emptyWords}</p></div>
          )}

          <div className="rv-actionbar">
            <div className="rv-actions" role="group" aria-label="Decide on this question">
              {editing ? (
                <>
                  <Button size="sm" tone="quiet" onClick={save} aria-keyshortcuts="Control+Enter">Save</Button>
                  <Button size="sm" onClick={() => setEditing(false)} aria-keyshortcuts="Escape">Cancel</Button>
                </>
              ) : (
                <>
                  {cur?.notQuestion
                    ? <Button size="sm" disabledReason="Not a question: it has no Accept." aria-keyshortcuts="A">Accept</Button>
                    : <Button size="sm" onClick={accept} disabled={!cur || cur.status === 'accepted'} aria-keyshortcuts="A">Accept</Button>}
                  <Button size="sm" onClick={() => setEditing(true)} disabled={!cur} aria-keyshortcuts="E">Edit</Button>
                  <Button size="sm" onClick={reject} disabled={!cur || cur.status === 'rejected'} aria-keyshortcuts="Backspace">Reject</Button>
                  <Button size="sm" tone="quiet" aria-expanded={more} aria-controls={moreId} onClick={() => setMore((v) => !v)}>More</Button>
                  <span className="rv-step" role="group" aria-label="Step between questions">
                    <button type="button" className="pp-pg" aria-label="Previous question" aria-keyshortcuts="K" onClick={() => dispatch({ type: 'step', by: -1 })}>‹</button>
                    <button type="button" className="pp-pg" aria-label="Next question" aria-keyshortcuts="J" onClick={() => dispatch({ type: 'step', by: 1 })}>›</button>
                  </span>
                </>
              )}
            </div>
            <div id={moreId} className="rv-more" role="group" aria-label="More on this question" hidden={!more || editing}>
              <Button size="sm" onClick={merge} disabled={!cur} aria-keyshortcuts="M">Merge with previous</Button>
              <Button size="sm" onClick={split} disabled={!cur} aria-keyshortcuts="S">Split</Button>
              <Button size="sm" onClick={next} disabled={pend < 2} aria-keyshortcuts="N">Next uncertain</Button>
              <Switch checked={side} onChange={setSide} label="Text beside crop (T)" />
              <Switch checked={rubric} onChange={setRubric} label="Rubric strip (R)" />
            </div>
          </div>
          <p className="rv-keys" aria-hidden="true">A accept · E edit · M merge · S split · Backspace reject · N next uncertain · U undo · J K step · T text · R rubric</p>
        </section>
      </div>

      <footer className="rv-foot">
        <span>{FOOTER}</span>
        <span className="ww-sr-only" role="status" aria-live="polite">{say}</span>
      </footer>
    </div>
  )
}

function RubricAdd({ onAdd }: { onAdd: (text: string, marks: number) => void }) {
  const [text, setText] = useState('')
  const [marks, setMarks] = useState('1')
  const go = () => { const m = Number(marks); if (text.trim() && m > 0) { onAdd(text, m); setText('') } }
  return (
    <form className="rv-add" onSubmit={(e) => { e.preventDefault(); go() }}>
      <input className="rv-input" aria-label="Point text" placeholder="A point the answer must make" value={text} onChange={(e) => setText(e.target.value)} />
      <input className="rv-input rv-input-n" aria-label="Marks for the point" inputMode="numeric" value={marks} onChange={(e) => setMarks(e.target.value)} />
      <Button size="sm" type="submit">Add point</Button>
    </form>
  )
}
