// The one layout engine of the Tree (28 Nov review). Positions come from the graph alone: the same graph always gives the same
// positions, and selection, hover, focus, zoom and evidence never feed them (so a click can never move a node). Two views over the
// same nodes:
//   WHEEL  radial: the trees (or one tree's branches) are sectors, depth is the radius; the branch names sit on the rim.
//   TREE   a left-to-right hierarchy: the root at the left, real parent-to-child edges fanning right, one row per branch chain.
// Both are a tidy tree: every leaf gets the next slot in preorder, an inner node sits at the middle of its children's slots.
// Labels are planned in SCREEN space for the zoom in hand (planLabels): names stay 12 px at every zoom, the most important first,
// and a name that would overlap another name or a node is left out, never drawn into mush. Pure: no DOM.
import { degree, type GNode, type Graph } from './graph'
import { RADIUS } from './SkillNode'

export type ViewMode = 'wheel' | 'tree'
export interface Box { x: number; y: number; w: number; h: number }
export interface Pt { x: number; y: number }
export interface View { x: number; y: number; k: number }
export interface Size { w: number; h: number }

/** Tree view: 180 units between skill columns. A 22-character name (145 px at 12 px) clears the next node from zoom 1.1, and one tree
 *  still fits a 358 px phone stage at k 0.29, where a 52-unit row is the 15 px a one-line branch name needs (200 gave k 0.24: 5 of 14). */
export const COLX = 180
/** Tree view: the column of a tree or a branch. Its name (at most 18 characters a line, 126 px) is to its left and must clear the mark
 *  of the column before it at the fit zoom: a name of w px needs k > (w + 11) / (GROUP_COLX - 24), and with 360 a 16-letter branch name
 *  (112 px) clears it from k 0.37 while one tree fits at k 0.42 on the 617 px laptop stage (300 failed: k 0.444 needed 0.45). */
export const GROUP_COLX = 360
/** Tree view: one branch chain a row; 52 units fits a two-line name (30 px) between rows at zoom 1. */
export const ROWY = 52
/** Wheel: 140 units between rings; a skill name of two lines (30 px) under a 34 px hexagon still clears the next ring at zoom 1. */
export const RING = 140
/** Wheel: the arc the branch ring leaves per slot (all ten trees: 48 units, about 2.8 hexagons; one tree: 64). */
const ARC_ALL = 48
const ARC_ONE = 64
/** Empty slots between two trees, so a sector reads as one group. */
const GAP_SLOTS = 1.5

/** Radius of a node's mark in layout units (also its label offset and its obstacle). */
export function nodeR(n: GNode, g: Graph): number {
  if (n.kind === 'skill') return RADIUS[n.node!.tier]
  if (n.kind === 'mine') return 14
  if (n.id === g.root) return 24
  if (n.kind === 'tree') return 18
  if (n.kind === 'branch') return 6   // a junction, not a destination: at 9 its dark dot outweighed the skills it holds (picture, 29 Nov)
  return 24
}

export interface GraphLayout {
  mode: ViewMode
  pos: ReadonlyMap<string, Pt>
  /** Angle (radians) of a node's slot in the wheel; 0 in the tree view. */
  angle: ReadonlyMap<string, number>
  bounds: Box
  /** The wheel's outermost ring radius (0 in the tree view): the branch names sit just outside it. */
  rim: number
  /** The wheel's arc per leaf slot at the rim (layout units); a tree's name goes on the rim while a slot is under 18 screen px. */
  slotArc: number
  /** Screen px kept round the bounds by "fit", so the names at the rim or the edge have room. */
  pad: (size: Size) => { x: number; y: number }
}

/** Leaf slots in preorder, with a gap between the trees of the grove; an inner node gets the middle of its children. */
function slots(g: Graph): { slot: Map<string, number>; n: number } {
  const slot = new Map<string, number>()
  let next = 0
  const visit = (id: string): number => {
    const n = g.byId.get(id)!
    if (!n.children.length) { const s = next; next += 1; slot.set(id, s); return s }
    const kids = n.children.map((c, i) => {
      if (i > 0 && n.id === g.root && g.scope === 'all') next += GAP_SLOTS
      return visit(c)
    })
    const s = (kids[0] + kids[kids.length - 1]) / 2
    slot.set(id, s)
    return s
  }
  if (g.byId.has(g.root)) visit(g.root)
  return { slot, n: Math.max(1, next) }
}

