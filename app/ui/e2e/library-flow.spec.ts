// Package Y (plan row V9, 30 Nov): the Library after the owner's 28 Nov review, point 10: "The Classroom part cannot be scrolled. A new
// user would not understand the Library: better workflow. Classroom accounts as a dropdown." In a real Chromium on the built app
// (dist-e2e) under the v3 look, at 1366 x 768 and 390 x 844. Sandbox only; every Classroom route is answered by page.route with
// invented rows (libraryHarness.ts: "Fixture course 1", accounts "main" and "college"), so nothing of the owner's is read or pictured.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9101 WW_PREVIEW_PORT=5501 WW_SANDBOX_DIR="$TEMP/jarvis-lib-e2e" npx playwright test e2e/library-flow.spec.ts --workers=1
//
// One check per item of the acceptance list:
//   2 every Classroom tray (courses, files, the reader, due, the assignment with its announcements) scrolls its own body and its last row
//     is reachable, nothing under the phone's tab bar; scrollHeight / clientHeight are printed per tray
//   3 the place opens on the four steps in order (connect, sync, read, send); with nothing connected step 1 says what Connect does and
//     each later step says what it waits on; state is said in words from what the engine returned
//   4 the accounts are one labelled dropdown, keyboard operable, with Connect or Disconnect for the picked one and Add account inside it
//   5 nothing lost: stale and also_in, a stopped sync, the due panes and a reminder, the export door to the paper desk, the Intake plate
//   6 no request repeats while nothing runs
//   7 reduced motion is still; no sideways page scroll at 390
// Pictures go to $TEMP/ui-lib-shots (UI_LIB_SHOTS overrides): library-*, workflow-empty-*, accounts-*, tray-*-end-*.
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { COURSE_N, FILE_N, mockLibrary, newLibMock, openLibrary, type LibMock } from './libraryHarness'

const SHOTS = resolve(process.env.UI_LIB_SHOTS ?? resolve(tmpdir(), 'ui-lib-shots'))
mkdirSync(SHOTS, { recursive: true })
const PASS = process.env.UI_LIB_PASS ?? '' // a design pass prefix for the pictures ("p1-", "p2-"); empty for the final set
const SIZES = [{ name: '1366x768', w: 1366, h: 768 }, { name: '390x844', w: 390, h: 844 }] as const
const phone = (w: number) => w < 700
const shot = (page: Page, name: string) => page.screenshot({ path: resolve(SHOTS, `${PASS}${name}.png`) })
const record: Record<string, unknown> = {}
const note = (k: string, v: unknown) => { record[k] = v; console.log(`[Y] ${k}: ${JSON.stringify(v)}`) }

async function skipUnbuilt(baseURL: string | undefined) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
}

const face = (page: Page, name: 'Classroom' | 'Intake' | 'Library') => page.getByRole('radiogroup', { name: 'Library face' }).getByRole('radio', { name })
const shelf = (page: Page) => page.locator('[data-component="classroom-shelf"]')

/** On the phone the second and third tray are bottom sheets behind two pills: open one (2 or 3). On the desk this does nothing. */
async function openSheet(page: Page, w: number, n: 2 | 3) {
  if (!phone(w)) return
  await closeSheet(page, w)
  const pill = page.locator(`[data-component="classroom-shelf"] [data-peek="${n}"]`).first()
  await expect(async () => {
    if ((await pill.getAttribute('aria-expanded')) !== 'true') await pill.click({ timeout: 2000 })
    expect(await pill.getAttribute('aria-expanded')).toBe('true')
  }).toPass({ timeout: 15_000 })
  await page.waitForTimeout(450) // the sheet rises (reduced motion aside); measured mid-rise its box is still moving
}
async function closeSheet(page: Page, w: number) {
  if (!phone(w)) return
  const done = page.locator('.s3-tray[data-sheet="open"] .s3-done')
  if (await done.count()) { await done.first().click(); await page.waitForTimeout(300) }
}

/**
 * A tray scrolls its own content and its last row can be reached: find the box that scrolls (the tray's body on the desk and in a
 * phone sheet; on the phone the first tray grows and the page column scrolls instead), scroll it to the end, and read the last row's
 * box against the scroller's box and the phone's tab bar.
 */
