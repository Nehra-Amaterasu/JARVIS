// Package A (plan row V7, 30 Nov): Aankhen's 3D plan as the main thing of Presence, and Teach re-planned around making a
// recording, in the built app (dist-e2e) under the v3 look, at 1366 x 768 and 390 x 844. Every route is answered by
// e2e/aankhenHarness.ts with invented rows, and /ws/aankhen is a mocked socket, so the sandbox's lack of a board does not matter
// and nothing reaches a real one.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9121 WW_PREVIEW_PORT=5521 WW_SANDBOX_DIR="$TEMP/jarvis-aan-e2e" npx playwright test e2e/aankhen-plan-teach.spec.ts --workers=1
//
// PART 1 "measure" only records: the plan's drawn size and share of the content area, its smallest label, overlapping labels,
// unnamed rings and boxes, what Teach shows, which routes each view calls, the presses to a labelled recording and the requests
// in 6 s at rest. It never fails, so the same file measured the code before the change (AAN_PHASE=before) and after it
// (p1, final). Numbers go to $TEMP/ui-aan-shots/<phase>-measure.json and pictures to <phase>-*.png, never into the repository.
// PART 2 holds the acceptance checks.
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { mockAankhen, newAankhenMock, openAankhen, requestsDuring, type AankhenMock } from './aankhenHarness'