export function layoutGraph(g: Graph, mode: ViewMode): GraphLayout {
  const { slot, n } = slots(g)
  const pos = new Map<string, Pt>()
  const angle = new Map<string, number>()
  let rim = 0
  const groupDepth = g.scope === 'all' ? 2 : 1
  if (mode === 'tree') {
    // a tree or branch column is wider (GROUP_COLX): its name sits to its left, end-anchored, and must clear the column before it
    // (measured 29 Nov: with 200 everywhere the two middle branch names of a tree met the root's mark at the fit zoom)
    const colX = (d: number) => Math.min(d, groupDepth) * GROUP_COLX + Math.max(0, d - groupDepth) * COLX
    for (const node of g.nodes) {
      const s = slot.get(node.id)
      if (s === undefined) continue
      pos.set(node.id, { x: colX(node.depth), y: Math.round(s * ROWY) })
      angle.set(node.id, 0)
    }
  } else {
    const all = g.scope === 'all'
    // the branch ring is the densest ring: its radius is set so each slot keeps its arc
    const branchDepth = all ? 2 : 1
    const rb = Math.max(all ? 700 : 150, (n * (all ? ARC_ALL : ARC_ONE)) / (2 * Math.PI))
    const radius = (d: number) => (d === 0 ? 0 : d < branchDepth ? rb * 0.5 : rb + RING * (d - branchDepth))
    for (const node of g.nodes) {
      const s = slot.get(node.id)
      if (s === undefined) continue
      const a = -Math.PI / 2 + (2 * Math.PI * (s + 0.5)) / n
      const r = radius(node.depth)
      rim = Math.max(rim, r)
      pos.set(node.id, { x: Math.round(r * Math.cos(a) * 10) / 10, y: Math.round(r * Math.sin(a) * 10) / 10 })
      angle.set(node.id, a)
    }
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [id, p] of pos) {
    const r = nodeR(g.byId.get(id)!, g)
    x0 = Math.min(x0, p.x - r); y0 = Math.min(y0, p.y - r); x1 = Math.max(x1, p.x + r); y1 = Math.max(y1, p.y + r)
  }
  if (!Number.isFinite(x0)) { x0 = -50; y0 = -50; x1 = 50; y1 = 50 }
  const bounds = { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
  const rimR = mode === 'wheel' ? rim + 22 : 0
  let pad: (s: Size) => { x: number; y: number }
  if (mode === 'wheel') {
    // the rim names reach out along their spokes: fit keeps exactly the room the longest of them needs on each axis (its length times
    // the cosine or sine of its angle, plus half its thickness), so the names at the top, bottom and sides are whole at the fit zoom.
    // A phone stage cannot give that much: there the pad stops at 30 % of the short side and the names that do not fit wait for a zoom.
    let ex = 0, ey = 0
    for (const n of g.nodes) {
      if (!(n.kind === 'branch' || (n.kind === 'tree' && g.scope === 'all'))) continue
      const t = angle.get(n.id) ?? 0
      const lines = labelLines(n.name, 18)
      const w = Math.max(...lines.map((s) => s.length)) * CHAR_W * 1.06 * (n.kind === 'tree' ? 13 / 12 : 1) + 2 + 4   // the planner's 2 px of air each end
      const h = lines.length * lineH(n.kind === 'tree' ? 13 : 12)
      ex = Math.max(ex, w * Math.abs(Math.cos(t)) + (h / 2) * Math.abs(Math.sin(t)))
      ey = Math.max(ey, w * Math.abs(Math.sin(t)) + (h / 2) * Math.abs(Math.cos(t)))
    }
    pad = (s: Size) => { const cap = Math.min(s.w, s.h) * 0.3; return { x: Math.min(cap, ex + 12), y: Math.min(cap, ey + 12) } }
  } else {
    // a phone stage (334 px at 390) keeps 10 %: one tree then fits at k 0.28, where a 52-unit row is the 14.5 px a branch name needs
    pad = (s: Size) => ({ x: Math.min(160, Math.max(32, s.w * (s.w < 500 ? 0.1 : 0.16))), y: 20 })
  }
  return { mode, pos, angle, bounds, rim: rimR, slotArc: mode === 'wheel' ? (2 * Math.PI * rimR) / n : 0, pad }
}

const f = (v: number) => Math.round(v * 10) / 10

/** The path of a parent-to-child edge: a horizontal S in the tree view, a radial curve in the wheel (straight along one spoke). */
export function edgeD(l: GraphLayout, from: string, to: string): string {
  const a = l.pos.get(from)
  const b = l.pos.get(to)
  if (!a || !b) return ''
  if (l.mode === 'tree') {
    if (Math.abs(a.y - b.y) < 0.5) return `M${f(a.x)},${f(a.y)}H${f(b.x)}`
    const mx = (a.x + b.x) / 2
    return `M${f(a.x)},${f(a.y)}C${f(mx)},${f(a.y)} ${f(mx)},${f(b.y)} ${f(b.x)},${f(b.y)}`
  }
  const ra = Math.hypot(a.x, a.y)
  const rb = Math.hypot(b.x, b.y)
  const aa = l.angle.get(from) ?? 0
  const ab = l.angle.get(to) ?? 0
  if (ra < 1 || Math.abs(aa - ab) < 1e-6) return `M${f(a.x)},${f(a.y)}L${f(b.x)},${f(b.y)}`
  const rm = (ra + rb) / 2
  return `M${f(a.x)},${f(a.y)}C${f(rm * Math.cos(aa))},${f(rm * Math.sin(aa))} ${f(rm * Math.cos(ab))},${f(rm * Math.sin(ab))} ${f(b.x)},${f(b.y)}`
}

/** The path of a link between skills: a quieter arc, bowed to the right in the tree view and through the middle in the wheel. */
export function linkD(l: GraphLayout, from: string, to: string): string {
  const a = l.pos.get(from)
  const b = l.pos.get(to)
  if (!a || !b) return ''
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const c = l.mode === 'tree'
    ? { x: Math.max(a.x, b.x) + 60 + Math.abs(a.y - b.y) * 0.12, y: my }
    : { x: mx * 0.3, y: my * 0.3 }
  return `M${f(a.x)},${f(a.y)}Q${f(c.x)},${f(c.y)} ${f(b.x)},${f(b.y)}`
}

/** The nodes to put in the DOM at a view: those inside the visible box padded by most of a stage, plus the ones the keyboard needs. */
export function drawSet(l: GraphLayout, view: View, size: Size, keep: readonly (string | null)[] = []): Set<string> {
  const k = view.k || 1
  const pad = Math.max(160, (0.75 * Math.max(size.w, size.h)) / k)
  const bx = -view.x / k - pad
  const by = -view.y / k - pad
  const bw = size.w / k + 2 * pad
  const bh = size.h / k + 2 * pad
  const out = new Set<string>()
  for (const [id, p] of l.pos) if (p.x >= bx && p.x <= bx + bw && p.y >= by && p.y <= by + bh) out.add(id)
  for (const id of keep) if (id && l.pos.has(id)) out.add(id)
  return out
}

export type Dir = 'left' | 'right' | 'up' | 'down'

/** The nearest point in a direction (distance along the key's axis plus twice the drift off it, within about 70 degrees). */
export function neighbour(points: readonly { id: string; x: number; y: number }[], from: { x: number; y: number }, fromId: string, dir: Dir): string | null {
  let best: string | null = null
  let bestCost = Infinity
  for (const p of points) {
    if (p.id === fromId) continue
    const dx = p.x - from.x
    const dy = p.y - from.y
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy
    if (along <= 1) continue
    const drift = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx)
    if (drift > along * 2.5) continue
    const cost = along + 2 * drift
    if (cost < bestCost) { bestCost = cost; best = p.id }
  }
  return best
}

