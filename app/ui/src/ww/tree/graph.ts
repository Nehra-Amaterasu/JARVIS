// The Tree as ONE graph (28 Nov review: "a real graph", "skills should connect to each other, also across branches"). The authored
// trees give the hierarchy (you -> tree -> branch -> seed -> skill -> capstone) and the authored links give the quieter cross edges.
// His own skills (custom.ts) hang under a branch or a node of their branch. Pure: no DOM, no clock; the same input gives the same graph.
import { MINE_BRANCH, MINE_TREE, type CustomSkill } from './custom'
import { allLinks, type NodeDef, type TreeDef } from './model'

export const ROOT = '@you'
/** All ten trees at once (the Grove), or one tree by id. */
export type Scope = 'all' | string

export type GKind = 'root' | 'tree' | 'branch' | 'skill' | 'mine'

export interface GNode {
  id: string
  kind: GKind
  name: string
  parent: string | null
  children: string[]
  /** Distance from the root of the scope (the root is 0). */
  depth: number
  /** The tree it belongs to ('@mine' for his own branch); null for the root of the grove. */
  tree: string | null
  /** The branch id, for a skill or his own skill. */
  branch: string | null
  /** The authored node, for a skill. */
  node?: NodeDef
  /** His own skill, for kind 'mine'. */
  custom?: CustomSkill
  /** Preorder index: the keyboard's Page Down order and the tie-break everywhere. */
  order: number
}

export interface GLink { from: string; to: string; why: string }

export interface Graph {
  scope: Scope
  root: string
  nodes: GNode[]
  byId: ReadonlyMap<string, GNode>
  /** Links with both ends in this graph; `from` needs `to`. */
  links: GLink[]
  /** Links per node, either end, for the highlight. */
  linked: ReadonlyMap<string, string[]>
}

export const MINE_NAME = 'Mine'

/** Build the graph of a scope. A custom skill whose branch or parent is not in the scope is left out of it (it stays in its own tree). */
export function buildGraph(trees: TreeDef[], custom: readonly CustomSkill[], scope: Scope): Graph {
  const nodes: GNode[] = []
  const byId = new Map<string, GNode>()
  const add = (n: Omit<GNode, 'children' | 'order'>): GNode => {
    const g: GNode = { ...n, children: [], order: 0 }
    nodes.push(g)
    byId.set(g.id, g)
    if (g.parent) byId.get(g.parent)?.children.push(g.id)
    return g
  }
  const mine = custom.filter((c) => c.branch === MINE_BRANCH)
  const shownTrees = scope === 'all' ? trees : trees.filter((t) => t.id === scope)
  const all = scope === 'all'
  let root: string
  if (all) {
    root = ROOT
    add({ id: ROOT, kind: 'root', name: 'Whole me', parent: null, depth: 0, tree: null, branch: null })
  } else if (scope === MINE_TREE) {
    root = MINE_TREE
  } else {
    root = shownTrees[0]?.id ?? ROOT
  }
  const base = all ? 1 : 0
  for (const t of shownTrees) {
    add({ id: t.id, kind: 'tree', name: t.name, parent: all ? ROOT : null, depth: base, tree: t.id, branch: null })
    for (const b of t.branches) {
      add({ id: b.id, kind: 'branch', name: b.name, parent: t.id, depth: base + 1, tree: t.id, branch: b.id })
      for (const n of b.nodes) add({ id: n.id, kind: 'skill', name: n.name, parent: n.prereq ?? b.id, depth: base + 2 + n.i, tree: t.id, branch: b.id, node: n })
    }
  }
  if (mine.length && (all || scope === MINE_TREE)) {
    add({ id: MINE_TREE, kind: 'tree', name: MINE_NAME, parent: all ? ROOT : null, depth: base, tree: MINE_TREE, branch: null })
    add({ id: MINE_BRANCH, kind: 'branch', name: MINE_NAME, parent: MINE_TREE, depth: base + 1, tree: MINE_TREE, branch: MINE_BRANCH })
  }
  // his own skills: a parent first (so a skill under another of his own lands after it), in the order he added them
  const pending = custom.filter((c) => byId.has(c.branch))
  for (let guard = 0; pending.length && guard < 64; guard++) {
    for (let i = 0; i < pending.length; i++) {
      const c = pending[i]
      const parent = c.parent && byId.get(c.parent)?.branch === c.branch ? c.parent : null
      if (c.parent && !parent && pending.some((p) => p.id === c.parent)) continue   // its parent is one of his, not placed yet
      const at = byId.get(parent ?? c.branch)!
      add({ id: c.id, kind: 'mine', name: c.name, parent: at.id, depth: at.depth + 1, tree: at.tree, branch: c.branch, custom: c })
      pending.splice(i, 1)
      i--
    }
  }
  // preorder, children in insertion order
  let k = 0
  const walk = (id: string) => { const g = byId.get(id)!; g.order = k++; for (const c of g.children) walk(c) }
  if (byId.has(root)) walk(root)
  for (const g of nodes) if (!g.parent && g.id !== root) walk(g.id)
  nodes.sort((a, b) => a.order - b.order)
  const links: GLink[] = []
  for (const l of allLinks(trees)) if (byId.has(l.from) && byId.has(l.to)) links.push(l)
  for (const c of custom) for (const to of c.links) if (byId.has(c.id) && byId.has(to) && to !== c.id) links.push({ from: c.id, to, why: 'You linked it.' })
  const linked = new Map<string, string[]>()
  for (const l of links) {
    ;(linked.get(l.from) ?? linked.set(l.from, []).get(l.from)!).push(l.to)
    ;(linked.get(l.to) ?? linked.set(l.to, []).get(l.to)!).push(l.from)
  }
  return { scope, root, nodes, byId, links, linked }
}

/** The ids a selection lights: the node, its parent and children, and both ends of its links. */
export function related(g: Graph, id: string | null): Set<string> {
  const out = new Set<string>()
  const n = id ? g.byId.get(id) : undefined
  if (!n) return out
  out.add(n.id)
  if (n.parent) out.add(n.parent)
  for (const c of n.children) out.add(c)
  for (const o of g.linked.get(n.id) ?? []) out.add(o)
  return out
}

/** How connected a node is: children, parent and links. The label planner shows the most connected names first when room is short. */
export const degree = (g: Graph, n: GNode): number => n.children.length + (n.parent ? 1 : 0) + (g.linked.get(n.id)?.length ?? 0) * 2
