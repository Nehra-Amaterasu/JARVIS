// V13 in a real browser: the review desk of Study > Papers leads with what acceptance by rule held back (R-06 `held` and
// `held_counts`, wave EW14 W2), under v3, at 1366x768 and 390x844. The engine's routes are MOCKED in the page to the shape of
// app/jarvis_app/routes_ww_pyq.py (the R-06 handler); every paper, question and count is invented. A last case runs on the seeded
// sandbox with no mock (WW_SANDBOX_SEED=study) and compares the desk with what the same route answers.
//
//   export WW_SANDBOX_PORT=9071 WW_PREVIEW_PORT=5471 WW_SANDBOX_DIR="$TEMP/jarvis-ui-held-e2e"
//   node scripts/build-e2e.mjs && npx playwright test e2e/held-desk.spec.ts --workers=1
//
// Pictures go to $TEMP/ui-held-shots (HELD_SHOTS overrides). Each pose asserts: every key of the desk's held line and action row at
// 44 px or more, nothing of the desk outside the window, and no page scroll sideways.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { Page, Route } from '@playwright/test'
import { expect as baseExpect, test } from './fixtures'
import { SEEDED, engine, openApp } from './real-helpers'

const expect = baseExpect.configure({ timeout: 15_000 })
const SHOTS = resolve(process.env.HELD_SHOTS ?? resolve(tmpdir(), 'ui-held-shots'))
const B = '/api/mission/pyq'
const SUBJECTS = [{ id: 'fixture-signals', name: 'Fixture Signals', kind: 'course', exam_date: '2026-12-08', days_left: 10, strategy: '', units: [] }]
const RULE_SWITCH = 'Acceptance by rule is the switch on the Prepare face'

// ------------------------------------------------------------------------------------------------ invented engine state
interface Mock { calls: string[]; questions: Record<string, unknown>[]; oldEngine: boolean }
const PAPER = {
  id: 'p-a', title: 'Fixture Signals mid term 2025', filename: 'a.pdf', year: 2025, subject: 'fixture-signals', pages: 3, total_marks: 60, faults: [], method: 'text-layer',
  role: 'paper', role_source: 'rule', counts: { questions: 8, pending: 8, accepted: 0, rejected: 0, marks_missing: 3 },
}
const question = (n: number, held: string, over: Record<string, unknown> = {}) => ({
  id: `q-a${n}`, paper_id: 'p-a', label: String(n), text: `Invented question ${n}: explain the pretend circuit of the fixture kit in a few lines.`, text_status: 'verified',
  marks: held === 'no marks' ? null : 5, type: 'descriptive', status: 'pending', unit: 2, topic: 'Sampling', tag_source: 'rule', tag_margin: 0.6, has_crop: false,
  updated: '2026-11-28T10:00:00', crop: null, origin: 'paper', held, ...over,
})
const STOCK = () => [
  question(1, ''), question(2, 'no marks'), question(3, ''), question(4, 'not from a text layer', { text_status: 'none' }),
  question(5, 'no marks'), question(6, ''), question(7, '40 characters or fewer', { text: 'Define aliasing.' }), question(8, ''),
]
const newMock = (over: Partial<Mock> = {}): Mock => ({ calls: [], questions: STOCK(), oldEngine: false, ...over })

/** R-06 as the handler answers it: the filter first, then `total` and `held_counts` over the whole filter, then the page. */
function r06(m: Mock, u: URL) {
  const status = u.searchParams.get('status')
  const paper = u.searchParams.get('paper')
  const limit = Number(u.searchParams.get('limit') ?? 100)
  let rows = m.questions.filter((q) => (!paper || q.paper_id === paper) && (!status || q.status === status))
    .map((q) => (m.oldEngine ? Object.fromEntries(Object.entries(q).filter(([k]) => k !== 'held')) : { ...q, held: q.status === 'pending' ? q.held : null }))
  const held = u.searchParams.get('held')
  if (held === '0' || held === '1') rows = rows.filter((q) => q.held != null && Boolean(q.held) === (held === '1'))
  const counts: Record<string, number> = {}
  for (const q of rows) if (q.held) counts[q.held as string] = (counts[q.held as string] ?? 0) + 1
  const total = rows.length
  const page = rows.slice(0, Math.max(1, Math.min(limit, 500)))
  const extra = m.oldEngine ? {} : { held_counts: counts }
  if (!total) return { state: 'waiting', reason: 'No questions match.', source: 'your papers on file', items: page, count: 0, total: 0, ...extra }
  const n = Object.values(counts).reduce((a, b) => a + b, 0)
  return { state: 'live', reason: `${total} questions.${n && !m.oldEngine ? ` The rule holds back ${n} of the pending ones; each says why.` : ''}`, source: 'your papers on file', items: page, count: page.length, total, ...extra }
}

