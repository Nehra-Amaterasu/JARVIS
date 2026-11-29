// GraphStage (28 Nov review): the Tree as one graph on one canvas, in the WHEEL or the TREE view of layout.ts.
//
//   a click       selects the node and opens it in the node tray. It moves nothing: positions come from the data alone, and nothing
//                 on the click path touches the camera (the old stage re-framed the branch when the node sat within 28 px of an edge,
//                 so the node jumped from under the pointer; __tests__/regress.click.test.tsx is that failure, measured).
//   pan and zoom  drag, wheel, two-finger pinch, the keys; viewport.ts writes the transform once a frame with no React render.
//   names         planned in screen px for the zoom in hand (layout.planLabels): 12 px at every zoom, the most important first, none
//                 overlapping another name or a node; the selected, hovered and focused node always shows its own.
//   keyboard      one tab stop (roving tabindex). Arrows move to the nearest node in that direction, Page Down / Page Up walk every
//                 node in order (so every node is reachable), Home goes to the root, Enter opens, + and - zoom, 0 fits, Shift with an
//                 arrow pans. Only the keyboard may bring a node into view; a click never does.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as RMouseEvent, type MutableRefObject } from 'react'
import { showsNumber, type LampState } from '../../shared/lamp'
import { MINE_TREE } from './custom'
import { related, type GNode, type Graph } from './graph'
import { lineH, drawSet, edgeD, layoutGraph, linkD, neighbour, nodeR, planLabels, type Dir, type GraphLayout, type Size, type View, type ViewMode } from './layout'
import { STATES, STATE_WORD, earned, type Derived } from './ledger'
import { NodeGlyph, SkillNode } from './SkillNode'
import { useViewport } from './viewport'

export interface StageApi {
  fit(): void
  zoomIn(): void
  zoomOut(): void
  pan(dx: number, dy: number): void
  /** Put the keyboard focus on a node and bring it into view if it is off the stage (the keyboard and the drawer's chips, never a click). */
  goTo(id: string): void
}

export interface GraphStageProps {
  graph: Graph
  mode: ViewMode
  derived: ReadonlyMap<string, Derived>
  ledgerState: LampState
  selected: string | null
  onSelect: (id: string) => void
  apiRef: MutableRefObject<StageApi | null>
  zoomEl?: HTMLElement | null
  /** The node that holds the tab stop first. */
  startFocus?: string | null
  /** Size and view before anything is measured (the unit tests draw a known view). */
  initialSize?: Size
  initialView?: View
}

const DIRS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }
const PAN_STEP = 80
/** Under this zoom a skill is its outline and state glyph only (one path); the core, pips and capstone ring come back from here. */
export const K_DETAIL = 0.9
/** Under this zoom a skill is its outline only: a 17-unit hexagon is under 8 px, and its glyph drew as 2 px of noise (picture, 29 Nov). */
export const K_DOT = 0.45

const KIND_WORD: Record<string, string> = { root: 'all ten trees', tree: 'tree', branch: 'branch', mine: 'your own skill' }

/** The six states, the two edge kinds and his own skills: ONE line above the stage (never over a node). At 1366 the canvas tray is
 *  601 px wide; the caps mono words wrapped to two lines and a note made a third, which cost the stage 70 px of height (measured 29 Nov,
 *  stage 601 x 418), so the words are 11 px sentence case. Whether evidence is counted is the tray's lamp, not a line here. */
export function TreeKey({ className }: { counted?: boolean; className?: string }) {
  const word = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()
  return (
    <div className={`tg-key${className ? ` ${className}` : ''}`}>
      <ul className="tg-legend" aria-label="Legend: six states told apart by shape and glyph, the two kinds of edge, and your own skills">
        {STATES.map((st) => (
          <li key={st}><svg viewBox="-20 -20 40 40" width="18" height="18" aria-hidden="true"><NodeGlyph tier={2} state={st} /></svg><span>{word(STATE_WORD[st])}</span></li>
        ))}
        <li><svg viewBox="0 -6 22 12" width="22" height="12" aria-hidden="true"><path className="ge ge-link" d="M0,0H22" /></svg><span>Also uses</span></li>
        <li><svg viewBox="-12 -12 24 24" width="18" height="18" aria-hidden="true"><rect className="gn-mine-face" x={-9} y={-9} width={18} height={18} rx={4} /></svg><span>Yours</span></li>
      </ul>
    </div>
  )
}

