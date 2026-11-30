// The room plan under the v3 look (package A, plan row V7, 30 Nov): the main thing of Presence.
//
// WHY. On 28 Nov the owner found "the 3D plan too small and confusing to read". Measured before this change (1366 x 768): the
// isometric FloorPlan was drawn 274 x 111 px in the third tray (3.9 % of the 1286 x 604 content area), its smallest label was
// 6.2 px (an 11 px font in a 486 px viewBox scaled to 274), its five zone rings carried no name (names only after the drill),
// its three furniture boxes no name, it had no legend and no mark for the prediction; at 390 px it sat in a closed sheet.
//
// WHAT. The same isometric room (floor, furniture as boxes, the zones of room.json, the board and the router), drawn at the
// real pixel size of its box (a ResizeObserver sets the viewBox to the box, so 13 px in the stylesheet is 13 px on screen):
//   - every zone is its own polygon from room.json, dashed, with its name: a map label, not a claim that anyone is there. The
//     circumscribed rings of the old plan overlapped each other (a ring is wider than its zone), which was part of the muddle.
//   - the board and the router are named, and the one Wi-Fi link between them is a dotted line (one link sees that a body
//     moved, not how it is bent: the line says what is measured).
//   - labels are placed by a small greedy pass: each tries its anchor, then rings of positions around it, and takes the first
//     spot that covers no other label or marker; a moved label gets a short leader line. Nothing overlaps at rest.
//   - the mark: where the engine's belief puts movement, with the word PREDICTING (never "you are here" until the model
//     answers) and the engine's own confidence. Untrusted zones give one room-wide spot, "in the room, not sure where",
//     exactly as the twin's cloud does (lib/belief shownZones). No board, no mark: the note says so in words.
// Nothing moves: the plan has no idle motion, so reduced motion needs no branch here.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { shownZones, TELL_P, UNTRAINED_CAP, type Belief } from '../../lib/belief'
import type { ZoneLite } from '../../lib/teachTrain'
import type { RoomSpec } from '../../twin/SpatialTwin'
import { fitPoints, isoOf, type Source } from './model'

export interface RoomPlanProps {
  room: RoomSpec | null
  source: Source
  /** The zone map's readable names (GET /api/aankhen/zones), by id. */
  names: ZoneLite[]
  belief: Belief | null
  /** The readiness check trusts zones: only then does a zone's outline brighten with its probability. */
  trusted: boolean
  /** The model's status word from the server: the mark says PREDICTING until it says answering. */
  status: 'predicting' | 'answering'
  /** The app server is not answering (a closed socket): a fault, not an empty room. */
  offline?: boolean
}

export interface PlanMark { id: string; x: number; y: number; r: number; place: string; conf: number; roomWide: boolean }

const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)} %`
const words = (id: string) => id.replace(/_/g, ' ')

/** A zone's readable name: the zone map's, else room.json's own with the underscores read as spaces. */
export function zoneName(id: string, names: readonly ZoneLite[]): string {
  const z = names.find((n) => n.id === id || n.name === id)
  return z ? z.name : words(id)
}

/**
 * Where the mark goes and what it says, from the engine's belief. Null when nothing may be drawn: no source, an empty room, or
 * a trusted belief whose best zone is under the "can't tell" line. Untrusted zones give one room-wide spot (lib/belief).
 */
export function planMark(b: Belief | null, source: Source, names: readonly ZoneLite[]): PlanMark | null {
  if (!b || source === 'none' || b.state === 'empty') return null
  const zs = shownZones(b)
  let top = null as (typeof zs)[number] | null
  for (const z of zs) if (!top || z.p > top.p) top = z
  if (!top) return null
  const roomWide = b.zonesTrusted === false && !b.experimental
  if (!roomWide && top.p < TELL_P) return null
  return { id: top.id, x: top.x, y: top.y, r: top.r, place: roomWide ? top.name : zoneName(top.id, names), conf: roomWide ? Math.min(b.confidence, UNTRAINED_CAP) : b.confidence, roomWide }
}

/** The sentence over the plan: what it is drawn from and whether anything is predicted. Every case is said in words. */
export function planNote(room: RoomSpec | null, source: Source, offline: boolean, mark: PlanMark | null, b: Belief | null, status: 'predicting' | 'answering'): string[] {
  const out: string[] = []
  out.push(!room ? 'The layout has not been read yet: the floor is a placeholder.' : room.measured ? 'Drawn from the measured layout.' : 'Drawn from an estimated layout, not a measured one.')
  if (offline) out.push('The app server is not answering, so nothing is predicted.')
  else if (source === 'none') out.push('No board connected: no position is predicted.')
  else if (source === 'simulated') out.push('SIMULATED frames: the mark is generated, not measured.')
  if (source !== 'none' && !offline) {
    const word = status === 'answering' ? 'Answering' : 'Predicting'
    // with a mark the plan and the strip under it already say it: pass 2 printed the same sentence three times
    if (mark) { /* said by the mark */ }
    else if (b?.state === 'empty') out.push(`${word}: no motion seen, confidence ${pct(b.confidence)}.`)
    else if (b) out.push(`${word}: can't tell, no zone is above ${pct(TELL_P)}.`)
    else out.push('Waiting for the engine\'s belief: no mark yet.')
  }
  return out
}

