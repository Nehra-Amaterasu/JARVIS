// The Tree as a graph (28 Nov review). What happy-dom can prove: the layout is a function of the data alone; a click moves nothing (the
// regression of item 3: the old rows stage re-framed the branch on a click within 28 px of an edge, measured before the rebuild as the
// <g> transform going from none to "translate(-367.3,-171.7) scale(1.1500)"); the links are drawn and lit; the names at a view never
// overlap and the selected name always shows; the six states keep their shapes; the keyboard reaches every node.
import { act, createRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '../../../__tests__/ww/_stubs'
import { GraphStage, type StageApi } from '../GraphStage'
import { ROOT, buildGraph, related, type Graph } from '../graph'
import { aabb, boxesHit, drawSet, labelLines, layoutGraph, neighbour, planLabels, type GraphLayout, type Size, type View, type ViewMode } from '../layout'
import { deriveTree, type Derived } from '../ledger'
import { TREES, syntheticTree } from '../model'
import { coreD, glyphD, outlineD } from '../SkillNode'

const NOW = Date.UTC(2026, 10, 29)
let m: ReturnType<typeof mount> | null = null
beforeEach(() => { vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }) })
afterEach(() => { m?.unmount(); m = null; vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-motion') })
const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)))

const derivedOf = (g: Graph): Map<string, Derived> => {
  const out = new Map<string, Derived>()
  for (const t of TREES()) if (g.byId.has(t.id)) for (const [id, d] of deriveTree(t, [], NOW)) out.set(id, d)
  return out
}
/** The view "fit" gives (viewport.fit, with the layout's own pad). */
const fitView = (l: GraphLayout, s: Size): View => {
  const p = l.pad(s)
  const k = Math.min((s.w - 2 * p.x) / l.bounds.w, (s.h - 2 * p.y) / l.bounds.h)
  return { k, x: (s.w - l.bounds.w * k) / 2 - l.bounds.x * k, y: (s.h - l.bounds.h * k) / 2 - l.bounds.y * k }
}
const LAPTOP: Size = { w: 601, h: 462 }   // the canvas tray's stage at 1366 x 768, measured in Chromium on 29 Nov (key row on one line)
const PHONE: Size = { w: 358, h: 350 }

describe('one layout engine, positions from the data alone', () => {
  for (const mode of ['wheel', 'tree'] as ViewMode[]) {
    it(`${mode}: the same data gives the same positions, every time`, () => {
      const a = layoutGraph(buildGraph(TREES(), [], 'all'), mode)
      const b = layoutGraph(buildGraph(TREES(), [], 'all'), mode)
      expect([...a.pos]).toEqual([...b.pos])
      const one = layoutGraph(buildGraph(TREES(), [], 'academic'), mode)
      expect([...one.pos]).toEqual([...layoutGraph(buildGraph(TREES(), [], 'academic'), mode).pos])
    })
  }
  it('no two nodes share a place, in either view', () => {
    for (const mode of ['wheel', 'tree'] as ViewMode[]) for (const scope of ['all', 'academic', 'body']) {
      const l = layoutGraph(buildGraph(TREES(), [], scope), mode)
      const seen = new Set([...l.pos.values()].map((p) => `${Math.round(p.x)},${Math.round(p.y)}`))
      expect(seen.size, `${mode} ${scope}`).toBe(l.pos.size)
    }
  })
  it('the tree view is a real hierarchy: a child sits one column right of its parent; the wheel puts depth on the radius', () => {
    const g = buildGraph(TREES(), [], 'academic')
    const tl = layoutGraph(g, 'tree')
    const wl = layoutGraph(g, 'wheel')
    for (const n of g.nodes) {
      if (!n.parent) continue
      expect(tl.pos.get(n.id)!.x).toBeGreaterThan(tl.pos.get(n.parent)!.x)
      const r = (id: string) => Math.hypot(wl.pos.get(id)!.x, wl.pos.get(id)!.y)
      expect(r(n.id)).toBeGreaterThan(r(n.parent))
    }
  })
  it('the grove holds all ten trees, 113 branches and every skill under one root', () => {
    const g = buildGraph(TREES(), [], 'all')
    expect(g.root).toBe(ROOT)
    expect(g.nodes.filter((n) => n.kind === 'tree')).toHaveLength(10)
    expect(g.nodes.filter((n) => n.kind === 'branch')).toHaveLength(113)
    expect(g.nodes.filter((n) => n.kind === 'skill')).toHaveLength(TREES().reduce((s, t) => s + t.nodes.length, 0))
    console.info(`graph: the grove has ${g.nodes.length} nodes, ${g.nodes.length - 1} parent edges and ${g.links.length} links`)
  })
})

