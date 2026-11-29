// What the plan engine already keeps, read as the rows of a week (package W, 30 Nov). The owner on 28 Nov: "the week looks empty;
// earlier days' data should be kept and shown" and "in planning I want to see the whole week's plan". Both were already on the
// server: /api/mission/state carries the last 300 plan events (time logged, contracts finished, learning entries, quest sessions) and
// the weekly schedule (the rotation of tracks by weekday and the start and length of each block), and /api/mission/today carries
// today's own blocks. The usePlan store reads both once on open and again after each of its writes, so nothing here asks the server
// for anything: these are pure functions over what the store already holds. No React, no clock, no fetch.
//
// Honest by construction: an event is something the student logged, so it is a done row with the LIVE lamp of its store. A schedule
// block is what the engine builds for that weekday from the student's own settings, so it is a planned row, said "from your weekly
// schedule"; on a day already gone it is said "was planned", never a word of failure. An event that is not something he did (XP from a game,
// a node started or paused) is not a row.
import type { DayData, Exam, Kind } from '../../../shared/almanac'
import { addDays, parseYmd } from '../../../shared/almanac'
import type { WeekBlock } from './model'

/** The fields of a plan event this file reads (germoney.py `_event`). */
export interface KeptEvent { id: string; date: string; kind: string; minutes?: number; track?: string; title?: string; note?: string }
export interface ScheduleBlock { start: string; minutes: number; label?: string }
export interface RotationDay { track: string; label: string }
export interface KeptPlan {
  events: readonly KeptEvent[] | null
  rotation: Readonly<Record<string, RotationDay>> | null
  schedule: Readonly<Record<string, ScheduleBlock>> | null
  /** Today's own blocks from /api/mission/today (the engine's frozen plan for today), when read. */
  todayBlocks: readonly { id: string; label: string; start: string; minutes: number; kind?: string }[] | null
  /** The date those blocks belong to. */
  todayDate: string | null
}

/** The event kinds that are something the student did, with the noun a row says when it has no title of its own. */
const DONE_KINDS: Record<string, string> = { log: 'Time logged', contract: 'Contract finished', learning: 'Learning entry', quest: 'Quest session', ship: 'Shipped', cert: 'Certificate' }

const TRACK_WORD: Record<string, string> = { body: 'body', math: 'maths', ml: 'ML', digital: 'digital', arch: 'comp-arch', academics: 'academics', deutsch: 'German', silicon: 'study' }

/** Body work is the body kind; everything else the engine keeps is study (the two kinds the Almanac draws for done work). */
const kindOf = (e: KeptEvent): Kind => (e.track === 'body' ? 'body' : 'study')

/** The words of one kept event: its title or note, else what kind of thing it was and on which track. */
export function keptText(e: KeptEvent): string {
  const own = (e.title || e.note || '').trim()
  if (own) return own
  const base = DONE_KINDS[e.kind] ?? 'Logged'
  return e.track && TRACK_WORD[e.track] ? `${base}, ${TRACK_WORD[e.track]}` : base
}

/** The done rows of one date, from the kept events, in the order they were kept. */
export function keptRows(events: readonly KeptEvent[] | null, date: string): WeekBlock[] {
  if (!events) return []
  return events
    .filter((e) => e.date === date && e.kind in DONE_KINDS)
    .map((e) => ({
      id: `kept-${e.id}`, date, time: null, kind: kindOf(e), text: keptText(e), status: 'done' as const, state: 'live' as const,
      minutes: typeof e.minutes === 'number' && e.minutes > 0 ? e.minutes : undefined, movable: false, source: 'kept' as const,
    }))
}

/** ISO weekday, Monday 1 to Sunday 7 (the engine's rotation keys). */
const isoDay = (date: string): number => ((parseYmd(date).getDay() + 6) % 7) + 1

/**
 * The blocks the engine builds for a date from the weekly settings, the same table as germoney.build_day: a weekday has the library
 * block (labelled with the day's track), the protected social time and the evening block; Saturday and Sunday have one light block and
 * the protected evening (18:00, 4 h). For today the engine's own blocks are used instead, so an exam day or a re-roll shows as built.
 */
