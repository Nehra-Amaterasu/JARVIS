// Package X (plan row V15, 30 Nov): the owner's "gimmicky tints over screen". Invented rows for the Exam dates face of Study > Papers,
// pixel readings from real screenshots (saturation of ground, tray and a key; the share of the screen in the accent colour), and the
// places the package pictures. Every name is invented ("Fixture paper one"); no subject, person or place of the owner's is used.
import type { Page, Route } from '@playwright/test'
import { mockDay, openDay } from './dayWeekHarness'
import { mockConsole, newConsoleMock, openConsole } from './consoleHarness'

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

const topics = (subject: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ key: `${subject}-t${i}`, unit: 1 + Math.floor(i / 3), unit_title: `Fixture unit ${1 + Math.floor(i / 3)}`, topic: `Fixture topic ${i + 1}`, weight: (['high', 'med', 'low'] as const)[i % 3], state: (['none', 'learned', 'solid'] as const)[i % 3] }))

const paper = (id: string, title: string, date: string, days: number, kind: string, nTopics: number, extra: Record<string, unknown> = {}) => ({
  id, subject: `sub-${id}`, title, code: `FX${id.toUpperCase()}`, date, start: '10:00', end: '13:00', units: [1, 2], may_miss: false, days_left: days,
  coverage: nTopics ? 0.4 : null, topics: topics(`sub-${id}`, nTopics), kind, approx: false, duration_min: 180, work_minutes: 600, planned_minutes: 240, logged_minutes: 90,
  target: 14, max: 20, difficulty: 'normal', paper_score: null, counts: { none: 2, learned: 2, solid: 1 }, forecast: { half_plan: 0.5, full_plan: 0.9, assumption: 'fixture' },
  files: [], ...extra,
})

/** Five papers, listed by the engine NOT in date order (the face must put the soonest first itself); one with a long title. */
export const EXAMS = {
  status: 'ok', date: '2026-11-26', say: '', risks: [],
  papers: [
    paper('p3', 'Fixture paper three', '2026-12-14', 18, 'end_sem', 6),
    paper('p1', 'Fixture paper one with a long title that runs past one line of the list', '2026-12-02', 6, 'cie', 6),
    paper('p5', 'Fixture paper five', '2026-12-29', 33, 'backlog', 0),
    paper('p2', 'Fixture paper two', '2026-11-28', 2, 'cie', 5, { paper_score: { score: 12, max: 20, date: '2026-11-20' } }),
    paper('p4', 'Fixture paper four', '2026-12-21', 25, 'end_sem', 6, { approx: true }),
  ],
  days: [],
}

export interface StudyMock { calls: string[] }

