// Day / Week (spec 20.6.2 and 20.5.3, package L03; rebuilt in package W, 30 Nov): the whole week's plan, past and coming days together,
// beside the timetable rack and the attendance margin ledger. Planned blocks are hollow (a recessed form with the kind's ring), done
// ones solid (a raised tile with its disc), and the word says which, so the difference is never only a drawing.
//
//   desk (PLAN tray >= 700 px)   head | the add line | seven day columns, each headed by what it holds in words ("2 done · 3 planned")
//   list (narrower, the phone)   head | the add line | the seven days as sections one under another, all of them, never one at a time
//
// The owner on 28 Nov: "the week looks empty; earlier days' data should be kept and shown" and "in planning I want to see the whole
// week's plan and edit it myself". Two causes, measured at 1366 x 768 under the v3 look: the PLAN tray was 650 px wide, under the
// 700 px of the seven-column form, so the week drew ONE day (today) under seven chips; and the earlier days were blank because the
// only day source is the Day port, whose null adapter answers WAITING. What the plan engine already keeps (time logged, contracts
// finished, learning entries) and the weekly schedule it builds each day from were in the usePlan store all along; `kept.ts` reads them.
//
// Editing goes through the Day port as before: `m` (or the Move key) moves a planned row, Done and Remove send `done` and `delete`. A
// new row goes to the week plan store (`plan-store.ts`), because a LogAction carries no text. Both answer WAITING until the engine has
// a day-plan route, and the screen says so in one plain line instead of pretending a save. Rows read from the kept log or the weekly
// schedule are not the day log's, so they say where they change instead of offering keys that cannot work.
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react'
import { Button, Drawer, IconButton } from '../../../shared/kit'
import { CaptureLine } from '../../../shared/capture'
import { DayMark, shortDate, addDays } from '../../../shared/almanac'
import { showsNumber, type LampState } from '../../../shared/lamp'
import { LampWord } from '../today/Plate'
import { useAttendance } from '../../life/useLife'
import type { AttendanceAnswer } from '../../life/derive'
import { usePlan } from '../../../germoney/game/plan'
import { liveDays } from '../month/live'
import { DAY_PORT, type DayDetail, type DayPort, type LogOp, type PortReply } from '../ports'
import { attempt, useForm, useRead, useToday } from './hooks'
import { AllDrawer, Margins, Rack, type FreeSlot } from './Rack'
import { DayAdd } from './DayAdd'
import { keptRows, scheduleRows, summarise, summaryWords, type KeptPlan } from './kept'
import { WEEK_PLAN, type WeekPlanStore } from './plan-store'
import {
  dayName, dayNum, fmtMinutes, ledgerReading, moveTarget, plannedMinutes, sortBlocks, weekDates, weekLabel, weekStart,
  type MarginRow, type RackClass, type WeekBlock,
} from './model'
import '../../../styles/design/primitive.css'
import '../today/today.css'
import './base.css'
import './week.css'
import '../v3/day-v3.css'
import { lookV3Enabled } from '../../../shell/look'
import { useViewChrome, Zones, type ViewChromeSpec } from '../../../shell/v3'

/** Rows a desk column draws before "+N more"; the list form draws every row. Six rows of 52 px fill the 1366 x 768 column. */
const MAX_BLOCKS = 6

type Details = Record<string, PortReply<DayDetail>>

/** The lamp of the week from its seven reads and what the stores know: SIMULATED if any row is invented, FAULT if a read broke, LIVE when anything real is drawn. */
export function weekLamp(replies: readonly PortReply<unknown>[], hasLive: boolean): { state: LampState; reason: string } {
  const sim = replies.find((r) => r.state === 'simulated')
  if (sim) return { state: 'simulated', reason: sim.reason }
  const fault = replies.find((r) => r.state === 'fault')
  if (fault) return { state: 'fault', reason: fault.reason }
  if (hasLive || replies.some((r) => r.state === 'live')) {
    // a mixed state carries one lamp, so the reason names what is still not read: the day log's port, while it answers WAITING or PLANNED
    const idle = replies.find((r) => r.state === 'waiting' || r.state === 'planned')
    const base = 'your logs, your weekly schedule and today\'s classes'
    return { state: 'live', reason: idle ? `${base}; the day log is waiting` : base }
  }
  const first = replies[0]
  return first ? { state: first.state === 'planned' ? 'planned' : 'waiting', reason: first.reason } : { state: 'waiting', reason: 'reading the week' }
}