async function trayEnd(page: Page, step: 1 | 2 | 3, rows: string) {
  return page.evaluate(async ({ step, rows }) => {
    const shown = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'
    const tray = [...document.querySelectorAll<HTMLElement>('[data-component="classroom-shelf"] .s3-tray')].find((t) => t.dataset.step === String(step) && shown(t))
    if (!tray) return { error: `no tray ${step}` }
    const body = tray.querySelector<HTMLElement>('.s3-body')!
    const scrolls = (e: HTMLElement) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1
    let sc: HTMLElement | null = scrolls(body) ? body : scrolls(tray) ? tray : null
    for (let a = tray.parentElement; !sc && a; a = a.parentElement) if (scrolls(a)) sc = a
    if (!sc) return { error: 'nothing scrolls', bodySH: body.scrollHeight, bodyCH: body.clientHeight }
    const out = { scroller: sc === body ? 's3-body' : sc === tray ? 's3-tray' : (sc.className.split(' ')[0] || sc.tagName), sh: sc.scrollHeight, ch: sc.clientHeight, oy: getComputedStyle(sc).overflowY }
    sc.scrollTop = sc.scrollHeight
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const list = [...tray.querySelectorAll<HTMLElement>(rows)].filter(shown)
    const last = list[list.length - 1]
    if (!last) return { ...out, error: `no rows ${rows}` }
    const r = last.getBoundingClientRect()
    const s = sc.getBoundingClientRect()
    const bar = document.querySelector<HTMLElement>('.s3-tabbar')
    const barTop = bar && shown(bar) ? bar.getBoundingClientRect().top : innerHeight
    const floor = Math.min(s.bottom, barTop, innerHeight)
    return { ...out, rows: list.length, lastBottom: Math.round(r.bottom), floor: Math.round(floor), reachable: r.bottom <= floor + 1 && r.top >= s.top - 1 && r.height > 0 }
  }, { step, rows })
}

/** No sideways scroll of the page, and the document itself does not scroll (the shell's column does). */
const sideways = (page: Page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, document.body.scrollWidth - document.body.clientWidth))