/** Answer the exam engine's routes the Exam dates face reads and writes, and record every one ("METHOD path?query body"). */
export async function mockExams(page: Page, o: { exams?: unknown } = {}): Promise<StudyMock> {
  const m: StudyMock = { calls: [] }
  const rec = (r: Route) => {
    const req = r.request()
    const u = new URL(req.url())
    m.calls.push(`${req.method()} ${u.pathname}${u.search} ${req.postData() ?? ''}`.trim())
  }
  const body = o.exams ?? EXAMS
  await page.route(/\/api\/mission\/exams$/, (r) => { rec(r); return json(r, body) })
  await page.route(/\/api\/mission\/exams\/[^/]+\/(topic|minutes)$/, (r) => { rec(r); return json(r, body) })
  await page.route(/\/api\/mission\/harvest\/queue$/, (r) => { rec(r); return json(r, { enabled: false, paused: false, state: 'off', queued: 0, fetching: 0, refused: 0, on_disk: 0, last_request_at: null, items: [] }) })
  await page.route(/\/api\/mission\/bank\/[^/?]+$/, (r) => { rec(r); return json(r, { subject: 'x', name: null, units: [], sizes: { total: 0, tiers: { exam: 0, gate: 0 }, by_unit: {}, by_section: {}, typed: 0 } }) })
  await page.route(/\/api\/phone\/ww\/harvest\?/, (r) => { rec(r); return json(r, { on_disk: 0, queued: 0 }) })
  await page.route(/\/api\/mission\/paper\//, (r) => { rec(r); return json(r, { detail: 'fixture: not built' }, 404) })
  return m
}

/** Open Study > Papers under the v3 look and switch the desk to its "Exam dates" face. */
export async function openExamDates(page: Page, size: { w: number; h: number }) {
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.goto('about:blank')
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await page.locator('.s3').waitFor({ timeout: 15_000 })
  await page.evaluate(() => { location.hash = '#study/papers' })
  await page.locator('.s2-page[data-view="papers"]').waitFor({ timeout: 15_000 })
  await page.getByRole('radio', { name: 'Exam dates' }).first().click()
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
  await page.waitForTimeout(700)
}

export type Ground = 'light' | 'dark'

/**
 * Force one ground on the root for a picture. The app draws Well Wisher on the light ground and JARVIS on the dark one; glass.css
 * documents `data-ground='dark'` on the root as "dark inside a light theme", and the wrapper form `[data-look='v3'][data-ground='light']`
 * matches the root too, so one attribute gives a screen the other ground (a test-only switch: nothing in the app sets it on <html>).
 */
export async function forceGround(page: Page, ground: Ground | null) {
  await page.evaluate((g) => { if (g) document.documentElement.setAttribute('data-ground', g); else document.documentElement.removeAttribute('data-ground') }, ground)
  await page.waitForTimeout(250)
}

export const SCREENS = ['exam-dates', 'plan-tomorrow', 'today', 'core', 'console-health'] as const
export type Screen = (typeof SCREENS)[number]
/** the ground each screen really has in the app */
export const NATIVE: Record<Screen, Ground> = { 'exam-dates': 'light', 'plan-tomorrow': 'light', today: 'light', core: 'dark', 'console-health': 'dark' }

export async function openScreen(page: Page, s: Screen, size: { w: number; h: number }) {
  if (s === 'exam-dates') { await mockExams(page); await openExamDates(page, size); return }
  if (s === 'plan-tomorrow' || s === 'today') {
    await mockDay(page)
    // from a blank page: a goto that changes only the fragment is not a new load, and the drawer of the last size would stay open
    await page.goto('about:blank')
    await openDay(page, size, s === 'today' ? '#day/today' : '#day/close')
    if (s === 'plan-tomorrow') {
      await page.locator('[data-open="plan-tomorrow"]').first().click()
      await page.locator('.ww-sheet[data-state="open"]').waitFor()
      await page.waitForTimeout(500)
    }
    return
  }
  if (s === 'console-health') { await mockConsole(page, newConsoleMock()); await openConsole(page, size, 'health'); return }
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.goto('about:blank')
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await page.locator('.s3').waitFor({ timeout: 15_000 })
  await page.evaluate(() => { location.hash = '#core/talk' })
  await page.locator('.s2-page[data-view="talk"]').waitFor({ timeout: 15_000 })
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => undefined)
  await page.waitForTimeout(800)
}

export interface Sample { at: string; rgb: number[]; sat: number }
export interface Reading {
  /** HSL saturation in percent of the computed ground, tray, raised key and ink of the default palette */
  tokens: Record<string, { hex: string; sat: number }>
  /** real pixels read from the picture */
  samples: Sample[]
  /** the share of the screen within a small distance of the accent (and of the primary key's fill when that is a colour) */
  accentShare: number
  accent: string
  /** the share of pixels with HSL saturation above 20 percent and lightness 8 to 92 percent: any colour at all */
  chromaShare: number
  /** the open scrim, if any: its computed background and backdrop filter */
  scrim: { bg: string; filter: string; sat: number } | null
}

const toHex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
export function satOf(c: number[]): number {
  const [r, g, b] = c.map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return 0
  const d = max - min
  return 100 * (l > 0.5 ? d / (2 - max - min) : d / (max + min))
}