/** The blocks of one day: the port's rows, what the plan engine kept, the weekly schedule, and today's classes. */
export function blocksOf(date: string, today: string, reply: PortReply<DayDetail> | undefined, live: { minutes: number | null; classes: readonly RackClass[]; kept?: KeptPlan | null }): WeekBlock[] {
  const out: WeekBlock[] = []
  const d = reply?.data
  if (d && reply && showsNumber(reply.state)) {
    for (const h of d.happened) out.push({ id: h.id, date, time: h.time, kind: h.kind, text: h.text, status: 'done', state: reply.state, movable: false })
    for (const p of d.planned) out.push({ id: p.id, date, time: p.time, kind: p.kind, text: p.text, status: p.status, state: reply.state, movable: p.status === 'planned' })
  }
  const kept = live.kept ? keptRows(live.kept.events, date) : []
  out.push(...kept)
  if (live.kept) out.push(...scheduleRows(live.kept, date, today))
  // what the port or the kept log already lists (a study block, a class) is not drawn a second time from the stores
  const portHas = (k: string) => out.some((x) => x.kind === k && x.status === 'done')
  if (live.minutes && live.minutes > 0 && !portHas('study')) out.push({ id: `live-study-${date}`, date, time: null, kind: 'study', text: 'Study logged', status: 'done', state: 'live', minutes: live.minutes, movable: false })
  if (date === today && !out.some((x) => x.kind === 'class')) {
    for (const c of live.classes) {
      if (c.status === 'absent' || c.status === 'cancelled') continue
      out.push({ id: `live-class-${c.id}`, date, time: c.start, kind: 'class', text: c.name, status: c.status === 'present' ? 'done' : 'planned', state: 'live', movable: false })
    }
  }
  // on a day already gone, what was done leads (it is what the day kept); the plan it had follows, in time order
  const sorted = out.sort(sortBlocks)
  return date < today ? [...sorted.filter((b) => b.status === 'done'), ...sorted.filter((b) => b.status !== 'done')] : sorted
}

/** The word under a block: done, planned, carried on, or "was planned" for a schedule row of a day already gone. */
const statusWord = (b: WeekBlock) => (b.status === 'done' ? 'done' : b.status === 'carried' ? 'planned, carried on' : b.past ? 'was planned' : 'planned')
/** Where a row that has no keys of its own can be changed. */
const whereItChanges = (b: WeekBlock) => b.source === 'kept'
  ? 'This row is what you logged; the plan engine keeps it as it was.'
  : b.source === 'schedule'
    ? 'This block comes from your weekly schedule; it changes in Settings, for every week.'
    : b.kind === 'class' ? 'A class comes from your timetable; mark it in Today.' : 'This row cannot be changed here.'

export interface WeekPageProps {
  port?: DayPort
  /** Where a new row is added (a LogAction carries no text). */
  planStore?: WeekPlanStore
  /** A fixed clock (the bench and the tests). Absent: the real date. */
  today?: string
  form?: 'desk' | 'phone'
  /** Study minutes by date from the plan's log (LIVE). */
  minutes?: Readonly<Record<string, number>>
  /** What the plan engine keeps (events, the weekly schedule, today's blocks), from the usePlan store. */
  kept?: KeptPlan | null
  /** The attendance answer: undefined while it is being read, null when it could not be. */
  attendance?: AttendanceAnswer | null
  /** The attendance rows are invented (the bench). */
  simulated?: boolean
  initialMove?: { id: string; date: string } | null
  initialAll?: boolean
}

