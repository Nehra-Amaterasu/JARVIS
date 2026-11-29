// Papers without a subject on the Prepare face (L1, 28 Nov), in a real browser under v3 with the engine's routes MOCKED in the page to the
// shapes of app/tests/test_pyq_prep.py (R-66's items, the model's `subject_suggestion` kept on a paper) and routes_ww_pyq.py (R-01, R-04).
// The seeded sandbox has no paper with a model's suggestion, so the model's row is covered here. Every subject and paper is invented.
//
//   export WW_SANDBOX_PORT=9061 WW_PREVIEW_PORT=5461 WW_SANDBOX_DIR="$TEMP/jarvis-ui-left-e2e"
//   node scripts/build-e2e.mjs && npx playwright test e2e/prep-suggestions.spec.ts --workers=1
//
// Pictures go to $TEMP/ui-left-shots (LEFT_SHOTS overrides).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { Page, Route } from '@playwright/test'
import { expect as baseExpect, test } from './fixtures'

const expect = baseExpect.configure({ timeout: 15_000 })
const SHOTS = resolve(process.env.LEFT_SHOTS ?? resolve(tmpdir(), 'ui-left-shots'))
const SIZES = [{ w: 1366, h: 768 }, { w: 390, h: 844 }]
const B = '/api/mission/pyq'
const SUBJECTS = [{ id: 'fixture-signals', name: 'Fixture Signals', kind: 'course', exam_date: '2026-12-08', days_left: 10, strategy: '', units: [] }, { id: 'fixture-maths', name: 'Fixture Maths', kind: 'course', exam_date: null, days_left: null, strategy: '', units: [] }]
const REFUSAL = 'A subject is a short name of letters, digits and dashes.'

const sub = (id: string, name: string) => ({ subject: id, name, papers: 1, questions: 4, pending: 4, accepted: 0, with_marks: 2, tagged: 0, sheet_ready_topics: 0 })
const paper = (id: string, title: string, over: Record<string, unknown> = {}) => ({
  id, title, filename: `${id}.pdf`, year: 2025, subject: '', pages: 2, faults: [], method: 'text-layer', role: 'paper', role_source: 'rule',
  counts: { questions: 2, pending: 2, accepted: 0, rejected: 0, marks_missing: 0 }, ...over,
})

interface Mock { calls: string[]; papers: Record<string, unknown>[] }
function newMock(): Mock {
  return {
    calls: [],
    papers: [
      paper('p-a', 'Invented Fixture Signals mid term 2025', { subject: 'fixture-signals' }),
      paper('p-model', 'Invented unit test 3 (pretend sampling)', { subject_suggestion: 'fixture-signals', subject_suggestion_model: 'claude haiku' }),
      paper('p-rule', 'Invented FX202 end term 2024'),
      paper('p-bad', 'Invented scan without a heading'),
      paper('p-sol', 'Invented mid term solution', { role: 'solution' }),
    ],
  }
}

