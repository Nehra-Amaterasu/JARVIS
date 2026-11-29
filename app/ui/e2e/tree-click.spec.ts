// R6 (25 Nov, owner: "tree is glitching in clicking on the node"), rewritten 29 Nov for the graph (plan row V10): the Tree under v3, in a
// real Chromium on the built app (dist-e2e, sandbox only, never the live app). The old build moved the canvas when a clicked node sat
// within 28 px of an edge (ensureVisible re-framed the branch at 115 %); the graph has no camera call on the click path at all.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9081 WW_PREVIEW_PORT=5481 WW_SANDBOX_DIR="$TEMP/jarvis-ui-tree-e2e" npx playwright test e2e/tree-click.spec.ts --workers=1
//
// Checked at 1366x768, 1920x1200 and 390x844: the key is in its own row and meets neither the stage nor a node; the first view holds the
// whole graph; five clicks in turn (and the same node twice) leave the canvas transform and the zoom exactly where they were; the node
// tray fills each time and a second click does not close it; the chosen node is one accent ring with no tint inside; Enter does the same
// by keyboard and the canvas keeps the focus. Pictures go to $TEMP/ui-nav-shots (UI_NAV_SHOTS overrides).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const SHOTS = resolve(process.env.UI_NAV_SHOTS ?? resolve(tmpdir(), 'ui-nav-shots'))
const SIZES = [
  { name: '1366x768', w: 1366, h: 768 },
  { name: '1920x1200', w: 1920, h: 1200 },
  { name: '390x844', w: 390, h: 844 },
]

async function openTree(page: Page, baseURL: string | undefined, size: { w: number; h: number }) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.addInitScript(() => { try { localStorage.setItem('ww.tree.view', 'wheel') } catch { /* none */ } })
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await expect(page.locator('.s3')).toBeVisible({ timeout: 15_000 })
  await page.evaluate(() => { const el = document.activeElement as HTMLElement | null; if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur() })
  await page.keyboard.press('Alt+0')
  await page.keyboard.press('Control+4')
  await placed(page)
  // "Influence and persuasion" has nine branches and four links
  await page.locator('.tg-v3 .ww-tree-pick').click()
  await page.locator('.ww-tree-panel [role="radio"]', { hasText: 'Influence and persuasion' }).first().click()
  await placed(page)
}
async function placed(page: Page) {
  await page.locator('.tg-v3 .gs[data-placed="true"]').waitFor({ timeout: 20_000 })
  await expect(page.locator('.tg-v3 .gs')).toHaveAttribute('data-moving', 'false', { timeout: 5_000 })
  await page.waitForTimeout(300)
}

interface R { x: number; y: number; w: number; h: number }
const rect = (page: Page, sel: string) => page.evaluate((s) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null }, sel) as Promise<R | null>
const hit = (a: R, b: R) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1
const view = (page: Page) => page.evaluate(() => ({ tr: document.querySelector('.gs-svg > g')!.getAttribute('transform'), zoom: document.querySelector('.tg-zoom')?.textContent ?? '' }))
const settle = (page: Page) => page.waitForTimeout(650)
const focusedId = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-id') ?? '')

/** Whole skills inside the stage and not covered, at their centre, for a real mouse click. */
async function visibleNodes(page: Page) {
  return page.evaluate(() => {
    const st = document.querySelector('.tg-v3 .gs')!.getBoundingClientRect()
    const out: { id: string; x: number; y: number }[] = []
    for (const el of document.querySelectorAll<SVGElement>('.gs-nodes .tree-node[data-tier]')) {
      const b = el.getBoundingClientRect()
      if (b.width < 8 || b.left < st.left + 8 || b.right > st.right - 8 || b.top < st.top + 8 || b.bottom > st.bottom - 8) continue
      const x = b.x + b.width / 2
      const y = b.y + b.height / 2
      if (document.elementFromPoint(x, y)?.closest('[data-id]') !== el) continue
      out.push({ id: el.getAttribute('data-id')!, x, y })
    }
    return out
  })
}