/** Read the screen: computed tokens, sampled pixels of a fresh screenshot, the accent's share, the scrim. */
export async function readScreen(page: Page, shotPath?: string): Promise<Reading> {
  await page.mouse.move(2, 2)
  await page.waitForTimeout(200)
  const png = await page.screenshot(shotPath ? { path: shotPath } : {})
  const info = await page.evaluate(() => {
    const parse = (s: string) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(s); return m ? { rgb: [+m[1], +m[2], +m[3]], a: m[4] === undefined ? 1 : +m[4] } : null }
    const shell = document.querySelector<HTMLElement>('.s3') ?? document.body
    const probe = (v: string) => { const s = document.createElement('span'); s.style.color = v; shell.appendChild(s); const c = parse(getComputedStyle(s).color); s.remove(); return c?.rgb ?? [0, 0, 0] }
    const tok = { ground: probe('rgb(var(--ground-rgb))'), tray: probe('rgb(var(--tray-rgb))'), raised: probe('var(--raised)'), ink: probe('var(--ink)'), accent: probe('var(--accent)'), fill: probe('var(--accent-a)') }
    const rects: { at: string; x: number; y: number }[] = []
    const vis = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 30 && r.height > 20 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth ? r : null }
    const tray = [...document.querySelectorAll('.s3-tray')].map(vis).find(Boolean)
    if (tray) { rects.push({ at: 'tray', x: tray.right - 26, y: tray.top + 6 }); rects.push({ at: 'ground', x: Math.max(2, tray.left - 4), y: Math.min(tray.top + tray.height / 2, innerHeight - 140) }) }
    else rects.push({ at: 'ground', x: 3, y: innerHeight / 2 })
    const key = [...document.querySelectorAll('.v3-key:not([data-accent="true"]), .s3-key, .ww-btn:not(.primary), .k-btn:not([data-primary="true"])')].map((e) => ({ e, r: vis(e) })).find((x) => x.r && getComputedStyle(x.e).backgroundColor !== 'rgba(0, 0, 0, 0)' && !x.e.closest('.ww-sheet'))
    if (key?.r) rects.push({ at: 'key at rest', x: key.r.left + 5, y: key.r.top + key.r.height / 2 })
    const sheet = document.querySelector('.ww-sheet[data-state="open"]')
    const sr = sheet ? vis(sheet) : null
    if (sr) rects.push({ at: 'sheet', x: sr.right - 10, y: sr.bottom - 10 })
    const scrimEl = document.querySelector<HTMLElement>('.ww-scrim[data-state="open"]')
    const scrim = scrimEl ? { bg: getComputedStyle(scrimEl).backgroundColor, filter: getComputedStyle(scrimEl).backdropFilter || 'none' } : null
    if (scrimEl && sr) rects.push({ at: 'dimmed screen', x: Math.max(4, sr.left - 40), y: 60 })
    return { tok, rects, scrim, dpr: devicePixelRatio }
  })
  const b64 = png.toString('base64')
  const px = await page.evaluate(async ({ b64, rects, accent, fill, dpr }) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data
    const at = (x: number, y: number) => { const i = (Math.round(y * dpr) * c.width + Math.round(x * dpr)) * 4; return [d[i], d[i + 1], d[i + 2]] }
    const near = (r: number, gg: number, b: number, t: number[]) => (r - t[0]) ** 2 + (gg - t[1]) ** 2 + (b - t[2]) ** 2 <= 40 * 40
    const chroma = (t: number[]) => Math.max(...t) - Math.min(...t) > 24
    const targets = [accent, ...(chroma(fill) && fill.join() !== accent.join() ? [fill] : [])]
    let acc = 0
    let col = 0
    const n = d.length / 4
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2]
      if (targets.some((t) => near(r, gg, b, t))) acc++
      const mx = Math.max(r, gg, b) / 255, mn = Math.min(r, gg, b) / 255, l = (mx + mn) / 2
      if (mx !== mn && l > 0.08 && l < 0.92) { const s = l > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn); if (s > 0.2) col++ }
    }
    return { samples: rects.map((r) => ({ at: r.at, rgb: at(r.x, r.y) })), acc: acc / n, col: col / n }
  }, { b64, rects: info.rects, accent: info.tok.accent, fill: info.tok.fill, dpr: info.dpr })
  const tokens: Reading['tokens'] = {}
  for (const [k, v] of Object.entries(info.tok)) tokens[k] = { hex: toHex(v), sat: +satOf(v).toFixed(1) }
  const scrimRgb = info.scrim ? (/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(info.scrim.bg)?.slice(1).map(Number) ?? [0, 0, 0]) : null
  return {
    tokens,
    samples: px.samples.map((s) => ({ ...s, sat: +satOf(s.rgb).toFixed(1) })),
    accentShare: +(px.acc * 100).toFixed(3),
    accent: toHex(info.tok.accent),
    chromaShare: +(px.col * 100).toFixed(3),
    scrim: info.scrim && scrimRgb ? { ...info.scrim, sat: +satOf(scrimRgb).toFixed(1) } : null,
  }
}
