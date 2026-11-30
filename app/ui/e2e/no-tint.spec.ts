// Package X (plan row V15, 30 Nov). The owner: "i dont like ui, its gimiicky tints over screen. exam dates screen, plan tomorrow
// scree, fix them." In a real Chromium on the built app (dist-e2e, look=v3 in the fragment, sandbox only, routes mocked):
//
//   1. the default palette is Neutral: on Exam dates, Plan tomorrow, Today, Core and Console Health, on both grounds, the computed
//      ground, tray, key and ink and the real pixels of ground, tray and a key at rest are at or under 3 percent HSL saturation, the
//      accent covers under 1 percent of the screen at rest, and the scrim is black at .18 (light) or .4 (dark) with no blur;
//      the picker keeps a stored palette and nothing stored lands on Neutral;
//   2. Exam dates: one aligned grid, soonest first, days in words, a missing date said in words, no sideways scroll at 390, and the
//      requests for open, pick, tap and filter equal to the old page's (captured on the old build: BEFORE_REQUESTS);
//   3. Plan tomorrow: three lines of labelled 44 px fields, Cancel and Save on screen, Enter walks the fields and saves on the last,
//      nothing is sent (the intent store is the null object), reduced motion leaves no loop running, Escape closes, focus returns;
//   4. with TINT_SET (before, p1, final): the pictures and readings of the five screens at 1366 x 768 and 390 x 844 on both grounds,
//      and the request list, written to $TEMP/ui-tint-shots.
//
// The other ground of a screen is set by data-ground on <html> (forceGround in the harness): a test-only switch.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9131 WW_PREVIEW_PORT=5531 WW_SANDBOX_DIR="$TEMP/jarvis-tint-e2e" npx playwright test e2e/no-tint.spec.ts --workers=1
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { mockDay, openDay } from './dayWeekHarness'
import { EXAMS, NATIVE, SCREENS, forceGround, mockExams, openExamDates, openScreen, readScreen, type Ground, type Reading } from './noTintHarness'

const SHOTS = resolve(process.env.TINT_SHOTS ?? join(tmpdir(), 'ui-tint-shots'))
const SET = process.env.TINT_SET ?? ''
const SIZES = [{ w: 1366, h: 768 }, { w: 390, h: 844 }] as const

/** The same steps on the old page and the new face: open it, pick the paper two days off, tap its first topic, filter to CIE. */
async function examSteps(page: import('@playwright/test').Page) {
  const m = await mockExams(page)
  await openExamDates(page, { w: 1366, h: 768 })
  await page.locator('[data-paper="p2"]').first().click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: /^Fixture topic 1:/ }).first().click()
  await page.waitForTimeout(600)
  await page.getByRole('radiogroup', { name: 'Show papers' }).getByRole('radio', { name: 'CIE' }).click()
  await page.waitForTimeout(600)
  return [...m.calls].sort()
}

// ------------------------------------------------------------------------------------------------ job 1: no tint over the screen

const BEFORE_REQUESTS = [
  'GET /api/mission/bank/sub-p2',
  'GET /api/mission/bank/sub-p3',
  'GET /api/mission/exams',
  'GET /api/mission/harvest/queue',
  'GET /api/phone/ww/harvest?subject=sub-p2',
  'GET /api/phone/ww/harvest?subject=sub-p3',
  'POST /api/mission/exams/sub-p2/topic {"key":"sub-p2-t0","state":"learned"}',
]