async function installMock(page: Page, m: Mock) {
  await page.route('**/api/mission/pyq/**', async (route: Route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace(B, '')
    const method = req.method()
    const raw = req.postData() ?? ''
    const body = raw ? JSON.parse(raw) : {}
    m.calls.push(`${method} ${path} ${raw}`)
    const json = (data: Record<string, unknown>, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    const S = 'your papers on file'
    const loose = m.papers.filter((p) => !p.subject && p.role !== 'solution')
    if (path === '/model') return json({ state: 'live', reason: 'Rules only: no model is asked, and nothing leaves this PC.', source: 'your settings', provider: 'off', claude_model: 'sonnet', available: { local: false, claude: false }, sends_out: false, name: '' })
    if (path === '/prep' && method === 'GET') {
      const c = { papers: 4, questions: 8, pending: 8, accepted: 0, with_marks: 4, tagged: 0, sheet_ready_topics: 0, without_subject: loose.length, by_subject: [sub('fixture-signals', 'Fixture Signals'), sub('fixture-maths', 'Fixture Maths')], courses: { mapped: 0, unmapped: 0, state: 'live', reason: '' }, solutions: { papers: 1, items: 2, paired: 0 }, question_banks: 0, not_questions: 0, marks_not_printed: 0, accepted_unmarked: 0 }
      return json({ state: 'live', reason: `8 questions on 4 papers: 0 accepted, 4 with marks, 0 with a topic, ${loose.length} papers without a subject; 0 topics are ready for an evening sheet.`, source: S, counts: c })
    }
    if (path === '/prep/policy') return json({ state: 'live', reason: 'Off: nothing enters the bank without your review.', source: 'your settings', policy: { auto_accept: false } })
    if (path === '/prep/run' && method === 'GET') return json({ state: 'waiting', reason: 'No preparation run yet.', source: 'the preparation run on this PC', run: null })
    if (path === '/prep/subjects') {
      if (body.apply) return json({ detail: 'the list must not write through R-66' }, 400)
      const items = loose.map((p) => p.id === 'p-rule'
        ? { paper: p.id, title: p.title, subject: 'fixture-signals', rule: 'code', written: '', reason: "The subject's course code is on it." }
        : { paper: p.id, title: p.title, subject: '', rule: '', written: '', reason: 'No rule found a subject.' })
      return json({ state: 'live', reason: `Would set a subject on 1 paper by rule (0 by course, 1 by code, 0 by name); ${items.length - 1} still without one.`, source: 'rule on titles, codes and your Classroom courses', items, count: items.length, counts: { course: 0, code: 1, name: 0, model: 0, none: items.length - 1 }, courses: [], model: '', asked: 0, roles: [], role_counts: { question_bank: 0, solution: 0 }, pairs: [] })
    }
    if (path === '/papers' && method === 'GET') return json({ state: 'live', reason: `${m.papers.length} papers on file.`, source: S, items: m.papers, count: m.papers.length })
    if (/^\/papers\/[^/]+$/.test(path) && method === 'PATCH') {
      const p = m.papers.find((x) => x.id === path.split('/').pop())
      if (!p) return json({ detail: 'No such paper.' }, 404)
      if (p.id === 'p-bad') return json({ detail: REFUSAL }, 400)
      Object.assign(p, body)
      return json({ state: 'live', reason: 'Paper updated.', source: S, paper: p })
    }
    if (path === '/questions') return json({ state: 'live', reason: '0 questions.', source: S, items: [], count: 0, total: 0 })
    return json({ state: 'waiting', reason: 'Not part of this spec.', source: S, items: [], count: 0 })
  })
  await page.route('**/api/mission/academics**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ semester: null, subjects: SUBJECTS }) }))
}

const blurText = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur()
})
async function openPapers(page: Page, baseURL: string | undefined, w: number, h: number) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built, so the preview server is not running; run `node scripts/build-e2e.mjs` first')
  await page.setViewportSize({ width: w, height: h })
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await expect(page.locator('[data-shell="v2"]')).toBeVisible({ timeout: 15_000 })
  await blurText(page)
  if ((await page.locator('[data-shell="v2"]').getAttribute('data-product')) !== 'ww') await page.keyboard.press('Alt+0')
  await expect(page.locator('[data-shell="v2"]')).toHaveAttribute('data-product', 'ww')
  await page.keyboard.press('Control+3')
  await expect(page.locator('.s2-page')).toHaveAttribute('data-section', 'study')
  for (let k = 0; k < 6; k++) { await blurText(page); await page.keyboard.press('[') }
  await expect(page.locator('.s2-page')).toHaveAttribute('data-view', 'papers')
  await expect(page.locator('[data-component="paper-desk"]')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('radio', { name: 'Prepare' }).click()
  await expect(page.locator('[data-component="prep-face"]')).toBeVisible()
  if (w <= 700) {
    const pill = page.locator('.s3-pill', { hasText: /Prepare/ }).first()
    if (await pill.isVisible().catch(() => false)) { await pill.click(); await page.waitForTimeout(450) }
  }
}

/** 44 px keys and fields and 11 px text inside the list; nothing wider than its tray; no page scroll sideways. */
async function measure(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    const list = document.querySelector('[data-loose-list]')
    if (!list) return ['the list is not on the page']
    const tray = list.closest('.s3-tray') ?? list.parentElement!
    const rr = tray.getBoundingClientRect()
    for (const el of list.querySelectorAll('button, select')) {
      const b = el.getBoundingClientRect()
      if (b.width < 1 || getComputedStyle(el).visibility === 'hidden') continue
      if (b.height < 43.5 || b.width < 43.5) out.push(`target ${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 24)}" ${Math.round(b.width)}x${Math.round(b.height)}`)
    }
    for (const el of list.querySelectorAll('*')) {
      const b = el.getBoundingClientRect()
      if (b.width <= 1 || el.closest('svg')) continue
      if (el.children.length === 0 && (el.textContent || '').trim() && parseFloat(getComputedStyle(el).fontSize) < 10.95) out.push(`small text "${(el.textContent || '').trim().slice(0, 24)}"`)
      if (b.right > rr.right + 1 || b.left < rr.left - 1) out.push(`wider than its tray: ${el.tagName.toLowerCase()}.${String(el.className).slice(0, 24)}`)
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push('the page scrolls sideways')
    return out
  })
}
const shot = async (page: Page, name: string, w: number) => {
  await page.waitForTimeout(600)
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: resolve(SHOTS, `${name}-${w}.png`) })
}
const reads = (m: Mock, what: string) => m.calls.filter((c) => c.startsWith(what)).length
const patches = (m: Mock) => m.calls.filter((c) => c.startsWith('PATCH '))

