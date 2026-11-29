// The Tree page (28 Nov rebuild). The grove on the null adapter and on fixture rows; the two views over one selection, remembered on this
// device; any node opens the tray and says its state in words (locked and untouched too); the drawer's honest writing keys; a self-mark
// that can only draw CLAIMED; a deleted record that lowers the growth; and his own skills: kept on this device, progress only what he logs.
//
// 29 Nov: the Grove ring tests (ten seed buttons, arrows round the ring) went with the ring: the grove is now the graph itself, and its
// keyboard is graph.test.tsx's (one tab stop, Page Down walks every node).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '../../../__tests__/ww/_stubs'
import { CUSTOM_KEY, MINE_BRANCH, resetCustomCache } from '../custom'
import { createFixturePort, FIXTURE_NOW } from '../fixtures'
import { nullPort, type EvidenceRecord, type TreePort } from '../ports'
import { TreeView, VIEW_KEY } from '../TreeView'
import { TREES } from '../model'

let m: ReturnType<typeof mount> | null = null
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })
const q = (sel: string) => m!.container.querySelector<HTMLElement>(sel)
const qa = (sel: string) => [...m!.container.querySelectorAll<HTMLElement>(sel)]
const click = (el: Element | null) => act(() => { (el as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
const key = (el: Element, k: string, init: KeyboardEventInit = {}) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })) })
const type = (el: HTMLInputElement | HTMLSelectElement, value: string) => act(() => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
})
const node = (id: string) => q(`.gs-nodes [data-id="${id}"]`)
const button = (re: RegExp, root: ParentNode = m!.container) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => re.test(b.textContent ?? '') || re.test(b.getAttribute('aria-label') ?? ''))!

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  try { localStorage.clear() } catch { /* none */ }
  resetCustomCache()
})
afterEach(() => { m?.unmount(); m = null; vi.unstubAllGlobals(); document.body.innerHTML = '' })

const open = async (port: TreePort & { all?: () => EvidenceRecord[] } = createFixturePort(), initial?: { tree?: string; node?: string; view?: 'wheel' | 'tree' }) => {
  m = mount(<TreeView port={port} now={FIXTURE_NOW} form="desk" initial={initial} />)
  await flush()
  return port
}
const academic = TREES().find((t) => t.id === 'academic')!

describe('the grove', () => {
  it('on the null adapter: one graph of the ten trees, WAITING with its reason, no number anywhere', async () => {
    await open(nullPort)
    expect(q('.tg')!.getAttribute('data-scale')).toBe('1')
    expect(qa('.gs-nodes [data-kind="tree"]')).toHaveLength(10)
    expect(q('.gs-nodes [data-kind="root"]')).not.toBeNull()
    expect(q('.tg')!.getAttribute('data-lamp')).toBe('waiting')
    expect(q('.tg-ledger')!.textContent).toMatch(/WAITING/)
    expect(q('.tg-ledger')!.textContent).toMatch(/No evidence store is connected/)
    expect(qa('.sn').every((s) => !/\d+ records?/.test(s.getAttribute('aria-label') ?? ''))).toBe(true)
  })
  it('the wheel is the default view and the tree view is one press away; the choice is kept on this device', async () => {
    await open(nullPort)
    expect(q('.gs')!.getAttribute('data-mode')).toBe('wheel')
    const radio = [...m!.container.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent === 'Tree')!
    click(radio)
    await flush()
    expect(q('.gs')!.getAttribute('data-mode')).toBe('tree')
    expect(localStorage.getItem(VIEW_KEY)).toBe('tree')
    m!.unmount(); m = null
    await open(nullPort)
    expect(q('.gs')!.getAttribute('data-mode')).toBe('tree')
  })
  it('the selection is the same node in both views', async () => {
    await open(nullPort, { tree: 'academic', node: academic.nodes[4].id, view: 'wheel' })
    expect(q('.gs-nodes [data-selected="true"]')!.getAttribute('data-id')).toBe(academic.nodes[4].id)
    click([...m!.container.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent === 'Tree')!)
    await flush()
    expect(q('.gs-nodes [data-selected="true"]')!.getAttribute('data-id')).toBe(academic.nodes[4].id)
    expect(q('.nd-name')!.textContent).toBe(academic.nodes[4].name)
  })
  it('Next opens the open skill that has waited longest, in its tree', async () => {
    await open(nullPort)
    click(button(/^Next/))
    await flush()
    expect(q('.tg')!.getAttribute('data-scale')).toBe('3')
    expect(q('.nd-name')!.textContent).toBe(TREES()[0].branches[0].nodes[0].name)
  })
  it('a tree node opens the tray with its branches, and "Show only" cuts the canvas to that tree', async () => {
    await open(nullPort)
    click(node('money'))
    await flush()
    expect(q('.nd')!.getAttribute('data-kind')).toBe('tree')
    expect(q('.nd')!.textContent).toMatch(/Budgeting/)
    click(button(/^Show only Money/))
    await flush()
    expect(q('.tg')!.getAttribute('data-scale')).toBe('3')
    expect(qa('.gs-nodes [data-kind="tree"]')).toHaveLength(0)   // the tree is the root now
    expect(q('.gs-nodes [data-kind="root"]')!.getAttribute('data-id')).toBe('money')
  })
})