const CASES: { s: (typeof SCREENS)[number]; size: { w: number; h: number } }[] = [
  { s: 'exam-dates', size: SIZES[0] }, { s: 'exam-dates', size: SIZES[1] },
  { s: 'plan-tomorrow', size: SIZES[0] }, { s: 'plan-tomorrow', size: SIZES[1] },
  { s: 'today', size: SIZES[0] }, { s: 'core', size: SIZES[0] }, { s: 'console-health', size: SIZES[0] },
]
for (const c of CASES) {
  test(`the default palette is neutral on ${c.s} at ${c.size.w}: ground, tray and a key under 3 percent saturation on both grounds, the accent under 1 percent of the screen`, async ({ page }) => {
    test.setTimeout(90_000)
    await openScreen(page, c.s, c.size)
    expect(await page.locator('html').getAttribute('data-palette')).toBe('neutral')
    for (const g of [NATIVE[c.s], (NATIVE[c.s] === 'light' ? 'dark' : 'light') as Ground]) {
      await forceGround(page, g === NATIVE[c.s] ? null : g)
      const r = await readScreen(page)
      for (const k of ['ground', 'tray', 'raised', 'ink', 'fill']) expect(r.tokens[k].sat, `${g} token ${k} ${r.tokens[k].hex}`).toBeLessThanOrEqual(3)
      const read = r.samples.filter((x) => x.rgb.every((v) => Number.isFinite(v)))
      expect(read.map((x) => x.at), `${g}: pixels read`).toEqual(expect.arrayContaining(['ground', 'tray']))
      for (const x of read) expect(x.sat, `${g} pixel ${x.at} ${x.rgb.join(',')}`).toBeLessThanOrEqual(3)
      expect(r.accentShare, `${g}: share of the screen in the accent ${r.accent}`).toBeLessThan(1)
      if (r.scrim) {
        expect(r.scrim.sat, `${g} scrim ${r.scrim.bg}`).toBe(0)
        // frosted, and neutral: a blur that drains the colour behind it (the owner's redirect of 30 Nov), never a tinted film
        expect(r.scrim.filter).toBe('blur(10px) saturate(0)')
        expect(r.scrim.bg).toBe(g === 'light' ? 'rgba(0, 0, 0, 0.18)' : 'rgba(0, 0, 0, 0.4)')
      }
    }
    await forceGround(page, null)
  })
}

test('the picker still works: a stored palette is kept, nothing stored lands on Neutral, and the primary key is ink while the accent is a signal', async ({ page }) => {
  test.setTimeout(90_000)
  await openScreen(page, 'core', SIZES[0])
  await page.evaluate(() => localStorage.setItem('app.palette', 'moss'))
  await page.goto('about:blank')
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'moss')
  await page.locator('.s3-morewrap > button').click()
  await page.getByRole('radiogroup', { name: 'PALETTE' }).getByRole('radio', { name: 'Neutral' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'neutral')
  expect(await page.evaluate(() => localStorage.getItem('app.palette'))).toBe('neutral')
  await page.evaluate(() => localStorage.removeItem('app.palette'))
  await page.goto('about:blank')
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'neutral')
  const t = await page.evaluate(() => { const s = getComputedStyle(document.documentElement); return { accent: s.getPropertyValue('--accent').trim(), fill: s.getPropertyValue('--accent-a').trim() } })
  expect(t).toEqual({ accent: '#5aa0ff', fill: '#e8e8e8' })
})

// ------------------------------------------------------------------------------------------------ job 2: the Exam dates face

test('Exam dates: one aligned grid, soonest first, days in words, the requests unchanged from the old page', async ({ page }) => {
  test.setTimeout(90_000)
  expect(await examSteps(page)).toEqual(BEFORE_REQUESTS)
  // back to All: the list in date order, the first row marked as the next paper
  await page.getByRole('radiogroup', { name: 'Show papers' }).getByRole('radio', { name: 'All' }).click()
  const rows = page.locator('.exd-row')
  await expect(rows).toHaveCount(5)
  expect(await rows.evaluateAll((r) => r.map((e) => e.getAttribute('data-paper')))).toEqual(['p2', 'p1', 'p3', 'p4', 'p5'])
  await expect(rows.first()).toHaveAttribute('data-next', 'true')
  expect(await page.locator('.exd-days').allInnerTexts()).toEqual(['in 2 days', 'in 6 days', 'in 18 days', 'in 25 days', 'in 33 days'])
  await expect(rows.nth(3)).toContainText('tentative')
  // one grid: the names start at one x and the days end at one x, whatever the length of the title
  const geo = await rows.evaluateAll((r) => r.map((e) => ({ name: Math.round(e.querySelector('.exd-name')!.getBoundingClientRect().left), days: Math.round(e.querySelector('.exd-days')!.getBoundingClientRect().right), h: e.getBoundingClientRect().height })))
  expect(new Set(geo.map((g) => g.name)).size).toBe(1)
  expect(new Set(geo.map((g) => g.days)).size).toBe(1)
  for (const g of geo) expect(g.h).toBeGreaterThanOrEqual(44)
  // no old-frame leftovers: no hairline box, no card, the stage strip in words
  expect(await page.locator('.exd .ww-card, .exd .ww-banner, .exd [class*="ww-paperrow"]').count()).toBe(0)
  await expect(page.locator('.exd-stage')).toHaveCount(5)
})