describe('links between skills', () => {
  it('the grove carries every authored link; one tree carries those with both ends in it', () => {
    const all = buildGraph(TREES(), [], 'all')
    expect(all.links.length).toBeGreaterThanOrEqual(30)
    expect(all.links.some((l) => l.from.split('/')[0] !== l.to.split('/')[0]), 'a link across trees').toBe(true)
    const ac = buildGraph(TREES(), [], 'academic')
    expect(ac.links.length).toBeGreaterThan(0)
    expect(ac.links.every((l) => l.from.startsWith('academic/') && l.to.startsWith('academic/'))).toBe(true)
  })
  it('a selection lights its parent, its children and both ends of its links', () => {
    const g = buildGraph(TREES(), [], 'all')
    const l = g.links.find((x) => x.from === 'engineering/electronics/ohm-and-kirchhoff')!
    const r = related(g, l.from)
    expect(r.has(l.to)).toBe(true)
    expect(r.has('engineering/electronics/transistors-and-op-amps')).toBe(true)   // its child in the chain
    expect(r.has('engineering/embedded/pins-and-timers')).toBe(true)              // a skill that uses it
  })
  it('the stage draws links as their own quieter path and lights the selected one', () => {
    const g = buildGraph(TREES(), [], 'academic')
    const apiRef = createRef<StageApi | null>() as { current: StageApi | null }
    const id = 'academic/probability/random-variables'
    m = mount(<GraphStage graph={g} mode="tree" derived={derivedOf(g)} ledgerState="waiting" selected={id} onSelect={() => {}} apiRef={apiRef} initialView={{ x: 40, y: 20, k: 0.6 }} initialSize={LAPTOP} />)
    expect(m.container.querySelectorAll('.ge-link').length).toBeGreaterThanOrEqual(1)
    expect(m.container.querySelector('.ge-link.ge-hl')?.getAttribute('d')).toBeTruthy()
    expect(m.container.querySelector('.ge-tree.ge-hl')?.getAttribute('d')).toBeTruthy()
    expect(m.container.querySelector('[data-id="academic/calculus/integrals-and-series"]')?.getAttribute('data-related')).toBe('true')
  })
})

/** Every drawn node's transform, by id. */
const places = (root: HTMLElement) => new Map([...root.querySelectorAll('.gs-nodes [data-id]')].map((e) => [e.getAttribute('data-id')!, e.getAttribute('transform')]))

