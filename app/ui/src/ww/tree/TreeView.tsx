// The Tree under the new shell (28 Nov rebuild of T01): ONE graph of the ten trees on one canvas, in two views over the same nodes and
// the same selection (the WHEEL and the TREE, remembered on this device), plus his own skills.
//   scale 1  the grove: all ten trees on the canvas; NEXT UP and the evidence ledger beside it
//   scale 2  one tree (the picker or "Show only" on a tree): the same graph cut to that tree; its growth spine and the ledger
//   scale 3  a node is open in the node tray: any node, a locked one too, a tree, a branch, or one of his own
// Evidence comes only through the port (ports.ts): with the null adapter every skill is OPEN or LOCKED and the ledger says WAITING with
// its reason. Nothing is guessed, a self-mark never draws EVIDENCED (ledger.ts), and his own skills show only the entries he logged.
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, Crosshair, Maximize2, Minus, Plus, Sprout } from 'lucide-react'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconButton, Segmented } from '../../shared/kit'
import { PeekCtx, Zones, lookV3Enabled } from '../../shell/v3'
import { showsNumber } from '../../shared/lamp'
import { LampWord } from '../left/LampWord'
import { BranchSpine } from './BranchSpine'
import { CUSTOM_KEY, MINE_BRANCH, MINE_TREE, useCustomSkills, type CustomSkill } from './custom'
import { AddSkill, CustomDrawer, GroupDrawer } from './Drawers'
import { EvidenceLedger } from './EvidenceLedger'
import { GraphStage, TreeKey, type StageApi } from './GraphStage'
import { MINE_NAME, buildGraph, type Graph, type Scope } from './graph'
import type { ViewMode } from './layout'
import { NodeDrawer, type LinkRow } from './NodeDrawer'
import { BranchMenu, TreePicker } from './ShellBars'
import { deriveTree, earned, growth, ledgerLines, nextUp, summarise, STATE_WORD, type Derived } from './ledger'
import { TREES, allLinks, findNode, type TreeDef } from './model'
import { TREE_PORT, useLedger, type TreePort } from './ports'
import './tree.css'
import './grove.css'
import './tree-v3.css'
import './graph.css'

export { CUSTOM_KEY }

export interface TreeViewProps {
  port?: TreePort
  /** Epoch ms of "today" for the refresher rule; the gallery fixes it. */
  now?: number
  trees?: TreeDef[]
  form?: 'desk' | 'phone'
  initial?: { tree?: string; node?: string; view?: ViewMode }
}

const PHONE_BELOW = 900
export const VIEW_KEY = 'ww.tree.view'
/** Kept for the gallery and old tests: the Grove used to draw in once a session; the graph has no entry animation. */
export const resetGroveSession = () => {}

function readView(): ViewMode {
  try { const v = window.localStorage.getItem(VIEW_KEY); return v === 'tree' ? 'tree' : 'wheel' } catch { return 'wheel' }
}
function writeView(v: ViewMode) { try { window.localStorage.setItem(VIEW_KEY, v) } catch { /* a private window: the choice lasts this page */ } }