const SHOTS = process.env.AAN_SHOTS ?? join(tmpdir(), 'ui-aan-shots')
const PHASE = process.env.AAN_PHASE ?? 'final'
const DESK = { w: 1366, h: 768 }
const PHONE = { w: 390, h: 844 }
const out: Record<string, unknown> = {}
const save = () => { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${PHASE}-measure.json`), JSON.stringify(out, null, 2)) }
const shot = async (page: Page, name: string) => { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: join(SHOTS, `${PHASE}-${name}.png`) }) }

/** The plan's geometry, read the same way from the old markup (.js-plan) and the new one (.aan3-plan-svg). */
const readPlan = (page: Page) => page.evaluate(() => {
  const content = document.querySelector<HTMLElement>('.s2-page .js')!.getBoundingClientRect()
  const svg = document.querySelector<SVGSVGElement>('.aan3-plan-svg') ?? document.querySelector<SVGSVGElement>('.js-plan')
  if (!svg) return { found: false, content: { w: content.width, h: content.height } }
  const r = svg.getBoundingClientRect()
  const vb = svg.viewBox.baseVal
  const scale = vb && vb.width ? r.width / vb.width : 1
  const texts = [...svg.querySelectorAll<SVGTextElement>('text')].filter((t) => (t.textContent ?? '').trim() && t.getBoundingClientRect().width > 0)
  const sizes = texts.map((t) => parseFloat(getComputedStyle(t).fontSize) * scale)
  const boxes = texts.map((t) => ({ t: (t.textContent ?? '').trim(), r: t.getBoundingClientRect() }))
  const overlaps: string[] = []
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].r, b = boxes[j].r
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(`${boxes[i].t} / ${boxes[j].t}`)
  }
  const zones = [...svg.querySelectorAll('.js-plan-zone, .aan3-zone')]
  // the old plan put a name inside its zone group (only after the drill); the new one places zone names as their own labels
  const named = zones.filter((z) => (z.querySelector('text')?.textContent ?? '').trim()).length + svg.querySelectorAll('.aan3-label[data-kind="zone"]').length
  const boxesN = svg.querySelectorAll('.js-plan-box, .aan3-box').length
  const boxesNamed = [...svg.querySelectorAll('.aan3-box')].filter((b) => (b.querySelector('text')?.textContent ?? '').trim()).length
  const legend = !!document.querySelector('.aan3-legend')
  const mark = document.querySelector('.aan3-mark')
  const firstTray = document.querySelector<HTMLElement>('.s3-tray[data-step="1"]')
  return {
    found: true, w: Math.round(r.width), h: Math.round(r.height), content: { w: Math.round(content.width), h: Math.round(content.height) },
    share: Math.round(((r.width * r.height) / (content.width * content.height)) * 1000) / 10,
    smallestLabelPx: sizes.length ? Math.round(Math.min(...sizes) * 10) / 10 : null, labels: boxes.map((b) => b.t), overlaps,
    zones: zones.length, zonesNamed: named, boxes: boxesN, boxesNamed, legend, mark: mark ? (mark.textContent ?? '').trim().slice(0, 80) : null,
    inFirstTray: !!firstTray && firstTray.contains(svg), trayW: firstTray ? Math.round(firstTray.getBoundingClientRect().width) : null,
    leftOfTray: firstTray ? Math.round(r.left - firstTray.getBoundingClientRect().left) : null,
    topInTray: firstTray ? Math.round(r.top - firstTray.getBoundingClientRect().top) : null,
  }
})

const trayText = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s3-tray')].map((t) => `${t.dataset.step}: ${(t.innerText || '').replace(/\s+/g, ' ').slice(0, 400)}`))
const routesOf = (m: AankhenMock) => [...new Set(m.calls.map((c) => c.line.replace(/ \{.*$/, '')))].sort()

test.describe('measure (never fails)', () => {
  test('Presence: the plan at 1366 x 768 and 390 x 844, and requests at rest', async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    const res = await fetch(baseURL!).catch(() => null)
    test.skip(!res || !res.ok, 'dist-e2e is not built')
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'presence')
    await page.waitForTimeout(1500)
    out.presenceDesk = await readPlan(page)
    out.presenceRoutes = routesOf(m)
    out.presenceRest6s = await requestsDuring(page, m, 6000)
    await shot(page, 'presence-1366')
    // the 3D twin, where it is drawn
    const key = page.getByRole('radio', { name: '3D', exact: true }).or(page.getByRole('button', { name: '3D', exact: true })).first()
    if (await key.count()) {
      await key.click().catch(() => undefined)
      await page.waitForTimeout(1500)
      out.twinDesk = await page.evaluate(() => {
        const h = document.querySelector<HTMLElement>('[data-testid="twin-host"]')
        const c = document.querySelector<HTMLElement>('.s2-page .js')!.getBoundingClientRect()
        if (!h) return null
        const r = h.getBoundingClientRect()
        return { w: Math.round(r.width), h: Math.round(r.height), share: Math.round(((r.width * r.height) / (c.width * c.height)) * 1000) / 10, labels: [...h.querySelectorAll<HTMLElement>('div')].filter((d) => d.childElementCount === 0 && (d.textContent ?? '').trim()).map((d) => `${(d.textContent ?? '').trim().slice(0, 20)} ${getComputedStyle(d).fontSize}`).slice(0, 20) }
      })
      await shot(page, 'presence-3d-1366')
      const plan = page.getByRole('radio', { name: 'Plan', exact: true })
      if (await plan.count()) await plan.click()
    }
    await openAankhen(page, PHONE, 'presence')
    await page.waitForTimeout(1500)
    out.presencePhone = await readPlan(page)
    out.presencePhoneDocX = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    await shot(page, 'presence-390')
    save()
  })

  test('Teach: what it shows, the routes it calls, presses to a labelled recording, requests at rest', async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    const res = await fetch(baseURL!).catch(() => null)
    test.skip(!res || !res.ok, 'dist-e2e is not built')
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'teach')
    await page.waitForTimeout(1500)
    out.teachTrays = await trayText(page)
    out.teachRoutesOnLoad = routesOf(m)
    out.teachRest6s = await requestsDuring(page, m, 6000)
    await shot(page, 'teach-1366')
    // presses until the engine holds a labelled span open: count each click made
    let presses = 0
    const newStart = page.locator('[data-testid="aan3-start"]')
    if (await newStart.count()) {
      // the plan's first place row is chosen when the plan arrives, so Start alone opens a labelled stretch
      await newStart.click(); presses++
    } else {
      await page.getByRole('button', { name: 'Start', exact: true }).click(); presses++
      await page.waitForTimeout(400)
      await page.locator('.js-tile').first().click(); presses++
    }
    await page.waitForTimeout(800)
    out.teachPressesToLabelled = { presses, tapped: m.calls.some((c) => /minidrill\/tap .*"zone":"[a-z_]+"/.test(c.line)), calls: m.calls.filter((c) => /minidrill/.test(c.line)).map((c) => c.line) }
    out.teachRecording6s = (await requestsDuring(page, m, 6000)).length
    await shot(page, 'teach-recording-1366')
    out.teachRoutesAll = routesOf(m)
    await openAankhen(page, PHONE, 'teach')
    out.teachPhoneDocX = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    await shot(page, 'teach-390')
    save()
  })
})

/* ================================================================ PART 2: the acceptance checks */
async function built(baseURL: string | undefined) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
}

/** Every tray's own scroller scrolled to its end: is the last thing in the tray then inside what the scroller shows, and is
 *  any of it under the phone's tab bar or wider than the window? */
const trayEnds = (page: Page) => page.evaluate(async () => {
  const out: { step: string; scrolled: boolean; lastVisible: boolean; underTabBar: boolean }[] = []
  const bar = document.querySelector<HTMLElement>('.s3-tabbar')
  const barTop = bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : innerHeight
  for (const tray of document.querySelectorAll<HTMLElement>('.s3-tray')) {
    if (!tray.getClientRects().length || getComputedStyle(tray).visibility === 'hidden') continue
    const scrolls = (e: HTMLElement) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1
    const ancestors: HTMLElement[] = []
    for (let a = tray.parentElement; a; a = a.parentElement) ancestors.push(a)
    // inner scrollers first, then the ones around the tray (on the phone the first tray scrolls inside the canvas)
    const scrollers = [...tray.querySelectorAll<HTMLElement>('*'), tray, ...ancestors].filter(scrolls)
    for (const s of scrollers) s.scrollTop = s.scrollHeight
    await new Promise((r) => setTimeout(r, 250))
    const leaves = [...tray.querySelectorAll<HTMLElement>('button, li, p, dd')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
    const last = leaves[leaves.length - 1]
    if (!last) continue
    const r = last.getBoundingClientRect()
    // what clips it: every ancestor that does not let it overflow, and the window
    let bottom = innerHeight
    for (let a = last.parentElement; a; a = a.parentElement) if (getComputedStyle(a).overflowY !== 'visible') bottom = Math.min(bottom, a.getBoundingClientRect().bottom)
    out.push({ step: tray.dataset.step ?? '?', scrolled: scrollers.length > 0, lastVisible: r.bottom <= bottom + 1 && r.top >= 0, underTabBar: r.bottom > barTop + 1 })
  }
  return out
})

test.describe('acceptance: the plan is the main thing of Presence', () => {
  test('1366 x 768: the plan fills the largest tray, every zone and the board named at 11 px or more, a legend, nothing overlaps, the mark says PREDICTING with its confidence', async ({ page, baseURL }) => {
    await built(baseURL)
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'presence')
    const p = await readPlan(page)
    expect(p.found).toBe(true)
    if (!p.found) return
    const trays = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.s3-tray')].map((t) => Math.round(t.getBoundingClientRect().width)))
    expect(trays[0], 'the plan tray is the widest').toBeGreaterThan(Math.max(trays[1], trays[2]))
    expect(p.inFirstTray).toBe(true)
    expect(p.w!).toBeGreaterThanOrEqual(600)
    expect(p.h!).toBeGreaterThanOrEqual(300)
    expect(p.share!).toBeGreaterThanOrEqual(24)
    expect(p.smallestLabelPx!).toBeGreaterThanOrEqual(11)
    expect(p.overlaps).toEqual([])
    expect(p.zonesNamed).toBe(p.zones)
    expect(p.labels).toEqual(expect.arrayContaining(['Desk', 'Reading chair', 'Bed', 'Window', 'Door', 'ESP32 board', 'Router']))
    expect(p.legend).toBe(true)
    expect(p.mark).toMatch(/^PREDICTING.*confidence \d+ %$/)
    await expect(page.getByTestId('aan3-plan-note')).toContainText('Drawn from an estimated layout, not a measured one.')
    // the strip under the plan names what the plan names
    await expect(page.locator('.aan3-room .js-pred-text')).toHaveText('Predicting: in the room, not sure where')
  })

  test('no board: no mark, and the plan says so in words; simulated frames are stamped', async ({ page, baseURL }) => {
    await built(baseURL)
    const m = newAankhenMock({ source: 'none' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'presence')
    await expect(page.getByTestId('aan3-plan-note')).toContainText('No board connected: no position is predicted.')
    await expect(page.locator('.aan3-mark')).toHaveCount(0)
    await expect(page.locator('.aan3-pin')).toHaveCount(0)
    await shot(page, 'acc-presence-none-1366')
    const s = newAankhenMock({ source: 'simulated' })
    await page.unrouteAll({ behavior: 'ignoreErrors' })
    await mockAankhen(page, s)
    await page.reload()
    await page.locator('.s2-page[data-view="presence"] .js').first().waitFor()
    await page.waitForTimeout(1500)
    await expect(page.getByTestId('aan3-plan-note')).toContainText('SIMULATED frames: the mark is generated, not measured.')
    await expect(page.locator('.aan3-mark')).toContainText('SIMULATED · PREDICTING')
  })

  test('390 x 844: the plan is the first thing, the full width of its tray, no sideways scroll', async ({ page, baseURL }) => {
    await built(baseURL)
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, PHONE, 'presence')
    const p = await readPlan(page)
    expect(p.found).toBe(true)
    if (!p.found) return
    expect(p.inFirstTray).toBe(true)
    // first: nothing of the tray's content but its view keys and the note above the plan
    const before = await page.evaluate(() => {
      const svg = document.querySelector('.aan3-plan-svg')!.getBoundingClientRect()
      const tray = document.querySelector('.s3-tray[data-step="1"]')!
      return [...tray.querySelectorAll<HTMLElement>('.s3-body *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().bottom <= svg.top && !e.closest('.aan3-room-bar')).length
    })
    expect(before, 'only the view keys and the note sit above the plan').toBe(0)
    expect(p.w!, 'the full width of the tray body').toBeGreaterThanOrEqual(p.trayW! - 40)
    expect(p.smallestLabelPx!).toBeGreaterThanOrEqual(11)
    expect(p.overlaps).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await shot(page, 'acc-presence-390')
  })

  test('the 3D twin keeps its keys: 3 swaps, the twin takes focus and the arrow keys, Reset camera is in the settings', async ({ page, baseURL }) => {
    await built(baseURL)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'presence')
    await page.locator('.aan3-room-bar [role="radio"]').first().focus()
    await page.keyboard.press('3')
    const host = page.getByTestId('twin-host')
    await expect(host).toHaveCount(1)
    await expect(page.locator('.aan3-plan-svg')).toHaveCount(0)
    await host.focus()
    await expect(host).toBeFocused()
    for (const k of ['ArrowLeft', 'ArrowUp', '+', '-', '0']) await page.keyboard.press(k)
    await expect(host).toBeFocused()
    await page.getByRole('button', { name: 'Twin settings' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('dialog[open]').getByRole('button', { name: 'Reset camera' })).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('radio', { name: 'Plan', exact: true }).click()
    await expect(page.locator('.aan3-plan-svg')).toHaveCount(1)
  })
})

test.describe('acceptance: Teach is one plan for making a recording', () => {
  test('1366 x 768: the plan rows, one press starts a labelled recording, elapsed and the signal in words, NOT arriving when the board goes quiet, Stop, what was kept', async ({ page, baseURL }) => {
    test.setTimeout(90_000)
    await built(baseURL)
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'teach')
    const rows = page.locator('button.aan3-row')
    await expect(rows).toHaveCount(8)
    await expect(rows.nth(1)).toContainText('Desk')
    await expect(rows.nth(1)).toContainText('50 s')
    await expect(rows.nth(1)).toContainText('not yet')
    // at rest: nothing starts, nothing polls
    const rest = await requestsDuring(page, m, 6000)
    expect(rest, 'requests in 6 s at rest').toEqual([])
    await page.locator('[data-testid="aan3-start"]').click()
    // the plan read on mount is a POST that starts nothing (the route says "nothing started"): only the recording routes count
    await expect.poll(() => m.calls.map((c) => c.line).filter((l) => /^POST \/api\/aankhen\/minidrill/.test(l))).toEqual(['POST /api/aankhen/minidrill/start {"fan":false}', 'POST /api/aankhen/minidrill/tap {"zone":"desk"}'])
    await expect(page.getByTestId('aan3-elapsed')).toContainText(/of 50 s/)
    await expect(page.getByTestId('aan3-signal')).toContainText('Arriving from the board')
    // while it records: only the 1 s read, and no press-less start or stop
    const running = await requestsDuring(page, m, 6000)
    expect(running.every((l) => l === 'GET /api/aankhen/minidrill'), running.join('\n')).toBe(true)
    expect(running.length).toBeLessThanOrEqual(7)
    m.silent = true
    await expect(page.getByTestId('aan3-signal')).toContainText('NOT arriving', { timeout: 10_000 })
    m.silent = false
    await shot(page, 'acc-teach-recording-1366')
    await page.getByRole('button', { name: 'Stop and save' }).click()
    await expect(page.getByTestId('aan3-step-check').locator('li').first()).toContainText('Desk')
    await expect(page.getByTestId('aan3-step-check').locator('li').first()).toContainText('kept')
    await expect(page.getByTestId('aan3-step-kept')).toContainText('Reading chair')
    await expect(page.getByTestId('aan3-step-kept')).toContainText('Phone narration 2026-11-20')
    expect(m.calls.filter((c) => /minidrill\/stop/.test(c.line))).toHaveLength(1)
  })

  test('a plan the engine refuses is a FAULT in words and Start stays off; with no board Start says why', async ({ page, baseURL }) => {
    await built(baseURL)
    const m = newAankhenMock({ source: 'none', planFails: true })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'teach')
    await expect(page.getByTestId('aan3-step-plan')).toContainText('The engine did not give a plan')
    await expect(page.getByTestId('aan3-step-record').locator('.js-primary')).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByTestId('aan3-step-record')).toContainText('NOT arriving')
  })

  test('the phone flow: six numbered steps, the waiting ones say WAITING and why, a pairing code on a press', async ({ page, baseURL }) => {
    await built(baseURL)
    const m = newAankhenMock({ source: 'live', phone: { enabled: true, devices: 0 } })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'teach')
    const flow = page.locator('.s3-tray[data-step="2"] .aan3-step')
    await expect(flow).toHaveCount(6)
    for (const i of [1, 2, 3]) await expect(flow.nth(i)).toContainText('WAITING')
    await expect(page.getByTestId('aan3-phone-start')).toContainText('python -m aankhen narrate record')
    await page.getByRole('button', { name: 'Show a pairing code' }).click()
    await expect(page.getByTestId('aan3-phone-pair').locator('img')).toBeVisible()
    await expect(page.getByTestId('aan3-phone-pair')).toContainText('FX12-34')
    await expect(page.getByTestId('aan3-phone-label').getByRole('combobox', { name: 'Narration session' })).toBeVisible()
    await shot(page, 'acc-teach-phone-1366')
  })

  test('keyboard: the rows are one radio group the arrows move, Start takes focus with a visible ring', async ({ page, baseURL }) => {
    await built(baseURL)
    const m = newAankhenMock({ source: 'live' })
    await mockAankhen(page, m)
    await openAankhen(page, DESK, 'teach')
    const checked = page.locator('button.aan3-row[aria-checked="true"]')
    await checked.focus()
    await page.keyboard.press('ArrowDown')
    await expect(page.locator('button.aan3-row[aria-checked="true"]')).toContainText('Bed')
    await expect(page.locator('button.aan3-row[aria-checked="true"]')).toBeFocused()
    await page.keyboard.press('Tab')
    const start = page.locator('[data-testid="aan3-step-record"] .js-primary')
    await expect(start).toBeFocused()
    const ring = await start.evaluate((e) => { const s = getComputedStyle(e); return parseFloat(s.outlineWidth) > 0 && s.outlineStyle !== 'none' || /\d+px/.test(s.boxShadow) })
    expect(ring, 'a visible focus ring').toBe(true)
    expect(m.calls.some((c) => /minidrill\/(start|tap)/.test(c.line)), 'moving and tabbing start nothing').toBe(false)
  })
})

test.describe('acceptance: trays scroll to their end, nothing sideways, nothing under the tab bar', () => {
  for (const size of [DESK, PHONE]) {
    for (const view of ['presence', 'teach'] as const) {
      test(`${view} at ${size.w} x ${size.h}`, async ({ page, baseURL }) => {
        await built(baseURL)
        const m = newAankhenMock({ source: 'live' })
        await mockAankhen(page, m)
        await openAankhen(page, size, view)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'sideways scroll').toBeLessThanOrEqual(0)
        const ends = await trayEnds(page)
        expect(ends.length).toBeGreaterThan(0)
        for (const e of ends) {
          expect(e.lastVisible, `tray ${e.step}: its last row is reachable`).toBe(true)
          expect(e.underTabBar, `tray ${e.step}: nothing under the tab bar`).toBe(false)
        }
        await shot(page, `acc-${view}-end-${size.w}`)
      })
    }
  }
})