/** Label lines for a name: at most `max` characters a line, breaking at spaces; a long word is split, nothing is cut or ellipsised. */
export function labelLines(name: string, max = 20): string[] {
  const out: string[] = []
  let cur = ''
  for (const w of name.trim().split(/\s+/).filter(Boolean)) {
    for (let i = 0; i < w.length; i += max) {
      const t = w.slice(i, i + max)
      const next = cur ? `${cur} ${t}` : t
      if (next.length <= max) cur = next
      else { out.push(cur); cur = t }
    }
  }
  if (cur) out.push(cur)
  return out.length ? out : ['']
}

// ---- labels --------------------------------------------------------------------------------------------------------------------

/** 12 px Inter averages about 5.9 px a glyph; 6.6 leaves room for capitals and wide letters without measuring the DOM. */
export const CHAR_W = 6.6
export const LINE_H = 15
/** The line box of a name at a font size: the real glyph box of Inter, ascent plus descent, 1.21 em (14.5 px at 12 px). A fixed 14 px
 *  under-counted a 13 px tree name and two names touched on screen; 15 px made a phone's 14.98 px rows refuse every other name
 *  (both measured 29 Nov). */
export const lineH = (size: number): number => size * 1.21
/** The obstacle a node is for a label: its mark at this zoom, never under 3 px, plus a 2 px gap. */
const markR = (r: number, k: number) => Math.max(3, r * k) + 2