describe('a click selects and opens; it moves nothing (item 3)', () => {
  for (const mode of ['wheel', 'tree'] as ViewMode[]) {
    it(`${mode}: clicks on nodes at the middle, at the very edge and on a branch leave every node and the canvas where they were`, async () => {
      document.documentElement.setAttribute('data-motion', 'calm')   // any camera call would land at once, so the test cannot miss it
      const g = buildGraph(TREES(), [], 'academic')
      const derived = derivedOf(g)
      const apiRef = createRef<StageApi | null>() as { current: StageApi | null }
      const l = layoutGraph(g, mode)
      const view = fitView(l, LAPTOP)
      const opened: string[] = []
      function Host() {
        const [sel, setSel] = useState<string | null>(null)
        return <GraphStage graph={g} mode={mode} derived={derived} ledgerState="waiting" selected={sel} onSelect={(id) => { opened.push(id); setSel(id) }} apiRef={apiRef} initialView={view} initialSize={LAPTOP} />
      }
      m = mount(<Host />)
      await wait(40)
      const world = m.container.querySelector('.gs-svg > g')!
      const before = world.getAttribute('transform')
      expect(before, 'the known view was applied').toContain('translate')
      const nodesBefore = places(m.container)
      // the node nearest each stage edge (screen x or y within 28 px is what re-framed the old stage), the middle one, and a branch
      const screen = (id: string) => { const p = l.pos.get(id)!; return { x: p.x * view.k + view.x, y: p.y * view.k + view.y } }
      const skills = g.nodes.filter((n) => n.kind === 'skill').map((n) => n.id)
      const by = (f: (s: { x: number; y: number }) => number) => skills.slice().sort((a, b) => f(screen(a)) - f(screen(b)))[0]
      const picks = [by((s) => s.y), by((s) => -s.x), by((s) => -s.y), by((s) => s.x), by((s) => Math.hypot(s.x - LAPTOP.w / 2, s.y - LAPTOP.h / 2)), g.nodes.find((n) => n.kind === 'branch')!.id, g.root]
      for (const id of picks) {
        const el = m.container.querySelector<SVGElement>(`.gs-nodes [data-id="${id}"]`)!
        expect(el, id).toBeTruthy()
        await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
        await wait(30)
        expect(world.getAttribute('transform'), `the canvas moved after a click on ${id}`).toBe(before)
        const now = places(m.container)
        for (const [nid, t] of nodesBefore) if (now.has(nid)) expect(now.get(nid), `${nid} moved after a click on ${id}`).toBe(t)
        expect(m.container.querySelector('.gs-nodes [data-selected="true"]')?.getAttribute('data-id')).toBe(id)
      }
      expect(opened).toEqual(picks)
    })
  }
  it('the same graph with another node selected draws every node at the same place', () => {
    const g = buildGraph(TREES(), [], 'all')
    const derived = derivedOf(g)
    const apiRef = createRef<StageApi | null>() as { current: StageApi | null }
    const draw = (sel: string | null) => {
      m = mount(<GraphStage graph={g} mode="wheel" derived={derived} ledgerState="waiting" selected={sel} onSelect={() => {}} apiRef={apiRef} initialView={{ x: 300, y: 280, k: 0.2 }} initialSize={LAPTOP} />)
      const p = places(m.container)
      m.unmount(); m = null
      return p
    }
    const a = draw(null)
    const b = draw('money/saving/a-goal-reached')
    for (const [id, t] of a) if (b.has(id)) expect(b.get(id), id).toBe(t)
  })
})