for (const { w, h } of SIZES) {
  test(`papers without a subject at ${w}x${h}: one press a paper, no accept-all, counts read again once, a refusal as sent`, async ({ page, baseURL }) => {
    test.setTimeout(90_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    const m = newMock()
    await installMock(page, m)
    await openPapers(page, baseURL, w, h)
    const list = page.locator('[data-loose-list]')
    await expect(list.locator('[data-loose]')).toHaveCount(3)
    // the rule's row first, then the model's, then the paper nobody named a subject for; the solution sheet is not in the list
    await expect(list.locator('[data-loose]').nth(0)).toHaveAttribute('data-loose', 'p-rule')
    await expect(list.locator('[data-loose="p-model"] [data-title]')).toHaveText('Invented unit test 3 (pretend sampling)')
    await expect(list.locator('[data-loose="p-model"] [data-suggestion]')).toHaveText('Suggested: Fixture Signals, by the model (claude haiku).')
    await expect(list.locator('[data-loose="p-rule"] [data-suggestion]')).toHaveText('Suggested: Fixture Signals, by the rule: the course code on it.')
    await expect(list.locator('[data-loose="p-rule"] [data-reason]')).toHaveText("The rules' look: The subject's course code is on it.")
    await expect(list.locator('[data-loose="p-sol"]')).toHaveCount(0)
    expect(await list.getByRole('button', { name: /\ball\b/i }).count(), 'no accept-all').toBe(0)
    await expect(list.locator('[data-key="accept-suggestion"]')).toHaveCount(2)
    expect(patches(m), 'opening writes nothing').toEqual([])
    expect(m.calls.filter((c) => c.startsWith('POST /prep/subjects')).every((c) => c.includes('"apply":false')), 'R-66 is asked with apply false only').toBe(true)
    expect(await measure(page)).toEqual([])
    await list.scrollIntoViewIfNeeded()
    await shot(page, 'prep-suggestions', w)

    // Enter and Space on the page write nothing
    // (no click on the page to put focus there: on the phone a press outside the sheet closes it)
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press('Enter')
    await page.keyboard.press(' ')
    await page.waitForTimeout(300)
    expect(patches(m), 'a habit key writes nothing').toEqual([])

    // one press: one PATCH on one paper, then the papers and the counts are read again once
    const before = { papers: reads(m, 'GET /papers '), counts: reads(m, 'GET /prep ') }
    await list.locator('[data-loose="p-model"] [data-key="accept-suggestion"]').click()
    await expect(list.locator('[data-loose="p-model"]')).toHaveCount(0)
    await expect(list.locator('[data-loose-done]')).toContainText('Invented unit test 3 (pretend sampling): Fixture Signals. Paper updated.')
    expect(patches(m)).toEqual(['PATCH /papers/p-model {"subject":"fixture-signals"}'])
    await page.waitForTimeout(800)
    expect(reads(m, 'GET /papers ') - before.papers, 'the papers are read again').toBeGreaterThanOrEqual(1)
    expect(reads(m, 'GET /prep '), 'the counts are read again once').toBe(before.counts + 1)
    const n = m.calls.length
    await page.waitForTimeout(3000)
    expect(m.calls.length, 'nothing is asked on a timer').toBe(n)

    // another subject chosen for the paper nobody named: the engine refuses, its sentence is printed and the row stays
    const bad = list.locator('[data-loose="p-bad"]')
    await bad.locator('select').selectOption('fixture-maths')
    await bad.locator('[data-key="set-chosen"]').click()
    await expect(bad.locator('[data-said="refused-p-bad"]')).toHaveText(`FAULT ${REFUSAL}`)
    expect(patches(m).at(-1)).toBe('PATCH /papers/p-bad {"subject":"fixture-maths"}')
    expect(await measure(page)).toEqual([])
    await shot(page, 'prep-suggestions-after', w)
    expect(errors).toEqual([])
  })
}