export function WeekPage({ port = DAY_PORT, planStore = WEEK_PLAN, today: fixedToday, form: forcedForm, minutes = {}, kept = null, attendance, simulated = false, initialMove = null, initialAll = false }: WeekPageProps) {
  const root = useRef<HTMLDivElement>(null)
  // under the v3 look the week is one tray, so the form (seven columns or the days one under another) follows that tray's width
  const v3 = lookV3Enabled()
  const body = useRef<HTMLDivElement>(null)
  const form = useForm(v3 ? body : root, forcedForm)
  const today = useToday(fixedToday)
  const [start, setStart] = useState(() => weekStart(today))
  const [version, setVersion] = useState(0)
  const [moving, setMoving] = useState<{ id: string; from: string; to: string } | null>(initialMove ? { id: initialMove.id, from: initialMove.date, to: initialMove.date } : null)
  const [note, setNote] = useState<string | null>(null)
  const [all, setAll] = useState(initialAll)
  const [focusDate, setFocusDate] = useState<string | null>(null)
  const staleRef = useRef<Details | null>(null)
  const [free, setFree] = useState<FreeSlot | null>(null)
  /** The block that last took focus: the keys in the foot act on it. */
  const [picked, setPicked] = useState<string | null>(null)
  const dates = useMemo(() => weekDates(start), [start])
  const [addDate, setAddDate] = useState(today)
  const addDay = dates.includes(addDate) ? addDate : dates.includes(today) ? today : dates[0]

  const reply = useRead<Details>(`w:${start}:${version}`, async () => {
    const rs = await Promise.all(dates.map((d) => port.day(d)))
    return { state: 'live', reason: '', since: null, data: Object.fromEntries(dates.map((d, i) => [d, rs[i]])) }
  }, `w:${start}`)
  // a read that broke keeps its state and its reason: it is FAULT with a way to try again, never an endless "reading the week"
  const readFault = reply && reply.state === 'fault' ? reply : null
  const details = reply && !readFault ? reply.data : null

  // attendance, as the rack and the ledger read it
  const att = attendance && attendance.status === 'ok' ? attendance : null
  const classes: RackClass[] = useMemo(() => (att?.today ?? []).map((c) => ({ id: c.id, start: c.start, end: c.end, name: c.name, room: c.room, status: c.status })), [att])
  const rows: MarginRow[] = useMemo(() => (att?.subjects ?? []).map((s) => ({ subject: s.subject, name: s.name, held: s.held, attended: s.attended, last: s.last })), [att])
  const required = att?.rule.threshold ?? 0.75
  const margins = att ? ledgerReading(rows, today, simulated) : { state: 'waiting' as LampState, reason: attendance === undefined ? 'reading the attendance' : attendance ? attendance.say || 'attendance is not available' : 'the attendance could not be read' }
  const rack: { state: LampState; reason: string } = att ? (simulated ? { state: 'simulated', reason: 'invented rows, not your records' } : { state: 'live', reason: 'from your timetable' }) : { state: 'waiting', reason: margins.reason }

  const blocks = useMemo(() => {
    const m = new Map<string, WeekBlock[]>()
    for (const d of dates) m.set(d, blocksOf(d, today, details?.[d], { minutes: minutes[d] ?? null, classes: d === today ? classes : [], kept }))
    return m
  }, [dates, today, details, minutes, classes, kept])
  const hasLive = [...blocks.values()].some((b) => b.some((x) => x.state === 'live'))
  const lamp = readFault
    ? { state: 'fault' as LampState, reason: `${readFault.reason}. The week could not be read.` }
    : details ? weekLamp(Object.values(details), hasLive) : { state: 'waiting' as LampState, reason: 'reading the week' }
  // the day log takes edits only when its port answers with a figure; the null adapter answers WAITING, and the page says so once
  const logOpen = !!details && dates.some((d) => showsNumber(details[d]?.state ?? 'waiting'))

  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  const stepWeek = (n: -1 | 1) => { setMoving(null); setPicked(null); setStart((s) => addDays(s, 7 * n)) }

  const commit = async () => {
    if (!moving) return
    const { id, from, to } = moving
    setMoving(null)
    if (from === to) { setNote('The block stays where it is.'); return }
    const r = await attempt(() => port.logs({ op: 'move', date: from, id, to }), setNote)
    if (!r) return
    const applied = !!r.data?.applied && showsNumber(r.state)
    setNote(applied && r.data ? r.data.message : `${r.reason}${applied ? '' : '. Nothing was saved.'}`)
    if (applied) { staleRef.current = details; setFocusDate(to); refresh() }
  }

  /** Done and Remove: one write through the port, then one read of the week (never a timer). */
  const runOp = async (op: Extract<LogOp, 'done' | 'delete'>, b: WeekBlock) => {
    const r = await attempt(() => port.logs({ op, date: b.date, id: b.id }), setNote)
    if (!r) return
    const applied = !!r.data?.applied && showsNumber(r.state)
    setNote(applied && r.data ? r.data.message : `${r.reason}${applied ? '' : '. Nothing was saved.'}`)
    if (applied) { if (op === 'delete') setPicked(null); refresh() }
  }

  // The move keys belong to the block being moved (or the page itself, for a move started from the bench): on Next week, This week, the rack
  // or a key in the drawer, Enter and Space do what that control does and the arrows move the focus as usual.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const t = e.target as HTMLElement
    if (!root.current?.contains(t)) return
    if (moving) {
      if (!(t === root.current || t.closest('.wk-block[data-moving="true"]'))) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setMoving({ ...moving, to: moveTarget(dates, moving.to, e.key === 'ArrowLeft' ? -1 : 1) }) }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void commit() }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMoving(null); setNote('Move cancelled. The block stays where it is.') }
      return
    }
    if (e.key !== 'm' || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
    const b = t.closest<HTMLElement>('.wk-block')
    if (!b) return
    e.preventDefault()
    if (b.dataset.movable !== 'true') { setNote('Only a planned block can move. Done blocks, your class marks and your weekly schedule stay where they are.'); return }
    setMoving({ id: b.dataset.id ?? '', from: b.dataset.date ?? '', to: b.dataset.date ?? '' })
  }

  // a block that takes focus (a press or Tab) becomes the one the foot's keys act on
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    const b = (e.target as HTMLElement).closest?.<HTMLElement>('.wk-block')
    if (b) setPicked(b.dataset.id ?? null)
  }

  // a move ends when focus leaves the block being moved: nothing is placed by a key pressed somewhere else
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!moving) return
    if (!(e.target as HTMLElement).closest?.('.wk-block[data-moving="true"]')) return
    const to = e.relatedTarget as HTMLElement | null
    if (to?.closest?.('.wk-block[data-moving="true"], .wk-movekeys')) return
    if (!to && typeof document.hasFocus === 'function' && !document.hasFocus()) return
    setMoving(null)
    setNote('Move cancelled. The block stays where it is.')
  }

  // after a placed move, focus returns to the first block of the day it landed on (the block's id changes with its date)
  useEffect(() => {
    if (!focusDate) return
    if (readFault) { setFocusDate(null); return }
    if (!details || details === staleRef.current) return // the re-read has not landed: the old week is still on screen
    root.current?.querySelector<HTMLElement>(`.wk-day[data-date="${focusDate}"] .wk-block`)?.focus()
    setFocusDate(null)
  }, [focusDate, details, readFault])

  // the dock's own mode on the week: a line typed there is added to the day chosen in the add line (the same store, the same answer)
  const chrome = useMemo<ViewChromeSpec | null>(() => (v3 ? {
    dock: {
      modes: [{ id: 'add', label: 'Add', prefix: 'add>', example: `16:00 revise, added to ${shortDate(addDay)}`, action: 'Add' }],
      onSubmit: async (_mode, line) => {
        const text = line.trim()
        if (!text) return false
        const r = await planStore.add({ date: addDay, time: null, text })
        const saved = !!r.data?.applied && showsNumber(r.state)
        setNote(saved ? r.data?.message ?? 'Added.' : `Not saved: ${r.reason}.`)
        if (saved) refresh()
        return saved
      },
    },
  } : null), [v3, addDay, planStore, refresh])
  useViewChrome(chrome)

  const phone = form === 'phone'
  const flat = [...blocks.values()].flat()
  const movingBlock = moving ? flat.find((b) => b.id === moving.id) : null
  const status = moving
    ? `Moving ${movingBlock ? `"${movingBlock.text}"` : 'the block'} to ${shortDate(moving.to)}. Left and Right choose the day, Enter places it, Escape cancels.`
    : note
  const pickedBlock = picked ? flat.find((b) => b.id === picked) ?? null : null

  // the pointer path of a move, the same steps as m, the arrows, Enter and Esc
  const startMove = (b: WeekBlock) => {
    setMoving({ id: b.id, from: b.date, to: b.date })
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`.wk-block[data-id="${b.id}"]`)?.focus())
  }
  const stepMove = (n: -1 | 1) => { if (moving) setMoving({ ...moving, to: moveTarget(dates, moving.to, n) }) }
  const cancelMove = () => { setMoving(null); setNote('Move cancelled. The block stays where it is.') }

  const noBlocks = flat.length === 0
  const portRead = !!details && dates.every((d) => showsNumber(details[d]?.state ?? 'waiting'))
  const emptyLine = `${portRead ? 'Nothing is planned this week.' : 'No block yet this week.'} Add a row to start.`
  const days = dates.map((d) => {
    const list = blocks.get(d) ?? []
    const planned = plannedMinutes(list)
    const shown = phone ? list : list.slice(0, MAX_BLOCKS)
    const past = d < today
    const sum = summarise(list)
    return (
      <section key={d} className="wk-day" data-date={d} data-today={d === today ? 'true' : undefined} data-past={past ? 'true' : undefined}
        data-landing={moving && moving.to === d && moving.from !== d ? 'true' : undefined} aria-label={`${shortDate(d)}${d === today ? ', today' : ''}: ${summaryWords(sum, past)}`} aria-current={d === today ? 'date' : undefined}>
        <header className="wk-day-head">
          <span className="wk-day-name">{dayName(d)}</span>
          <span className="wk-day-num dy-mono">{dayNum(d)}</span>
          {d === today && <span className="wk-day-when">today</span>}
          <span className="wk-sum" aria-hidden="true">{summaryWords(sum, past)}</span>
          {d === today && <span className="wk-notch" aria-hidden="true" />}
        </header>
        <div className="wk-well" data-empty={list.length === 0 ? 'true' : undefined}>
          <ul className="wk-blocks" aria-label={list.length === 0 ? 'No block' : 'Blocks'}>
            {moving && moving.to === d && moving.from !== d && <li className="wk-landing" role="presentation">Lands here</li>}
            {shown.map((b) => (
              <li key={b.id}>
                <div role="group" tabIndex={0} className="wk-block dy-raised" data-status={b.status} data-kind={b.kind} data-movable={b.movable ? 'true' : 'false'} data-moving={moving?.id === b.id ? 'true' : undefined}
                  data-id={b.id} data-date={b.date} data-source={b.source} data-past={b.past ? 'true' : undefined} data-picked={picked === b.id ? 'true' : undefined}
                  aria-label={`${b.text}${b.time ? `, ${b.time}` : ''}, ${statusWord(b)}${b.movable ? '. Press m to move it' : ''}`}>
                  <DayMark kind={b.kind} done={b.status === 'done'} decorative size={14} />
                  <span className="wk-block-text">
                    <span className="wk-block-line">{b.time && <span className="dy-mono wk-block-time">{b.time}</span>}<span className="wk-block-what">{b.text}</span></span>
                    <span className="wk-block-meta">{statusWord(b)}{b.minutes && showsNumber(b.state) ? ` · ${b.minutes} min` : ''}</span>
                  </span>
                </div>
              </li>
            ))}
            {list.length > shown.length && <li className="wk-more">+{list.length - shown.length} more</li>}
            {list.length === 0 && !noBlocks && <li className="wk-empty" role="presentation">Nothing on this day.</li>}
          </ul>
          {planned !== null && <footer className="wk-day-foot dy-mono">planned {fmtMinutes(planned)}</footer>}
        </div>
      </section>
    )
  })

  // the keys of the picked row: Move, Done and Remove for a planned row of the day log, Remove for a done one; a row read from
  // elsewhere says where it changes instead
  const pickedKeys = pickedBlock && !moving ? (
    pickedBlock.source || pickedBlock.id.startsWith('live-') ? (
      <p className="wk-where" data-where="">{whereItChanges(pickedBlock)}</p>
    ) : (
      <span className="wk-movekeys wk-edit" role="group" aria-label={`Change "${pickedBlock.text}"`}>
        {pickedBlock.movable && <Button grouped onClick={() => startMove(pickedBlock)} data-act="move-block"><GripVertical size={16} aria-hidden="true" />Move</Button>}
        {pickedBlock.status !== 'done' && <Button grouped onClick={() => void runOp('done', pickedBlock)} data-act="done-block">Done</Button>}
        <Button grouped onClick={() => void runOp('delete', pickedBlock)} data-act="remove-block">Remove</Button>
      </span>
    )
  ) : null
  const moveKeys = moving ? (
    <span className="wk-movekeys" role="group" aria-label="Move the block">
      <IconButton label="One day earlier" grouped onClick={() => stepMove(-1)}><ChevronLeft size={18} aria-hidden="true" /></IconButton>
      <IconButton label="One day later" grouped onClick={() => stepMove(1)}><ChevronRight size={18} aria-hidden="true" /></IconButton>
      <Button grouped onClick={() => void commit()} data-act="place-block">Place it</Button>
      <Button grouped onClick={cancelMove} data-act="cancel-move">Cancel</Button>
    </span>
  ) : pickedKeys

  const head = (
  <header className="dy-head">
    <div className="dy-head-text">
      <h1 className="dy-title">Week <small>{weekLabel(start)}</small></h1>
      <p className="dy-sub" role="status"><LampWord state={lamp.state} /><span className="dy-why">{lamp.reason}</span></p>
    </div>
    <div className="dy-keys">
      <IconButton label="Previous week" grouped onClick={() => stepWeek(-1)}><ChevronLeft size={18} aria-hidden="true" /></IconButton>
      <IconButton label="Next week" grouped onClick={() => stepWeek(1)}><ChevronRight size={18} aria-hidden="true" /></IconButton>
      {readFault && <Button grouped onClick={refresh} data-act="retry-week">Try again</Button>}
      <Button grouped onClick={() => { setMoving(null); setPicked(null); setStart(weekStart(today)) }} data-key="this-week">This week</Button>
    </div>
  </header>
  )
  const add = <DayAdd store={planStore} dates={dates} date={addDay} onDate={setAddDate} today={today} onSaved={refresh} className="wk-adder" />
  // said once, in words, while the day log answers WAITING: nothing added, moved, marked done or removed here is kept
  const noRoute = !logOpen && !!details && <p className="wk-noroute" data-noroute="">Not kept yet: the day plan has no route in the engine, so adding, moving, done and remove save nothing.</p>
  const left = (
  <div className="wk-left">
    {add}
    {noRoute}
    <div className="wk-frame" data-empty={noBlocks ? 'true' : undefined}>
      <div className="wk-week" aria-label="The week">{days}</div>
    </div>
    {noBlocks && <p className="wk-empty wk-empty-week">{emptyLine}</p>}
    <div className="wk-foot">
      <p className="wk-line" role="status" aria-live="polite" data-moving={moving ? 'true' : undefined}>
        {status ?? <>A planned block is hollow, a done one solid. Press <kbd>m</kbd> on a planned block to move it. Pick any block to change it.</>}
      </p>
      {moveKeys}
    </div>
  </div>
  )
  // under the v3 look the trays scroll their own bodies, so the rack and the ledger show every row; the older frame keeps its short plates
  const rackCell = (<div className="dy-cell"><Rack classes={classes} state={rack.state} reason={rack.reason} onAll={() => setAll(true)} onFree={setFree} rows={v3 ? Infinity : undefined} /></div>)
  const margCell = (<div className="dy-cell"><Margins rows={rows} required={required} state={margins.state} reason={margins.reason} onAll={() => setAll(true)} limit={v3 ? Infinity : undefined} /></div>)
  const drawers = (
    <>
    <Drawer open={!!free} onClose={() => setFree(null)} title="Free time" place={phone ? 'bottom' : 'right'} className="dy-sheet wk-sheet">
      {free && (
        <div className="wk-drawer-body">
          <p className="dy-note">{free.from} to {free.to}, free for {fmtMinutes(free.minutes)}. Write what you would like to do in it; the line is read and nothing more.</p>
          <CaptureLine grammar="ww" label="Capture, for example: remind me today 4 pm revise" globalKey={false} initialText={`remind me today ${free.from} `}
            onCommit={() => { setFree(null); setNote('That line was understood. Nothing was saved: the intent store is not connected yet.') }} />
        </div>
      )}
    </Drawer>

    <AllDrawer open={all} onClose={() => setAll(false)} classes={classes} rows={rows} required={required} state={margins.state} reason={margins.reason} rackState={rack.state} rackReason={rack.reason} />
    </>
  )

  // under the v3 look: the same pieces in three trays (PLAN, TIMETABLE, MARGINS); the page keeps its key handlers on the root. PLAN takes
  // three fifths so its body is 700 px or more at 1366 x 768 with the rail (the seven-column form); at 2.2 it was 650 and drew one day.
  if (v3) {
    return (
    <div ref={root} className="dy wk" data-v3="" data-form={form} data-state={lamp.state} data-simulated={lamp.state === 'simulated' || simulated ? 'true' : undefined} onKeyDown={onKeyDown} onBlur={onBlur} onFocus={onFocus}>
        <Zones
          ratio={[3, 1, 1]}
          first={{
            job: 'PLAN', className: 'tv3-flush',
            children: <div className="tv3 tv3-plan" ref={body}>{head}{left}</div>,
          }}
          second={{
            job: 'TIMETABLE', peek: { name: 'Timetable', lamp: rack.state, note: rack.reason },
            children: <div className="tv3">{rackCell}</div>,
          }}
          third={{
            job: 'MARGINS', peek: { name: 'Margins', lamp: margins.state, note: margins.reason },
            children: <div className="tv3">{margCell}</div>,
          }}
        />
        {drawers}
      </div>
    )
  }

  return (
    <div ref={root} className="dy wk" data-form={form} data-state={lamp.state} data-simulated={lamp.state === 'simulated' || simulated ? 'true' : undefined} onKeyDown={onKeyDown} onBlur={onBlur} onFocus={onFocus}>
      {head}
      <div className="dy-main wk-main">
        {left}
        <div className="wk-side">
          {rackCell}
          {margCell}
        </div>
      </div>
      {drawers}
    </div>
  )
}

