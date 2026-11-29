// Package W (30 Nov): the Day section after the owner's 28 Nov review, in a real Chromium on the built app (dist-e2e) under the v3 look,
// plus one bench state (the gallery's L03 "week-edit") for the editing path the engine cannot store yet. Sandbox only, never the live app.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9091 WW_PREVIEW_PORT=5491 WW_SANDBOX_DIR="$TEMP/jarvis-week-e2e" npx playwright test e2e/day-week.spec.ts --workers=1
//
// Every route that carries a row is answered with invented rows (dayWeekHarness.ts) and the clock is fixed to Thursday 26 Nov 2026, so
// the week has three earlier days. The checks, one per item of the acceptance list:
//   1 the week shows what was kept on the earlier days and the whole week's plan, seven days at once
//   2 editing: on the real app every change says it was not kept (the day log has no route) and a schedule row says where it changes;
//     on the bench port that takes rows, add, move, done and remove each change the week
//   3 the month says each day's content in words (done, planned, an exam, a deadline), in ink, never an anonymous mark
//   4 adding is one step from Today, Week and Month: a visible field, Enter; no dialog opens
//   5 every tray body scrolls its own content when it is longer: timetable, margins, follow-ups with the counters
//   6 Plan the day: one order (fixed, planned, add), the Done key always on screen, nothing cut, at 1366 x 768 and 390 x 844
//   7 no timer polling, and reduced motion leaves no animation running
// Pictures go to $TEMP/ui-week-shots (UI_WEEK_SHOTS overrides).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { mockDay, openDay } from './dayWeekHarness'
import { openGallery, pickEntry, showState } from './jury/lib'

const SHOTS = resolve(process.env.UI_WEEK_SHOTS ?? resolve(tmpdir(), 'ui-week-shots'))
mkdirSync(SHOTS, { recursive: true })
const SIZES = [{ name: '1366x768', w: 1366, h: 768 }, { name: '390x844', w: 390, h: 844 }] as const
const phone = (w: number) => w < 700
const shot = (page: Page, name: string) => page.screenshot({ path: resolve(SHOTS, `${name}.png`) })
const record: Record<string, unknown> = {}
const note = (k: string, v: unknown) => { record[k] = v; console.log(`[W] ${k}: ${JSON.stringify(v)}`) }

async function skipUnbuilt(baseURL: string | undefined) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
}

/** On the phone the second and third tray are bottom sheets behind two pills: open the one whose words match. */
async function showTray(page: Page, w: number, job: RegExp) {
  if (!phone(w)) return
  const pill = page.locator('[data-peek]').filter({ hasText: job }).first()
  await expect(async () => {
    if ((await pill.getAttribute('aria-expanded')) !== 'true') await pill.click({ timeout: 2000 })
    expect(await pill.getAttribute('aria-expanded')).toBe('true')
  }).toPass({ timeout: 15_000 })
}

/**
 * A tray: does it scroll its content, and is the last row reachable once it is scrolled to the end. On the desk the scroller is the tray's
 * body (.s3-body); on the phone a tray is a bottom sheet and the sheet itself scrolls (its body takes its natural height, day-v3.css).
 */
async function scrollProof(body: Locator, lastRow: string) {
  return body.evaluate(async (el, sel) => {
    const scrolls = (e: HTMLElement) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1
    const tray = el.closest('.s3-tray') as HTMLElement
    const b = scrolls(el as HTMLElement) ? (el as HTMLElement) : scrolls(tray) ? tray : (el as HTMLElement)
    const before = { sh: b.scrollHeight, ch: b.clientHeight }
    b.scrollTop = b.scrollHeight
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const rows = [...b.querySelectorAll<HTMLElement>(sel)].filter((e) => e.getClientRects().length)
    const last = rows[rows.length - 1]
    const br = b.getBoundingClientRect()
    const lr = last?.getBoundingClientRect()
    return { ...before, scroller: b.className.split(' ')[0], top: b.scrollTop, rows: rows.length, lastBottom: lr ? Math.round(lr.bottom) : null, bodyBottom: Math.round(br.bottom), lastTop: lr ? Math.round(lr.top) : null, bodyTop: Math.round(br.top) }
  }, lastRow)
}