/** An oriented box: centre, half width and height, angle (radians). */
export interface OBox { cx: number; cy: number; hw: number; hh: number; a: number }

export interface PlacedLabel {
  id: string
  lines: string[]
  /** The anchor point in label-layer coordinates (screen px minus the view translation). */
  x: number
  y: number
  /** Degrees, for the SVG rotate. */
  deg: number
  anchor: 'start' | 'middle' | 'end'
  size: number
  weight: number
  kind: 'node' | 'group' | 'rim'
  box: OBox
  pinned: boolean
}

export interface LabelOpts {
  /** Shown whatever the room: the selected, hovered and focused node, in that order. */
  pinned?: readonly (string | null)[]
  /** Only these ids are candidates (the drawn set); all when absent. */
  among?: ReadonlySet<string>
}

const corners = (b: OBox): [number, number][] => {
  const c = Math.cos(b.a), s = Math.sin(b.a)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [b.cx + u * b.hw * c - v * b.hh * s, b.cy + u * b.hw * s + v * b.hh * c])
}
export const aabb = (b: OBox) => {
  const cs = corners(b)
  const xs = cs.map((p) => p[0]); const ys = cs.map((p) => p[1])
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}
/** Separating-axis test of two oriented boxes. */
export function boxesHit(p: OBox, q: OBox): boolean {
  const cp = corners(p), cq = corners(q)
  for (const b of [p, q]) for (const a of [b.a, b.a + Math.PI / 2]) {
    const ax = Math.cos(a), ay = Math.sin(a)
    let pmin = Infinity, pmax = -Infinity, qmin = Infinity, qmax = -Infinity
    for (const [x, y] of cp) { const d = x * ax + y * ay; pmin = Math.min(pmin, d); pmax = Math.max(pmax, d) }
    for (const [x, y] of cq) { const d = x * ax + y * ay; qmin = Math.min(qmin, d); qmax = Math.max(qmax, d) }
    if (pmax <= qmin || qmax <= pmin) return false
  }
  return true
}
const boxHitsCircle = (b: OBox, x: number, y: number, r: number): boolean => {
  const c = Math.cos(-b.a), s = Math.sin(-b.a)
  const dx = x - b.cx, dy = y - b.cy
  const lx = dx * c - dy * s, ly = dx * s + dy * c
  const qx = Math.max(-b.hw, Math.min(b.hw, lx)), qy = Math.max(-b.hh, Math.min(b.hh, ly))
  return (lx - qx) ** 2 + (ly - qy) ** 2 < r * r
}

