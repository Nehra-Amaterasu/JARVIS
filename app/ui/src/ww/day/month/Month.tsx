// Day / Month, the Life calendar under shell v2 (spec 20.6.1, package L01). One canvas at 1366 x 768: a head (the month, previous and
// next, Week / Month / Year, Today, the Google lamp, Marks), the Almanac grid at the left, the month reading at the right and the
// weekday strip under the grid. At 390 px it is one column and the tap on a day opens a bottom sheet. Registered by
// shell/views/day-month.view.ts, so it replaces the frame on Day / Month only.
//
// Honest by construction: the month's days come through the Day port (a null adapter says WAITING and why) joined with what the
// existing stores already know and the student tapped (the plan's minutes, today's classes), which are LIVE. A figure is drawn only
// when its own lamp is LIVE or SIMULATED; the head says which source it is reading and in what state.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button, IconButton, Lamp, NO_VALUE, Popover, Segmented } from '../../../shared/kit'
import {
  Almanac, DayMark, KINDS, MarksLegend, SHAPES, addDays, addMonths, mergeDays, monthLabel, monthOf, monthReading, pageLamp, shortDate, ymd,
  type AlmanacMode, type DayData, type Exam, type Kind,
} from '../../../shared/almanac'
import { showsNumber, type LampState } from '../../../shared/lamp'
import { useLeft } from '../../left/store'
import { usePlan } from '../../../germoney/game/plan'
import { DayDrawer } from '../drawer/DayDrawer'
import { DAY_PORT, type DayPort, type IntentRow, type LogOp, type PortReply } from '../ports'
import { FACES } from './faces'
import { liveDays } from './live'
import { DayAdd } from '../week/DayAdd'
import { datedItems, keptDays } from '../week/kept'
import { WEEK_PLAN } from '../week/plan-store'
import './month.css'
import '../v3/day-v3.css'
import { lookV3Enabled } from '../../../shell/look'
import { Zones } from '../../../shell/v3'

/** A read through the port, tagged with the key it was made for, so a slow answer for another month is never drawn. */
function useRead<T>(key: string, read: () => Promise<PortReply<T>>): PortReply<T> | null {
  const [got, setGot] = useState<{ key: string; reply: PortReply<T> } | null>(null)
  const ref = useRef(read)
  ref.current = read
  useEffect(() => {
    let live = true
    ref.current().then(
      (reply) => { if (live) setGot({ key, reply }) },
      () => { if (live) setGot({ key, reply: { state: 'fault', reason: 'the read did not finish', since: null, data: null } }) },
    )
    return () => { live = false }
  }, [key])
  return got && got.key === key ? got.reply : null
}

/** The local date, stepping once at midnight (one timeout re-armed after each step; never an interval). */
function useToday(fixed?: string): string {
  const [t, setT] = useState(() => fixed ?? ymd(new Date()))
  useEffect(() => {
    if (fixed) {
      setT(fixed)
      return
    }
    const next = new Date()
    next.setHours(24, 0, 5, 0)
    const id = setTimeout(() => setT(ymd(new Date())), Math.max(1000, next.getTime() - Date.now()))
    return () => clearTimeout(id)
  }, [fixed, t])
  return t
}

const PHONE_MAX = 700

/**
 * An anchor for the kit Popover, which hangs from its anchor's left edge and never flips. This one answers with the key's rectangle
 * moved so that a popover of `width` stays inside the viewport (right edge of the key for `end`, its left edge for `start`, with an
 * 8 px margin); focus and the outside-press test still go to the key itself.
 */
function pinned(get: () => HTMLElement | null, width: number, align: 'start' | 'end'): HTMLElement {
  const proxy = {
    getBoundingClientRect: () => {
      const el = get()
      if (!el) return new DOMRect(0, 0, 0, 0)
      const r = el.getBoundingClientRect()
      const w = Math.min(width, window.innerWidth - 16)
      const left = Math.max(8, Math.min(align === 'end' ? r.right - w : r.left, window.innerWidth - w - 8))
      return new DOMRect(left, r.top, w, r.height)
    },
    focus: (o?: FocusOptions) => get()?.focus(o),
    contains: (n: Node | null) => !!get()?.contains(n),
  }
  return proxy as unknown as HTMLElement
}

