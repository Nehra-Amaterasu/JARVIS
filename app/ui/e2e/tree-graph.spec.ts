// The Tree rebuilt as a graph (28 Nov review, plan row V10), in a real Chromium on the built app (dist-e2e, sandbox only, never the live
// app). It measures, in pixels, what the owner asked for:
//   both views (WHEEL, TREE) draw at 1366x768 and 390x844; at the fit zoom the names are counted (the trees in the grove, the branches in
//   one tree) and no two name boxes intersect (each box is the real text's getBBox, turned by its own rotation, tested by separating axes);
//   a click moves no node by even half a pixel, and the tray fills; the keyboard walks every node; a locked node opens and says what
//   unlocks it; "Add a skill" draws his own skill and says it is kept on this device; and one pan frame's main-thread cost on the grove.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9081 WW_PREVIEW_PORT=5481 WW_SANDBOX_DIR="$TEMP/jarvis-ui-tree-e2e" npx playwright test e2e/tree-graph.spec.ts --workers=1
//
// Pictures go to $TEMP/ui-tree-shots (UI_TREE_SHOTS overrides).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

const SHOTS = resolve(process.env.UI_TREE_SHOTS ?? resolve(tmpdir(), 'ui-tree-shots'))
const SIZES = [
  { name: '1366x768', w: 1366, h: 768 },
  { name: '390x844', w: 390, h: 844 },
]

async function openTree(page: Page, baseURL: string | undefined, size: { w: number; h: number }, view: 'wheel' | 'tree' = 'wheel') {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.addInitScript((v) => { try { localStorage.setItem('ww.tree.view', v); localStorage.removeItem('ww.tree.custom.v1') } catch { /* none */ } }, view)
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await expect(page.locator('.s3')).toBeVisible({ timeout: 15_000 })
  await page.evaluate(() => { const el = document.activeElement as HTMLElement | null; if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur() })
  await page.keyboard.press('Alt+0')
  await page.keyboard.press('Control+4')
  await placed(page)
}
/** The stage has fitted and nothing moves. */
async function placed(page: Page) {
  await page.locator('.tg-v3 .gs[data-placed="true"]').waitFor({ timeout: 20_000 })
  await expect(page.locator('.tg-v3 .gs')).toHaveAttribute('data-moving', 'false', { timeout: 5_000 })
  await page.waitForTimeout(250)
}
const settle = (page: Page) => page.waitForTimeout(450)