/** A uniform grid of 64 px cells over the label layer, so each candidate checks only its neighbours. */
class Grid<T> {
  private cells = new Map<string, T[]>()
  private cell = 64
  private keys(x0: number, y0: number, x1: number, y1: number): string[] {
    const out: string[] = []
    for (let i = Math.floor(x0 / this.cell); i <= Math.floor(x1 / this.cell); i++) for (let j = Math.floor(y0 / this.cell); j <= Math.floor(y1 / this.cell); j++) out.push(`${i},${j}`)
    return out
  }
  add(x0: number, y0: number, x1: number, y1: number, v: T) { for (const key of this.keys(x0, y0, x1, y1)) (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(v) }
  near(x0: number, y0: number, x1: number, y1: number): Set<T> { const out = new Set<T>(); for (const key of this.keys(x0, y0, x1, y1)) for (const v of this.cells.get(key) ?? []) out.add(v); return out }
}

type Spot = Omit<PlacedLabel, 'pinned'>

/** The places a node's label may take at zoom k, best first, before any collision: lines, anchor, font and box (label-layer px). */
export function labelSpots(n: GNode, g: Graph, l: GraphLayout, k: number): Spot[] {
  const p = l.pos.get(n.id)
  if (!p) return []
  const isRoot = n.id === g.root
  const size = isRoot ? 14 : n.kind === 'tree' ? 13 : 12
  const weight = isRoot || n.kind === 'tree' || n.kind === 'branch' ? 600 : 500
  const wide = (weight >= 600 ? 1.06 : 1) * (size / 12) * CHAR_W
  const r = nodeR(n, g)
  const sx = p.x * k
  const sy = p.y * k
  const m = markR(r, k)
  const LH = lineH(size)
  const kindOf: PlacedLabel['kind'] = n.kind === 'skill' || n.kind === 'mine' ? 'node' : 'group'
  const spot = (lines: string[], ax: number, ay: number, a: number, anchor: PlacedLabel['anchor'], kind: PlacedLabel['kind'] = kindOf): Spot => {
    const w = Math.max(...lines.map((s) => s.length)) * wide + 2
    const h = lines.length * LH
    const dir = anchor === 'start' ? 1 : anchor === 'end' ? -1 : 0
    // the box keeps 2 px of air at each end beyond the estimate: a short word's real glyphs ran 2 px past it and met the name beside it
    // (measured in Chromium, 29 Nov: "Web" and "Engineering and making" at the grove's fit)
    return { id: n.id, lines, x: ax, y: ay, deg: (a * 180) / Math.PI, anchor, size, weight, kind, box: { cx: ax + dir * (w / 2) * Math.cos(a), cy: ay + dir * (w / 2) * Math.sin(a), hw: w / 2 + 2, hh: h / 2, a } }
  }
  // in the grove's wheel a tree's own mark sits on a small inner ring where ten names cannot fit side by side, so while a slot is under
  // 18 px on screen the tree's name goes on the rim at the middle of its sector (in front of that spoke's branch name); once there is
  // room it goes back under its mark and the branch names take the whole rim
  const treeOnRim = l.mode === 'wheel' && n.kind === 'tree' && !isRoot && l.slotArc * k < 18
  if (l.mode === 'wheel' && (n.kind === 'branch' || treeOnRim)) {
    // the name on the rim, along its spoke; the left half is turned 180 degrees so it still reads left to right
    const lines = labelLines(n.name, 18)
    const t = l.angle.get(n.id) ?? 0
    const R = l.rim * k + 6
    const right = Math.cos(t) >= -1e-9
    return [spot(lines, R * Math.cos(t), R * Math.sin(t), right ? t : t + Math.PI, right ? 'start' : 'end', 'rim')]
  }
  if (l.mode === 'wheel') {
    // under the mark, else over it, else beside it (a chosen node at the stage's edge on a phone ran its name off the stage, 29 Nov)
    const lines = labelLines(n.name, 22)
    const h = lines.length * LH
    return [spot(lines, sx, sy + m + 1 + h / 2, 0, 'middle'), spot(lines, sx, sy - m - 1 - h / 2, 0, 'middle'), spot(lines, sx + m + 4, sy, 0, 'start'), spot(lines, sx - m - 4, sy, 0, 'end')]
  }
  if (n.kind === 'skill' || n.kind === 'mine') {
    // to the right; a name the stage's right edge would cut (the last column, a chosen node by the zoom keys) may sit to the left
    const lines = labelLines(n.name, 22)
    return [spot(lines, sx + m + 4, sy, 0, 'start'), spot(lines, sx - m - 4, sy, 0, 'end')]
  }
  const lines = labelLines(n.name, 18)
  if (isRoot) {
    // the root of the tree view sits at the left edge, level with the middle rows: its name goes to its left when the margin holds it,
    // else it stands upright in the margin (a name above or below it met the middle branch names, measured 29 Nov at 617 px)
    return [spot(lines, sx - m - 4, sy, 0, 'end'), spot(lines, sx - m - 4 - (lines.length * LH) / 2, sy, -Math.PI / 2, 'middle')]
  }
  // a tree or a branch: to its left. A tree level with the root's mark (the middle of the grove) runs into that mark, so it may also sit
  // a line higher or lower on the same side, or above its own mark (measured 29 Nov at 601 px: "Social skills" had no other place)
  const h = lines.length * LH
  return [spot(lines, sx - m - 4, sy, 0, 'end'), ...(n.kind === 'tree' ? [
    spot(lines, sx - m - 4, sy - h / 2 - m, 0, 'end'), spot(lines, sx - m - 4, sy + h / 2 + m, 0, 'end'), spot(lines, sx, sy - m - 2 - h / 2, 0, 'middle'),
  ] : [])]
}

/** The best place of a node's label, before any collision. */
export const labelFor = (n: GNode, g: Graph, l: GraphLayout, k: number): Spot | null => labelSpots(n, g, l, k)[0] ?? null

/**
 * The names drawn at a view. Order of right: the pinned (selected, hovered, focused), then the root, the trees and the branches, then
 * skills by how connected they are (capstones and seeds before the middle). A name is placed only if it lies whole inside the stage,
 * meets no placed name and no other node's mark; at most one skill name per 7,000 px of stage, so a far view reads as a map, not a list.
 */
export function planLabels(g: Graph, l: GraphLayout, view: View, size: Size, opts: LabelOpts = {}): PlacedLabel[] {
  const k = view.k || 1
  const left = -view.x + 4, top = -view.y + 4, right = -view.x + size.w - 4, bottom = -view.y + size.h - 4
  const among = opts.among
  const pins = [...new Set((opts.pinned ?? []).filter((x): x is string => !!x && l.pos.has(x)))]
  const marks = new Grid<{ id: string; x: number; y: number; r: number }>()
  for (const n of g.nodes) {
    if (among && !among.has(n.id)) continue
    const p = l.pos.get(n.id)
    if (!p) continue
    const x = p.x * k, y = p.y * k
    if (x < left - 40 || x > right + 40 || y < top - 40 || y > bottom + 40) continue
    const r = markR(nodeR(n, g), k)
    marks.add(x - r, y - r, x + r, y + r, { id: n.id, x, y, r })
  }
  // the trees first, then the root (its name has a fallback spot of its own in the margin, and the toolbar names it too), then branches
  const groupRank = (n: GNode) => (n.id === g.root ? 1 : n.kind === 'tree' ? 0 : 2)
  const tierBonus = (n: GNode) => (n.kind === 'mine' ? 2 : n.node?.tier === 3 ? 1.5 : n.node?.tier === 1 ? 1 : 0)
  const groups = g.nodes.filter((n) => n.kind === 'root' || n.kind === 'tree' || n.kind === 'branch' || n.id === g.root).sort((a, b) => groupRank(a) - groupRank(b) || a.order - b.order)
  const skills = g.nodes.filter((n) => n.kind === 'skill' || n.kind === 'mine').map((n) => ({ n, s: degree(g, n) + tierBonus(n) })).sort((a, b) => b.s - a.s || a.n.order - b.n.order).map((x) => x.n)
  const order: { n: GNode; pinned: boolean }[] = [
    ...pins.map((id) => ({ n: g.byId.get(id)!, pinned: true })),
    ...groups.filter((n) => !pins.includes(n.id)).map((n) => ({ n, pinned: false })),
    ...skills.filter((n) => !pins.includes(n.id)).map((n) => ({ n, pinned: false })),
  ]
  const cap = Math.max(4, Math.floor((size.w * size.h) / 7000))
  const placed = new Grid<PlacedLabel>()
  const out: PlacedLabel[] = []
  let nodeNames = 0
  for (const { n, pinned } of order) {
    if (!pinned && among && !among.has(n.id)) continue
    const isNode = n.kind === 'skill' || n.kind === 'mine'
    if (!pinned && isNode && nodeNames >= cap) continue
    const spots = labelSpots(n, g, l, k)
    if (!spots.length) continue
    const inside = (c: Spot): boolean => { const bb = aabb(c.box); return bb.x0 >= left && bb.x1 <= right && bb.y0 >= top && bb.y1 <= bottom }
    const fits = (c: Spot): boolean => {
      if (!inside(c)) return false
      const bb = aabb(c.box)
      for (const q of placed.near(bb.x0, bb.y0, bb.x1, bb.y1)) if (boxesHit(c.box, q.box)) return false
      for (const mk of marks.near(bb.x0, bb.y0, bb.x1, bb.y1)) if (mk.id !== n.id && boxHitsCircle(c.box, mk.x, mk.y, mk.r)) return false
      return true
    }
    // a pinned name takes the first free spot, else the first whole one, else its first; any other name takes a free spot or none
    const c = spots.find(fits) ?? (pinned ? spots.find(inside) ?? spots[0] : null)
    if (!c) continue
    const bb = aabb(c.box)
    const lab: PlacedLabel = { ...c, pinned }
    out.push(lab)
    placed.add(bb.x0, bb.y0, bb.x1, bb.y1, lab)
    if (isNode && !pinned) nodeNames += 1
  }
  return out
}