describe('any node opens, and says in words what it is (item 5)', () => {
  it('a locked skill: LOCKED, what unlocks it, what it is, and no evidence yet', async () => {
    await open(nullPort, { tree: 'academic' })
    const locked = academic.branches[3].nodes[2]
    click(node(locked.id))
    await flush()
    const d = q('.nd')!
    expect(d.getAttribute('data-state')).toBe('locked')
    expect(d.textContent).toMatch(/LOCKED/)
    expect(d.textContent).toMatch(new RegExp(`Locked\\. It opens when “${academic.branches[3].nodes[1].name}” holds evidence`))
    expect(d.textContent).toMatch(/What unlocks it/)
    expect(d.textContent).toMatch(/The last step of Statistics/)
    expect(d.textContent).toMatch(/No evidence yet/)
  })
  it('an untouched seed says Untouched; a mastered one says Mastered; one in progress says so', async () => {
    await open(createFixturePort(), { tree: 'academic' })
    click(node(academic.branches[4].nodes[0].id))
    await flush()
    expect(q('.nd-state')!.textContent).toMatch(/OPEN Untouched/)
    click(node(academic.branches[0].nodes[2].id))
    await flush()
    expect(q('.nd-state')!.textContent).toMatch(/EVIDENCED Mastered/)
    click(node(academic.branches[1].nodes[1].id))
    await flush()
    expect(q('.nd-state')!.textContent).toMatch(/IN PROGRESS In progress/)
  })
  it('a skill with links lists what it also uses and what uses it, with the reason, and a chip selects the other end', async () => {
    await open(nullPort, { tree: 'all', node: 'engineering/electronics/ohm-and-kirchhoff' })
    const d = q('.nd')!
    expect(d.textContent).toMatch(/Also uses/)
    expect(d.textContent).toMatch(/Circuits and induction/)
    expect(d.textContent).toMatch(/Ohm and Kirchhoff are the circuit laws of electromagnetism/)
    expect(d.textContent).toMatch(/Skills that use it/)
    expect(d.textContent).toMatch(/Pins and timers/)
    click(button(/Circuits and induction/, d))
    await flush()
    expect(q('.nd-name')!.textContent).toBe('Circuits and induction')
  })
  it('a branch and the root open too', async () => {
    await open(nullPort, { tree: 'academic' })
    click(node('academic/calculus'))
    await flush()
    expect(q('.nd')!.getAttribute('data-kind')).toBe('branch')
    expect(q('.nd')!.textContent).toMatch(/Limits and continuity/)
    click(node('academic'))
    await flush()
    expect(q('.nd')!.textContent).toMatch(/Calculus/)
  })
})

describe('the skill drawer keeps its honest keys', () => {
  it('on the null adapter every writing key stays and says why it is off; nothing is invented', async () => {
    await open(nullPort, { tree: 'academic', node: academic.branches[0].nodes[0].id })
    const d = q('.nd')!
    expect(d.textContent).toMatch(/WAITING/)
    const keys = [...d.querySelectorAll<HTMLButtonElement>('button.ww-btn')].filter((b) => /Add evidence|Self-mark|10-minute drill/.test(b.textContent ?? ''))
    expect(keys.length).toBe(3)
    expect(keys.every((b) => b.getAttribute('aria-disabled') === 'true')).toBe(true)
    expect(d.textContent).toMatch(/OPEN/)
  })
  it('a self-mark draws CLAIMED and never EVIDENCED', async () => {
    const port = await open(createFixturePort({ mode: 'empty' }), { tree: 'academic', node: academic.branches[0].nodes[0].id })
    click(button(/Self-mark/, q('.nd')!))
    await flush()
    expect(q('.nd')!.getAttribute('data-state')).toBe('claimed')
    expect(q('.nd-state')!.textContent).toMatch(/CLAIMED/)
    expect(q('.nd-state')!.textContent).not.toMatch(/EVIDENCED/)
    expect(port.all!().filter((r) => r.kind === 'self')).toHaveLength(1)
    expect(node(academic.branches[0].nodes[0].id)!.getAttribute('data-state')).toBe('claimed')
  })
  it('an empty evidence area names the ledger lamp state, not a fixed word', async () => {
    const port = createFixturePort({ mode: 'empty' })
    const bad = { ...port, read: async () => ({ state: 'fault' as const, reason: 'The evidence ledger did not answer.', records: [] }) }
    await open(bad, { tree: 'academic', node: academic.branches[0].nodes[0].id })
    expect(q('.nd-empty')!.textContent).toMatch(/No evidence yet\. FAULT:/)
  })
  it('deleting a record lowers the growth on the next read', async () => {
    const port = await open(createFixturePort(), { tree: 'academic', node: academic.branches[0].nodes[2].id })
    const label = () => q('.tg-spine')!.getAttribute('aria-label')!
    const before = Number(/(\d+) of \d+ nodes evidenced/.exec(label())![1])
    expect(before).toBeGreaterThan(0)
    click(qa('.nd-rec button.ww-btn')[0])
    click(qa('.nd-rec button.ww-btn')[0])
    await flush()
    expect(Number(/(\d+) of \d+ nodes evidenced/.exec(label())![1])).toBe(before - 1)
    expect(port.all!().some((r) => r.deletedAt)).toBe(true)
  })
  it('Esc closes the tray, and Esc again goes back to the grove', async () => {
    await open(createFixturePort(), { tree: 'academic', node: academic.branches[0].nodes[0].id })
    key(q('.nd')!, 'Escape')
    await flush()
    expect(q('.nd')).toBeNull()
    expect(q('.tg')!.getAttribute('data-scale')).toBe('2')
    key(q('.tg')!, 'Escape')
    await flush()
    expect(q('.tg')!.getAttribute('data-scale')).toBe('1')
  })
  it('the controls are real buttons with names (no drag-only control)', async () => {
    await open(createFixturePort(), { tree: 'academic' })
    const names = qa('.tg-controls button').map((b) => b.getAttribute('aria-label'))
    for (const re of [/Pan left/, /Pan right/, /Pan up/, /Pan down/, /Zoom in/, /Zoom out/, /Fit/]) expect(names.some((n) => re.test(n ?? '')), String(re)).toBe(true)
  })
})