interface LabelBox { id: string; kind: string; cx: number; cy: number; hw: number; hh: number; a: number; inside: boolean }
/** Every drawn name as an oriented box in page px, from the text's own bbox and rotation. */
const labelBoxes = (page: Page) => page.evaluate(() => {
  const st = document.querySelector('.tg-v3 .gs')!.getBoundingClientRect()
  const out: LabelBox[] = []
  for (const t of document.querySelectorAll<SVGTextElement>('.gs-labels text')) {
    const b = t.getBBox()
    if (b.width < 1) continue
    const m = t.getScreenCTM()!
    const deg = Number(t.getAttribute('data-deg') ?? 0)
    // the bbox is in the text's user space; its centre through the screen matrix (which includes the rotation) is the page centre
    const p = new DOMPoint(b.x + b.width / 2, b.y + b.height / 2).matrixTransform(m)
    const sc = Math.hypot(m.a, m.b)
    const a = (deg * Math.PI) / 180
    const hw = (b.width * sc) / 2, hh = (b.height * sc) / 2
    const ex = Math.abs(hw * Math.cos(a)) + Math.abs(hh * Math.sin(a)), ey = Math.abs(hw * Math.sin(a)) + Math.abs(hh * Math.cos(a))
    out.push({ id: t.getAttribute('data-label-for')!, kind: t.getAttribute('data-node-kind') ?? '', cx: p.x, cy: p.y, hw, hh, a, inside: p.x - ex >= st.left - 1 && p.x + ex <= st.right + 1 && p.y - ey >= st.top - 1 && p.y + ey <= st.bottom + 1 })
  }
  return out
})
const corners = (b: LabelBox) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.cx + u * b.hw * Math.cos(b.a) - v * b.hh * Math.sin(b.a), b.cy + u * b.hw * Math.sin(b.a) + v * b.hh * Math.cos(b.a)])
function hit(p: LabelBox, q: LabelBox): boolean {
  const cp = corners(p), cq = corners(q)
  for (const b of [p, q]) for (const a of [b.a, b.a + Math.PI / 2]) {
    const ax = Math.cos(a), ay = Math.sin(a)
    const pr = cp.map(([x, y]) => x * ax + y * ay), qr = cq.map(([x, y]) => x * ax + y * ay)
    // 1 px of slack: the rendered glyph boxes include the line's descent, which the planner's 14 px line also covers
    if (Math.max(...pr) <= Math.min(...qr) + 1 || Math.max(...qr) <= Math.min(...pr) + 1) return false
  }
  return true
}
const overlaps = (boxes: LabelBox[]) => {
  const out: string[] = []
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i], boxes[j])) out.push(`${boxes[i].id} x ${boxes[j].id}`)
  return out
}
/** Whole nodes inside the stage and not covered, at their centre, for a real mouse click. */
const visibleNodes = (page: Page) => page.evaluate(() => {
  const st = document.querySelector('.tg-v3 .gs')!.getBoundingClientRect()
  const out: { id: string; x: number; y: number; state: string; kind: string }[] = []
  for (const el of document.querySelectorAll<SVGElement>('.gs-nodes [data-id]')) {
    const b = el.getBoundingClientRect()
    if (b.width < 6 || b.left < st.left + 8 || b.right > st.right - 8 || b.top < st.top + 8 || b.bottom > st.bottom - 8) continue
    const x = b.x + b.width / 2, y = b.y + b.height / 2
    if (document.elementFromPoint(x, y)?.closest('[data-id]') !== el) continue
    out.push({ id: el.getAttribute('data-id')!, x, y, state: el.getAttribute('data-state') ?? '', kind: el.getAttribute('data-kind') ?? 'skill' })
  }
  return out
})
/** The centre of every node's own mark (the hexagon, circle or square, not the selection ring round it, which grows its box), in page px. */
const nodeRects = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.gs-nodes [data-id]')].map((e) => {
  const mark = e.matches('path') ? e : e.querySelector('.sn-ring, .sn-compact, .sn-dot, .gn-face, .gn-mine-face') ?? e
  const r = mark.getBoundingClientRect()
  return [e.getAttribute('data-id')!, [r.x + r.width / 2, r.y + r.height / 2]]
})))
async function pickTree(page: Page, name: string) {
  await page.locator('.tg-v3 .ww-tree-pick').click()
  await page.locator('.ww-tree-panel [role="radio"]', { hasText: name }).first().click()
  await placed(page)
}