test('Exam dates on a phone: no sideways scroll, the tray scrolls to the chosen paper and its Practice key, nothing under the tab bar', async ({ page }) => {
  test.setTimeout(90_000)
  await mockExams(page)
  await openExamDates(page, SIZES[1])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  const key = page.locator('[data-act="practice-paper"], [data-act="add-questions"]').first()
  await key.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  const box = (await key.boundingBox())!
  const bar = await page.evaluate(() => { const b = [...document.querySelectorAll<HTMLElement>('nav, [role="tablist"]')].map((e) => e.getBoundingClientRect()).filter((r) => r.bottom >= innerHeight - 2 && r.height < 120); return b.length ? Math.min(...b.map((r) => r.top)) : innerHeight })
  expect(box.y + box.height, 'the Practice key clears the tab bar').toBeLessThanOrEqual(bar)
  // drawn slim (36 px), pressed within 44: a tap 3 px above it still lands on the key
  expect(box.height).toBeGreaterThanOrEqual(36)
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('data-act') ?? null, [box.x + box.width / 2, box.y - 3])).toBe(await key.getAttribute('data-act'))
})

test('Exam dates says in words when a paper has no date, and never prints a made-up one', async ({ page }) => {
  test.setTimeout(60_000)
  const exams = { ...EXAMS, papers: EXAMS.papers.map((p) => (p.id === 'p5' ? { ...p, date: '', days_left: null } : p)) }
  await mockExams(page, { exams })
  await openExamDates(page, SIZES[0])
  const last = page.locator('.exd-row').last()
  await expect(last).toHaveAttribute('data-paper', 'p5')
  await expect(last.locator('.exd-date')).toHaveText('no date')
  await expect(last.locator('.exd-days')).toHaveText('not dated')
  await expect(page.locator('.exd-sum')).toContainText('1 paper has no date on the sheet yet')
})

// ------------------------------------------------------------------------------------------------ job 3: Plan tomorrow

