// The owner's own skills (28 Nov review, item 6: "publishing, code hosting, professional network, his goals; a jack of all trades").
// The engine has no route that stores a skill (app/jarvis_app holds /api/mission/trees for the old life trees and a proof POST, nothing
// for these ten trees), so a skill he adds is kept on this device only, in localStorage, and every surface that shows one says so.
// Its progress is ONLY what he logs himself: a count of dated entries. Nothing here derives a mastery state, and nothing is proposed.
import { useCallback, useSyncExternalStore } from 'react'

export const CUSTOM_KEY = 'ww.tree.custom.v1'
/** The branch id a skill gets when he puts it in a branch of his own, under the tree "Mine". */
export const MINE_TREE = '@mine'
export const MINE_BRANCH = '@mine/mine'
export const DEVICE_ONLY = 'Kept on this device only. The engine does not store skills yet.'

export interface LogEntry { at: string; note: string }

export interface CustomSkill {
  id: string
  name: string
  /** A branch id of one of the ten trees, or MINE_BRANCH. */
  branch: string
  /** A node id in the same branch this one grows from, or null (it starts the branch beside the seed). */
  parent: string | null
  /** Skills it uses, any tree (node ids). */
  links: string[]
  /** One sentence: what he wants from it. */
  goal: string
  /** YYYY-MM-DD. */
  created: string
  /** His own dated entries; the count is the only progress shown. */
  log: LogEntry[]
}

export type NewSkill = Pick<CustomSkill, 'name' | 'branch' | 'parent' | 'links' | 'goal'>

const isStr = (v: unknown): v is string => typeof v === 'string'
const day = /^\d{4}-\d{2}-\d{2}$/

/** A stored list, checked field by field: a bad row is dropped, never half-shown. */
export function parseCustom(raw: string | null): CustomSkill[] {
  if (!raw) return []
  let data: unknown
  try { data = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(data)) return []
  const out: CustomSkill[] = []
  for (const r of data as Record<string, unknown>[]) {
    if (!r || !isStr(r.id) || !isStr(r.name) || !r.name.trim() || !isStr(r.branch)) continue
    const log = Array.isArray(r.log) ? (r.log as Record<string, unknown>[]).filter((e) => e && isStr(e.at) && day.test(e.at) && isStr(e.note)).map((e) => ({ at: e.at as string, note: e.note as string })) : []
    out.push({
      id: r.id, name: r.name.trim(), branch: r.branch, parent: isStr(r.parent) ? r.parent : null,
      links: Array.isArray(r.links) ? (r.links as unknown[]).filter(isStr) : [], goal: isStr(r.goal) ? r.goal : '',
      created: isStr(r.created) && day.test(r.created) ? r.created : '', log,
    })
  }
  return out
}

let cache: CustomSkill[] | null = null
let persisted = true
const listeners = new Set<() => void>()

function read(): CustomSkill[] {
  if (cache) return cache
  try { cache = parseCustom(window.localStorage.getItem(CUSTOM_KEY)) } catch { cache = []; persisted = false }
  return cache
}
function write(next: CustomSkill[]): void {
  cache = next
  try { window.localStorage.setItem(CUSTOM_KEY, JSON.stringify(next)); persisted = true } catch { persisted = false }
  for (const l of listeners) l()
}
/** Test hook: forget the cached list so the next read goes back to storage. */
export const resetCustomCache = () => { cache = null; persisted = true }

export const today = (now = Date.now()): string => new Date(now).toISOString().slice(0, 10)

let seq = 0
export const newId = (now = Date.now()): string => `@c/${now.toString(36)}${(seq++).toString(36)}`

export interface CustomStore {
  list: CustomSkill[]
  /** False when the browser refused storage (a private window): the skill lives until the page closes, and the page says so. */
  persisted: boolean
  add(s: NewSkill, now?: number): CustomSkill
  remove(id: string): void
  log(id: string, e: LogEntry): void
  unlog(id: string, index: number): void
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function useCustomSkills(): CustomStore {
  const list = useSyncExternalStore(subscribe, read, read)
  const add = useCallback((s: NewSkill, now = Date.now()): CustomSkill => {
    const row: CustomSkill = { id: newId(now), name: s.name.trim(), branch: s.branch, parent: s.parent, links: [...new Set(s.links)], goal: s.goal.trim(), created: today(now), log: [] }
    write([...read(), row])
    return row
  }, [])
  const remove = useCallback((id: string) => write(read().filter((c) => c.id !== id && c.parent !== id).map((c) => ({ ...c, links: c.links.filter((l) => l !== id) }))), [])
  const log = useCallback((id: string, e: LogEntry) => write(read().map((c) => (c.id === id ? { ...c, log: [...c.log, { at: e.at, note: e.note.trim() }].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)) } : c))), [])
  const unlog = useCallback((id: string, index: number) => write(read().map((c) => (c.id === id ? { ...c, log: c.log.filter((_, i) => i !== index) } : c))), [])
  return { list, persisted, add, remove, log, unlog }
}