test.describe('The Tree as a graph', () => {
  for (const size of SIZES) {
    const desk = size.w >= 1000
    for (const view of ['wheel', 'tree'] as const) {
      test(`${size.name}, ${view}: names at the fit zoom are counted and never overlap; far and near`, async ({ page, baseURL }) => {
        test.setTimeout(120_000)
        mkdirSync(SHOTS, { recursive: true })
        await openTree(page, baseURL, size, view)
        await expect(page.locator('.tg-v3 .gs')).toHaveAttribute('data-mode', view)
        // the grove at its fit
        let boxes = await labelBoxes(page)
        const trees = boxes.filter((b) => b.kind === 'tree').length
        test.info().annotations.push({ type: `grove ${view} ${size.name}`, description: `${boxes.length} names, ${trees} of 10 tree names` })
        const stBox = (await page.locator('.tg-v3 .gs').boundingBox())!
        console.info(`tree-graph: grove ${view} ${size.name}: stage ${Math.round(stBox.width)} x ${Math.round(stBox.height)}, ${boxes.length} names, ${trees} of 10 tree names, fit k ${await page.locator('.tg-v3 .gs').getAttribute('data-fit-k')}`)
        await page.screenshot({ path: resolve(SHOTS, `grove-${view}-fit-${size.name}.png`) })
        expect(overlaps(boxes), 'names overlap at the grove fit').toEqual([])
        expect(boxes.filter((b) => !b.inside).map((b) => b.id), 'names cut by the stage edge').toEqual([])
        expect(trees, 'tree names at the grove fit').toBeGreaterThanOrEqual(desk ? 10 : 6)
        // one tree at its fit: its branch names
        await pickTree(page, 'Academic core')
        boxes = await labelBoxes(page)
        const branches = boxes.filter((b) => b.kind === 'branch').length
        console.info(`tree-graph: academic ${view} ${size.name}: ${boxes.length} names, ${branches} of 14 branch names`)
        test.info().annotations.push({ type: `academic ${view} ${size.name}`, description: `${boxes.length} names, ${branches} of 14 branch names` })
        expect(overlaps(boxes), 'names overlap at the tree fit').toEqual([])
        expect(boxes.filter((b) => !b.inside).map((b) => b.id), 'names cut by the stage edge').toEqual([])
        expect(branches, 'branch names at the tree fit').toBeGreaterThanOrEqual(desk ? 14 : 7)
        await page.screenshot({ path: resolve(SHOTS, `academic-${view}-fit-${size.name}.png`) })
        // near: three zoom steps; more skill names, still none overlapping
        const before = boxes.filter((b) => b.kind === 'skill').length
        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: /Zoom in/ }).click()
        await placed(page)
        boxes = await labelBoxes(page)
        const after = boxes.filter((b) => b.kind === 'skill').length
        console.info(`tree-graph: academic ${view} ${size.name} zoomed x2.2: ${after} skill names (fit: ${before})`)
        expect(overlaps(boxes), 'names overlap zoomed in').toEqual([])
        expect(after, 'more skill names when zoomed in').toBeGreaterThan(before)
        await page.screenshot({ path: resolve(SHOTS, `academic-${view}-near-${size.name}.png`) })
        const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }))
        expect(o.sw, 'sideways page scroll').toBeLessThanOrEqual(o.iw + 1)
      })
    }

    test(`${size.name}: a click moves no node, in either view, and the tray fills`, async ({ page, baseURL }) => {
      test.setTimeout(150_000)
      await openTree(page, baseURL, size, 'wheel')
      await pickTree(page, 'Engineering and making')
      for (const view of ['wheel', 'tree'] as const) {
        if (view === 'tree') { await page.getByRole('radio', { name: 'Tree' }).click(); await placed(page) }
        // in a little, so nodes are big enough to aim at (twice on the phone's smaller stage)
        for (let i = 0; i < (desk ? 1 : 2); i++) await page.getByRole('button', { name: /Zoom in/ }).click()
        await placed(page)
        await page.locator('.tg-v3 .gs').scrollIntoViewIfNeeded()
        await page.screenshot({ path: resolve(SHOTS, `click-${view}-${size.name}.png`) })
        const start = await nodeRects(page)
        const nodes = await visibleNodes(page)
        expect(nodes.length, 'whole nodes to click').toBeGreaterThan(3)
        // the node nearest each edge and the middle one: an edge click is what moved the old stage
        const st = (await page.locator('.tg-v3 .gs').boundingBox())!
        const pick = [
          nodes.slice().sort((a, b) => a.y - b.y)[0], nodes.slice().sort((a, b) => b.x - a.x)[0], nodes.slice().sort((a, b) => b.y - a.y)[0],
          nodes.slice().sort((a, b) => a.x - b.x)[0], nodes.slice().sort((a, b) => Math.hypot(a.x - st.x - st.width / 2, a.y - st.y - st.height / 2) - Math.hypot(b.x - st.x - st.width / 2, b.y - st.y - st.height / 2))[0],
        ]
        let worst = 0
        for (const n of [...pick, pick[0]]) {
          await page.mouse.click(n.x, n.y)
          await settle(page)
          const now = await nodeRects(page)
          for (const [id, r] of Object.entries(start)) if (now[id]) worst = Math.max(worst, ...r.map((v, i) => Math.abs(v - now[id][i])))
          await expect(page.locator('.gs-nodes [data-selected="true"]')).toHaveAttribute('data-id', n.id)
          await expect(page.locator('.s3-tray .nd')).toBeVisible()
          // on the phone the node tray is a sheet over the canvas: read it, close it (Esc), then aim at the next node
          if (!desk) { await page.keyboard.press('Escape'); await settle(page) }
        }
        console.info(`tree-graph: ${size.name} ${view}: ${pick.length + 1} clicks, the most any node moved: ${worst.toFixed(2)} px`)
        test.info().annotations.push({ type: `click ${view} ${size.name}`, description: `max node shift ${worst.toFixed(2)} px over ${pick.length + 1} clicks` })
        expect(worst, 'a node moved after a click').toBeLessThanOrEqual(0.5)
      }
    })

    test(`${size.name}: a locked node opens and says what unlocks it; the keyboard walks every node`, async ({ page, baseURL }) => {
      test.setTimeout(150_000)
      await openTree(page, baseURL, size, 'tree')
      await pickTree(page, 'Money')
      for (let i = 0; i < 2; i++) await page.getByRole('button', { name: /Zoom in/ }).click()
      await placed(page)
      let locked = (await visibleNodes(page)).find((n) => n.state === 'locked')
      for (let i = 0; i < 6 && !locked; i++) { await page.getByRole('button', { name: /Pan right/ }).click(); await placed(page); locked = (await visibleNodes(page)).find((n) => n.state === 'locked') }
      expect(locked, 'a locked node in view').toBeTruthy()
      await page.mouse.click(locked!.x, locked!.y)
      await settle(page)
      const tray = page.locator('.nd[data-state="locked"]')
      await expect(tray).toBeVisible()
      await expect(tray).toContainText('LOCKED')
      await expect(tray).toContainText('What unlocks it')
      await expect(tray).toContainText('No evidence yet')
      await page.screenshot({ path: resolve(SHOTS, `locked-open-${size.name}.png`) })
      if (!desk) await page.keyboard.press('Escape')
      // keyboard: one tab stop; Page Down visits every node; arrows move; Enter opens; the focus ring is drawn
      await page.keyboard.press('Escape')
      await settle(page)
      const stop = page.locator('.gs-nodes [tabindex="0"]')
      await expect(stop).toHaveCount(1)
      await stop.focus()
      const total = await page.evaluate(() => document.querySelectorAll('.gs-nodes [data-id]').length)
      const seen = new Set<string>()
      const n = Number(await page.evaluate(() => {
        // every node of the scope, drawn or not: the stage walks the graph order
        return document.querySelector('.tg-v3 .gs svg')?.querySelectorAll('.gs-nodes [data-id]').length ?? 0
      }))
      for (let i = 0; i < Math.max(n, total) + 2; i++) {
        seen.add(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('data-id') ?? ''))
        await page.keyboard.press('PageDown')
      }
      seen.delete('')
      console.info(`tree-graph: ${size.name}: Page Down reached ${seen.size} nodes of Money's ${total} drawn`)
      expect(seen.size, 'Page Down reaches every node').toBeGreaterThanOrEqual(total)
      const ring = await page.evaluate(() => { const a = document.activeElement as Element; return getComputedStyle(a).outlineStyle + ' ' + getComputedStyle(a).outlineWidth })
      expect(ring, 'a focus ring').toMatch(/solid 2px/)
      const from = await page.evaluate(() => document.activeElement?.getAttribute('data-id'))
      await page.keyboard.press('ArrowRight')
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-id'))).not.toBe(from)
      await page.keyboard.press('Enter')
      await settle(page)
      await expect(page.locator('.gs-nodes [data-selected="true"]')).toHaveCount(1)
    })

    test(`${size.name}: Add a skill draws his own skill and says it is kept on this device`, async ({ page, baseURL }) => {
      test.setTimeout(120_000)
      await openTree(page, baseURL, size, 'wheel')
      await page.getByRole('button', { name: /Add a skill/ }).click()
      const form = page.locator('form.nd-addskill')
      await expect(form).toBeVisible()
      await expect(form).toContainText('Kept on this device only')
      await expect(form).toContainText('PLANNED')
      await form.getByLabel('Name').fill('Publishing a weekly post')
      await form.getByLabel('Goal (optional, one sentence)').fill('One post a week until March')
      await page.screenshot({ path: resolve(SHOTS, `add-skill-form-${size.name}.png`) })
      await form.getByRole('button', { name: 'Add the skill' }).click()
      await expect(page.locator('.gs-nodes [data-kind="mine"]')).toHaveCount(1)
      await expect(page.locator('.nd[data-kind="mine"]')).toContainText('0 entries logged')
      await page.locator('.nd[data-kind="mine"]').getByLabel('What you did').fill('Published the first one')
      await page.locator('.nd[data-kind="mine"]').getByRole('button', { name: 'Log an entry' }).click()
      await expect(page.locator('.nd[data-kind="mine"]')).toContainText('1 entry logged')
      await page.screenshot({ path: resolve(SHOTS, `add-skill-done-${size.name}.png`) })
      const stored = await page.evaluate(() => localStorage.getItem('ww.tree.custom.v1'))
      expect(JSON.parse(stored!)[0].log).toHaveLength(1)
    })
  }

  test('1366x768: one pan frame on the full grove, main-thread cost measured', async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    await openTree(page, baseURL, { w: 1366, h: 768 }, 'wheel')
    const st = (await page.locator('.tg-v3 .gs').boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Performance.enable')
    const metric = async () => {
      const r = (await cdp.send('Performance.getMetrics')) as { metrics: { name: string; value: number }[] }
      const m = Object.fromEntries(r.metrics.map((x) => [x.name, x.value]))
      return { task: m.TaskDuration, script: m.ScriptDuration, style: m.RecalcStyleDuration, layout: m.LayoutDuration }
    }
    const FRAMES = 120
    const x0 = st.x + st.width / 2, y0 = st.y + st.height / 2
    // one pointer move per animation frame, the way a hand drags: the move, then wait for the next frame to be painted
    await page.mouse.move(x0, y0)
    await page.mouse.down()
    await page.mouse.move(x0 + 6, y0 + 2)
    await page.evaluate(() => { (window as unknown as { __f: number[] }).__f = [] })
    const a = await metric()
    for (let i = 0; i < FRAMES; i++) {
      await page.mouse.move(x0 + 6 + Math.sin(i / 12) * 160, y0 + 2 + Math.cos(i / 15) * 90)
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => { (window as unknown as { __f: number[] }).__f.push(performance.now()); r() })))
    }
    const b = await metric()
    await page.mouse.up()
    const per = (k: keyof typeof a) => (((b[k] - a[k]) * 1000) / FRAMES)
    // the empty loop: the same round trips with no move, to subtract the cost of measuring
    const c = await metric()
    for (let i = 0; i < FRAMES; i++) await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())))
    const d = await metric()
    const idle = ((d.task - c.task) * 1000) / FRAMES
    const nodes = await page.evaluate(() => document.querySelectorAll('.gs-nodes [data-id]').length)
    const line = `pan on the grove (${nodes} nodes drawn), ${FRAMES} frames: main thread ${per('task').toFixed(2)} ms a frame (script ${per('script').toFixed(2)}, style ${per('style').toFixed(2)}, layout ${per('layout').toFixed(2)}); the same loop with no move ${idle.toFixed(2)} ms; so one pan frame costs about ${(per('task') - idle).toFixed(2)} ms`
    console.info(`tree-graph: ${line}`)
    test.info().annotations.push({ type: 'pan frame', description: line })
    expect(per('task') - idle, 'main-thread cost of one pan frame').toBeLessThan(8)
  })
})