/* ------------------------------------------------------------------ label placement */
export interface Box { x: number; y: number; w: number; h: number }
const hit = (a: Box, b: Box, pad = 3) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad
const overlapArea = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const RINGS = [0, 16, 30, 46, 64, 84]
const ANGLES = [-90, 90, 0, 180, -40, -140, 40, 140]

/**
 * Greedy placement: the label tries its anchor, then rings of positions around it (x stretched, labels are wide), and takes the
 * first spot inside the box that covers no placed label or obstacle. When none is free it takes the least covered one and says
 * so (`clear: false`), which the tests read.
 */
export function placeLabel(anchor: { x: number; y: number }, w: number, h: number, taken: readonly Box[], bounds: { w: number; h: number }): Box & { clear: boolean; moved: boolean } {
  let best: (Box & { cost: number; moved: boolean }) | null = null
  for (const d of RINGS) {
    for (const a of d === 0 ? [0] : ANGLES) {
      const rad = (a * Math.PI) / 180
      const cx = anchor.x + Math.cos(rad) * d * 1.7
      const cy = anchor.y + Math.sin(rad) * d
      const b: Box = { x: cx - w / 2, y: cy - h / 2, w, h }
      if (b.x < 4 || b.y < 4 || b.x + w > bounds.w - 4 || b.y + h > bounds.h - 4) continue
      if (!taken.some((t) => hit(b, t))) return { ...b, clear: true, moved: d > 0 }
      const cost = taken.reduce((s, t) => s + overlapArea(b, t), 0)
      if (!best || cost < best.cost) best = { ...b, cost, moved: d > 0 }
    }
  }
  if (best) return { x: best.x, y: best.y, w, h, clear: false, moved: best.moved }
  return { x: Math.max(4, Math.min(bounds.w - w - 4, anchor.x - w / 2)), y: Math.max(4, Math.min(bounds.h - h - 4, anchor.y - h / 2)), w, h, clear: false, moved: false }
}

/* ------------------------------------------------------------------ text width */
let ctx: CanvasRenderingContext2D | null | undefined
/** The width of a label: the browser's own measure of Inter where it has one, an estimate in a test DOM. */
export function textWidth(s: string, px: number, weight = 600): number {
  if (ctx === undefined) {
    const jsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)
    ctx = jsdom || typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  }
  if (ctx) {
    ctx.font = `${weight} ${px}px "Inter Variable", Inter, system-ui, sans-serif`
    return ctx.measureText(s).width
  }
  return s.length * px * 0.58
}

/* ------------------------------------------------------------------ the drawing */
const FALLBACK = { w: 640, h: 360 }
const Z_SCALE = 0.55
const ZONE_PX = 13
const SMALL_PX = 12
const CAP_PX = 11
const PAD_X = 7
const PAD_Y = 4

interface Label { key: string; kind: 'zone' | 'board' | 'router' | 'box' | 'mark'; lines: { text: string; px: number; cls: string }[]; anchor: { x: number; y: number }; optional?: boolean }