/** The phone form below 700 px of the page's own width, read once at mount from the window and then from the page. */
function useForm(ref: RefObject<HTMLElement | null>, forced?: 'desk' | 'phone'): 'desk' | 'phone' {
  const [form, setForm] = useState<'desk' | 'phone'>(forced ?? (typeof window !== 'undefined' && window.innerWidth < 900 ? 'phone' : 'desk'))
  useEffect(() => {
    if (forced) {
      setForm(forced)
      return
    }
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setForm(el.clientWidth > 0 && el.clientWidth < PHONE_MAX ? 'phone' : 'desk'))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref, forced])
  return form
}

const calm = (): boolean =>
  typeof window === 'undefined' || document.documentElement.dataset.motion === 'calm' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export interface MonthPageProps {
  port?: DayPort
  /** A fixed clock (the bench and the tests). Absent: the real date. */
  today?: string
  /** Read the existing stores for LIVE minutes and today's classes. Off on the bench, where every figure is SIMULATED. */
  live?: boolean
  form?: 'desk' | 'phone'
  initialMode?: AlmanacMode
  initialMonth?: string
  initialDrawer?: string | null
  initialMarks?: boolean
}

/**
 * What the existing stores know about the month: the time logs and today's classes (liveDays), the other things the plan engine kept
 * (contracts finished, learning entries: keptDays, package W), and the dated items, exams from the date sheet and deadlines from the
 * plan (the port's intake answers WAITING until an adapter supplies it). Each store is read once on open, by its own store.
 */
function useLive(today: string, on: boolean): { days: DayData[]; exams: Exam[] } {
  const logs = usePlan((s) => (on ? s.state?.events ?? null : null))
  const deadlines = usePlan((s) => (on ? s.today?.deadlines ?? null : null))
  const classes = useLeft((s) => (on ? s.classes : null))
  const papers = useLeft((s) => (on ? s.papers : null))
  useEffect(() => {
    if (!on) return
    const ph = useLeft.getState().phase
    if (Object.values(ph).every((p) => p === 'idle')) void useLeft.getState().load()
    else if (ph.exams === 'idle') void useLeft.getState().loadSlice('exams')
    if (usePlan.getState().today === null) void usePlan.getState().refresh()
  }, [on])
  const days = useMemo(() => (on ? mergeDays(liveDays(today, logs, classes), keptDays(logs)) : []), [on, today, logs, classes])
  const exams = useMemo(() => (on ? datedItems(papers, deadlines) : []), [on, papers, deadlines])
  return { days, exams }
}

const KIND_SET = new Set<Kind>(KINDS)