describe('his own skills (item 6)', () => {
  it('Add a skill: a name, a branch of his own, a link and a goal; it is drawn, kept on this device only, and says so', async () => {
    await open(nullPort)
    click(button(/Add a skill/))
    await flush()
    const form = q('form.nd-addskill')!
    expect(form.textContent).toMatch(/Kept on this device only\. The engine does not store skills yet\./)
    expect(form.textContent).toMatch(/Skills proposed from your accounts and goals need the engine/)
    expect(form.textContent).toMatch(/PLANNED/)
    click(button(/^Add the skill/, form))
    await flush()
    expect(q('form.nd-addskill [role="alert"]')!.textContent).toMatch(/Give the skill a name/)
    const inputs = form.querySelectorAll<HTMLInputElement>('input')
    type(inputs[0], 'Publishing a weekly post')
    const selects = form.querySelectorAll<HTMLSelectElement>('select')
    expect(selects[0].value).toBe(MINE_BRANCH)
    type(selects[2], 'academic/writing/a-full-report')
    click(button(/^Add the link/, form))
    type(inputs[inputs.length - 1], 'One post a week until March')
    await flush()
    click(button(/^Add the skill/, q('form.nd-addskill')!))
    await flush()
    const mine = q('.gs-nodes [data-kind="mine"]')!
    expect(mine).not.toBeNull()
    expect(qa('.gs-nodes [data-kind="tree"]')).toHaveLength(11)   // the ten and "Mine"
    const d = q('.nd')!
    expect(d.getAttribute('data-kind')).toBe('mine')
    expect(d.textContent).toMatch(/Kept on this device only/)
    expect(d.textContent).toMatch(/One post a week until March/)
    expect(d.textContent).toMatch(/A full report/)
    expect(d.textContent).toMatch(/0 entries logged/)
    expect(JSON.parse(localStorage.getItem(CUSTOM_KEY)!)[0]).toMatchObject({ name: 'Publishing a weekly post', branch: MINE_BRANCH, links: ['academic/writing/a-full-report'] })
  })
  it('progress is only the entries he logs: a dated entry counts one, and nothing reads as mastered', async () => {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify([{ id: '@c/x1', name: 'Code hosting habit', branch: 'engineering/version-control', parent: 'engineering/version-control/commits-and-history', links: [], goal: '', created: '2026-11-20', log: [] }]))
    resetCustomCache()
    await open(nullPort, { tree: 'engineering', node: '@c/x1' })
    const d = q('.nd')!
    expect(d.textContent).toMatch(/Grows from/)
    expect(d.textContent).toMatch(/Commits and history/)
    const [date, note] = [...d.querySelectorAll<HTMLInputElement>('input')]
    type(date, '2026-11-17')
    type(note, 'Pushed a reviewed change')
    click(button(/^Log an entry/, d))
    await flush()
    expect(q('.nd')!.textContent).toMatch(/1 entry logged/)
    expect(q('.nd')!.textContent).toMatch(/Pushed a reviewed change/)
    expect(q('.nd')!.textContent).not.toMatch(/EVIDENCED|Mastered/)
    expect(JSON.parse(localStorage.getItem(CUSTOM_KEY)!)[0].log).toEqual([{ at: '2026-11-17', note: 'Pushed a reviewed change' }])
    // it hangs under its parent in the graph, and survives a reload
    m!.unmount(); m = null
    resetCustomCache()
    await open(nullPort, { tree: 'engineering' })
    expect(node('@c/x1')).not.toBeNull()
  })
  it('a stored list that is not valid is dropped, never half-shown', async () => {
    localStorage.setItem(CUSTOM_KEY, '{"not": "a list"')
    resetCustomCache()
    await open(nullPort)
    expect(q('.gs-nodes [data-kind="mine"]')).toBeNull()
  })
})
