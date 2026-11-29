// The gallery states of L03 (package L03): Day / Week, Body and Close on invented rows, stamped SIMULATED by each page's own lamp. Loaded
// lazily by gallery/entries/L03.tsx, only where the build holds Well Wisher. The desk box is the real 1302 x 664 canvas the shell leaves at
// 1366 x 768, drawn at 0.72 so it fits the gallery pane; the phone boxes are 390 wide.
import { useMemo } from 'react'
import { DAY_PORT } from '../ports'
import { BodyPage, type BodyPageProps } from '../body/Body'
import { ClosePage, type ClosePageProps } from '../close/Close'
import type { PlanStore } from '../close/plan'
import { createFixtureStores } from '../ledger/fixtures'
import { NULL_STORES } from '../ledger/stores'
import { WeekPage, type WeekPageProps } from './Week'
import { FIXTURE_ATTENDANCE, FIXTURE_MINUTES, FIXTURE_NOW, FIXTURE_SESSIONS, FIXTURE_STALE, FIXTURE_TODAY, createEditablePort, createWeekPort } from './fixtures'
import type { KeptPlan } from './kept'
import './base.css'

export const L03_STATES = [
  'week', 'week-move', 'week-waiting', 'week-stale', 'body', 'body-waiting', 'ledger', 'close', 'close-return', 'close-plan', 'week-phone', 'body-phone', 'close-phone',
  'week-edit',
] as const

/** What the plan engine would keep for the fixture week (invented): two earlier days with logged rows, and the default weekly schedule. */
const FIXTURE_KEPT: KeptPlan = {
  events: [
    { id: 'k1', date: '2026-11-16', kind: 'log', minutes: 45, track: 'math', note: 'Fixture series practice' },
    { id: 'k2', date: '2026-11-16', kind: 'contract', minutes: 60, title: 'Fixture topic 1: worked problems' },
    { id: 'k3', date: '2026-11-17', kind: 'learning', minutes: 20, note: 'Fixture article read' },
    { id: 'k4', date: '2026-11-17', kind: 'xp', note: 'a game' },
  ],
  rotation: { 1: { track: 'digital', label: 'Fixture track A' }, 2: { track: 'math', label: 'Fixture track B' }, 3: { track: 'ml', label: 'Fixture track C' }, 4: { track: 'academics', label: 'Fixture track D' }, 5: { track: 'arch', label: 'Fixture track E' } },
  schedule: { library: { start: '10:00', minutes: 180 }, evening: { start: '19:30', minutes: 60 }, protected: { start: '17:30', minutes: 90, label: 'Social · rest' }, weekend: { start: '11:00', minutes: 60 } },
  todayBlocks: null, todayDate: null,
}
export type L03StateId = (typeof L03_STATES)[number]

const planStore: PlanStore = {
  save: async (_d, rows) => ({ state: 'simulated', reason: 'invented rows, not your records', since: null, data: { applied: true, message: `Saved ${rows.length} line${rows.length === 1 ? '' : 's'} in the fixture only.` } }),
}

const CLOSE_BASE: ClosePageProps = {
  today: FIXTURE_TODAY, simulated: true, minutes: FIXTURE_MINUTES, classes: FIXTURE_ATTENDANCE.today.map((c) => ({ id: c.id, start: c.start, end: c.end, name: c.name, room: c.room, status: c.status })),
  tomorrowFirst: 'Fixture topic 4: fixture subject A', lastSeen: FIXTURE_TODAY, plan: planStore,
}

export function L03State({ state }: { state: L03StateId }) {
  const phone = state.endsWith('-phone')
  const form = phone ? 'phone' : 'desk'
  const week = useMemo<WeekPageProps>(() => {
    const base: WeekPageProps = { today: FIXTURE_TODAY, form, port: createWeekPort(), minutes: FIXTURE_MINUTES, attendance: FIXTURE_ATTENDANCE, simulated: true }
    if (state === 'week-move') return { ...base, initialMove: { id: '2026-11-19-ps0', date: '2026-11-19' } }
    if (state === 'week-waiting') return { today: FIXTURE_TODAY, form, port: DAY_PORT, attendance: null }
    if (state === 'week-stale') return { ...base, attendance: FIXTURE_STALE }
    if (state === 'week-edit') { const e = createEditablePort(); return { ...base, port: e.port, planStore: e.store, kept: FIXTURE_KEPT } }
    return base
  }, [state, form])
  const body = useMemo<BodyPageProps>(() => {
    const base: BodyPageProps = {
      today: FIXTURE_TODAY, now: FIXTURE_NOW, form, port: createWeekPort(), stores: createFixtureStores(FIXTURE_TODAY), sessions: FIXTURE_SESSIONS, simulated: true,
      classes: FIXTURE_ATTENDANCE.today.map((c) => ({ id: c.id, start: c.start, end: c.end, name: c.name, room: c.room, status: c.status })),
    }
    if (state === 'body-waiting') return { today: FIXTURE_TODAY, now: FIXTURE_NOW, form, port: DAY_PORT, stores: NULL_STORES, sessions: [] }
    if (state === 'ledger') return { ...base, initialLedger: true }
    return base
  }, [state, form])
  const close = useMemo<ClosePageProps>(() => {
    const base: ClosePageProps = { ...CLOSE_BASE, form, port: createWeekPort() }
    if (state === 'close-return') return { ...base, lastSeen: '2026-11-12' }
    if (state === 'close-plan') return { ...base, initialPlan: true }
    return base
  }, [state, form])
  const view = state.startsWith('week') ? <WeekPage {...week} /> : state.startsWith('body') || state === 'ledger' ? <BodyPage {...body} /> : <ClosePage {...close} />
  return <div className="dy-gallery-box" data-form={form} data-state={state}>{view}</div>
}
