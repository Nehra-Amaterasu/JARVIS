// T01: the Tree under the real shell (flag on, the classic look of dist-e2e): the grove, one tree and the node drawer, at 1366x768 and
// 390x844, on the sandbox (null evidence adapter: every node OPEN or LOCKED, the ledger WAITING with its reason).
//
// It checks the keyboard path end to end (stage, drawer, Esc back), the geometry (readable, 44 px, no sideways scroll, no inner scroll on
// the laptop canvas, no name cut by the stage), and that an idle stage costs zero animation frames.
// 29 Nov (the graph rebuild, plan row V10): the grove is the graph itself, so the ring of ten seed buttons and its arrow keys are gone;
// a tree opens from the Tree list instead of a seed, and the names are the stage's own name layer (.gnm), not labels inside each node.
// T01_SHOTS=<folder> writes one PNG per state and size (outside the repository).
//
// Own ports: WW_SANDBOX_PORT=8825 WW_PREVIEW_PORT=5225 WW_SANDBOX_DIR=<scratch> npx playwright test e2e/t01-tree.spec.ts
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { PROBE, type Probe } from './probe'

const SHOTS = process.env.T01_SHOTS ? resolve(process.env.T01_SHOTS) : ''
const SIZES = [{ w: 1366, h: 768 }, { w: 390, h: 844 }]
const WW = ['day', 'focus', 'study', 'tree', 'career']

const blurText = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur()
})

async function openTree(page: Page, baseURL: string | undefined) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built, so the preview server is not running; run `npx vite build --outDir dist-e2e` first')
  await page.goto('/#t=ww-e2e&shell=v2')
  await expect(page.locator('[data-shell="v2"]')).toBeVisible({ timeout: 15_000 })
  await blurText(page)
  if ((await page.locator('[data-shell="v2"]').getAttribute('data-product')) !== 'ww') await page.keyboard.press('Alt+0')
  await expect(page.locator('[data-shell="v2"]')).toHaveAttribute('data-product', 'ww')
  await page.keyboard.press(`Control+${WW.indexOf('tree') + 1}`)
  await expect(page.locator('.s2-page')).toHaveAttribute('data-section', 'tree')
  await page.locator('.tg').waitFor({ state: 'attached', timeout: 20_000 })
  await placed(page)
}
async function placed(page: Page) {
  await page.locator('.gs[data-placed="true"]').waitFor({ timeout: 20_000 })
  await expect(page.locator('.gs')).toHaveAttribute('data-moving', 'false', { timeout: 5_000 })
  await page.waitForTimeout(300)
}
async function pickTree(page: Page, name: string) {
  await page.locator('.ww-tree-pick').click()
  await page.locator('.ww-tree-panel [role="radio"]', { hasText: name }).first().click()
  await placed(page)
}

const probe = async (page: Page, at: string, size: { w: number }, problems: string[]) => {
  const m = (await page.evaluate(PROBE)) as Probe
  for (const k of ['small', 'targets', 'sideways', 'wraps', 'ellipsis'] as const) for (const d of m[k]) problems.push(`${at} ${k}: ${d}`)
  if (m.docOverflow > 1) problems.push(`${at} document overflow ${m.docOverflow}px`)
  if (size.w >= 1000) for (const d of m.innerY) problems.push(`${at} inner scroll: ${d}`)
}
const shot = async (page: Page, name: string, w: number) => {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: resolve(SHOTS, `t01-${name}-${w}.png`) })
}
const active = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null
  return { id: a?.getAttribute('data-id') ?? null, cls: a?.className?.toString?.() ?? '' }
})

