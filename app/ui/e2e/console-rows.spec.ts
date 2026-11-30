// Console > Hardware and Console > Crew under the v3 look (package C, plan row V5, 30 Nov). The owner's 28 Nov review: "Hardware:
// the terminal buttons and the settings panels. Crew: the route and the staff lists are messed up." The built app (dist-e2e) runs
// against the sandbox preview with every Console route answered by e2e/consoleHarness.ts (invented rows, recorded relay requests),
// so no request can reach a real board. Never port 8777 or 8778 (global-setup refuses them).
//
// Part 1 pictures and measures both views at 1366 x 768 and 390 x 844 into $TEMP/ui-con-shots/<CON_SHOTS>-*.png and .json
// (CON_SHOTS=before|p1|final); part 2 asserts the acceptance of plan row V5.
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { auditList, auditTray } from './consoleAudit'
import { RELAY_N, STAFF_N, mockConsole, newConsoleMock, openConsole } from './consoleHarness'

const SHOTS = join(tmpdir(), 'ui-con-shots')
const PREFIX = process.env.CON_SHOTS ?? 'final'
const DESK = { w: 1366, h: 768 }
const PHONE = { w: 390, h: 844 }
const SIZES = [['1366', DESK], ['390', PHONE]] as const

async function ready(page: Page, baseURL: string | undefined) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built, so the preview server is not running')
}

/** On the phone trays 2 and 3 are sheets: open the one asked for (1 is the canvas itself). */
async function showTray(page: Page, step: 1 | 2 | 3, phone: boolean) {
  if (!phone || step === 1) return
  await page.locator(`.s3-pill[data-peek="${step}"]`).first().click()
  await page.locator(`.s3-tray[data-step="${step}"][data-sheet="open"]`).waitFor()
  await page.waitForTimeout(400)
}
async function closeSheet(page: Page) {
  const done = page.locator('.s3-tray[data-sheet="open"] .s3-done')
  if (await done.count()) { await done.click(); await page.waitForTimeout(300) }
}

// the last thing in each settings tab (Wi-Fi link: the firewall note; Firmware: the foot of the build and flash column; Pins: the foot)
const LAST_SETTING = '.s3-tray[data-step="3"] :is(.board-note:last-child, .firmware-side > :last-child, .pp-foot)'
const RELAY_COLS = { main: '.cnr-main', side: '.cnr-side' }
const STAFF_ROWS = '.s3-tray[data-step="1"] [data-agent]'
const STAFF_COLS = { main: '.cnr-main', side: '.cnr-side' }
const ROUTE_ROWS = '.s3-tray[data-step="3"] [data-route]'
const ROUTE_COLS = { main: '.cnr-main', side: '.cnr-side' }