async function installMock(page: Page, m: Mock) {
  await page.route('**/api/mission/pyq/**', async (route: Route) => {
    const req = route.request()
    const u = new URL(req.url())
    const path = u.pathname.replace(B, '')
    const method = req.method()
    const raw = req.postData() ?? ''
    m.calls.push(`${method} ${path}${u.search} ${raw}`)
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    const S = 'your papers on file'
    if (path === '/papers' && method === 'GET') return json({ state: 'live', reason: '1 paper on file.', source: S, items: [PAPER], count: 1, total: 1 })
    if (path === '/questions' && method === 'GET') return json(r06(m, u))
    if (path === '/questions' && method === 'PATCH') {
      const body = JSON.parse(raw)
      const changed = m.questions.filter((q) => body.ids.includes(q.id))
      for (const q of changed) Object.assign(q, body.set, body.set.status === 'pending' ? {} : { status_by: 'hand' })
      return json({ state: 'live', reason: `Changed ${changed.length} question.`, source: S, items: changed, count: changed.length })
    }
    if (path === '/patterns') return json({ state: 'waiting', reason: 'Too few papers to show a pattern: 2 more papers, 18 more reviewed questions.', source: S, provisional: true, patterns: { n_papers: 1, n_questions: 0, topics: [] } })
    if (path === '/practise-next') return json({ state: 'waiting', reason: 'Too few papers to show a pattern.', source: S, provisional: true, items: [], count: 0 })
    if (path === '/ocr') return json({ state: 'waiting', reason: 'No page is waiting for OCR.', source: 'OCR on this PC', engine: null, gate: 0.85, job: null, waiting: { papers: 0, pages: 0 } })
    if (path === '/drafts') return json({ state: 'waiting', reason: 'No draft on file.', source: 'the local model, from your notes', items: [], count: 0 })
    return json({ detail: 'No such route in the mock.' }, 404)
  })
  await page.route('**/api/mission/academics**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ semester: null, subjects: SUBJECTS }) }))
}

// ------------------------------------------------------------------------------------------------ driving the page
// the desk's totals call is the one that asks for one pending row (pyqHeld.ts); the port's list asks for 500 of every status
const totalsCalls = (m: Mock) => m.calls.filter((c) => /^GET \/questions\?status=pending&limit=1(&| |$)/.test(c)).length
const writes = (m: Mock) => m.calls.filter((c) => c.startsWith('PATCH'))

async function openReview(page: Page, baseURL: string | undefined, w: number, h: number) {
  await openApp(page, baseURL, '#study/papers')
  await page.setViewportSize({ width: w, height: h })
  await expect(page.locator('[data-component="paper-desk"]')).toBeVisible({ timeout: 25_000 })
  const review = page.getByRole('button', { name: /Review \d+ waiting/ }).first()
  if (!(await review.isVisible().catch(() => false))) {
    // on the phone the first tray may be folded behind its pill
    const pill = page.locator('.s3-pill', { hasText: /coverage/i }).first()
    if (await pill.isVisible().catch(() => false)) { await pill.click(); await page.waitForTimeout(450) }
  }
  await review.click()
  await expect(page.locator('.rv-desk')).toBeVisible()
}

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(400)
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`) })
}

/** 44 px keys on the held line and the action row, the desk inside the window, no page scroll sideways. */
async function measure(page: Page, at: string) {
  const out = await page.evaluate(() => {
    const bad: string[] = []
    const desk = document.querySelector('.rv-desk')!
    for (const el of desk.querySelectorAll<HTMLElement>('.rv-held button, .rv-actions button, .rv-close')) {
      const b = el.getBoundingClientRect()
      if (b.width < 1 || el.closest('[hidden]')) continue
      if (b.height < 43.5 || b.width < 43.5) bad.push(`target "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(b.width)}x${Math.round(b.height)}`)
    }
    const d = desk.getBoundingClientRect()
    if (d.left < -1 || d.right > innerWidth + 1) bad.push(`desk outside the window sideways: ${Math.round(d.left)} to ${Math.round(d.right)} of ${innerWidth}`)
    // the desk's head must be reachable: not above the top of the box that scrolls it (29 Nov: at 390 px it sat 456 px above)
    const sc = desk.closest<HTMLElement>('.pp-scrim')
    if (sc && d.top + sc.scrollTop < sc.getBoundingClientRect().top - 1) bad.push(`desk head ${Math.round(sc.getBoundingClientRect().top - d.top - sc.scrollTop)}px above its scroller`)
    const se = document.scrollingElement!
    if (se.scrollWidth > se.clientWidth + 1) bad.push(`page scrolls sideways ${se.scrollWidth - se.clientWidth}px`)
    for (const el of desk.querySelectorAll<HTMLElement>('*')) {
      if (el.children.length || !(el.textContent || '').trim() || el.closest('[hidden]')) continue
      const fs = parseFloat(getComputedStyle(el).fontSize)
      if (fs < 10.95 && el.getBoundingClientRect().width > 1) bad.push(`small ${fs}px "${(el.textContent || '').trim().slice(0, 24)}"`)
    }
    return bad
  })
  expect(out, at).toEqual([])
}