test.describe('T01: the Tree under the new shell', () => {
  for (const size of SIZES) {
    test(`${size.w}x${size.h}: the grove, one tree and the node drawer are readable, 44 px, and nothing is clipped`, async ({ page, baseURL }) => {
      test.setTimeout(180_000)
      await page.setViewportSize({ width: size.w, height: size.h })
      await openTree(page, baseURL)
      const problems: string[] = []

      // ---- scale 1: the grove, one graph of the ten trees ----
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '1')
      await expect(page.locator('.gs-nodes [data-kind="tree"]')).toHaveCount(10)
      await expect(page.locator('.tg-ledger')).toContainText('WAITING')
      await probe(page, `grove ${size.w}px`, size, problems)
      await shot(page, 'grove', size.w)

      // ---- scale 2: one tree, from the Tree list ----
      await pickTree(page, 'Academic core')
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '2')
      await probe(page, `tree ${size.w}px`, size, problems)
      await shot(page, 'tree', size.w)

      // idle costs zero animation frames: count rAF callbacks over 700 ms of nothing
      await page.evaluate(() => {
        const w = window as unknown as { __raf: number }
        w.__raf = 0
        const orig = window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame = (cb) => { w.__raf += 1; return orig(cb) }
      })
      await page.waitForTimeout(700)
      expect(await page.evaluate(() => (window as unknown as { __raf: number }).__raf), 'animation frames while idle').toBe(0)

      // keyboard in the stage: one tab stop; arrows, Page Down, zoom, pan; Tab leaves
      expect(await page.locator('.gs-nodes [data-id][tabindex="0"]').count()).toBe(1)
      await page.locator('.gs-nodes [data-id][tabindex="0"]').first().focus()
      const start = await active(page)
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowDown')
      const moved = await active(page)
      expect(moved.id, 'arrows move the focus to another node').not.toBe(start.id)
      const t0 = await page.locator('.gs-svg > g').first().getAttribute('transform')
      await page.keyboard.press('Shift+ArrowRight')
      await page.waitForTimeout(450)
      expect(await page.locator('.gs-svg > g').first().getAttribute('transform'), 'Shift+arrow pans').not.toBe(t0)
      await page.keyboard.press('PageDown')
      await page.waitForTimeout(450)
      expect((await active(page)).id, 'Page Down: the next node').not.toBe(moved.id)
      await page.keyboard.press('+')
      await page.waitForTimeout(450)
      const zin = await page.locator('.tg-zoom').textContent()
      await page.keyboard.press('-')
      await page.keyboard.press('-')
      await page.waitForTimeout(450)
      expect(await page.locator('.tg-zoom').textContent(), 'minus zooms out').not.toBe(zin)
      await page.keyboard.press('0')
      await page.waitForTimeout(450)
      // the pan and zoom buttons are real keys (on the phone a finger pans; the arrows keys are the desk's)
      for (const name of [/Zoom in/, /Fit the whole graph/]) await page.getByRole('button', { name }).click()
      if (size.w >= 1000) for (const name of [/Pan left/, /Pan up/]) await page.getByRole('button', { name }).click()
      await placed(page)
      // back to the grove and into the tree again, then: no name is cut by the stage at the first view
      await page.keyboard.press('Escape')
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '1')
      await pickTree(page, 'Academic core')
      const clipped = await page.evaluate(() => {
        const st = document.querySelector('.gs')!.getBoundingClientRect()
        const out: string[] = []
        for (const t of document.querySelectorAll('.gs-labels text')) {
          const r = t.getBoundingClientRect()
          if (r.width < 1) continue
          if (r.left < st.left - 1 || r.right > st.right + 1 || r.top < st.top - 1 || r.bottom > st.bottom + 1) out.push(((t.textContent || '').slice(0, 24)) + ` ${Math.round(r.left - st.left)},${Math.round(r.top - st.top)}`)
        }
        return out
      })
      expect(clipped, `names cut by the stage at the first view: ${clipped.join('; ')}`).toEqual([])
      // the view controls sit beside or under the stage, never over a drawn node or name
      const overlaps = await page.evaluate(() => {
        const c = document.querySelector('.tg-controls')!.getBoundingClientRect()
        const st = document.querySelector('.gs')!.getBoundingClientRect()
        const out: string[] = []
        for (const t of document.querySelectorAll('.gs-nodes [data-id], .gs-labels text')) {
          const r0 = t.getBoundingClientRect()
          if (r0.width < 1 || !(r0.left < st.right && st.left < r0.right && r0.top < st.bottom && st.top < r0.bottom)) continue
          const r = { left: Math.max(r0.left, st.left), right: Math.min(r0.right, st.right), top: Math.max(r0.top, st.top), bottom: Math.min(r0.bottom, st.bottom) }
          if (r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom) out.push(((t.textContent || t.getAttribute('data-id') || '').slice(0, 24)))
        }
        return out
      })
      expect(overlaps, `the view controls cover: ${overlaps.join('; ')}`).toEqual([])

      // ---- scale 3: the node drawer, opened from a node in the stage with Enter ----
      await page.locator('.gs-nodes [data-id][tabindex="0"]').first().focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '3')
      await expect(page.locator('.nd')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '2')
      await page.locator('.ww-tree-bar').getByRole('button', { name: /^Next/ }).click()
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '3')
      await expect(page.locator('.ww-insp').first()).toBeVisible()
      await page.waitForTimeout(600)
      await probe(page, `node ${size.w}px`, size, problems)
      await shot(page, 'node', size.w)
      // E with no store says why and invents nothing
      const nd = page.locator('.nd[data-state]')
      await nd.focus()
      await page.keyboard.press('e')
      await expect(page.locator('.nd-msg')).toContainText(/No evidence store/)
      await expect(nd).toContainText('WAITING')
      await expect(nd).toContainText('OPEN')
      // Esc closes the drawer and focus goes back to the node
      await page.keyboard.press('Escape')
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '2')
      await page.waitForTimeout(300)
      expect((await active(page)).id, 'focus returns to the node').not.toBeNull()
      // Esc again goes up a scale, to the grove
      await page.keyboard.press('Escape')
      await expect(page.locator('.tg')).toHaveAttribute('data-scale', '1')

      expect(problems, problems.join('\n')).toEqual([])
    })
  }

  test('1366x768: the Tree and Branches lists are opaque, readable, 44 px rows and inside the window (the hooks cp2 measures)', async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1366, height: 768 })
    await openTree(page, baseURL)
    await pickTree(page, 'Academic core')
    await expect(page.locator('.tg')).toHaveAttribute('data-scale', '2')
    for (const key of ['Tree', 'Branches']) {
      await page.locator('.ww-tree-key', { hasText: key }).first().click()
      const panel = page.locator('.ww-tree-panel')
      await expect(panel).toBeVisible()
      const r = await panel.evaluate((el) => {
        const box = el.getBoundingClientRect()
        const rows = [...el.querySelectorAll<HTMLElement>('.ww-tree-opt')]
        return { alpha: (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? []).map(Number)[3] ?? 1, minRow: Math.min(...rows.map((o) => o.getBoundingClientRect().height)), rows: rows.length, inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight }
      })
      expect(r.alpha, `${key} panel is opaque`).toBe(1)
      expect(r.minRow, `${key} rows`).toBeGreaterThanOrEqual(43.5)
      expect(r.inside, `${key} panel stays in the window`).toBe(true)
      expect(r.rows).toBeGreaterThan(5)
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
    }
  })
})
