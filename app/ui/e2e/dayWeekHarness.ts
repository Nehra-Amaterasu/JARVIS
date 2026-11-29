// Invented rows for the Day section's week, month, Today and Plan the day sheet (package W, 30 Nov), answered by page.route so the
// checks do not depend on what the sandbox holds. Every name here is invented and neutral (no real subject, no real person). The
// clock is fixed to a Thursday, so the week has three earlier days with logged rows and three coming days.
import type { Page, Route } from '@playwright/test'

export const TODAY = '2026-11-26' // a Thursday: Mon 23 to Sun 29 is "this week"
export const NOW = `${TODAY}T11:00:00`

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const ev = (date: string, n: number, kind: string, extra: Record<string, unknown>) => ({ id: `${date}:${n}`, t: Date.parse(`${date}T18:00:00`) / 1000, date, kind, ...extra })

/** What the plan engine kept this week: time logged, contracts finished, a learning entry. */
export const EVENTS = [
  ev('2026-11-23', 1, 'log', { minutes: 45, track: 'math', note: 'Fixture series practice' }),
  ev('2026-11-23', 2, 'contract', { title: 'Fixture topic 1: worked problems', minutes: 60, key: 'k1' }),
  ev('2026-11-24', 3, 'log', { minutes: 30, track: 'digital', note: 'Fixture circuit notes' }),
  ev('2026-11-24', 4, 'learning', { minutes: 20, note: 'Fixture article read' }),
  ev('2026-11-25', 5, 'contract', { title: 'Fixture topic 2: one past question', minutes: 40, key: 'k2' }),
  ev('2026-11-25', 6, 'xp', { xp: 10, note: 'a game' }), // not a thing he did: never drawn as a row
  ev(TODAY, 7, 'log', { minutes: 25, track: 'ml', note: 'Fixture lecture recap' }),
]

export const ROTATION = {
  '1': { track: 'digital', label: 'Fixture track A', match: [] },
  '2': { track: 'math', label: 'Fixture track B', match: [] },
  '3': { track: 'ml', label: 'Fixture track C', match: [] },
  '4': { track: 'academics', label: 'Fixture track D', match: [] },
  '5': { track: 'arch', label: 'Fixture track E', match: [] },
}
export const SCHEDULE = {
  library: { start: '10:00', minutes: 180 },
  evening: { start: '19:30', minutes: 60 },
  protected: { start: '17:30', minutes: 90, label: 'Social · rest (never filled)' },
  weekend: { start: '11:00', minutes: 60 },
}

const STATE = {
  xp: 120, career: null, statuses: {}, nodes: {}, contracts: {}, events: EVENTS, rotation: ROTATION, schedule: SCHEDULE,
  exam: { focus: null, window_days: 14 }, parking: [], campaigns: {}, wip: [], wip_cap: 3, budget: { cert_inr_month: 0, cert_stretch_inr: 0 },
  certs: {}, xp_migrated_from: null, bank: { files: [], warnings: [], errors: [], nodes: 0 },
}
const TODAY_PLAN = {
  date: TODAY, weekday: 4, track: 'academics', track_label: 'Fixture track D',
  blocks: [
    { id: 'library', kind: 'library', label: 'Library · Fixture track D', start: '10:00', minutes: 180 },
    { id: 'protected', kind: 'protected', label: 'Social · rest (never filled)', start: '17:30', minutes: 90 },
    { id: 'evening', kind: 'evening', label: 'Evening · practice questions + JARVIS', start: '19:30', minutes: 60 },
  ],
  contracts: [], exam: null, note: null, deadlines: [{ id: 'd1', org: 'Fixture lab', programme: 'Fixture programme', closes: '2026-12-04', days_left: 8, status: 'preparing', url: '', verified: false }],
  wins: { contracts: 1, minutes: 25, xp: 10, nodes: [], mastered: 0, shipped: 0 }, wip: [], wip_cap: 3, level: { level: 2, into: 20, need: 100 }, xp: 120,
  bank_ready: true, academics_ready: true,
}