const SIZES = [{ w: 1366, h: 768 }, { w: 390, h: 844 }]

test.describe('V13: the review desk shows the exceptions first (mocked R-06)', () => {
  test.skip(SEEDED, 'the mocked cases run against the plain sandbox')

  for (const { w, h } of SIZES) {
    test(`opens on what the rule held back, with the engine's counts and reasons, at ${w}x${h}`, async ({ page, baseURL }) => {
      const m = newMock()
      await installMock(page, m)
      await openReview(page, baseURL, w, h)
      const desk = page.locator('.rv-desk')
      await expect(desk.getByRole('radio', { name: 'Held back (4)' })).toHaveAttribute('aria-checked', 'true')
      await expect(desk.getByRole('radio', { name: 'The rule would take (4)' })).toBeVisible()
      await expect(desk.getByRole('radio', { name: 'All pending (8)' })).toBeVisible()
      await expect(desk.locator('.rv-why-key')).toHaveText(['no marks: 2', '40 characters or fewer: 1', 'not from a text layer: 1'])
      await expect(desk.locator('.rv-held-why')).toHaveText('Held back by the rule: no marks.')
      await expect(desk.locator('.rv-box')).toHaveCount(4)
      await expect(desk.locator('[data-rule-switch]')).toContainText(RULE_SWITCH)
      await expect(desk.locator('.rv-primary')).toHaveCount(0)
      await measure(page, `held ${w}`)
      await shot(page, `held-${w}`)

      // a reason narrows the loaded page and says so
      await desk.locator('.rv-why-key[data-reason="no marks"]').click()
      await expect(desk.locator('.rv-box')).toHaveCount(2)
      await expect(desk.locator('[data-page-only]')).toContainText('This page only')
      if (w === 1366) await shot(page, `reason-${w}`)

      // the rule's list, one press away; it is not accepted from here
      await desk.getByRole('radio', { name: 'The rule would take (4)' }).click()
      await expect(desk.locator('.rv-box')).toHaveCount(4)
      await expect(desk.locator('.rv-held-why')).toContainText('The rule would take this one')
      await measure(page, `take ${w}`)
      await shot(page, `take-${w}`)
      expect(writes(m), 'nothing written without a press').toEqual([])
    })
  }

  test('A accepts one (Enter does nothing, Shift+A takes nothing), and the counts are read once more after the write', async ({ page, baseURL }) => {
    const m = newMock()
    await installMock(page, m)
    await openReview(page, baseURL, 1366, 768)
    const desk = page.locator('.rv-desk')
    await expect(desk.getByRole('radio', { name: 'Held back (4)' })).toBeVisible()
    const before = totalsCalls(m)
    expect(before, 'the totals are asked once when the desk opens').toBe(1)
    await desk.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Shift+A')
    await page.waitForTimeout(300)
    expect(writes(m)).toEqual([])
    await page.keyboard.press('a')
    await expect(desk.getByRole('radio', { name: 'Held back (3)' })).toBeVisible()
    expect(writes(m)).toHaveLength(1)
    expect(writes(m)[0]).toContain('"ids":["q-a2"]')
    expect(totalsCalls(m), 'one read after the one write').toBe(before + 1)
    await page.waitForTimeout(1500)
    expect(totalsCalls(m), 'and no read on a clock').toBe(before + 1)
  })

  test('nothing held back is said in words', async ({ page, baseURL }) => {
    const m = newMock({ questions: STOCK().map((q) => ({ ...q, held: '', marks: 5 })) })
    await installMock(page, m)
    await openReview(page, baseURL, 1366, 768)
    const desk = page.locator('.rv-desk')
    await expect(desk.getByRole('radio', { name: 'Held back (0)' })).toHaveAttribute('aria-checked', 'true')
    await expect(desk.locator('.rv-none')).toHaveText('Nothing is held back: the rule would take every pending question here.')
    await measure(page, 'empty 1366')
    await shot(page, 'empty-1366')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot(page, 'empty-390')
  })

  test('an older engine: no held line, every question, one sentence', async ({ page, baseURL }) => {
    const m = newMock({ oldEngine: true })
    await installMock(page, m)
    await openReview(page, baseURL, 1366, 768)
    const desk = page.locator('.rv-desk')
    await expect(desk.locator('[data-too-old]')).toHaveText('This engine does not say what the rule holds back, so the desk shows every question as before.')
    await expect(desk.locator('.rv-held')).toHaveCount(0)
    await expect(desk.locator('.rv-box')).toHaveCount(8)
    await shot(page, 'old-engine-1366')
  })
})