describe('names at every zoom (item 4)', () => {
  const nonOverlap = (labels: ReturnType<typeof planLabels>) => {
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
      if (labels[i].pinned && labels[j].pinned) continue
      expect(boxesHit(labels[i].box, labels[j].box), `${labels[i].id} overlaps ${labels[j].id}`).toBe(false)
    }
  }
  const inside = (labels: ReturnType<typeof planLabels>, v: View, s: Size) => {
    for (const l of labels) {
      if (l.pinned) continue
      const b = aabb(l.box)
      expect(b.x0 + v.x >= 0 && b.x1 + v.x <= s.w && b.y0 + v.y >= 0 && b.y1 + v.y <= s.h, `${l.id} leaves the stage`).toBe(true)
    }
  }
  for (const size of [LAPTOP, PHONE]) for (const mode of ['wheel', 'tree'] as ViewMode[]) {
    it(`${mode} at ${size.w} px: at the fit zoom one tree shows its name, its branch names, and no two names meet`, () => {
      const g = buildGraph(TREES(), [], 'academic')
      const l = layoutGraph(g, mode)
      const v = fitView(l, size)
      const labels = planLabels(g, l, v, size, { among: drawSet(l, v, size) })
      nonOverlap(labels)
      inside(labels, v, size)
      const branches = g.nodes.filter((n) => n.kind === 'branch').map((n) => n.id)
      const shown = labels.filter((x) => branches.includes(x.id)).length
      console.info(`labels: academic ${mode} at ${size.w} x ${size.h}, fit k ${v.k.toFixed(3)}: ${labels.length} names, ${shown} of ${branches.length} branch names`)
      expect(labels.length).toBeGreaterThan(0)
      if (size === LAPTOP) expect(shown, 'every branch name at the laptop fit').toBe(branches.length)
      else expect(shown, 'most branch names on the phone').toBeGreaterThanOrEqual(Math.ceil(branches.length / 2))
    })
    it(`${mode} at ${size.w} px: the grove at the fit zoom names the trees, and nothing overlaps`, () => {
      const g = buildGraph(TREES(), [], 'all')
      const l = layoutGraph(g, mode)
      const v = fitView(l, size)
      const labels = planLabels(g, l, v, size, { among: drawSet(l, v, size) })
      nonOverlap(labels)
      inside(labels, v, size)
      const treesShown = labels.filter((x) => g.byId.get(x.id)?.kind === 'tree').length
      console.info(`labels: grove ${mode} at ${size.w} x ${size.h}, fit k ${v.k.toFixed(3)}: ${labels.length} names, ${treesShown} of 10 tree names`)
      expect(treesShown, 'tree names at the grove fit').toBeGreaterThanOrEqual(size === LAPTOP ? 10 : 6)
    })
  }
  it('more names appear as you zoom in, and a crowded selected node still shows its own', () => {
    const g = buildGraph(TREES(), [], 'all')
    const l = layoutGraph(g, 'wheel')
    const v = fitView(l, LAPTOP)
    const far = planLabels(g, l, v, LAPTOP)
    // zoom in steps around one skill of the outer rings: the count of skill names in view grows with the zoom
    const at = l.pos.get('engineering/web/scripts-and-requests')!
    const around = (k: number): View => ({ k, x: LAPTOP.w / 2 - at.x * k, y: LAPTOP.h / 2 - at.y * k })
    const skillsAt = (vv: View) => planLabels(g, l, vv, LAPTOP).filter((x) => g.byId.get(x.id)!.kind === 'skill').length
    const steps = [1, 2, 4, 8].map((f) => skillsAt(around(v.k * f)))
    const skillsFar = far.filter((x) => g.byId.get(x.id)!.kind === 'skill').length
    console.info(`labels: grove wheel, ${far.length} names at fit (${skillsFar} skills); skill names round one skill at x1, x2, x4, x8 of fit: ${steps.join(', ')}`)
    expect(steps[3]).toBeGreaterThan(steps[0])
    expect(steps[2]).toBeGreaterThanOrEqual(steps[1])
    const crowded = 'academic/calculus/derivatives-and-rates'
    const pinned = planLabels(g, l, v, LAPTOP, { pinned: [crowded] })
    expect(pinned.find((x) => x.id === crowded)?.pinned).toBe(true)
    nonOverlap(pinned)
  })
  it('the stage draws the planned names in a layer of their own, 12 px, never inside the zoomed group', () => {
    const g = buildGraph(TREES(), [], 'academic')
    const apiRef = createRef<StageApi | null>() as { current: StageApi | null }
    const l = layoutGraph(g, 'tree')
    m = mount(<GraphStage graph={g} mode="tree" derived={derivedOf(g)} ledgerState="waiting" selected={null} onSelect={() => {}} apiRef={apiRef} initialView={fitView(l, LAPTOP)} initialSize={LAPTOP} />)
    const texts = [...m.container.querySelectorAll('.gs-labels text')]
    expect(texts.length).toBeGreaterThan(14)
    expect(m.container.querySelector('.gs-svg > g:first-of-type text'), 'a name inside the zoomed world group').toBeNull()
    expect(texts.every((t) => (t as SVGElement).style.fontSize >= '12px')).toBe(true)
  })
})