/** Read what the plan engine keeps from the usePlan store: one read on open (the store's own), and its re-read after each of its writes. */
export function useKept(): KeptPlan | null {
  const events = usePlan((s) => s.state?.events ?? null)
  const rotation = usePlan((s) => s.state?.rotation ?? null)
  const schedule = usePlan((s) => s.state?.schedule ?? null)
  const todayBlocks = usePlan((s) => s.today?.blocks ?? null)
  const todayDate = usePlan((s) => s.today?.date ?? null)
  useEffect(() => { if (usePlan.getState().today === null) void usePlan.getState().refresh() }, [])
  return useMemo(() => (events || schedule ? { events, rotation, schedule, todayBlocks, todayDate } : null), [events, rotation, schedule, todayBlocks, todayDate])
}

/** What the shell loads for Day / Week: the real port, the real stores, the real clock. */
export default function Week() {
  const attendance = useAttendance()
  const kept = useKept()
  const today = useToday()
  const logs = kept?.events ?? null
  const minutes = useMemo(() => {
    const out: Record<string, number> = {}
    for (const d of liveDays(today, logs, null)) if (d.minutes) out[d.date] = d.minutes
    return out
  }, [logs, today])
  // undefined = still reading; null = the route did not answer (the page then says so instead of drawing nothing)
  const att = attendance.data ?? (attendance.loading ? undefined : null)
  return <WeekPage minutes={minutes} kept={kept} attendance={att} />
}