test.describe('V13 on the seeded sandbox (no mock)', () => {
  test.skip(!SEEDED, 'needs the seeded sandbox: WW_SANDBOX_SEED=study (see playwright.config.ts)')

  test('the desk\'s counts and reasons are what R-06 answers for the same paper', async ({ page, baseURL }) => {
    await openApp(page, baseURL, '#study/papers')
    await expect(page.locator('[data-component="paper-desk"]')).toBeVisible({ timeout: 25_000 })
    const all = (await engine(`${B}/questions?status=pending&limit=1`)).body
    console.log('seeded R-06 pending total and held_counts:', all.total, JSON.stringify(all.held_counts))
    test.skip(!all.held_counts || !Object.keys(all.held_counts).length, 'the seed holds no pending question back, so there is nothing to compare')
    const review = page.getByRole('button', { name: /Review \d+ waiting/ }).first()
    await review.click()
    const desk = page.locator('.rv-desk')
    await expect(desk).toBeVisible()
    // the desk's paper is the one it names; ask the engine for that paper's totals
    const label = (await desk.locator('.rv-sub').innerText()).trim()
    const papers = (await engine(`${B}/papers`)).body.items as { id: string; title: string }[]
    const p = papers.find((x) => x.title === label)
    const r = (await engine(`${B}/questions?status=pending&limit=1${p ? `&paper=${p.id}` : ''}`)).body
    const held = Object.values(r.held_counts as Record<string, number>).reduce((a, b) => a + b, 0)
    await expect.soft(desk.getByRole('radio', { name: `Held back (${held})` })).toBeVisible()
    await expect.soft(desk.getByRole('radio', { name: `All pending (${r.total})` })).toBeVisible()
    for (const [reason, n] of Object.entries(r.held_counts as Record<string, number>)) {
      await expect.soft(desk.locator('.rv-why-key', { hasText: `${reason}: ${n}` })).toBeVisible()
    }
    if (held > 0) await expect.soft(desk.locator('.rv-held-why')).toContainText('Held back by the rule:')
    await shot(page, 'seeded-held-1366')
  })
})