/** Many subjects and classes, so the timetable and the margins are longer than their trays (acceptance 5). */
export function attendance(long = true) {
  const n = long ? 14 : 3
  const subjects = Array.from({ length: n }, (_, i) => ({ subject: `s${i}`, name: `Fixture subject ${i + 1}`, held: 12, attended: 8 + (i % 4), weekly: 3, pct: null, can_miss: i % 3, need: i % 2, last: TODAY }))
  const today = Array.from({ length: long ? 14 : 2 }, (_, i) => ({ id: `c${i}`, start: `${String(8 + Math.floor(i * 0.9)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, end: `${String(8 + Math.floor(i * 0.9)).padStart(2, '0')}:${i % 2 ? '55' : '25'}`, subject: `s${i}`, name: `Fixture subject ${i + 1}`, kind: 'lecture', room: `R${i + 1}`, status: i < 2 ? 'present' : null }))
  return { status: 'ok', date: TODAY, say: '', risks: [], rule: { threshold: 0.75, scope: 'per_subject', confirmed: true }, today, subjects, overall: { held: 120, attended: 90, pct: 0.75, can_miss: 2, need: 0 } }
}

export function counters(long = true) {
  const names = ['Glasses of water', 'Fixture count A', 'Fixture count B', 'Fixture count C', 'Fixture count D', 'Fixture count E', 'Fixture count F', 'Fixture count G']
  return { status: 'ok', counters: names.slice(0, long ? names.length : 3).map((name, i) => ({ id: i === 0 ? 'water' : `n${i}`, name, want: i === 0 ? 'more' : 'less', today: i, line: null, on_line: null, last7: [] })) }
}

const PAPERS = { papers: [{ id: 'p1', title: 'Fixture paper one', date: '2026-12-08', start: '10:00', days_left: 12, kind: 'end_sem' }, { id: 'p2', title: 'Fixture paper two', date: '2026-11-30', start: '10:00', days_left: 4, kind: 'cie' }], days: [] }

const LIFE_DAY = {
  status: 'ok', say: '', rule: 'A fixture rule.', date: TODAY, counters: [], items: [], points_today: 0,
  weeks: [{ ends: '2026-11-29', points: 0, logged: 0 }], reels_to_explain: [], last_grade: null,
  item_rows: [{ index: 0, kind: 'meal', text: 'Fixture lunch' }], reels_pending: { queued_today: 0, due: 0, total: 0 },
}

export interface Mocked { posts: { url: string; body: unknown }[] }

/** Fix the clock and answer every route the Day views read with the invented rows above. */
export async function mockDay(page: Page, o: { long?: boolean } = {}): Promise<Mocked> {
  const long = o.long ?? true
  const posts: Mocked['posts'] = []
  await page.clock.setFixedTime(new Date(NOW))
  await page.route(/\/api\/mission\/state$/, (r) => json(r, STATE))
  await page.route(/\/api\/mission\/today$/, (r) => json(r, TODAY_PLAN))
  await page.route(/\/api\/mission\/attendance$/, (r) => json(r, attendance(long)))
  await page.route(/\/api\/mission\/life$/, (r) => json(r, counters(long)))
  await page.route('**/api/mission/life/layout', (r) => json(r, { detail: 'Not Found' }, 404))
  await page.route(/\/api\/mission\/life\/day$/, (r) => json(r, LIFE_DAY))
  await page.route(/\/api\/mission\/exams$/, (r) => json(r, PAPERS))
  await page.route(/\/api\/mission\/(log|life\/item|tasks|parking)$/, (r) => {
    posts.push({ url: r.request().url(), body: r.request().postDataJSON() })
    return json(r, { ok: true, say: 'ok' })
  })
  return { posts }
}

/** Open the built app (dist-e2e) under the v3 look at a place. */
export async function openDay(page: Page, size: { w: number; h: number }, hash: string) {
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await page.locator('.s3').waitFor({ timeout: 15_000 })
  await page.evaluate((h) => { location.hash = h }, hash)
  await page.locator('.s2-page').waitFor()
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
  await page.waitForTimeout(500)
}