function usePhone(forced?: 'desk' | 'phone'): boolean {
  const q = `(max-width: ${PHONE_BELOW - 1}px)`
  const [m, setM] = useState(() => forced ? forced === 'phone' : typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    if (forced || typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [forced, q])
  return forced ? forced === 'phone' : m
}

/** On the phone the node tray is a sheet behind a pill: a selection opens it, so a press always has a visible answer. */
function PeekOnSelect({ token }: { token: number }) {
  const peek = useContext(PeekCtx)
  useEffect(() => {
    if (!token) return
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 43.75rem)').matches) peek?.setOpen(2)
  }, [token]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export function TreeView({ port = TREE_PORT, now: fixedNow, trees: given, form: forced, initial }: TreeViewProps) {
  const trees = useMemo(() => given ?? TREES(), [given])
  const now = useMemo(() => fixedNow ?? Date.now(), [fixedNow])
  const ledger = useLedger(port)
  const { reading } = ledger
  const phone = usePhone(forced)
  const custom = useCustomSkills()
  const [scope, setScope] = useState<Scope>(initial?.tree ?? 'all')
  const [selected, setSelected] = useState<string | null>(initial?.node ?? null)
  const [adding, setAdding] = useState<{ branch?: string } | null>(null)
  const [mode, setModeRaw] = useState<ViewMode>(() => initial?.view ?? readView())
  const [token, setToken] = useState(0)
  const [zoomEl, setZoomEl] = useState<HTMLSpanElement | null>(null)
  const api = useRef<StageApi | null>(null)
  const setMode = (m: ViewMode) => { setModeRaw(m); writeView(m) }

  const derivedAll = useMemo(() => {
    const out = new Map<string, Derived>()
    for (const t of trees) for (const [id, d] of deriveTree(t, reading.records, now)) out.set(id, d)
    return out as ReadonlyMap<string, Derived>
  }, [trees, reading.records, now])
  const summaries = useMemo(() => summarise(trees, reading, now), [trees, reading, now])
  const next = useMemo(() => nextUp(trees, reading, now), [trees, reading, now])
  const counted = showsNumber(reading.state)
  const hasMine = custom.list.some((c) => c.branch === MINE_BRANCH)
  const validScope = scope === 'all' || trees.some((t) => t.id === scope) || (scope === MINE_TREE && hasMine) ? scope : 'all'
  const graph: Graph = useMemo(() => buildGraph(trees, custom.list, validScope), [trees, custom.list, validScope])
  const tree = trees.find((t) => t.id === validScope) ?? null
  const sel = selected && graph.byId.has(selected) ? selected : null
  const selNode = sel ? graph.byId.get(sel)! : null
  const nameOf = useCallback((id: string) => findNode(id, trees)?.name ?? custom.list.find((c) => c.id === id)?.name ?? trees.flatMap((t) => t.branches).find((b) => b.id === id)?.name ?? null, [trees, custom.list])
  const lines = useMemo(() => ledgerLines(reading.records, nameOf), [reading.records, nameOf])
  const links = useMemo(() => allLinks(trees), [trees])

  /** Select a node from the canvas (a click or Enter): nothing else moves. */
  const select = useCallback((id: string) => { setSelected(id); setAdding(null); setToken((t) => t + 1) }, [])
  /** Select from a tray (a chip, Next): the canvas brings the node into view only if it is off the stage. */
  const jump = useCallback((id: string) => {
    if (!graph.byId.has(id)) {
      // a link into another tree: widen the canvas to the grove so it can be shown
      setScope('all')
      setSelected(id)
      return
    }
    setSelected(id)
    setAdding(null)
    setToken((t) => t + 1)
    window.setTimeout(() => api.current?.goTo(id), 0)
  }, [graph])
  const close = useCallback(() => {
    const id = sel
    setSelected(null)
    setAdding(null)
    if (id) window.setTimeout(() => api.current?.goTo(id), 0)
  }, [sel])
  const toScope = (s: Scope) => { setScope(s); setAdding(null); if (selected && s !== 'all' && !selected.startsWith(`${s}/`) && selected !== s) setSelected(null) }
  const openNext = () => {
    if (!next) return
    setScope(next.tree.id)
    setSelected(next.node.id)
    setAdding(null)
    setToken((t) => t + 1)
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement).closest('input, textarea, select, [role="dialog"]') || document.querySelector('.ww-tree-panel')) return
    if (adding) { e.preventDefault(); setAdding(null) }
    else if (sel) { e.preventDefault(); close() }
    else if (validScope !== 'all') { e.preventDefault(); toScope('all') }
  }

  const treeOptions = [
    { id: 'all', label: 'All ten (the Grove)' },
    ...trees.map((t, i) => {
      const s = summaries[i]
      return { id: t.id, label: t.name, count: counted && s.evidenced !== null ? `${s.evidenced}/${s.nodes}` : `${s.nodes}` }
    }),
    ...(hasMine ? [{ id: MINE_TREE, label: MINE_NAME, count: `${custom.list.filter((c) => c.branch === MINE_BRANCH).length}` }] : []),
  ]
  const v3 = lookV3Enabled()
  const startFocus = sel ?? (next && graph.byId.has(next.node.id) ? next.node.id : graph.root)
  const g = tree ? growth(tree, derivedAll) : { evidenced: 0, total: 0 }
  const scale = adding || sel ? 3 : validScope === 'all' ? 1 : 2

  const controls = (
    <div className="tg-controls" role="group" aria-label="View">
      <IconButton label="Zoom in (plus)" size="sm" grouped onClick={() => api.current?.zoomIn()}><Plus size={16} aria-hidden="true" /></IconButton>
      <span className="tg-zoom" ref={setZoomEl} aria-live="off">100%</span>
      <IconButton label="Zoom out (minus)" size="sm" grouped onClick={() => api.current?.zoomOut()}><Minus size={16} aria-hidden="true" /></IconButton>
      <IconButton label="Fit the whole graph (0)" size="sm" grouped onClick={() => api.current?.fit()}><Maximize2 size={16} aria-hidden="true" /></IconButton>
      <IconButton className="tg-pan" label="Pan up (Shift and up arrow)" size="sm" grouped onClick={() => api.current?.pan(0, -80)}><ArrowUp size={16} aria-hidden="true" /></IconButton>
      <IconButton className="tg-pan" label="Pan down (Shift and down arrow)" size="sm" grouped onClick={() => api.current?.pan(0, 80)}><ArrowDown size={16} aria-hidden="true" /></IconButton>
      <IconButton className="tg-pan" label="Pan left (Shift and left arrow)" size="sm" grouped onClick={() => api.current?.pan(-80, 0)}><ArrowLeft size={16} aria-hidden="true" /></IconButton>
      <IconButton className="tg-pan" label="Pan right (Shift and right arrow)" size="sm" grouped onClick={() => api.current?.pan(80, 0)}><ArrowRight size={16} aria-hidden="true" /></IconButton>
    </div>
  )
  const stage = graph.nodes.length > 0 ? (
    <div className="tg-stagewrap">
      <div className="tg-keyrow"><TreeKey counted={counted} /></div>
      <GraphStage key={`${validScope}:${mode}`} graph={graph} mode={mode} derived={derivedAll} ledgerState={reading.state} selected={sel} onSelect={select} apiRef={api} zoomEl={zoomEl} startFocus={startFocus} />
      {controls}
    </div>
  ) : <div className="tg-planned"><p>Nothing to draw yet.</p></div>
  const bar = (
    <header className="tg-bar ww-tree-bar" role="toolbar" aria-label="Tree view">
      {validScope !== 'all' && !v3 && <Button size="sm" grouped onClick={() => toScope('all')}><ChevronLeft size={16} aria-hidden="true" />Grove</Button>}
      <TreePicker value={validScope} options={treeOptions} onChange={(id) => toScope(id)} />
      {tree && <BranchMenu options={tree.branches.map((b) => { const e = b.nodes.filter((n) => earned(derivedAll.get(n.id)?.state ?? 'locked')).length; return { id: b.id, label: b.name, count: counted ? `${e}/${b.nodes.length}` : `${b.nodes.length}` } })}
        stats={counted ? `${g.evidenced} of ${g.total} skills evidenced.` : `${g.total} skills written. Evidence is not counted yet.`}
        onPick={(id) => jump(id)} />}
      <Segmented<ViewMode> label="View" variant="compact" value={mode} onChange={setMode} options={[{ id: 'wheel', label: 'Wheel' }, { id: 'tree', label: 'Tree' }]} />
      <Button size="sm" grouped onClick={openNext} disabledReason={next ? undefined : 'Nothing is open.'} title="Open the open skill that has waited longest"><Crosshair size={16} aria-hidden="true" />Next</Button>
      <Button size="sm" grouped onClick={() => { setAdding({ branch: selNode?.kind === 'branch' ? selNode.id : selNode?.branch ?? (tree ? tree.branches[0]?.id : undefined) }); setToken((t) => t + 1) }}><Sprout size={16} aria-hidden="true" />Add a skill</Button>
      {!v3 && <h2 className="tg-title">{tree ? tree.name : validScope === MINE_TREE ? MINE_NAME : 'GROVE'}</h2>}
      {!v3 && <span className="tg-bar-lamp"><LampWord state={reading.state} /><span className="tg-bar-why">{reading.reason}</span></span>}
    </header>
  )

  const linkRows = (id: string, dir: 'out' | 'in'): LinkRow[] => links.filter((l) => (dir === 'out' ? l.from === id : l.to === id)).map((l) => {
    const other = dir === 'out' ? l.to : l.from
    const n = findNode(other, trees)
    const t = n ? trees.find((x) => x.id === n.tree) : null
    return { id: other, name: n?.name ?? other, where: t && n ? `${t.name} / ${n.branch}` : '', state: derivedAll.get(other)?.state ?? null, why: l.why }
  })

  let tray: React.ReactNode
  if (adding) {
    tray = <AddSkill trees={trees} custom={custom.list} initialBranch={adding.branch} persisted={custom.persisted}
      onAdd={(s) => { const row = custom.add(s, Date.now()); setAdding(null); if (s.branch === MINE_BRANCH && validScope !== 'all') setScope(MINE_TREE); setSelected(row.id); setToken((t) => t + 1) }}
      onCancel={() => setAdding(null)} />
  } else if (selNode?.kind === 'skill' && selNode.node) {
    const t = trees.find((x) => x.id === selNode.node!.tree)!
    tray = <NodeDrawer tree={t} node={selNode.node} derived={derivedAll} reading={reading} writable={port.writable} onAdd={ledger.add} onRemove={ledger.remove} onClose={close} onJump={jump} takeFocus={!v3}
      uses={linkRows(selNode.id, 'out')} usedByLinks={linkRows(selNode.id, 'in')} />
  } else if (selNode?.kind === 'mine' && selNode.custom) {
    const c: CustomSkill = selNode.custom
    tray = <CustomDrawer skill={c} graph={graph} nameOf={nameOf} persisted={custom.persisted} now={now}
      onLog={(at, note) => custom.log(c.id, { at, note })} onUnlog={(i) => custom.unlog(c.id, i)} onRemove={() => { custom.remove(c.id); setSelected(null) }} onJump={jump} onClose={close} />
  } else if (selNode) {
    tray = <GroupDrawer node={selNode} graph={graph} trees={trees} derived={derivedAll} ledgerState={reading.state} reason={reading.reason} onJump={jump} onClose={close}
      onScope={validScope === 'all' && selNode.kind === 'tree' ? (id) => toScope(id) : undefined} onAddHere={(b) => { setAdding({ branch: b }); setToken((x) => x + 1) }} />
  }

  const nextPlate = (
    <section className="tg-next" data-callout="next" aria-label="Next up">
      <header className="tg-next-head"><h3>NEXT UP</h3></header>
      {next ? (
        <>
          <p className="tg-next-name">{next.node.name}</p>
          <p className="tg-next-where">{next.tree.name} / {next.node.branch}</p>
          <p className="tg-next-state"><b>{STATE_WORD.open}</b> It has been open the longest. Nothing is due and nothing counts down.</p>
          <Button size="lg" tone="primary" onClick={openNext}>Open {next.node.name}</Button>
        </>
      ) : <p className="tg-next-where">Nothing is open right now.</p>}
    </section>
  )
  const hint = (
    <div className="tg-v3-hint">
      {validScope === 'all' && nextPlate}
      <p>Press any node to read what it is, its state in words, its evidence and what unlocks it: locked and untouched ones too. Nothing on the canvas moves when you press.</p>
    </div>
  )
  const ledgerEl = <EvidenceLedger state={reading.state} reason={reading.reason} lines={lines} />
  const lamp = <LampWord state={reading.state} />

  if (v3) {
    return (
      <div className="tg tg-v3" data-form={phone ? 'phone' : 'desk'} data-scale={scale} data-lamp={reading.state} data-view={mode} onKeyDown={onKeyDown}>
        <Zones
          ratio={[2.35, 1.05, 0.8]}
          first={{
            job: tree ? 'CANVAS' : 'GROVE', chip: lamp, peek: { name: 'Node', lamp: reading.state === 'live' ? 'live' : 'waiting', note: counted ? undefined : 'nothing counted yet' },
            children: <>{bar}{stage}<PeekOnSelect token={token} /></>,
          }}
          second={{ job: adding ? 'ADD A SKILL' : 'NODE', peek: { name: adding ? 'Add a skill' : 'Node' }, children: tray ?? hint }}
          third={{
            job: tree ? 'GROWTH' : 'EVIDENCE', peek: { name: 'Evidence', lamp: reading.state === 'live' ? 'live' : 'waiting', note: reading.state === 'live' ? undefined : 'nothing recorded' },
            children: tree ? <><BranchSpine growth={g} state={reading.state} reason={reading.reason} name={tree.name} />{ledgerEl}</> : ledgerEl,
          }}
        />
      </div>
    )
  }

  return (
    <div className="tg" data-form={phone ? 'phone' : 'desk'} data-scale={scale} data-drawer={tray ? 'open' : undefined} data-lamp={reading.state} data-view={mode} onKeyDown={onKeyDown}>
      {bar}
      <div className={tree ? 'tg-body' : 'tg-body tg-body-graph'}>
        {tree && <BranchSpine growth={g} state={reading.state} reason={reading.reason} name={tree.name} />}
        {stage}
      </div>
      <EvidenceLedger className="tg-foot" state={reading.state} reason={reading.reason} lines={lines} />
      {tray && <div className="tg-drawer">{tray}</div>}
    </div>
  )
}

export default TreeView