describe('the keyboard reaches every node', () => {
  it('Page Down walks every node of a tree once, in order, and comes back to the root', async () => {
    const g = buildGraph(TREES(), [], 'money')
    const apiRef = createRef<StageApi | null>() as { current: StageApi | null }
    m = mount(<GraphStage graph={g} mode="wheel" derived={derivedOf(g)} ledgerState="waiting" selected={null} onSelect={() => {}} apiRef={apiRef} initialView={fitView(layoutGraph(g, 'wheel'), LAPTOP)} initialSize={LAPTOP} />)
    const stop = () => m!.container.querySelector<SVGElement>('.gs-nodes [tabindex="0"]')!
    expect(m.container.querySelectorAll('.gs-nodes [tabindex="0"]')).toHaveLength(1)
    const seen: string[] = []
    for (let i = 0; i < g.nodes.length; i++) {
      seen.push(stop().getAttribute('data-id')!)
      await act(async () => { stop().dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true })) })
    }
    expect(new Set(seen).size).toBe(g.nodes.length)
    expect(stop().getAttribute('data-id')).toBe(g.root)
  })
  it('arrows go to the nearest node in that direction', () => {
    const g = buildGraph(TREES(), [], 'academic')
    const l = layoutGraph(g, 'tree')
    const pts = [...l.pos].map(([id, p]) => ({ id, x: p.x, y: p.y }))
    const seed = 'academic/calculus/limits-and-continuity'
    expect(neighbour(pts, l.pos.get(seed)!, seed, 'right')).toBe('academic/calculus/derivatives-and-rates')
    expect(neighbour(pts, l.pos.get(seed)!, seed, 'left')).toBe('academic/calculus')
  })
})

describe('the full grove stays light', () => {
  it('at the fit zoom the grove draws every node as one element and every edge kind as one path', () => {
    const g = buildGraph(TREES(), [], 'all')
    const apiRef = createRef<StageApi | null>() as { current: StageApi | null }
    const l = layoutGraph(g, 'wheel')
    m = mount(<GraphStage graph={g} mode="wheel" derived={derivedOf(g)} ledgerState="waiting" selected={null} onSelect={() => {}} apiRef={apiRef} initialView={fitView(l, { w: 846, h: 560 })} initialSize={{ w: 846, h: 560 }} />)
    const svg = m.container.querySelector('svg.gs-svg')!
    const dom = svg.querySelectorAll('*').length
    console.info(`graph: grove wheel at fit, ${g.nodes.length} nodes, ${dom} drawn DOM elements`)
    expect(svg.querySelectorAll('.gs-edges path').length).toBeLessThanOrEqual(5)
    expect(dom).toBeLessThan(g.nodes.length * 2 + 200)
  })
  it('a 300-node tree zoomed in draws only what is near the view', () => {
    const t = syntheticTree(20, 15)
    const g = buildGraph([t], [], 'synthetic')
    const l = layoutGraph(g, 'tree')
    const near = drawSet(l, { x: 0, y: 0, k: 2.4 }, LAPTOP)
    expect(near.size).toBeLessThan(g.nodes.length / 2)
  })
})

describe('six states, told apart by shape and glyph', () => {
  const states = ['locked', 'open', 'progress', 'claimed', 'evidenced', 'stale'] as const
  it('each state has its own drawing on every tier (compact form), so colour is never the only cue', () => {
    for (const tier of [1, 2, 3] as const) expect(new Set(states.map((s) => outlineD(tier) + glyphD(tier, s))).size, `tier ${tier}`).toBe(6)
  })
  it('the full form fills a core for progress, evidenced and stale only', () => {
    expect(states.filter((s) => coreD(2, s) !== '')).toEqual(['progress', 'evidenced', 'stale'])
  })
  it('labels wrap at spaces and are never cut or ellipsised', () => {
    for (const tr of TREES()) for (const n of tr.nodes) {
      const lines = labelLines(n.name, 22)
      expect(lines.join(' ')).toBe(n.name.replace(/\s+/g, ' '))
      expect(lines.join('')).not.toContain('…')
    }
  })
})