interface GroupProps { n: GNode; x: number; y: number; r: number; root: boolean; selected: boolean; rel: boolean; tabIndex: number; label: string }
const GroupNode = memo(function GroupNode({ n, x, y, r, root, selected, rel, tabIndex, label }: GroupProps) {
  const common = {
    className: `tree-node gn gn-${root ? 'root' : n.kind}`, role: 'button' as const, tabIndex, 'data-id': n.id, 'data-kind': root ? 'root' : n.kind,
    'data-selected': selected ? 'true' : undefined, 'data-related': rel && !selected ? 'true' : undefined, 'aria-label': label, 'aria-pressed': selected,
    transform: `translate(${x},${y})`,
  }
  const ring = selected ? <circle className="gn-halo" r={r + 6} /> : rel ? <circle className="gn-rel" r={r + 5} /> : null
  if (n.kind === 'mine') {
    return <g {...common}><rect className="gn-mine-face" x={-r} y={-r} width={2 * r} height={2 * r} rx={5} /><path className="gn-mine-tick" d={`M${-r * 0.45},0H${r * 0.45}M0,${-r * 0.45}V${r * 0.45}`} />{selected ? <rect className="gn-halo" x={-r - 6} y={-r - 6} width={2 * r + 12} height={2 * r + 12} rx={9} /> : rel ? <rect className="gn-rel" x={-r - 5} y={-r - 5} width={2 * r + 10} height={2 * r + 10} rx={8} /> : null}</g>
  }
  if (root) return <g {...common}><circle className="gn-face" r={r} /><circle className="gn-inner" r={r * 0.42} />{ring}</g>
  if (n.kind === 'tree') return <g {...common}><circle className="gn-face" r={r} /><circle className="gn-inner" r={r - 5} />{ring}</g>
  return <g {...common}><circle className="gn-face" r={r} />{ring}</g>
})

function nodeWords(n: GNode, g: Graph, d: Derived | undefined, counted: boolean): string {
  if (n.kind === 'skill') {
    const st = d?.state ?? 'locked'
    return `${n.name}, ${['', 'seed', 'skill', 'capstone'][n.node!.tier]} of ${n.node!.branch}, ${STATE_WORD[st]}${counted && d && d.pips > 0 ? `, ${d.pips} record${d.pips === 1 ? '' : 's'}` : ''}`
  }
  if (n.kind === 'mine') return `${n.name}, your own skill, ${n.custom!.log.length} entr${n.custom!.log.length === 1 ? 'y' : 'ies'} logged`
  if (n.id === g.root && n.kind !== 'root') return `${n.name}, ${n.id === MINE_TREE ? 'your own skills' : 'this tree'}, ${n.children.length} branch${n.children.length === 1 ? '' : 'es'}`
  return `${n.name}, ${KIND_WORD[n.kind]}, ${n.children.length} ${n.kind === 'branch' ? 'first step' : 'part'}${n.children.length === 1 ? '' : 's'}`
}