export function MonthPage({ port = DAY_PORT, today: fixedToday, live = false, form: forcedForm, initialMode = 'month', initialMonth, initialDrawer = null, initialMarks = false }: MonthPageProps) {
  const root = useRef<HTMLDivElement>(null)
  // under the v3 look the Almanac sits in one tray, so its form follows that tray's width
  const v3 = lookV3Enabled()
  const body = useRef<HTMLDivElement>(null)
  const form = useForm(v3 ? body : root, forcedForm)
  const today = useToday(fixedToday)
  const [mode, setMode] = useState<AlmanacMode>(initialMode)
  const [month, setMonth] = useState(initialMonth ?? monthOf(today))
  const [drawer, setDrawer] = useState<string | null>(initialDrawer)
  // the drawer stays mounted through its exit, so focus can return to the day that opened it
  const lastDrawer = useRef<string | null>(initialDrawer)
  if (drawer) lastDrawer.current = drawer
  const [kindsOn, setKindsOn] = useState<ReadonlySet<Kind>>(KIND_SET)
  const [marksOpen, setMarksOpen] = useState(initialMarks)
  const [menu, setMenu] = useState<string | null>(null)
  const [menuPlace, setMenuPlace] = useState<'top' | 'bottom'>('bottom')
  const [note, setNote] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const marksKey = useRef<HTMLButtonElement>(null)
  const marksAnchor = useRef<HTMLElement | null>(null)
  if (!marksAnchor.current) marksAnchor.current = pinned(() => marksKey.current, 400, 'end')
  const menuAnchor = useRef<HTMLElement | null>(null)
  const slide = useRef<HTMLDivElement>(null)

  const year = month.slice(0, 4)
  const within = mode === 'year' ? year : month
  const key = `${within}:${version}`
  const monthReply = useRead(`m:${key}`, () => port.month(month))
  const gcalReply = useRead(`g:${key}`, () => port.gcal(month))
  const intakeReply = useRead(`i:${key}`, () => port.intake(month))
  const intentsReply = useRead(`n:${today}:${version}`, () => port.intents({ from: today, to: addDays(today, 90) }))
  const { days: liveList, exams: storeExams } = useLive(today, live)

  const days = useMemo(
    () => mergeDays(monthReply?.data, liveList, gcalReply?.data),
    [monthReply, liveList, gcalReply],
  )
  // the port's dated items when it has them; else the exams and deadlines the stores already hold
  const exams = intakeReply && showsNumber(intakeReply.state) && intakeReply.data ? intakeReply.data : storeExams.length ? storeExams : intakeReply?.data ?? undefined
  // the add line follows the day last opened, else today (package W: one field and Enter, no menu)
  const [addDate, setAddDate] = useState(today)
  const pageState: LampState = pageLamp(days, monthReply ? [monthReply.state] : [])
  const reading = useMemo(() => monthReading(days, within, kindsOn, exams ?? []), [days, within, kindsOn, exams])

  // a month change slides the grid 8 px and fades it in 160 ms; a still page does not move (reduced motion, the calm setting)
  const first = useRef(true)
  const lastMonth = useRef(month)
  useEffect(() => {
    if (first.current) {
      first.current = false
      lastMonth.current = month
      return
    }
    const dir = month > lastMonth.current ? 1 : -1
    lastMonth.current = month
    if (!calm()) slide.current?.animate?.([{ opacity: 0.35, transform: `translateX(${8 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 160, easing: 'ease-out' })
  }, [month])

  const step = useCallback((delta: -1 | 1) => setMonth((m) => addMonths(m, mode === 'year' ? 12 * delta : delta)), [mode])
  const goToday = useCallback(() => setMonth(monthOf(today)), [today])
  const onMode = useCallback((m: AlmanacMode) => { setMode(m); setNote(null) }, [])
  const refresh = useCallback(() => setVersion((v) => v + 1), [])

  const runMenu = async (op: LogOp, date: string) => {
    setMenu(null)
    const r = await port.logs({ op, date })
    const applied = !!r.data?.applied && showsNumber(r.state)
    setNote(applied && r.data ? r.data.message : `${r.reason}${applied ? '' : '. Nothing was saved.'}`)
    if (applied) refresh()
  }

  const nextIntents = useMemo(
    () => (intentsReply?.data ?? []).filter((r): r is IntentRow & { due: string } => !!r.due && r.due >= today).slice(0, 3),
    [intentsReply, today],
  )

  const phone = form === 'phone'
  const statusReply = monthReply
  const emptyMonth = !!statusReply && showsNumber(statusReply.state) && reading.counted === false && days.every((d) => d.marks.length === 0)

  const head = (
  <header className="mo-head">
    <div className="mo-title">
      <h1 className="mo-month">{mode === 'year' ? <span className="mo-year">{year}</span> : <>{monthLabel(month).split(' ')[0]} <span className="mo-year">{year}</span></>}</h1>
      <p className="mo-sub" role="status">
        {statusReply ? <Lamp state={statusReply.state} reason={statusReply.reason} /> : <span className="mo-reading">Reading the month</span>}
        {statusReply && (
          <span className="mo-why" aria-hidden="true">
            {emptyMonth ? 'Nothing logged this month yet. Tap a day to add one.' : statusReply.reason}
          </span>
        )}
      </p>
    </div>
    <div className="mo-keys">
      <span className="mo-step">
        <IconButton label={mode === 'year' ? 'Previous year' : 'Previous month'} grouped onClick={() => step(-1)}><ChevronLeft size={18} aria-hidden="true" /></IconButton>
        <IconButton label={mode === 'year' ? 'Next year' : 'Next month'} grouped onClick={() => step(1)}><ChevronRight size={18} aria-hidden="true" /></IconButton>
      </span>
      <Segmented<AlmanacMode>
        label="Calendar form" variant="choice" value={mode} onChange={onMode}
        options={[{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' }]}
      />
      <Button grouped onClick={goToday} data-key="today">Today</Button>
      <span className="mo-google">
        <span className="mo-google-name">Google</span>
        {gcalReply ? <Lamp state={gcalReply.state} reason={gcalReply.reason} /> : <Lamp state="waiting" reason="not read yet" />}
      </span>
      <Button ref={marksKey} grouped aria-haspopup="dialog" aria-expanded={marksOpen} onClick={() => setMarksOpen((o) => !o)} data-key="marks">Marks</Button>
    </div>
  </header>
  )
  const almanac = (
  <div className="mo-main" ref={slide}>
    <Almanac
      mode={mode} days={days} exams={exams} month={month} today={today} state={pageState} selected={drawer} kindsOn={kindsOn} form={form}
      // the tray is under 700 px at 1366, so the grid takes its compact form; a cell there is still about 85 px wide and holds the
      // full words ("Exam: <paper>", "2 done · 45 m"). The short words are for a phone window, where a cell is about 46 px.
      words={v3 ? (typeof window !== 'undefined' && window.innerWidth < 700 ? 'short' : 'long') : undefined}
      onPick={(d) => { setMenu(null); setDrawer(d); setAddDate(d) }}
      onMonth={step}
      onMode={onMode}
      onToday={goToday}
      onAdd={(d) => void runMenu('addIntent', d)}
      onMenu={(d, el) => { menuAnchor.current = pinned(() => el, 248, 'start'); setMenuPlace(el.getBoundingClientRect().top > window.innerHeight / 2 ? 'top' : 'bottom'); setMenu(d) }}
      onJump={(m) => { setMonth(m); setMode('month') }}
    />
  </div>
  )
  const reading_ = (
    <>
    <header className="mo-side-head">
      <h2>{mode === 'year' ? 'Year reading' : 'Month reading'}</h2>
      <Lamp state={pageState} />
    </header>
    {reading.counted ? (
      <ul className="mo-kinds" aria-label="Marks by kind">
        {reading.perKind.map((r) => (
          <li key={r.kind} data-kind={r.kind}>
            <DayMark kind={r.kind} done decorative />
            <span className="mo-kind-word">{SHAPES[r.kind].word}</span>
            <span className="mo-run" aria-hidden="true">
              {Array.from({ length: Math.min(10, r.done + r.planned) }, (_, i) => <i key={i} data-done={i < r.done ? 'true' : 'false'} />)}
              {r.done + r.planned > 10 && <b>+</b>}
            </span>
            <span className="mo-kind-n">{r.done + r.planned}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="mo-hollow">{statusReply && !showsNumber(statusReply.state) ? `No counts: ${statusReply.reason}.` : 'No counts to show yet.'}</p>
    )}
    <dl className="mo-pvd">
      <div><dt>Planned</dt><dd data-hollow={reading.counted ? undefined : 'true'}>{reading.counted ? reading.planned : NO_VALUE}</dd></div>
      <div><dt>Done</dt><dd data-hollow={reading.counted ? undefined : 'true'}>{reading.counted ? reading.done : NO_VALUE}</dd></div>
    </dl>
    </>
  )
  const intents_ = (
    <>
    <section className="mo-intents" aria-label="Next intents">
      <h3>Next intents due</h3>
      {intentsReply && showsNumber(intentsReply.state) && nextIntents.length > 0 ? (
        <ol>
          {nextIntents.map((r) => (
            <li key={r.id}>
              <button type="button" className="mo-intent" onClick={() => setDrawer(r.due)}>
                <DayMark kind="intent" done={false} decorative />
                <span className="mo-intent-rule">{r.rule}</span>
                <span className="mo-intent-due">{shortDate(r.due)}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mo-hollow">{intentsReply ? (showsNumber(intentsReply.state) ? 'No intent is due soon.' : `${intentsReply.reason}.`) : 'Reading the intents.'}</p>
      )}
    </section>
    </>
  )
  const faces_ = (
    <>
    {FACES.map((f) => (
      <section key={f.id} className="mo-face" aria-label={f.title}><h3>{f.title}</h3><f.Body month={month} days={days} state={pageState} /></section>
    ))}
    {note && <p className="mo-note" role="status">{note}</p>}
    </>
  )
  const overlays = (
    <>
    <Popover open={marksOpen} onClose={() => setMarksOpen(false)} anchor={marksAnchor} label="Marks" className="mo-pop">
      <MarksLegend on={kindsOn} onToggle={(k, next) => setKindsOn((s) => { const n = new Set(s); if (next) n.add(k); else n.delete(k); return n })} />
    </Popover>
    <Popover open={menu !== null} onClose={() => setMenu(null)} anchor={menuAnchor} placement={menuPlace} label="Add to this day" className="mo-pop mo-menu">
      <div className="mo-menu-items">
        <Button grouped onClick={() => menu && void runMenu('addIntent', menu)}>Add intent</Button>
        <Button grouped onClick={() => menu && void runMenu('logDone', menu)}>Log something done</Button>
        <Button grouped onClick={() => menu && void runMenu('movePlanned', menu)}>Move planned here</Button>
      </div>
    </Popover>
    {lastDrawer.current && <DayDrawer date={lastDrawer.current} open={drawer !== null} onClose={() => setDrawer(null)} port={port} form={phone ? 'phone' : 'desk'} onChanged={refresh} />}
    </>
  )

  // under the v3 look: the same pieces in three trays (MONTH, AHEAD, READING); the Almanac takes its form from its own tray
  if (v3) {
    const label = mode === 'year' ? 'Year reading' : 'Month reading'
    return (
      <div ref={root} className="mo" data-v3="" data-form={form} data-state={pageState} data-simulated={days.some((d) => d.state === 'simulated') ? 'true' : undefined}>
        <Zones
          ratio={[2.2, 1, 0.9]}
          first={{
            job: 'MONTH', className: 'tv3-flush',
            children: <div className="tv3 tv3-month" ref={body}>{head}{almanac}</div>,
          }}
          second={{
            job: 'AHEAD', peek: { name: 'Ahead', lamp: intentsReply ? intentsReply.state : 'waiting', note: nextIntents.length === 0 ? 'nothing due soon' : undefined },
            children: (
              <div className="tv3">
                <DayAdd store={WEEK_PLAN} dates={[addDate]} date={addDate} today={today} onSaved={refresh} />
                <div className="mo-side" aria-label="Ahead">{intents_}{faces_}{note && <p className="mo-note" role="status">{note}</p>}</div>
              </div>
            ),
          }}
          third={{
            job: 'READING', peek: { name: 'Reading', lamp: pageState },
            children: <div className="tv3"><aside className="mo-side" aria-label={label}>{reading_}</aside></div>,
          }}
        />
        {overlays}
      </div>
    )
  }

  return (
    <div ref={root} className="mo" data-form={form} data-state={pageState} data-simulated={days.some((d) => d.state === 'simulated') ? 'true' : undefined}>
      {head}
      {almanac}
      <aside className="mo-side" aria-label={mode === 'year' ? 'Year reading' : 'Month reading'}>
        {reading_}
        {intents_}
        {faces_}
        {note && <p className="mo-note" role="status">{note}</p>}
      </aside>

      {overlays}
    </div>
  )
}

/** What the shell loads for Day / Month: the real port, the real stores, the real clock. */
export default function Month() {
  return <MonthPage live />
}