export function RoomPlan({ room, source, names, belief, trusted, status, offline = false }: RoomPlanProps) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(FALLBACK)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 40 && r.height > 40) setSize((s) => (Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: Math.round(r.width), h: Math.round(r.height) }))
    }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // a font that arrives late changes the widths: measure again once the faces are ready
  const [fontsReady, setFontsReady] = useState(0)
  useEffect(() => { let live = true; void document.fonts?.ready.then(() => { if (live) setFontsReady((n) => n + 1) }); return () => { live = false } }, [])

  const W = room?.width && room.width > 0 ? room.width : 4
  const D = room?.depth && room.depth > 0 ? room.depth : 4
  // a closed socket draws no mark: the last belief is not a reading of now
  const mark = planMark(belief, offline ? 'none' : source, names)
  const { w, h } = size

  const drawing = useMemo(() => {
    // heights at 0.55: in pass 1 a 1.8 m shelf and the router at 1.6 m set the scale, and the floor came out 200 px wide in a
    // 615 x 241 box; at 0.55 the boxes still read as boxes and the floor (where the zones are) gets the room
    const raw = (x: number, y: number, z = 0) => isoOf(x, y, 1, 0, 0, z * Z_SCALE)
    const pts = [raw(0, 0), raw(W, 0), raw(W, D), raw(0, D), raw(0, 0, 0.35), raw(W, 0, 0.35), raw(0, D, 0.35)]
    for (const f of room?.furniture ?? []) for (const [dx, dy] of [[0, 0], [f.w, 0], [f.w, f.d], [0, f.d]]) pts.push(raw(f.x + dx, f.y + dy, f.h))
    for (const s of room?.sensors ?? []) pts.push(raw(s.x, s.y, s.z))
    // a margin wide enough for a name at the edge of the floor
    const fit = fitPoints(pts, w, h, Math.max(26, Math.min(48, w * 0.05)))
    const P = (x: number, y: number, z = 0) => isoOf(x, y, fit.k, fit.ox, fit.oy, z * Z_SCALE)
    const ends = (room?.sensors ?? []).filter((s) => s.id === 'esp32' || s.id === 'router' || s.kind === 'esp32' || s.kind === 'router').slice(0, 2)
    const isRouter = (s: { id: string; kind?: string }) => s.id === 'router' || s.kind === 'router'
    const zones = (room?.zones ?? []).filter((z) => Array.isArray(z.polygon) && z.polygon.length >= 3)
    const zoneIds = new Set(zones.map((z) => z.name.toLowerCase()))
    for (const n of names) { zoneIds.add(n.id.toLowerCase()); zoneIds.add(n.name.toLowerCase()) }

    // obstacles first: the markers of the board, the router and the mark, so no name sits on them
    const taken: Box[] = []
    const endPts = ends.map((s) => ({ s, p: P(s.x, s.y, s.z), floor: P(s.x, s.y, 0), router: isRouter(s) }))
    for (const e of endPts) taken.push({ x: e.p.x - 8, y: e.p.y - 8, w: 16, h: 16 })
    const markAt = mark ? P(mark.x, mark.y) : null
    if (markAt) taken.push({ x: markAt.x - 10, y: markAt.y - 10, w: 20, h: 20 })

    const labels: Label[] = []
    if (mark && markAt) {
      labels.push({
        key: 'mark', kind: 'mark', anchor: { x: markAt.x, y: markAt.y - 34 },
        lines: [
          { text: `${source === 'simulated' ? 'SIMULATED · ' : ''}${status === 'answering' ? 'ANSWERING' : 'PREDICTING'}`, px: CAP_PX, cls: 'aan3-t-cap' },
          { text: mark.place, px: ZONE_PX, cls: 'aan3-t-main' },
          { text: `confidence ${pct(mark.conf)}`, px: SMALL_PX, cls: 'aan3-t-dim' },
        ],
      })
    }
    for (const e of endPts) labels.push({ key: `end-${e.s.id}`, kind: e.router ? 'router' : 'board', anchor: { x: e.p.x, y: e.p.y - 18 }, lines: [{ text: e.router ? 'Router' : 'ESP32 board', px: SMALL_PX, cls: 'aan3-t-main' }] })
    const zoneDraw = zones.map((z) => {
      const poly = z.polygon.map(([x, y]) => P(x, y))
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length
      const cy = poly.reduce((s, p) => s + p.y, 0) / poly.length
      const id = z.name
      const bz = belief?.zones.find((b) => b.id === id || b.name === id)
      return { id, poly, cx, cy, p: trusted && bz ? bz.p : 0, exit: !!z.is_exit }
    })
    for (const z of zoneDraw) labels.push({ key: `zone-${z.id}`, kind: 'zone', anchor: { x: z.cx, y: z.cy }, lines: [{ text: zoneName(z.id, names), px: ZONE_PX, cls: 'aan3-t-main' }] })
    const boxes = (room?.furniture ?? []).map((f) => {
      const a = [P(f.x, f.y), P(f.x + f.w, f.y), P(f.x + f.w, f.y + f.d), P(f.x, f.y + f.d)]
      const t = [P(f.x, f.y, f.h), P(f.x + f.w, f.y, f.h), P(f.x + f.w, f.y + f.d, f.h), P(f.x, f.y + f.d, f.h)]
      return { name: f.name, a, t, top: { x: (t[0].x + t[2].x) / 2, y: (t[0].y + t[2].y) / 2 } }
    })
    // a box named like a zone is already named by that zone; another box gets its own name if there is room for it
    for (const b of boxes) if (!zoneIds.has(b.name.toLowerCase())) labels.push({ key: `box-${b.name}`, kind: 'box', anchor: b.top, lines: [{ text: words(b.name).replace(/^./, (c) => c.toUpperCase()), px: SMALL_PX, cls: 'aan3-t-dim' }], optional: true })

    const placed = labels.map((l) => {
      const lw = Math.ceil(Math.max(...l.lines.map((ln) => textWidth(ln.text, ln.px, ln.cls === 'aan3-t-cap' ? 650 : 600)))) + PAD_X * 2
      const lh = l.lines.reduce((s, ln) => s + Math.round(ln.px * 1.3), 0) + PAD_Y * 2
      const at = placeLabel(l.anchor, lw, lh, taken, { w, h })
      if (!at.clear && l.optional) return null
      taken.push(at)
      return { ...l, box: at }
    }).filter((x): x is NonNullable<typeof x> => x !== null)

    const link = endPts.length === 2 ? [endPts[0].p, endPts[1].p] : null
    return { P, floor: [P(0, 0), P(W, 0), P(W, D), P(0, D)], wallsBack: [[P(0, D), P(0, 0), P(0, 0, 0.35), P(0, D, 0.35)], [P(0, 0), P(W, 0), P(W, 0, 0.35), P(0, 0, 0.35)]], zoneDraw, boxes, endPts, link, markAt, placed, k: fit.k }
    // fontsReady re-measures the labels once the bundled faces are in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, W, D, w, h, names, belief, trusted, mark?.x, mark?.y, mark?.place, mark?.conf, source, status, fontsReady])

  const poly = (pts: { x: number; y: number }[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const zoneList = drawing.zoneDraw.map((z) => zoneName(z.id, names)).join(', ')
  const aria = `${room ? `Plan of ${room.name || 'the room'}, ${W} by ${D} metres, ${room.measured ? 'measured' : 'estimated'}` : 'Placeholder plan: the layout has not been read'}. Zones: ${zoneList || 'none'}. ${drawing.endPts.map((e) => (e.router ? 'Router' : 'ESP32 board')).join(' and ')}.${mark ? ` ${status === 'answering' ? 'Answering' : 'Predicting'}: ${mark.place}, confidence ${pct(mark.conf)}.` : ''}`
  return (
    <div className="aan3-plan-box" ref={box} data-source={source} data-known={room ? 'true' : 'false'}>
      <svg className="aan3-plan-svg" viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={aria}>
        {drawing.wallsBack.map((q, i) => <polygon key={i} className="aan3-wall" points={poly(q)} />)}
        <polygon className="aan3-floor" points={poly(drawing.floor)} data-hollow={room ? undefined : 'true'} />
        {drawing.zoneDraw.map((z) => (
          <g key={z.id} className="aan3-zone" data-exit={z.exit ? 'true' : undefined} data-lit={z.p >= 0.3 ? 'true' : undefined} style={{ ['--p' as string]: String(z.p) }}>
            <polygon points={poly(z.poly)} />
          </g>
        ))}
        {drawing.boxes.map((b) => (
          <g key={b.name} className="aan3-box" aria-hidden="true">
            <polygon points={poly([b.a[1], b.a[2], b.t[2], b.t[1]])} data-face="side" />
            <polygon points={poly([b.a[3], b.a[2], b.t[2], b.t[3]])} data-face="front" />
            <polygon points={poly(b.t)} data-face="top" />
          </g>
        ))}
        {drawing.link && <line className="aan3-link" x1={drawing.link[0].x} y1={drawing.link[0].y} x2={drawing.link[1].x} y2={drawing.link[1].y} />}
        {drawing.endPts.map((e) => (
          <g key={e.s.id} className="aan3-end" data-end={e.router ? 'router' : 'board'}>
            <line className="aan3-stem" x1={e.floor.x} y1={e.floor.y} x2={e.p.x} y2={e.p.y} />
            {e.router ? <rect x={e.p.x - 6} y={e.p.y - 6} width={12} height={12} rx={2} /> : <circle cx={e.p.x} cy={e.p.y} r={7} />}
          </g>
        ))}
        {mark && drawing.markAt && (
          <g className="aan3-pin" data-room-wide={mark.roomWide ? 'true' : undefined} aria-hidden="true">
            <ellipse cx={drawing.markAt.x} cy={drawing.markAt.y} rx={Math.max(14, mark.r * drawing.k * 0.866)} ry={Math.max(8, mark.r * drawing.k * 0.5)} className="aan3-pin-area" />
            <circle cx={drawing.markAt.x} cy={drawing.markAt.y} r={8} className="aan3-pin-ring" />
            <circle cx={drawing.markAt.x} cy={drawing.markAt.y} r={3.5} className="aan3-pin-dot" />
          </g>
        )}
        {drawing.placed.map((l) => {
          const lead = l.box.moved ? { x: Math.max(l.box.x, Math.min(l.box.x + l.box.w, l.anchor.x)), y: Math.max(l.box.y, Math.min(l.box.y + l.box.h, l.anchor.y)) } : null
          let y = l.box.y + PAD_Y
          return (
            <g key={l.key} className={`aan3-label${l.kind === 'mark' ? ' aan3-mark' : ''}`} data-kind={l.kind} data-clear={l.box.clear ? undefined : 'false'}>
              {lead && l.kind !== 'mark' && <line className="aan3-lead" x1={l.anchor.x} y1={l.anchor.y} x2={lead.x} y2={lead.y} />}
              {l.kind === 'mark' && drawing.markAt && <line className="aan3-lead" x1={drawing.markAt.x} y1={drawing.markAt.y - 9} x2={l.box.x + l.box.w / 2} y2={l.box.y + l.box.h} />}
              <rect x={l.box.x} y={l.box.y} width={l.box.w} height={l.box.h} rx={6} />
              {l.lines.map((ln) => {
                const lh = Math.round(ln.px * 1.3)
                y += lh
                return <text key={ln.text} x={l.box.x + l.box.w / 2} y={y - lh * 0.27} textAnchor="middle" className={ln.cls}>{ln.text}</text>
              })}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** The plain legend under the plan: what each mark means, in words, monochrome swatches drawn like the plan's own marks. */
export function PlanLegend({ source, mark }: { source: Source; mark: boolean }) {
  const items: { id: string; label: string; swatch: ReactNode }[] = [
    // short words: in pass 1 the six full sentences took three lines (75 px) under the plan
    { id: 'zone', label: 'Zone (an area, not a position)', swatch: <polygon points="2,10 9,3 16,10 9,17" className="aan3-sw-zone" /> },
    { id: 'board', label: 'ESP32 board (receives)', swatch: <circle cx="9" cy="10" r="5" className="aan3-sw-board" /> },
    { id: 'router', label: 'Router (sends)', swatch: <rect x="4" y="5" width="10" height="10" rx="2" className="aan3-sw-router" /> },
    { id: 'link', label: 'The one Wi-Fi link', swatch: <line x1="1" y1="10" x2="17" y2="10" className="aan3-sw-link" /> },
    { id: 'box', label: 'Furniture', swatch: <polygon points="3,8 9,5 15,8 15,13 9,16 3,13" className="aan3-sw-box" /> },
    { id: 'mark', label: mark ? (source === 'simulated' ? 'Generated movement, not measured' : 'Predicted movement, not a person') : 'Predicted movement (none now)', swatch: <><circle cx="9" cy="10" r="6" className="aan3-sw-ring" /><circle cx="9" cy="10" r="2.5" className="aan3-sw-dot" /></> },
  ]
  return (
    <ul className="aan3-legend" aria-label="What the plan's marks mean: dashed outlines are zones, areas not positions">
      <li className="aan3-legend-head" aria-hidden="true">Legend</li>
      {items.map((i) => (
        <li key={i.id} data-item={i.id}>
          <svg viewBox="0 0 18 20" width="18" height="20" aria-hidden="true">{i.swatch}</svg>
          <span>{i.label}</span>
        </li>
      ))}
    </ul>
  )
}