export function scheduleRows(plan: KeptPlan, date: string, today: string): WeekBlock[] {
  const row = (id: string, start: string, minutes: number, text: string, kind: Kind): WeekBlock => ({
    id: `plan-${date}-${id}`, date, time: start, kind, text, status: 'planned', state: 'live', minutes, movable: false,
    source: 'schedule', past: date < today,
  })
  if (date === plan.todayDate && plan.todayBlocks) {
    return plan.todayBlocks.map((b) => row(b.id, b.start, b.minutes, b.label, b.kind === 'protected' ? 'rest' : 'study'))
  }
  const s = plan.schedule
  if (!s) return []
  const iso = isoDay(date)
  const out: WeekBlock[] = []
  const prot = s.protected
  if (iso <= 5) {
    const track = plan.rotation?.[String(iso)]
    if (s.library) out.push(row('library', s.library.start, s.library.minutes, `Library · ${track?.label ?? 'Mixed'}`, 'study'))
    if (prot) out.push(row('protected', prot.start, prot.minutes, prot.label || 'Social · rest', 'rest'))
    if (s.evening) out.push(row('evening', s.evening.start, s.evening.minutes, 'Evening · practice questions', 'study'))
  } else {
    if (s.weekend) out.push(row('weekend', s.weekend.start, s.weekend.minutes, 'Weekend · one light block', 'study'))
    if (prot) out.push(row('protected', '18:00', 240, prot.label || 'Social · rest', 'rest'))
  }
  return out
}

/** How a day reads at a glance: counts of done and planned rows, and the minutes logged. Words, never only a mark. */
export interface DaySummary { done: number; planned: number; minutes: number }
export function summarise(rows: readonly WeekBlock[]): DaySummary {
  let done = 0
  let planned = 0
  let minutes = 0
  for (const r of rows) {
    if (r.status === 'done') { done += 1; minutes += r.minutes ?? 0 }
    else planned += 1
  }
  return { done, planned, minutes }
}

/** "2 done · 1 h 10 m", "3 planned", "nothing yet". */
export function summaryWords(s: DaySummary, past: boolean): string {
  const parts: string[] = []
  if (s.done) parts.push(`${s.done} done`)
  if (s.planned) parts.push(`${s.planned} planned`)
  return parts.length ? parts.join(' · ') : past ? 'nothing kept' : 'nothing yet'
}

/**
 * The month's done marks from what the engine kept, beside liveDays (which already counts the time logs and their minutes): one study
 * or body mark per contract finished, learning entry, quest session, ship or certificate. LIVE, because the student did each one.
 */
export function keptDays(events: readonly KeptEvent[] | null): DayData[] {
  const by = new Map<string, DayData>()
  for (const e of events ?? []) {
    if (e.kind === 'log' || !(e.kind in DONE_KINDS) || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue
    const d = by.get(e.date) ?? { date: e.date, marks: [], minutes: null, state: 'live' as const }
    const kind = kindOf(e)
    const m = d.marks.find((x) => x.kind === kind && x.done)
    if (m) m.count += 1
    else d.marks.push({ kind, done: true, count: 1, state: 'live' })
    by.set(e.date, d)
  }
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

/** Exams from the date sheet and deadlines from the plan, as the Almanac's dated items (the port's intake answers WAITING today). */
export function datedItems(papers: readonly { date: string; title: string }[] | null, deadlines: readonly { closes: string | null; org: string }[] | null): Exam[] {
  const out: Exam[] = []
  for (const p of papers ?? []) if (/^\d{4}-\d{2}-\d{2}$/.test(p.date)) out.push({ date: p.date, label: p.title, kind: 'exam' })
  for (const d of deadlines ?? []) if (d.closes && /^\d{4}-\d{2}-\d{2}$/.test(d.closes) && !out.some((x) => x.date === d.closes)) out.push({ date: d.closes, label: d.org, kind: 'deadline' })
  return out
}

/** The dates between two dates, both included (for the month's kept counts). */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d)
  return out
}