test.describe('The Tree under v3: clicking a node', () => {
  for (const size of SIZES) {
    test(`${size.name}: key row, the whole graph, clicks and keys`, async ({ page, baseURL }) => {
      test.setTimeout(150_000)
      mkdirSync(SHOTS, { recursive: true })
      await openTree(page, baseURL, size)
      const desk = size.w >= 1000

      // ---- the key is a row of its own on the desk (the phone hides it: the node sheet says every state in words)
      const stage = await rect(page, '.tg-v3 .gs')
      if (desk) {
        const key = await rect(page, '.tg-keyrow')
        expect(hit(key!, stage!), 'the key row lies over the stage').toBe(false)
        expect(await page.locator('.gs .tg-legend').count(), 'no legend inside the stage').toBe(0)
        expect(await page.locator('.tg-keyrow .tg-legend li').count()).toBe(8)
      }
      // ---- the first view holds the whole graph: every node's mark is inside the stage
      const out = await page.evaluate(() => {
        const st = document.querySelector('.tg-v3 .gs')!.getBoundingClientRect()
        return [...document.querySelectorAll('.gs-nodes [data-id]')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < st.left - 1 || r.right > st.right + 1 || r.top < st.top - 1 || r.bottom > st.bottom + 1 }).map((e) => e.getAttribute('data-id'))
      })
      expect(out, 'nodes outside the first view').toEqual([])
      await page.screenshot({ path: resolve(SHOTS, `tree-open-${size.name}.png`) })

      // ---- clicks: zoom in to aim, then five nodes in turn and the same one again; the canvas stays put and the tray fills each time
      for (let i = 0; i < (desk ? 2 : 3); i++) await page.getByRole('button', { name: /Zoom in/ }).click()
      await placed(page)
      const startView = await view(page)
      const labelOf = (id: string) => page.evaluate((i) => document.querySelector(`.gs-nodes [data-id="${i}"]`)?.getAttribute('aria-label')?.split(', ')[0] ?? '', id)
      const picks: string[] = []
      for (let n = 0; n < 5; n++) {
        const nodes = await visibleNodes(page)
        const fresh = nodes.filter((c) => !picks.includes(c.id))
        const again = n >= 4 || fresh.length === 0
        const pick = again ? nodes.find((c) => c.id === picks[picks.length - 1]) : fresh[0]
        expect(pick, 'a whole node to click').toBeTruthy()
        if (!again) picks.push(pick!.id)
        await page.mouse.click(pick!.x, pick!.y)
        await settle(page)
        expect(await view(page), `the canvas moved after clicking ${pick!.id}`).toEqual(startView)
        await expect(page.locator('.gs-nodes [data-selected="true"]')).toHaveCount(1)
        expect(await page.locator('.gs-nodes [data-selected="true"]').first().getAttribute('data-id')).toBe(pick!.id)
        await expect(page.locator('.s3-tray .nd .nd-name')).toHaveText(await labelOf(pick!.id))
        if (!desk) { await page.keyboard.press('Escape'); await settle(page) }
      }
      // the chosen node: one ring in the accent outside the mark, and no tint inside it (28 Nov design reset)
      const look = await page.evaluate(() => {
        const sel = document.querySelector('.gs-nodes [data-selected="true"]')!
        const halo = sel.querySelector('.sn-halo')
        const probe = document.createElement('i'); probe.style.color = 'var(--accent)'; document.body.appendChild(probe)
        const acc = getComputedStyle(probe).color.replace(/\s/g, ''); probe.remove()
        return { halo: halo ? getComputedStyle(halo).stroke.replace(/\s/g, '') : '', acc, tint: !!sel.querySelector('.sn-tint') }
      })
      expect(look.halo, 'the ring is the accent').toBe(look.acc)
      expect(look.tint, 'no tint inside the chosen node').toBe(false)
      if (desk) {
        const tray = page.locator('.s3-tray .nd')
        await expect(tray.locator('.nd-what')).toBeVisible()
        await expect(tray.getByRole('heading', { name: /Evidence/ })).toBeVisible()
        await expect(tray.getByRole('heading', { name: 'Needs' })).toBeVisible()
        const nameBox = await rect(page, '.s3-tray .nd .nd-name')
        expect(nameBox!.w, 'the node name column is too narrow').toBeGreaterThan(180)
      }
      await page.screenshot({ path: resolve(SHOTS, `tree-node-${size.name}.png`) })

      // ---- keyboard: Enter on a focused node fills the tray the same way; the canvas keeps the focus and the zoom
      if (desk) {
        await page.keyboard.press('Escape')
        await settle(page)
        await expect(page.locator('.s3-tray .nd')).toHaveCount(0)
        await page.locator(`.gs-nodes [data-id="${picks[0]}"]`).focus()
        await page.keyboard.press('ArrowRight')
        const before = await view(page)
        const focused = await focusedId(page)
        expect(focused).not.toBe('')
        await page.keyboard.press('Enter')
        await settle(page)
        await expect(page.locator('.s3-tray .nd .nd-name')).toHaveText(await labelOf(focused))
        expect(await focusedId(page), 'the canvas lost the keyboard focus').toBe(focused)
        expect((await view(page)).zoom, 'Enter changed the zoom').toBe(before.zoom)
      }

      // ---- no sideways overflow; the zoom keys end inside their tray
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }))
      expect(o.sw).toBeLessThanOrEqual(o.iw + 1)
      if (desk) {
        const wrap = await rect(page, '.tg-stagewrap')
        const ctl = await rect(page, '.tg-controls')
        expect(ctl!.y + ctl!.h, 'the zoom keys run past the canvas').toBeLessThanOrEqual(wrap!.y + wrap!.h + 1)
      }
    })
  }
})