const write = (name: string, data: unknown) => { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${PREFIX}-${name}.json`), JSON.stringify(data, null, 1)) }

test.describe('Console rows: pictures and measurements', () => {
  for (const [label, size] of SIZES) {
    const phone = size.w < 700
    test(`measure hardware at ${label}`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, size, 'hardware')
      await page.screenshot({ path: join(SHOTS, `${PREFIX}-hardware-${label}-rest.png`) })
      const out: Record<string, unknown> = {}
      for (const step of [1, 2, 3] as const) {
        await showTray(page, step, phone)
        if (step === 3) {
          // the settings: every tab of the folder, the Wi-Fi link first (the default), then the firmware and the pins
          for (const tab of ['Wi-Fi link', 'Firmware', 'Pins']) {
            await page.getByRole('tab', { name: tab, exact: true }).click()
            await page.waitForTimeout(500)
            out[`tray3-${tab}`] = await auditTray(page, 3)
            await page.screenshot({ path: join(SHOTS, `${PREFIX}-hardware-${label}-settings-${tab.replace(/\W+/g, '').toLowerCase()}.png`) })
            out[`tray3-${tab}-last`] = await auditList(page, LAST_SETTING, {})
          }
        } else {
          out[`tray${step}`] = await auditTray(page, step)
          if (phone) await page.screenshot({ path: join(SHOTS, `${PREFIX}-hardware-${label}-tray${step}.png`) })
        }
        if (step === 2) out.relays = await auditList(page, '.s3-tray[data-step="2"] [data-relay], .s3-tray[data-step="2"] .sp-rack-row', RELAY_COLS)
        await closeSheet(page)
      }
      if (!phone) {
        await page.getByRole('tab', { name: 'Wi-Fi link', exact: true }).click()
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(SHOTS, `${PREFIX}-hardware-${label}.png`) })
      }
      out.doc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }))
      write(`hardware-${label}`, out)
    })

    test(`measure crew at ${label}`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, size, 'crew')
      const out: Record<string, unknown> = {}
      for (const step of [1, 2, 3] as const) {
        await showTray(page, step, phone)
        out[`tray${step}`] = await auditTray(page, step)
        if (phone) await page.screenshot({ path: join(SHOTS, `${PREFIX}-crew-${label}-tray${step}.png`) })
        if (step === 1) out.staff = await auditList(page, STAFF_ROWS, STAFF_COLS)
        if (step === 3) out.route = await auditList(page, ROUTE_ROWS, ROUTE_COLS)
        if (phone) await page.screenshot({ path: join(SHOTS, `${PREFIX}-crew-${label}-tray${step}-end.png`) })
        await closeSheet(page)
      }
      if (!phone) {
        await page.evaluate(() => document.querySelectorAll('.s3-tray *').forEach((e) => { (e as HTMLElement).scrollTop = 0 }))
        await page.screenshot({ path: join(SHOTS, `${PREFIX}-crew-${label}.png`) })
      }
      out.doc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }))
      write(`crew-${label}`, out)
    })
  }
})

test.describe('Console rows: the other three views and the command line still draw', () => {
  for (const view of ['health', 'events', 'connections'] as const) {
    test(`${view} under the v3 look at 1366, pictured`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, DESK, view)
      await expect(page.locator(`.jx[data-view="${view}"] .s3-tray`)).toHaveCount(3)
      if (view === 'health') {
        // the command deck: the dock's Command mode answers a read-only verb
        await page.locator('.s3-wellin input').focus()
        await page.locator('.s3-wellin input').fill('help')
        await page.keyboard.press('Enter')
        await page.waitForTimeout(400)
      }
      await page.screenshot({ path: join(SHOTS, `${PREFIX}-${view}-1366.png`) })
      const doc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight }))
      expect(doc.sw).toBeLessThanOrEqual(doc.iw)
      expect(doc.sh).toBeLessThanOrEqual(doc.ih)
    })
  }
})

/* ================================================================ part 2: the acceptance of plan row V5 */

/** A tray holds its content: nothing drawn outside it, nothing sideways, no text cut, no terminal-looking button. */
async function expectTrayHolds(page: Page, step: number, where: string) {
  const a = await auditTray(page, step)
  expect(a, `${where}: tray ${step} exists`).not.toBeNull()
  expect(a!.outside, `${where}: drawn outside tray ${step}`).toEqual([])
  expect(a!.sideways, `${where}: sideways overflow in tray ${step}`).toEqual([])
  expect(a!.cut, `${where}: text cut in tray ${step}`).toEqual([])
  expect(a!.terminal, `${where}: terminal-looking buttons in tray ${step}`).toEqual([])
  expect(a!.hiddenTall, `${where}: content hidden under a clipping box in tray ${step}`).toEqual([])
  expect(a!.body.sw, `${where}: tray ${step} body scrolls sideways`).toBeLessThanOrEqual(a!.body.cw + 1)
  return a!
}

test.describe('Console rows: Hardware', () => {
  for (const [label, size] of SIZES) {
    const phone = size.w < 700
    test(`${label}: the switches are soft keys on one grid, every row reachable, nothing cut`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, size, 'hardware')
      await expectTrayHolds(page, 1, label)
      await showTray(page, 2, phone)
      await expectTrayHolds(page, 2, label)
      const tray = page.locator('.s3-tray[data-step="2"]')
      expect(await tray.locator('.k-rocker, .sp-rack, .sp-rack-row').count(), 'no rocker and no rack under the v3 look').toBe(0)
      const rows = tray.locator('[data-relay]')
      await expect(rows).toHaveCount(RELAY_N)
      for (let i = 0; i < RELAY_N; i++) {
        const row = rows.nth(i)
        await expect(row.locator('.cnr-name')).toHaveText(/^Fixture relay \d/)
        // the state in words: on, off, not answering, sent, planned
        await expect(row.locator('.cnr-state')).toHaveText(/^(On|Off), the board confirmed$|^Not answering|^Sent (on|off)|^Planned/)
        // one key per row, the kit's v3 Key: a toggle for a real relay, locked for a virtual one
        await expect(row.locator('.v3-key')).toHaveCount(1)
      }
      const list = await auditList(page, '.s3-tray[data-step="2"] [data-relay]', RELAY_COLS)
      expect(list.columns.main, 'the names start at one x').toHaveLength(1)
      expect(list.columns.side, 'the keys start at one x').toHaveLength(1)
      expect(list.overlaps).toEqual([])
      expect(list.lastReachable, `the last relay can be scrolled to (${list.lastBottom} vs ${list.viewBottom})`).toBe(true)
      // the key is the v3 Key, in the Inter face, lit only when the relay is commanded on
      const keys = await tray.locator('[data-relay] .v3-key:not([data-kind="locked"])').evaluateAll((els) => els.map((e) => ({ font: getComputedStyle(e).fontFamily, pressed: e.getAttribute('aria-pressed'), lit: e.getAttribute('data-lit') })))
      for (const k of keys) {
        expect(k.font).toMatch(/inter/i)
        expect(k.lit === 'true').toBe(k.pressed === 'true')
      }
      const doc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }))
      expect(doc.sw, 'no sideways scroll of the page').toBeLessThanOrEqual(doc.iw)
    })

    test(`${label}: every setting is inside its tray, the pane scrolls to its last row, labels are whole`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, size, 'hardware')
      await showTray(page, 3, phone)
      for (const tab of ['Wi-Fi link', 'Firmware', 'Pins']) {
        await page.getByRole('tab', { name: tab, exact: true }).click()
        await page.waitForTimeout(500)
        const a = await expectTrayHolds(page, 3, `${label} ${tab}`)
        const last = await auditList(page, LAST_SETTING, {})
        expect(last.rows, `${tab}: its last row was found`).toBeGreaterThan(0)
        expect(last.lastReachable, `${tab}: the last row can be scrolled to (${last.lastBottom} vs ${last.viewBottom})`).toBe(true)
        if (a.scroller) expect(a.scroller.sw, `${tab}: the scroller does not scroll sideways`).toBeLessThanOrEqual(a.scroller.cw + 1)
        if (!phone) {
          // the tabs stay put while the pane under them scrolls
          const tabTop = await page.getByRole('tab', { name: tab, exact: true }).evaluate((e) => e.getBoundingClientRect().top - e.closest('.s3-tray')!.getBoundingClientRect().top)
          expect(tabTop, `${tab}: the tabs are still at the top of the tray`).toBeLessThan(80)
        }
      }
      // the pin names are words, not a column of letters (before: 1 letter wide at 1366)
      const names = await page.locator('.s3-tray[data-step="3"] .pp-name').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)))
      expect(names.length).toBe(RELAY_N)
      for (const w of names) expect(w).toBeGreaterThanOrEqual(120)
      // the firmware form is one column inside the pane (before: a 300 px side column and 60 px of sideways overflow)
      await page.getByRole('tab', { name: 'Firmware', exact: true }).click()
      const cols = await page.locator('.s3-tray[data-step="3"] .firmware-body').evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)
      expect(cols).toBe(1)
    })
  }

  test('a press sends exactly what the rocker sent, shows Sending until the engine answers, and a refusal in a sentence', async ({ page, baseURL }) => {
    await ready(page, baseURL)
    // 2.5 s: long enough that the checks below and the second press all land while the first command is in flight
    const m = newConsoleMock({ delayMs: 2500 })
    await mockConsole(page, m)
    await openConsole(page, DESK, 'hardware')
    const row = (id: string) => page.locator(`.s3-tray[data-step="2"] [data-relay="${id}"]`)
    // fx2 is commanded off: one press asks for on
    await expect(row('fx2').locator('.v3-key')).toHaveAttribute('aria-pressed', 'false')
    await row('fx2').locator('.v3-key').click()
    await expect(row('fx2')).toHaveAttribute('data-pending', 'true')
    await expect(row('fx2').locator('.v3-key')).toHaveText('Sending')
    await expect(row('fx2').locator('.v3-key')).toHaveAttribute('aria-busy', 'true')
    await expect(row('fx2').locator('.cnr-state')).toHaveText('Sending on, waiting for the engine to answer')
    // a second press while it is in flight sends nothing more (force: the key is aria-disabled while busy, and Playwright would
    // otherwise wait for it to clear and press it after the answer, which is a new command)
    await row('fx2').locator('.v3-key').click({ force: true })
    await expect(row('fx2')).toHaveAttribute('data-pending', 'true')
    await expect(row('fx2')).not.toHaveAttribute('data-pending', 'true', { timeout: 6000 })
    await expect(row('fx2').locator('.v3-key')).toHaveAttribute('aria-pressed', 'true')
    await expect(row('fx2').locator('.cnr-state')).toHaveText('On, the board confirmed')
    // fx1 is commanded on: one press asks for off
    m.delayMs = 0
    await row('fx1').locator('.v3-key').click()
    await expect(row('fx1').locator('.v3-key')).toHaveAttribute('aria-pressed', 'false')
    // the same route and body the rocker sent (Hardware.tsx relay(): POST /api/limbs/{id}, {action})
    expect(m.limbsCalls).toEqual(['POST /api/limbs/fx2 {"action":"on"}', 'POST /api/limbs/fx1 {"action":"off"}'])
    // a virtual relay's key is locked and sends nothing, as the planned rocker did
    await row('fx6').locator('.v3-key').click({ force: true })
    await page.waitForTimeout(300)
    expect(m.limbsCalls).toHaveLength(2)
    // a refusal is a sentence in the row
    m.refuse = { status: 409, detail: 'The relay board is not linked, so nothing was switched.' }
    await row('fx3').locator('.v3-key').click()
    await expect(row('fx3').locator('.cnr-refusal')).toHaveText('Refused: The relay board is not linked, so nothing was switched.')
    await expect(row('fx3')).toHaveAttribute('data-refused', 'true')
    expect(m.limbsCalls.at(-1)).toBe('POST /api/limbs/fx3 {"action":"off"}')
    await page.screenshot({ path: join(SHOTS, `${PREFIX}-hardware-1366-refusal.png`) })
  })

  test('the keyboard reaches every switch and settings tab with a visible focus; reduced motion leaves nothing running', async ({ page, baseURL }) => {
    await ready(page, baseURL)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockConsole(page, newConsoleMock())
    await openConsole(page, DESK, 'hardware')
    const want = await page.locator('.jx .v3-key, .jx [role="tab"][tabindex="0"]').count()
    const seen = new Set<string>()
    let ringless = 0
    await page.locator('.jx').evaluate((e) => (e as HTMLElement).focus?.())
    for (let i = 0; i < 80 && seen.size < want; i++) {
      await page.keyboard.press('Tab')
      const f = await page.evaluate(() => {
        const a = document.activeElement as HTMLElement | null
        if (!a || !a.closest('.jx')) return null
        // a visible focus: the key's own drawing changes when it takes the focus (the v3 ring is a box-shadow, the classic one an outline)
        const look = () => { const cs = getComputedStyle(a); return `${cs.boxShadow}|${cs.outlineStyle}|${cs.outlineWidth}|${cs.outlineColor}` }
        const focused = look()
        a.blur()
        const rest = look()
        a.focus()
        const ring = focused !== rest
        return { id: `${a.className}|${a.textContent}|${a.closest('[data-relay]')?.getAttribute('data-relay') ?? ''}`, key: a.matches('.v3-key, [role="tab"]'), ring }
      })
      if (f?.key) { seen.add(f.id); if (!f.ring) ringless++ }
    }
    expect(seen.size, 'every key and the tab list are reached by Tab').toBeGreaterThanOrEqual(want)
    expect(ringless, 'each reached key shows a focus ring').toBe(0)
    await page.waitForTimeout(1200)
    const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect | null)?.target instanceof Element && ((a.effect as KeyframeEffect).target as Element).closest('.jx')).length)
    expect(running, 'no animation runs in the view under reduced motion').toBe(0)
  })

  test('no new polling: in 6 s at rest the view asks for the relay list on its 3 s poll only', async ({ page, baseURL }) => {
    await ready(page, baseURL)
    await mockConsole(page, newConsoleMock())
    await openConsole(page, DESK, 'hardware')
    const asked: string[] = []
    page.on('request', (r) => { const p = new URL(r.url()).pathname; if (p.startsWith('/api/')) asked.push(`${r.method()} ${p}`) })
    await page.waitForTimeout(6000)
    const n = (s: string) => asked.filter((a) => a === s).length
    write('hardware-idle-requests', asked)
    expect(n('GET /api/limbs'), 'relay list: the 3 s poll').toBeLessThanOrEqual(3)
    expect(n('GET /api/board'), 'board: the 2 s poll').toBeLessThanOrEqual(4)
    expect(n('GET /api/boards'), 'ports: the 5 s poll').toBeLessThanOrEqual(2)
    expect(asked.filter((a) => a.startsWith('POST')), 'nothing is sent at rest').toEqual([])
  })
})

test.describe('Console rows: Crew', () => {
  for (const [label, size] of SIZES) {
    const phone = size.w < 700
    test(`${label}: the staff is one row per member on one grid, every member listed and reachable`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, size, 'crew')
      await expectTrayHolds(page, 1, label)
      const rows = page.locator(STAFF_ROWS)
      await expect(rows).toHaveCount(STAFF_N)
      const list = await auditList(page, STAFF_ROWS, STAFF_COLS)
      expect(list.columns.main, 'names start at one x').toHaveLength(1)
      expect(list.columns.side, 'states and keys start at one x').toHaveLength(1)
      expect(list.overlaps).toEqual([])
      expect(list.lastReachable, `the last member can be scrolled to (${list.lastBottom} vs ${list.viewBottom})`).toBe(true)
      for (let i = 0; i < STAFF_N; i++) {
        const row = rows.nth(i)
        await expect(row.locator('.cnr-name')).toHaveText(/^Fixture watcher \d+/)
        await expect(row.locator('.cnr-why')).toHaveText(/fixture thing/)
        await expect(row.locator('.v3-chip')).toHaveText(/LIVE|WAITING|FAULT/)
        await expect(row.getByRole('button', { name: /^Run / })).toHaveCount(1)
      }
      // a long name wraps whole: its box is as tall as its text needs, nothing is clipped by an ellipsis
      const long = await rows.first().locator('.cnr-name').evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight, text: e.textContent }))
      expect(long.text).toContain('with a long name that does not fit one line at all')
      expect(long.sw).toBeLessThanOrEqual(long.cw + 1)
      expect(long.sh).toBeLessThanOrEqual(long.ch + 1)
      await showTray(page, 2, phone)
      await expectTrayHolds(page, 2, label)
      await closeSheet(page)
    })

    test(`${label}: the route is one row per item, aligned, reachable to its last row, nothing overlapping`, async ({ page, baseURL }) => {
      await ready(page, baseURL)
      await mockConsole(page, newConsoleMock())
      await openConsole(page, size, 'crew')
      await showTray(page, 3, phone)
      await expectTrayHolds(page, 3, label)
      const rows = page.locator(ROUTE_ROWS)
      expect(await rows.count()).toBeGreaterThanOrEqual(12)
      const list = await auditList(page, ROUTE_ROWS, ROUTE_COLS)
      expect(list.columns.main).toHaveLength(1)
      expect(list.columns.side).toHaveLength(1)
      expect(list.overlaps).toEqual([])
      expect(list.lastReachable, `the last route row can be scrolled to (${list.lastBottom} vs ${list.viewBottom})`).toBe(true)
      const first = rows.first().locator('button')
      await expect(first).toHaveAttribute('aria-label', /: (BUILT|BUILT, NOT VERIFIED|PLANNED)\. .* Needs: /)
      await expect(rows.first().locator('.cnr-meta')).toHaveText(/ \/ /)
    })
  }

  test('the route rows move with the arrow keys, show a focus ring, and a press opens what is coming', async ({ page, baseURL }) => {
    await ready(page, baseURL)
    await mockConsole(page, newConsoleMock())
    await openConsole(page, DESK, 'crew')
    const buttons = page.locator(`${ROUTE_ROWS} button`)
    await buttons.first().focus()
    await page.keyboard.press('ArrowDown')
    await expect(buttons.nth(1)).toBeFocused()
    await page.keyboard.press('End')
    await expect(buttons.last()).toBeFocused()
    const ring = await buttons.last().evaluate((e) => getComputedStyle(e).boxShadow)
    expect(ring).not.toBe('none')
    await page.keyboard.press('Home')
    await expect(buttons.first()).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('.s2-scrim')).toBeVisible()
    await page.keyboard.press('Escape')
    // Run calls the agent's route
    const ran: string[] = []
    page.on('request', (r) => { if (r.method() === 'POST') ran.push(new URL(r.url()).pathname) })
    await page.locator(`${STAFF_ROWS}[data-agent="fx-watcher-2"]`).getByRole('button', { name: /^Run / }).click()
    await expect.poll(() => ran).toContain('/api/crew/fx-watcher-2/run')
  })
})