for (const size of SIZES) {
  test(`Plan tomorrow at ${size.w}: Enter walks the nine fields and saves on the last, the key stays on screen, Escape closes and focus returns to the key`, async ({ page }) => {
    test.setTimeout(90_000)
    const sent: string[] = []
    // /api/kv is the app's own settings store (the game's local keys write there on load, with or without this drawer): not the plan
    page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\//.test(r.url()) && !/\/api\/kv\//.test(r.url())) sent.push(`${r.method()} ${r.url()}`) })
    await mockDay(page)
    await page.goto('about:blank')
    await openDay(page, size, '#day/close')
    const opener = page.locator('[data-open="plan-tomorrow"]').first()
    await opener.click()
    const dlg = page.getByRole('dialog')
    await expect(dlg).toBeVisible()
    // the sheet slides in: measure where it rests, not where it is mid-way
    await dlg.evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))))
    await page.waitForTimeout(200)
    expect(await dlg.getAttribute('data-place')).toBe(size.w < 700 ? 'bottom' : 'right')
    // the three lines, each on one grid, every field labelled and 44 px or taller
    await expect(dlg.locator('.cl-row')).toHaveCount(3)
    const inputs = dlg.locator('.cl-row input')
    await expect(inputs).toHaveCount(9)
    for (const h of await inputs.evaluateAll((e) => e.map((x) => x.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44)
    await expect(dlg.getByLabel('I will')).toHaveCount(3)
    // the one primary key and Cancel are on screen, inside the viewport, at the first look
    for (const k of [dlg.locator('[data-act="save-plan"]'), dlg.locator('[data-act="cancel-plan"]')]) {
      const b = (await k.boundingBox())!
      expect(b.y + b.height).toBeLessThanOrEqual(size.h)
      expect(b.x + b.width).toBeLessThanOrEqual(size.w)
      // slim: drawn 36 px (the owner: the kit's keys are too fat), and the hit area still 44 px: a press 3 px above or below lands on it
      expect(b.height).toBeGreaterThanOrEqual(36)
      expect(b.height).toBeLessThan(44)
      for (const y of [b.y - 3, b.y + b.height + 3]) {
        const at = await page.evaluate(([x, yy]) => { const e = document.elementFromPoint(x, yy); return e?.closest('button')?.getAttribute('data-act') ?? e?.outerHTML.slice(0, 90) ?? null }, [b.x + b.width / 2, y])
        expect(at, `a press at y ${y} (key ${b.y} to ${b.y + b.height})`).toBe(await k.getAttribute('data-act'))
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.w)
    // focus starts in the first field; Enter moves on through all nine
    await expect(inputs.nth(0)).toBeFocused()
    const words = ['after lunch', 'read one chapter', '25', '', 'stretch', '', '', '', '']
    for (let i = 0; i < 9; i++) {
      await expect(inputs.nth(i)).toBeFocused()
      if (words[i]) await page.keyboard.type(words[i])
      if (i < 8) await page.keyboard.press('Enter')
    }
    // Enter on the last field saves: the null intent store answers, so the drawer says nothing was saved (as it did before)
    await page.keyboard.press('Enter')
    await expect(dlg.locator('.ptm-say')).toContainText('nothing was saved')
    expect(sent, 'the plan sends nothing: its store is the null object').toEqual([])
    // reduced motion: nothing keeps running while the drawer is open
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().iterations ?? 1) === Infinity).length)).toBe(0)
    await page.keyboard.press('Escape')
    await expect(dlg).toBeHidden()
    await expect(opener).toBeFocused()
  })
}

test.describe('requests', () => {
  test.skip(!SET, 'TINT_SET names the set the request list is written for')
  test(`${SET}: the requests the Exam dates face sends for open, pick, tap and filter`, async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true })
    writeFileSync(join(SHOTS, `${SET}-exam-requests.json`), JSON.stringify(await examSteps(page), null, 1))
  })
})

test.describe('pictures', () => {
  test.skip(!SET, 'TINT_SET (before, p1, final) names a picture set; without it the pictures are not taken')
  for (const s of SCREENS) {
    test(`${SET}: ${s} at both sizes on both grounds, read from the pixels`, async ({ page }) => {
      test.setTimeout(120_000)
      mkdirSync(SHOTS, { recursive: true })
      const out: Record<string, Reading> = {}
      for (const size of SIZES) {
        await page.evaluate(() => { try { localStorage.removeItem('app.palette') } catch { /* blank page */ } }).catch(() => undefined)
        await openScreen(page, s, size)
        for (const g of [NATIVE[s], (NATIVE[s] === 'light' ? 'dark' : 'light') as Ground]) {
          await forceGround(page, g === NATIVE[s] ? null : g)
          const name = `${SET}-${s}-${g}-${size.w}`
          out[name] = await readScreen(page, join(SHOTS, `${name}.png`))
        }
        await forceGround(page, null)
      }
      writeFileSync(join(SHOTS, `${SET}-${s}.json`), JSON.stringify(out, null, 1))
    })
  }
})