export function GraphStage({ graph, mode, derived, ledgerState, selected, onSelect, apiRef, zoomEl = null, startFocus = null, initialSize = { w: 846, h: 464 }, initialView }: GraphStageProps) {
  const layout: GraphLayout = useMemo(() => layoutGraph(graph, mode), [graph, mode])
  const counted = showsNumber(ledgerState)
  const occ = useRef(false)
  const sens = useRef(1)
  const [view, setView] = useState<View>(initialView ?? { x: 0, y: 0, k: 1 })
  const [size, setSize] = useState<Size>(initialSize)
  const [focusId, setFocusId] = useState<string | null>(startFocus && graph.byId.has(startFocus) ? startFocus : graph.root)
  const [hover, setHover] = useState<string | null>(null)
  const [focusIn, setFocusIn] = useState(false)
  const [placed, setPlaced] = useState(!!initialView)
  const vp = useViewport({
    bounds: layout.bounds, occluded: occ, sens, pad: layout.pad,
    onRest: () => {
      const v = vp.view.current
      setView((p) => (p.x === v.x && p.y === v.y && p.k === v.k ? p : { ...v }))
      const s = vp.stage.current
      if (s && s.clientWidth > 0) setSize((z) => (z.w === s.clientWidth && z.h === s.clientHeight ? z : { w: s.clientWidth, h: s.clientHeight }))
    },
  })

  // the stage's own size (a tray that opens beside it, a window resize): the names are planned for the real box
  useEffect(() => {
    const el = vp.stage.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { if (el.clientWidth > 0) setSize((z) => (z.w === el.clientWidth && z.h === el.clientHeight ? z : { w: el.clientWidth, h: el.clientHeight })) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [vp.stage])

  // the first view: the whole graph, fitted; a known view when the caller gives one (tests)
  const first = useRef(false)
  useEffect(() => {
    if (first.current) return
    if (initialView) { first.current = true; vp.jump(initialView); return }
    if (!vp.ready) return
    first.current = true
    vp.fit(true)
    setPlaced(true)
  }, [vp.ready, vp, initialView])

  // names are drawn for view.k; keep the layer's own transform in step with the live view (see viewport.labels)
  useLayoutEffect(() => {
    vp.labelK.current = view.k
    const v = vp.view.current
    const s = v.k / (view.k || 1)
    vp.labels.current?.setAttribute('transform', Math.abs(s - 1) < 1e-4 ? `translate(${v.x.toFixed(1)},${v.y.toFixed(1)})` : `translate(${v.x.toFixed(1)},${v.y.toFixed(1)}) scale(${s.toFixed(4)})`)
  })

  const drawn = useMemo(() => drawSet(layout, view, size, [focusId, selected, hover]), [layout, view, size, focusId, selected, hover])
  const rel = useMemo(() => related(graph, selected), [graph, selected])
  const labels = useMemo(() => planLabels(graph, layout, view, size, { pinned: [selected, hover, focusIn ? focusId : null], among: drawn }), [graph, layout, view, size, selected, hover, focusIn, focusId, drawn])

  // every edge is one of five paths, so the grove's 460 edges cost five elements
  const edges = useMemo(() => {
    let plain = '', met = '', hl = '', link = '', hlLink = ''
    for (const n of graph.nodes) {
      if (!n.parent) continue
      const d = edgeD(layout, n.parent, n.id)
      const p = graph.byId.get(n.parent)!
      if (selected && (n.id === selected || n.parent === selected)) hl += d
      else if (n.kind === 'skill' && p.kind === 'skill' && earned(derived.get(n.id)?.state ?? 'locked') && earned(derived.get(p.id)?.state ?? 'locked')) met += d
      else plain += d
    }
    for (const l of graph.links) {
      const d = linkD(layout, l.from, l.to)
      if (selected && (l.from === selected || l.to === selected)) hlLink += d
      else link += d
    }
    return { plain, met, hl, link, hlLink }
  }, [graph, layout, derived, selected])

  const points = useMemo(() => [...layout.pos].map(([id, p]) => ({ id, x: p.x, y: p.y })), [layout])

  const focusEl = useCallback((id: string): boolean => {
    const el = [...(vp.svg.current?.querySelectorAll<SVGElement>('.gs-nodes [data-id]') ?? [])].find((e) => e.getAttribute('data-id') === id)
    el?.focus({ preventScroll: true })
    return !!el
  }, [vp.svg])

  /** Keyboard and drawer only: centre the node when it is off the stage (24 px margin), keeping the zoom. */
  const reveal = useCallback((id: string) => {
    const p = layout.pos.get(id)
    if (!p) return
    const v = vp.view.current
    const st = vp.stage.current
    const w = st?.clientWidth || size.w
    const h = st?.clientHeight || size.h
    const sx = p.x * v.k + v.x
    const sy = p.y * v.k + v.y
    if (sx >= 24 && sx <= w - 24 && sy >= 24 && sy <= h - 24) return
    vp.centerOn(p.x, p.y, v.k)
  }, [layout, vp, size])

  const want = useRef<string | null>(null)
  const goTo = useCallback((id: string) => {
    if (!layout.pos.has(id)) return
    setFocusId(id)
    want.current = id
    reveal(id)
    queueMicrotask(() => { if (want.current === id && focusEl(id)) want.current = null })
  }, [layout, reveal, focusEl])
  // a node that was not in the DOM yet (a level-of-detail swap, a pan to it) takes the focus after the render
  useEffect(() => { if (want.current && focusEl(want.current)) want.current = null })

  const pan = useCallback((dx: number, dy: number) => {
    const v = vp.view.current
    const c = vp.centreOf(v)
    vp.centerOn(c.x + dx / v.k, c.y + dy / v.k, v.k)
  }, [vp])

  useEffect(() => {
    apiRef.current = { fit: () => vp.fit(), zoomIn: vp.zoomIn, zoomOut: vp.zoomOut, pan, goTo }
  })
  useEffect(() => { vp.zoomText.current = zoomEl as HTMLSpanElement | null }, [zoomEl, vp.zoomText])

  const idOf = (t: EventTarget | null): string | null => ((t as Element | null)?.closest?.('.gs-nodes [data-id]') as Element | null)?.getAttribute('data-id') ?? null

  /** THE click: select and open. No camera call on this path, by design. */
  const onClick = (e: RMouseEvent<SVGSVGElement>) => {
    const id = idOf(e.target)
    if (!id) return
    setFocusId(id)
    // the chosen node may be drawn as another element (one path becomes a group with its ring), so the focus is put back after the render
    want.current = id
    onSelect(id)
  }

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const id = idOf(e.target) ?? focusId
    if (!id) return
    const dir = DIRS[e.key]
    if (dir) {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) { pan(dir === 'left' ? -PAN_STEP : dir === 'right' ? PAN_STEP : 0, dir === 'up' ? -PAN_STEP : dir === 'down' ? PAN_STEP : 0); return }
      const from = layout.pos.get(id)
      const to = from ? neighbour(points, from, id, dir) : null
      if (to) goTo(to)
      return
    }
    const at = graph.byId.get(id)?.order ?? 0
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); want.current = id; onSelect(id) }
    else if (e.key === 'PageDown' || e.key === 'PageUp') {
      // not [ and ]: the shell owns those for "previous view / next view"
      e.preventDefault()
      const n = graph.nodes.length
      goTo(graph.nodes[(at + (e.key === 'PageDown' ? 1 : n - 1)) % n].id)
    } else if (e.key === 'Home') { e.preventDefault(); goTo(graph.root) }
    else if (e.key === 'End') { e.preventDefault(); goTo(graph.nodes[graph.nodes.length - 1].id) }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); vp.zoomIn() }
    else if (e.key === '-') { e.preventDefault(); vp.zoomOut() }
    else if (e.key === '0') { e.preventDefault(); vp.fit() }
  }

  const compact = view.k < K_DETAIL
  const far = view.k < K_DOT
  return (
    <div className="ww-tree-stage tg-stage gs" ref={vp.stage} data-moving="false" data-mode={mode} data-band={far ? 'dot' : compact ? 'far' : 'near'} data-placed={placed ? 'true' : 'false'} data-labels={labels.length}>
      <svg ref={vp.svg} className="tg-svg gs-svg" {...vp.handlers} role="group" data-mode={mode}
        aria-label={`${mode === 'wheel' ? 'Wheel' : 'Tree'} of ${graph.byId.get(graph.root)?.name ?? 'skills'}. Arrow keys move between nodes, Page Down walks every node, Enter opens one, plus and minus zoom, zero fits, Shift with an arrow pans.`}
        onClick={onClick} onKeyDown={onKeyDown}
        onPointerOver={(e) => setHover(idOf(e.target))}
        onPointerLeave={() => setHover(null)}
        onFocus={(e) => { const id = idOf(e.target); if (id) { setFocusId(id); setFocusIn(true) } }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false) }}>
        <g ref={vp.g}>
          <g className="gs-edges" aria-hidden="true">
            {edges.link && <path className="ge ge-link" d={edges.link} />}
            {edges.plain && <path className="ge ge-tree" d={edges.plain} />}
            {edges.met && <path className="ge ge-met" d={edges.met} />}
            {edges.hlLink && <path className="ge ge-link ge-hl" d={edges.hlLink} />}
            {edges.hl && <path className="ge ge-tree ge-hl" d={edges.hl} />}
          </g>
          <g className="gs-nodes">
            {graph.nodes.map((n) => {
              if (!drawn.has(n.id)) return null
              const p = layout.pos.get(n.id)!
              const tab = focusId === n.id ? 0 : -1
              if (n.kind === 'skill') {
                const d = derived.get(n.id)
                return <SkillNode key={n.id} id={n.id} tier={n.node!.tier} state={d?.state ?? 'locked'} pips={counted ? d?.pips ?? 0 : 0} label={n.name} x={p.x} y={p.y} compact={compact} dot={far} hideLabel
                  selected={selected === n.id} related={rel.has(n.id)} tabIndex={tab} />
              }
              return <GroupNode key={n.id} n={n} x={p.x} y={p.y} r={nodeR(n, graph)} root={n.id === graph.root} selected={selected === n.id} rel={rel.has(n.id)} tabIndex={tab} label={nodeWords(n, graph, undefined, counted)} />
            })}
          </g>
        </g>
        <g ref={vp.labels} className="gs-labels" aria-hidden="true">
          {labels.map((l) => {
            const LH = lineH(l.size)
            const h = l.lines.length * LH
            return (
              <text key={l.id} className={`gnm gnm-${l.kind}`} data-label-for={l.id} data-node-kind={l.id === graph.root ? 'root' : graph.byId.get(l.id)?.kind} data-deg={l.deg.toFixed(2)} data-pinned={l.pinned ? 'true' : undefined} data-sel={l.id === selected ? 'true' : undefined}
                x={l.x} y={l.y} textAnchor={l.anchor} transform={Math.abs(l.deg) > 0.01 ? `rotate(${l.deg.toFixed(2)} ${l.x.toFixed(1)} ${l.y.toFixed(1)})` : undefined}
                style={{ fontSize: `${l.size}px`, fontWeight: l.weight }}>
                {l.lines.map((s, i) => <tspan key={i} x={l.x} y={l.y - h / 2 + LH * i + LH * 0.76}>{s}</tspan>)}
              </text>
            )
          })}
        </g>
      </svg>
    </div>
  )
}

export default GraphStage