test.describe('Day section, package W', () => {
  test.describe.configure({ mode: 'default' })

  // ================================================================ 1 the week keeps and shows the earlier days and the whole plan
  for (const size of SIZES) {
    test(`${size.name}: the week shows the earlier days from what was kept, and every day's plan`, async ({ page, baseURL }) => {
      await skipUnbuilt(baseURL)
      await mockDay(page)
      await openDay(page, size, '#day/week')
      const wk = page.locator('.wk[data-v3]')
      await expect(wk).toHaveAttribute('data-form', phone(size.w) ? 'phone' : 'desk')
      const days = page.locator('.wk-day')
      await expect(days).toHaveCount(7)
      // seven days at once: seven columns side by side on the desk, seven sections one under another on the phone (never one day behind chips)
      const xs = await days.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)))
      expect(new Set(xs).size).toBe(phone(size.w) ? 1 : 7)
      await expect(page.locator('.wk-strip')).toHaveCount(0)
      const day = (d: string) => page.locator(`.wk-day[data-date="${d}"]`)
      await expect(day('2026-11-23').locator('.wk-block[data-status="done"]')).toHaveCount(2)
      await expect(day('2026-11-23')).toContainText('Fixture series practice')
      await expect(day('2026-11-23')).toContainText('Fixture topic 1')
      await expect(day('2026-11-24').locator('.wk-block[data-status="done"]')).toHaveCount(2)
      await expect(day('2026-11-25').locator('.wk-block[data-status="done"]')).toHaveCount(1)
      await expect(page.locator('.wk-week')).not.toContainText('a game') // XP from a game is not something he did
      // the plan of every day, past and coming: the weekly schedule on each, said "was planned" on a day already gone
      const counts = await days.evaluateAll((els) => els.map((e) => ({
        date: (e as HTMLElement).dataset.date,
        done: e.querySelectorAll('.wk-block[data-status="done"]').length,
        planned: e.querySelectorAll('.wk-block[data-status="planned"]').length,
        head: e.querySelector('.wk-sum')?.textContent,
      })))
      note(`week ${size.name} rows per day`, counts)
      for (const c of counts) expect(c.planned, `${c.date} has no plan`).toBeGreaterThanOrEqual(2)
      expect(counts.slice(0, 3).reduce((s, c) => s + c.done, 0)).toBe(5)
      await expect(day('2026-11-23').locator('.wk-block[data-source="schedule"]').first()).toContainText('was planned')
      await expect(day('2026-11-27').locator('.wk-block[data-source="schedule"]').first()).toContainText('planned')
      await expect(day('2026-11-23').locator('.wk-sum')).toHaveText('2 done · 3 planned')
      // the day reads as words for a screen reader too
      expect(await day('2026-11-23').getAttribute('aria-label')).toContain('2 done · 3 planned')
      await shot(page, `week-${size.name}`)
    })
  }

  // ================================================================ 2a editing on the real app: honest, no fake save
  for (const size of SIZES) {
    test(`${size.name}: on the real app a change says it was not kept, and a schedule row says where it changes`, async ({ page, baseURL }) => {
      await skipUnbuilt(baseURL)
      const m = await mockDay(page)
      const writes: string[] = []
      // the game store keeps its own key-value rows (/api/kv/...) on open; a write of the plan or the day goes to /api/mission/...
      page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\/mission\//.test(r.url())) writes.push(`${r.method()} ${r.url()}`) })
      await openDay(page, size, '#day/week')
      await expect(page.locator('[data-noroute]')).toContainText('no route in the engine')
      const add = page.locator('.wk-adder')
      await add.locator('select').selectOption('2026-11-24')
      await add.locator('.dadd-input').fill('Fixture revision')
      await add.locator('.dadd-input').press('Enter')
      await expect(add.locator('.dadd-say')).toContainText('Not saved')
      await expect(add.locator('.dadd-input')).toHaveValue('Fixture revision') // the typed line is never lost
      await expect(page.locator('.wk-week')).not.toContainText('Fixture revision')
      const sched = page.locator('.wk-day[data-date="2026-11-27"] .wk-block[data-source="schedule"]').first()
      await sched.click()
      await expect(page.locator('[data-where]')).toContainText('weekly schedule')
      await expect(page.locator('[data-act="done-block"], [data-act="remove-block"]')).toHaveCount(0)
      const kept = page.locator('.wk-day[data-date="2026-11-23"] .wk-block[data-source="kept"]').first()
      await kept.click()
      await expect(page.locator('[data-where]')).toContainText('what you logged')
      // m on a schedule row says it cannot move
      await sched.focus()
      await page.keyboard.press('m')
      await expect(page.locator('.wk-line')).toContainText('Only a planned block can move')
      expect(writes, 'a write went to the server').toEqual([])
      expect(m.posts).toEqual([])
      await shot(page, `week-not-kept-${size.name}`)
    })
  }

  // ================================================================ 2b editing on the bench port that takes rows (SIMULATED)
  test('the bench: add a row to any day, move it, mark it done, remove it (a port that takes rows, stamped SIMULATED)', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await openGallery(page, 'light')
    const { states } = await pickEntry(page, 'L03')
    await showState(page, states.length - 1, states.length)
    const wk = page.locator('.dy.wk').first()
    await wk.waitFor()
    await expect(wk.locator('.dy-sub')).toContainText('SIMULATED')
    // the kept rows and the schedule of the fixture week (Mon 16 and Tue 17 are gone; Wed 18 is the fixture today)
    await expect(wk.locator('.wk-day[data-date="2026-11-16"] .wk-block[data-source="kept"]')).toHaveCount(2)
    const add = wk.locator('.wk-adder')
    await add.locator('select').selectOption('2026-11-20')
    await add.locator('.dadd-input').fill('16:00 Fixture added row')
    await add.locator('.dadd-input').press('Enter')
    await expect(add.locator('.dadd-say')).toContainText('fixture only')
    const row = () => wk.locator('.wk-block', { hasText: 'Fixture added row' })
    await expect(wk.locator('.wk-day[data-date="2026-11-20"]')).toContainText('Fixture added row')
    await expect(row()).toHaveAttribute('data-status', 'planned')
    await shot(page, 'week-edit-added-1366x768')
    // move: pick it, Move, one day later, place
    await row().click()
    await wk.locator('[data-act="move-block"]').click()
    await page.keyboard.press('ArrowRight')
    await shot(page, 'week-editing-1366x768')
    await page.keyboard.press('Enter')
    await expect(wk.locator('.wk-day[data-date="2026-11-21"]')).toContainText('Fixture added row')
    await expect(wk.locator('.wk-day[data-date="2026-11-20"]')).not.toContainText('Fixture added row')
    // done
    await row().click()
    await wk.locator('[data-act="done-block"]').click()
    await expect(row()).toHaveAttribute('data-status', 'done')
    // remove
    await row().click()
    await wk.locator('[data-act="remove-block"]').click()
    await expect(row()).toHaveCount(0)
    await expect(wk.locator('.wk-line')).toContainText('Removed in the fixture only')
  })

  // ================================================================ 3 the month says each day's content in words
  for (const size of SIZES) {
    test(`${size.name}: the month says what each day holds in words, in ink, with no anonymous mark`, async ({ page, baseURL }) => {
      await skipUnbuilt(baseURL)
      await mockDay(page)
      await openDay(page, size, '#day/month')
      const cell = (d: string) => page.locator(`.alm-cell[data-date="${d}"]`)
      await expect(cell('2026-11-23').locator('.alm-say-line').first()).toBeVisible()
      await expect(page.locator('.alm-cell .alm-mark')).toHaveCount(0)
      const words = async (d: string) => (await cell(d).locator('.alm-say-line').allTextContents()).join(' | ')
      const read = { mon23: await words('2026-11-23'), tue24: await words('2026-11-24'), thu26: await words('2026-11-26'), mon30: await words('2026-11-30') }
      note(`month ${size.name} cell words`, read)
      if (phone(size.w)) {
        expect(read.mon23).toBe('2 done')
        expect(read.mon30).toBe('Exam')
      } else {
        expect(read.mon23).toBe('2 done · 45 m')
        expect(read.mon30).toBe('Exam: Fixture paper two')
      }
      // a screen reader hears the whole day
      expect(await cell('2026-11-30').getAttribute('aria-label')).toContain('exam: Fixture paper two')
      expect(await cell('2026-11-23').getAttribute('aria-label')).toMatch(/2 study blocks/)
      // monochrome: every word is drawn in an ink of the page, never the accent
      const inks = await page.evaluate(() => {
        const probe = document.createElement('span')
        document.querySelector('.alm')!.appendChild(probe)
        const of = (v: string) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color }
        const allowed = new Set([of('--ink-1'), of('--ink-2'), of('--ink'), of('--ink2')])
        const accent = of('--accent')
        probe.remove()
        const used = [...document.querySelectorAll('.alm-say-line')].map((e) => getComputedStyle(e).color)
        return { offInk: used.filter((c) => !allowed.has(c)), accent: used.filter((c) => c === accent).length, n: used.length }
      })
      note(`month ${size.name} ink`, inks)
      expect(inks.offInk).toEqual([])
      expect(inks.accent).toBe(0)
      await shot(page, `month-${size.name}`)
    })
  }

  // ================================================================ 4 one add step from Today, Week and Month
  for (const size of SIZES) {
    test(`${size.name}: adding is one visible field and Enter on Today, Week and Month`, async ({ page, baseURL }) => {
      await skipUnbuilt(baseURL)
      await mockDay(page)
      const steps: Record<string, { presses: number; dialogs: number; visibleAtOpen: boolean; said: string }> = {}
      for (const view of phone(size.w) ? ['today', 'week'] : ['today', 'week', 'month']) {
        await openDay(page, size, `#day/${view}`)
        const field = page.locator('.dadd-input').first()
        const visibleAtOpen = await field.isVisible()
        let presses = 0
        await field.click(); presses++
        await page.keyboard.type('Fixture one step')
        await page.keyboard.press('Enter'); presses++
        const said = await page.locator('.dadd-say').first().textContent()
        const dialogs = await page.locator('[role="dialog"][aria-modal="true"]:visible, .ww-sheet[data-state="open"]').count()
        steps[view] = { presses, dialogs, visibleAtOpen, said: said ?? '' }
        if (view === 'today') await shot(page, `add-step-${size.name}`)
      }
      note(`add steps ${size.name}`, steps)
      for (const [v, s] of Object.entries(steps)) {
        expect(s.visibleAtOpen, `${v}: the field is not visible when the view opens`).toBe(true)
        expect(s.presses, v).toBe(2) // the field, then Enter
        expect(s.dialogs, `${v}: a dialog opened`).toBe(0)
        expect(s.said, v).toContain('Not saved')
      }
    })
  }

  // ================================================================ 5 every tray body scrolls its own content
  for (const size of SIZES) {
    test(`${size.name}: the timetable, the margins and the follow-ups with the counters scroll to their last row`, async ({ page, baseURL }) => {
      await skipUnbuilt(baseURL)
      await mockDay(page, { long: true })
      const out: Record<string, unknown> = {}
      const body = (step: string) => page.locator(phone(size.w) ? '.s3-tray[data-sheet="open"] .s3-body' : `.s3-tray[data-step="${step}"] .s3-body`)
      await openDay(page, size, '#day/week')
      await showTray(page, size.w, /timetable/i)
      out.timetable = await scrollProof(body('2'), '.wk-rack > li')
      if (phone(size.w)) { await page.keyboard.press('Escape'); await page.waitForTimeout(300) }
      await showTray(page, size.w, /margins/i)
      out.margins = await scrollProof(body('3'), '.wk-margins > li')
      await shot(page, `tray-margins-end-${size.name}`)
      await openDay(page, size, '#day/today')
      await showTray(page, size.w, /follow|ahead/i)
      const more = page.locator('[data-callout="counters"] [data-more]')
      if (await more.count()) await more.first().click()
      out.followups = await scrollProof(body('2'), '[data-callout="counters"] .td-ctile')
      await shot(page, `tray-followups-end-${size.name}`)
      note(`tray scroll ${size.name}`, out)
      for (const [k, v] of Object.entries(out) as [string, { sh: number; ch: number; rows: number; lastBottom: number; bodyBottom: number; lastTop: number; bodyTop: number }][]) {
        expect(v.sh, `${k}: content is not longer than the tray`).toBeGreaterThan(v.ch)
        expect(v.rows, `${k}: no rows`).toBeGreaterThan(3)
        expect(v.lastBottom, `${k}: the last row is below the end of the body`).toBeLessThanOrEqual(v.bodyBottom + 1)
        expect(v.lastTop, `${k}: the last row is above the body`).toBeGreaterThanOrEqual(v.bodyTop - 1)
      }
    })
  }

  // ================================================================ 6 Plan the day
  for (const size of SIZES) {
    test(`${size.name}: Plan the day is one order, Done is always on screen, nothing is cut`, async ({ page, baseURL }) => {
      await skipUnbuilt(baseURL)
      await mockDay(page)
      await openDay(page, size, '#day/today')
      await showTray(page, size.w, /follow|ahead/i)
      const key = page.getByRole('button', { name: 'Plan the day' }).first()
      await key.scrollIntoViewIfNeeded()
      await key.click()
      const sheet = page.locator('.pday-sheet[data-state="open"]')
      await expect(sheet).toBeVisible()
      await page.waitForTimeout(400)
      await expect(sheet.locator('.pday-title')).toHaveText(['1Step 1: Fixed today', '2Step 2: Planned', '3Step 3: Add'])
      const done = sheet.locator('[data-act="plan-done"]')
      const sheetBody = sheet.locator('.ww-sheet-body')
      const onScreen = async () => done.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height >= 43.5 })
      const top = await onScreen()
      await shot(page, `planday-after-${size.name}`)
      await sheetBody.evaluate((b) => { b.scrollTop = b.scrollHeight })
      await page.waitForTimeout(200)
      const bottom = await onScreen()
      await shot(page, `planday-after-end-${size.name}`)
      const cut = await sheet.evaluate((s) => {
        const sr = s.getBoundingClientRect()
        const b = s.querySelector('.ww-sheet-body') as HTMLElement
        const out = [...s.querySelectorAll<HTMLElement>('.pday *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > sr.right + 1 || r.left < sr.left - 1) }).map((e) => e.className)
        const secs = [...s.querySelectorAll('.pday-sec')].map((e) => e.getBoundingClientRect())
        const overlap = secs.some((r, i) => i > 0 && r.top < secs[i - 1].bottom - 1)
        return { out, hScroll: b.scrollWidth - b.clientWidth, overlap, width: Math.round(sr.width) }
      })
      note(`plan the day ${size.name}`, { doneOnScreenAtTop: top, doneOnScreenAtEnd: bottom, ...cut })
      expect(top).toBe(true)
      expect(bottom).toBe(true)
      expect(cut.out, 'a part passes the sheet edge').toEqual([])
      expect(cut.hScroll).toBeLessThanOrEqual(1)
      expect(cut.overlap, 'two sections overlap').toBe(false)
      await done.click()
      await expect(sheet).toHaveCount(0)
    })
  }

  // ================================================================ 7 no polling; reduced motion is still
  test('the week asks once on open and not again while idle; reduced motion leaves nothing animating', async ({ page, baseURL }) => {
    await skipUnbuilt(baseURL)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockDay(page)
    const reads: string[] = []
    page.on('request', (r) => { if (/\/api\/mission\/(state|today|attendance)$/.test(r.url())) reads.push(`${Date.now()} ${r.url().replace(/^.*\/api/, '')}`) })
    await openDay(page, { w: 1366, h: 768 }, '#day/week')
    await page.waitForTimeout(1500)
    const atOpen = reads.length
    await page.waitForTimeout(6000)
    const idle = reads.length - atOpen
    const anims = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.timeline instanceof DocumentTimeline).map((a) => (a as CSSAnimation).animationName ?? 'transition'))
    note('reads', { atOpen, idleIn6s: idle, running: anims })
    expect(idle, 'a read repeated while nothing happened').toBe(0)
    expect(anims).toEqual([])
  })

  test.afterAll(() => { console.log(`[W] record ${JSON.stringify(record)}`) })
})