test.describe('package Y: the Library', () => {
  test.beforeEach(async ({ baseURL }) => { await skipUnbuilt(baseURL) })

  for (const size of SIZES) {
    // ================================================================ 3 the workflow, in order, for a new user
    test(`${size.name}: a new user sees the four steps first, in order; each later step says what it waits on`, async ({ page }) => {
      test.setTimeout(90_000)
      const m = newLibMock({ link: 'waiting', accounts: [{ name: 'main', state: 'waiting', reason: 'Not signed in yet.' }], pulled: false })
      await mockLibrary(page, m)
      await openLibrary(page, size)
      await expect(face(page, 'Classroom')).toHaveAttribute('aria-checked', 'true')
      const steps = page.locator('[data-component="classroom-flow"] > [data-flow-step]')
      await expect(steps).toHaveCount(4)
      const names = await steps.locator('.lbw-name').allTextContents()
      note(`${size.name} step names`, names)
      expect(names).toEqual(['Step 1: ConnectNext', 'Step 2: SyncWaiting', 'Step 3: ReadWaiting', 'Step 4: Send to the paper deskWaiting'])
      // the four steps are in reading order on screen too, top to bottom
      const ys = await steps.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)))
      expect([...ys].sort((a, b) => a - b)).toEqual(ys)
      const says = await steps.locator('.lbw-say').allInnerTexts()
      note(`${size.name} empty says`, says)
      expect(says[0]).toContain('Pick an account, then Connect')
      expect(says[1]).toBe('Waits on step 1: connect an account first.')
      expect(says[2]).toBe('Waits on step 2: sync first.')
      expect(says[3]).toBe('Waits on step 2: sync first.')
      await expect(steps.nth(0)).toHaveAttribute('data-turn', 'now')
      // the steps are the first thing in the first tray, above the course list, and in view without a scroll
      const top = await page.locator('[data-component="classroom-flow"]').boundingBox()
      expect(top!.y).toBeLessThan(size.h * 0.4)
      const allIn = await steps.nth(3).boundingBox()
      const trayBody = await page.locator('[data-component="classroom-shelf"] .s3-tray[data-step="1"] .s3-body').boundingBox()
      note(`${size.name} step 4 bottom against the tray body bottom`, { step4: Math.round(allIn!.y + allIn!.height), body: Math.round(trayBody!.y + trayBody!.height) })
      if (!phone(size.w)) expect(allIn!.y + allIn!.height, 'all four steps visible at 1366 x 768 with no scroll').toBeLessThanOrEqual(trayBody!.y + trayBody!.height)
      expect(await sideways(page)).toBeLessThanOrEqual(0)
      await shot(page, `workflow-empty-${size.w}`)

      // the instance with the link switched off: step 1 says so in the engine's words; no key anywhere
      const off = newLibMock({ link: 'planned' })
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await mockLibrary(page, off)
      await face(page, 'Intake').click()
      await face(page, 'Classroom').click()
      await expect(page.locator('[data-flow-step="1"]')).toContainText('PLANNED')
      await expect(page.locator('[data-flow-step="1"]')).toContainText('switched off in this instance')
      await expect(page.locator('[data-component="classroom-flow"] button')).toHaveCount(0)
      await shot(page, `workflow-off-${size.w}`)
    })

    test(`${size.name}: connected and synced, the steps say who, when and how many, from the engine`, async ({ page }) => {
      test.setTimeout(90_000)
      await mockLibrary(page, newLibMock())
      await openLibrary(page, size)
      const steps = page.locator('[data-component="classroom-flow"] > [data-flow-step]')
      await expect(steps.nth(1)).toHaveAttribute('data-turn', 'done')
      const says = await steps.locator('.lbw-say').allInnerTexts()
      note(`${size.name} live says`, says)
      expect(says[0]).toBe('Connected as main.')
      expect(says[1]).toBe('Last sync: 30 Nov 2026, 08:15.')
      expect(says[2]).toContain(`18 notes ready from ${FILE_N} files.`)
      expect(says[3]).toBe('Waits on step 3: choose a file. Marked as papers so far: 6.')
      await expect(page.locator('[data-flow-step="2"] [data-component="classroom-counts"]')).toHaveText(`${COURSE_N} courses, ${FILE_N} files, 18 notes, 6 papers, 1 fault`)
      await shot(page, `library-${size.w}`)
    })

    // ================================================================ 4 accounts are one dropdown
    test(`${size.name}: the accounts are one labelled dropdown, by keyboard, with the one key of the picked account and Add account inside`, async ({ page }) => {
      test.setTimeout(90_000)
      const m = newLibMock()
      await mockLibrary(page, m)
      await openLibrary(page, size)
      const pick = page.getByRole('combobox', { name: 'Account' })
      await expect(pick).toHaveCount(1)
      const opts = await pick.locator('option').allInnerTexts()
      note(`${size.name} account options`, opts)
      expect(opts).toEqual(['main: connected', 'college: not connected', 'Add account…'])
      // the per-account row of keys is gone: one key, for the picked account
      const keys = page.locator('[data-component="classroom-accounts"] button')
      await expect(keys).toHaveCount(1)
      await expect(keys.first()).toHaveAccessibleName('Disconnect main')
      // keyboard: focus the select and move to the next account with the arrow key
      await pick.focus()
      await page.keyboard.press('ArrowDown')
      await expect(pick).toHaveValue('college')
      await expect(keys.first()).toHaveAccessibleName('Connect college')
      await expect(page.locator('[data-component="classroom-accounts"] [data-account="college"]')).toContainText('Not signed in yet.')
      // no option is cut: each option's words, at the select's own font, fit inside its box beside the native arrow (about 20 px)
      const fit = await pick.evaluate((el) => {
        const s = el as HTMLSelectElement
        const cs = getComputedStyle(s)
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        const room = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 20
        return [...s.options].map((o) => ({ t: o.text, w: Math.ceil(ctx.measureText(o.text).width), room: Math.floor(room) }))
      })
      note(`${size.name} account option widths`, fit)
      for (const f of fit) expect(f.w, `"${f.t}" fits the dropdown`).toBeLessThanOrEqual(f.room)
      await shot(page, `accounts-${size.w}`)
      await page.keyboard.press('Tab')
      await expect(keys.first()).toBeFocused()
      await page.keyboard.press('Enter')
      await expect.poll(() => m.calls.some((c) => c.startsWith('POST /connect') && c.includes('"account":"college"'))).toBe(true)
      await expect(page.locator('[data-flow-step="1"]')).toContainText('Approve in the browser window that opened.')
      // Add account is the last option: a name field, a rule in words for a bad name, Enter connects a good one
      await pick.selectOption({ label: 'Add account…' })
      const field = page.getByLabel('Short name for the account')
      await field.fill('Bad Name!')
      await expect(page.locator('[data-component="classroom-add-account"]')).toContainText('Use 1 to 20 lower-case letters, digits or - only.')
      await shot(page, `accounts-add-${size.w}`)
      await field.fill('lab-2')
      await field.press('Enter')
      await expect.poll(() => m.calls.some((c) => c.startsWith('POST /connect') && c.includes('"account":"lab-2"'))).toBe(true)
      expect(await sideways(page)).toBeLessThanOrEqual(0)
    })

    // ================================================================ 2 every tray scrolls; the last row is reachable
    test(`${size.name}: every Classroom tray scrolls its own body and its last row is reachable`, async ({ page }) => {
      test.setTimeout(150_000)
      await mockLibrary(page, newLibMock())
      await openLibrary(page, size)
      const out: Record<string, unknown> = {}
      // courses (the first tray)
      await expect(page.locator('[data-course]')).toHaveCount(COURSE_N)
      out.courses = await trayEnd(page, 1, '.cr-course')
      await shot(page, `tray-courses-end-${size.w}`)
      // files: the first course has 24 files
      await page.locator('[data-course="c1"] .cr-pick').click()
      await openSheet(page, size.w, 2)
      await expect(page.locator('[data-component="classroom-files"] li')).toHaveCount(24)
      out.files = await trayEnd(page, 2, '.cr-file')
      await shot(page, `tray-files-end-${size.w}`)
      // the reader, with a 40-paragraph note open
      await page.locator('[data-file="f1"] .cr-pick').click()
      await openSheet(page, size.w, 3)
      await page.getByRole('button', { name: 'Read note' }).click()
      await expect(page.locator('[data-component="note-view"]')).toContainText('Fixture paragraph 40')
      out.reader = await trayEnd(page, 3, '.cr-md > *')
      await shot(page, `tray-reader-end-${size.w}`)
      await closeSheet(page, size.w)
      // due: 14 open assignments
      await page.getByRole('radiogroup', { name: 'Classroom view' }).getByRole('radio', { name: 'Due' }).click()
      await openSheet(page, size.w, 2)
      await expect(page.locator('[data-component="classroom-due-list"] li')).toHaveCount(14)
      out.due = await trayEnd(page, 2, '.cr-due-row')
      await shot(page, `tray-due-end-${size.w}`)
      // the chosen assignment, its announcements and the calendar, both lists opened in full with their "and N more" keys
      await page.locator('[data-assignment="a5"] .cr-pick').click()
      await openSheet(page, size.w, 3)
      await page.locator('[data-component="classroom-announcements"] button').click()
      await page.locator('[data-component="classroom-calendar"] button').click()
      await expect(page.locator('[data-component="classroom-announcements"] li')).toHaveCount(10)
      out.announcements = await trayEnd(page, 3, '[data-component="classroom-announcements"] li, [data-component="classroom-calendar"] li')
      await shot(page, `tray-assignment-end-${size.w}`)
      note(`${size.name} trays`, out)
      for (const [k, v] of Object.entries(out)) {
        const t = v as { reachable?: boolean; error?: string; sh?: number; ch?: number }
        expect(t.error, `${k}: ${t.error}`).toBeUndefined()
        expect(t.reachable, `${k}: last row reachable (${JSON.stringify(t)})`).toBe(true)
        expect(t.sh!, `${k}: content taller than its box, so this proves a scroll`).toBeGreaterThan(t.ch!)
      }
      expect(await sideways(page)).toBeLessThanOrEqual(0)
    })

    // ================================================================ 5 nothing lost
    test(`${size.name}: nothing lost: stale and also_in, a stopped sync, a reminder, the export door, the Intake plate`, async ({ page }) => {
      test.setTimeout(120_000)
      const m: LibMock = newLibMock({ job: { status: 'stopped', started: '2026-11-30 09:00', finished: '2026-11-30 09:01', text: 'Stopped after 3 of 14 courses: Google asked the app to slow down. Press Sync now to read the rest.', counts: null, fault_lines: Array.from({ length: 7 }, (_, i) => `Fixture file ${i + 1}: the download stopped.`) } })
      await mockLibrary(page, m)
      await openLibrary(page, size)
      // a stopped sync: its word and sentence in step 2, all seven faults one press away
      await expect(page.locator('[data-flow-step="2"] [data-component="classroom-job"][data-status="stopped"]')).toContainText('Stopped. Stopped after 3 of 14 courses')
      await page.locator('[data-flow-step="2"] [data-component="classroom-faults"] button').click()
      await expect(page.locator('[data-flow-step="2"] [data-component="classroom-faults"] li')).toHaveCount(8)
      // stale and also_in on a file, in the list and in the reader
      await page.locator('[data-course="c1"] .cr-pick').click()
      await openSheet(page, size.w, 2)
      await expect(page.locator('[data-file="f3"]')).toContainText('An older copy: the newer version could not be fetched')
      await expect(page.locator('[data-file="f3"]')).toContainText('Also in: Fixture course 2')
      // the export door: a file marked as a paper goes to the paper desk, and the engine's sentence shows
      await page.locator('[data-file="f2"] .cr-pick').click()
      await openSheet(page, size.w, 3)
      await page.getByRole('button', { name: 'Send to paper desk' }).click()
      await expect(page.locator('[data-component="classroom-notice"]')).toContainText('Sent to the paper desk: its questions wait for your review.')
      await expect(page.locator('[data-flow-step="4"]')).toHaveAttribute('data-turn', 'now')
      await closeSheet(page, size.w)
      // the due panes and a reminder
      await page.getByRole('radiogroup', { name: 'Classroom view' }).getByRole('radio', { name: 'Due' }).click()
      await openSheet(page, size.w, 2)
      await page.locator('[data-assignment="a6"] .cr-pick').click()
      await openSheet(page, size.w, 3)
      await page.getByRole('button', { name: 'Remind me' }).click()
      await expect(page.locator('[data-component="classroom-reminder"]')).toContainText('Reminder due')
      await page.getByRole('button', { name: 'Remove reminder' }).click()
      await expect.poll(() => m.calls.some((c) => c.startsWith('DELETE /api/reminders/'))).toBe(true)
      await closeSheet(page, size.w)
      // the Intake face keeps the Classroom plate with the same dropdown, and Open the shelf comes back here
      await face(page, 'Intake').click()
      if (phone(size.w)) await page.locator('[data-peek="3"]').first().click()
      const plate = page.locator('[data-door="classroom"]')
      await expect(plate.getByRole('combobox', { name: 'Account' })).toBeVisible()
      await plate.getByRole('button', { name: 'Open the shelf' }).click()
      await expect(face(page, 'Classroom')).toHaveAttribute('aria-checked', 'true')
      // the classic Library is one press away
      await face(page, 'Library').click()
      await expect(page.locator('[data-view="library"].ww-library, .ww-library').first()).toBeVisible()
    })
  }

  // ================================================================ 6 no polling; 7 reduced motion is still
  test('the Library asks once on open and not again while idle; reduced motion leaves nothing animating', async ({ page }) => {
    test.setTimeout(60_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const m = newLibMock()
    await mockLibrary(page, m)
    await openLibrary(page, { w: 1366, h: 768 })
    await expect(page.locator('[data-component="classroom-flow"]')).toBeVisible()
    await page.waitForTimeout(1500)
    const atOpen = m.calls.length
    await page.waitForTimeout(6000)
    const idle = m.calls.slice(atOpen)
    const anims = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.timeline instanceof DocumentTimeline).map((a) => (a as CSSAnimation).animationName ?? 'transition'))
    note('reads', { atOpen: m.calls.slice(0, atOpen).map((c) => c.split(' ').slice(0, 2).join(' ')), idleIn6s: idle, running: anims })
    expect(idle, 'a read repeated while nothing ran').toEqual([])
    expect(anims).toEqual([])
  })

  test.afterAll(() => { console.log(`[Y] record ${JSON.stringify(record)}`) })
})
