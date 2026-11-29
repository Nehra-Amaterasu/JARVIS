// Papers without a subject on the Prepare face (L1, 28 Nov): each paper's own title, the suggested subject and who suggested it, one
// press per paper on a named button and no accept-all (the engine found 3 of its 27 model picks wrong by the paper's title), the counts
// read again once after a write and never on a timer, a refusal printed as the engine sent it, and Enter on the page writing nothing.
// Every record is invented.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '../../../../__tests__/ww/_stubs'
import type { ClientReply } from '../../adapters/types'
import { loosePaper, type LoosePaper, type PrepClient, type PrepCounts } from '../../adapters/pyqPrep'
import { PrepFace } from '../PrepFace'
import { looseRows } from '../prepModel'
import { PAGE } from '../SubjectSuggestions'

let m: ReturnType<typeof mount> | null = null
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { m?.unmount(); m = null; vi.useRealTimers() })

const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
const click = async (el: Element | null | undefined) => { expect(el, 'element to click').toBeTruthy(); await act(async () => { (el as HTMLElement).click() }); await flush(0) }
const q = (sel: string) => m!.container.querySelector(sel) as HTMLElement | null
const qa = (sel: string) => Array.from(m!.container.querySelectorAll<HTMLElement>(sel))
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rep = (state: ClientReply<unknown>['state'], reason: string, data: unknown): ClientReply<any> => ({ state, reason, since: 1, data })

const SUBJECTS = [
  { subject: 'fixture-signals', name: 'Fixture Signals', papers: 2, questions: 10, pending: 10, accepted: 0, withMarks: 4, tagged: 0, sheetReadyTopics: 0 },
  { subject: 'fixture-circuits', name: 'Fixture Circuits', papers: 1, questions: 5, pending: 5, accepted: 0, withMarks: 5, tagged: 0, sheetReadyTopics: 0 },
]
const COUNTS: PrepCounts = {
  papers: 6, withoutSubject: 3, questions: 30, pending: 30, accepted: 0, withMarks: 9, tagged: 0, sheetReadyTopics: 0, questionBanks: 0, notQuestions: 0,
  marksNotPrinted: 0, acceptedUnmarked: 0, solutions: null, courses: null, bySubject: SUBJECTS,
}
const LP = (id: string, over: Partial<LoosePaper> = {}): LoosePaper => ({ id, title: `Invented ${id} paper`, filename: `${id}.pdf`, role: '', year: null, suggestion: '', suggestionModel: '', ...over })
// p-model: the model's pick on file; p-rule: the rule finds the code on it; p-none: nobody named one; p-odd: the model named no subject of his
const LOOSE = [LP('p-model', { suggestion: 'fixture-circuits', suggestionModel: 'claude:haiku' }), LP('p-rule'), LP('p-none'), LP('p-odd', { suggestion: 'history', suggestionModel: 'claude:haiku' })]
const RULES = {
  items: [
    { paper: 'p-rule', title: 'Invented p-rule paper', subject: 'fixture-signals', rule: 'code', written: '', reason: "The subject's course code is on it." },
    { paper: 'p-none', title: 'Invented p-none paper', subject: '', rule: '', written: '', reason: 'No rule found a subject.' },
  ],
  counts: {}, model: '', asked: 0, roles: [], pairs: 0,
}

interface Script { loose?: ClientReply<LoosePaper[]>[]; set?: ClientReply<unknown> }
function fake(s: Script = {}) {
  const calls: string[] = []
  let looseI = 0
  const looses = s.loose ?? [rep('live', '6 papers on file.', LOOSE), rep('live', '6 papers on file.', LOOSE.filter((p) => p.id !== 'p-model'))]
  const none = async () => rep('waiting', 'x', null)
  const client = {
    model: vi.fn(async () => { calls.push('model'); return rep('live', 'Rules only.', { provider: 'off', claudeModel: null, name: '', available: { local: false, claude: false }, sendsOut: false }) }),
    counts: vi.fn(async () => { calls.push('counts'); return rep('live', '30 questions on 6 papers.', COUNTS) }),
    policy: vi.fn(async () => { calls.push('policy'); return rep('live', 'Off: nothing enters the bank without your review.', { autoAccept: false }) }),
    runStatus: vi.fn(async () => { calls.push('runStatus'); return rep('waiting', 'No preparation run yet.', null) }),
    subjects: vi.fn(async (r: { apply: boolean; useModel: boolean }) => { calls.push(`subjects apply=${r.apply} model=${r.useModel}`); return rep('live', 'Would set a subject on 1 paper by rule (0 by course, 1 by code, 0 by name); 2 still without one.', RULES) }),
    loosePapers: vi.fn(async () => { calls.push('loosePapers'); return looses[Math.min(looseI++, looses.length - 1)] }),
    setSubject: vi.fn(async (id: string, sid: string) => { calls.push(`setSubject ${id} ${sid}`); return s.set ?? rep('live', 'Paper updated.', { id, subject: sid }) }),
    setModel: vi.fn(none), reread: vi.fn(none), tags: vi.fn(none), setPolicy: vi.fn(none), accept: vi.fn(none), unaccept: vi.fn(none),
    runStart: vi.fn(none), runStop: vi.fn(none), setRole: vi.fn(none), abortAll: vi.fn(),
  } as unknown as PrepClient
  return { client, calls, sets: () => calls.filter((c) => c.startsWith('setSubject')) }
}
async function open(f: ReturnType<typeof fake>, onChanged?: () => void) {
  m = mount(<PrepFace client={f.client} onChanged={onChanged} />)
  await flush(0)
  await flush(0)
}
const row = (id: string) => q(`[data-loose="${id}"]`)

describe('papers without a subject', () => {
  it('opens with two reads and no write: the rules are asked with apply false and no model', async () => {
    const f = fake()
    await open(f)
    expect(f.calls).toContain('loosePapers')
    expect(f.calls).toContain('subjects apply=false model=false')
    expect(f.sets()).toEqual([])
  })

  it("each row shows the paper's own title, the suggested subject and who suggested it; a rule's comes first", async () => {
    const f = fake()
    await open(f)
    const ids = qa('[data-loose]').map((r) => r.getAttribute('data-loose'))
    expect(ids).toEqual(['p-rule', 'p-model', 'p-odd', 'p-none'])
    expect(row('p-rule')!.querySelector('[data-title]')!.textContent).toBe('Invented p-rule paper')
    expect(row('p-rule')!.querySelector('[data-suggestion]')!.textContent).toBe('Suggested: Fixture Signals, by the rule: the course code on it.')
    expect(row('p-rule')!.querySelector('[data-reason]')!.textContent).toBe("The rules' look: The subject's course code is on it.")
    expect(row('p-model')!.querySelector('[data-suggestion]')!.textContent).toBe('Suggested: Fixture Circuits, by the model (claude:haiku).')
    expect(row('p-none')!.querySelector('[data-suggestion]')!.textContent).toContain('No suggestion')
    expect(row('p-none')!.querySelector('[data-reason]')!.textContent).toBe("The rules' look: No rule found a subject.")
    expect(q('[data-loose-count]')!.textContent).toBe('4 papers have no subject; 3 have a suggestion.')
  })

  it('has no accept-all: one Accept key per paper with a suggestion among his subjects, and nothing else that sets more than one', async () => {
    const f = fake()
    await open(f)
    const accepts = qa('[data-key="accept-suggestion"]')
    expect(accepts.map((b) => b.closest('[data-loose]')!.getAttribute('data-loose'))).toEqual(['p-rule', 'p-model'])
    expect(qa('button').filter((b) => /\ball\b/i.test(b.textContent ?? '')).map((b) => b.textContent)).toEqual([])
    // a pick that is not one of his subjects is said, and has no one-press key
    expect(row('p-odd')!.textContent).toContain('"history" is not one of your subjects, so it cannot be accepted as it is.')
    expect(row('p-odd')!.querySelector('[data-key="accept-suggestion"]')).toBeNull()
  })

  it('one press sets one paper through R-04, then the list and the counts are read again once, and never on a timer', async () => {
    const f = fake()
    const changed = vi.fn()
    await open(f, changed)
    const before = { counts: f.calls.filter((c) => c === 'counts').length, loose: f.calls.filter((c) => c === 'loosePapers').length }
    await click(row('p-model')!.querySelector('[data-key="accept-suggestion"]'))
    await flush(0)
    expect(f.sets()).toEqual(['setSubject p-model fixture-circuits'])
    expect(f.calls.filter((c) => c === 'loosePapers').length).toBe(before.loose + 1)
    expect(f.calls.filter((c) => c === 'counts').length).toBe(before.counts + 1)
    expect(changed).toHaveBeenCalledTimes(1)
    expect(row('p-model')).toBeNull()
    expect(q('[data-loose-done]')!.textContent).toContain('Invented p-model paper: Fixture Circuits. Paper updated.')
    const n = f.calls.length
    await flush(60_000)
    expect(f.calls.length).toBe(n)
  })

  it('choosing another subject is its own press on a named key', async () => {
    const f = fake()
    await open(f)
    const r = row('p-model')!
    expect(r.querySelector('[data-key="set-chosen"]')!.getAttribute('aria-disabled')).toBe('true')
    const sel = r.querySelector('select') as HTMLSelectElement
    await act(async () => { sel.value = 'fixture-signals'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    await flush(0)
    expect(r.querySelector('[data-key="set-chosen"]')!.textContent).toContain('Set Fixture Signals')
    await click(r.querySelector('[data-key="set-chosen"]'))
    expect(f.sets()).toEqual(['setSubject p-model fixture-signals'])
  })

  it('Enter and Space pressed on the page write nothing', async () => {
    const f = fake()
    await open(f)
    for (const key of ['Enter', ' ']) {
      await act(async () => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
        m!.container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      })
    }
    await flush(0)
    expect(f.sets()).toEqual([])
  })

  it("a refusal prints the engine's sentence, keeps the row and reads nothing again", async () => {
    const f = fake({ set: rep('fault', 'A subject is a short name of letters, digits and dashes.', null) })
    await open(f)
    const loose = f.calls.filter((c) => c === 'loosePapers').length
    await click(row('p-rule')!.querySelector('[data-key="accept-suggestion"]'))
    expect(row('p-rule')!.querySelector('[data-said="refused-p-rule"]')!.textContent).toBe('FAULT A subject is a short name of letters, digits and dashes.')
    expect(f.calls.filter((c) => c === 'loosePapers').length).toBe(loose)
    expect(row('p-rule')).toBeTruthy()
  })

  it('a 409 while a run goes is WAITING with its sentence', async () => {
    const f = fake({ set: rep('waiting', 'A preparation run is going; wait for it or stop it.', null) })
    await open(f)
    await click(row('p-rule')!.querySelector('[data-key="accept-suggestion"]'))
    expect(row('p-rule')!.querySelector('[data-said="refused-p-rule"]')!.textContent).toBe('WAITING A preparation run is going; wait for it or stop it.')
  })

  it(`draws ${PAGE} rows at a time`, async () => {
    const many = Array.from({ length: PAGE + 3 }, (_, i) => LP(`p-${i}`))
    const f = fake({ loose: [rep('live', 'ok', many)] })
    await open(f)
    expect(qa('[data-loose]').length).toBe(PAGE)
    await click(q('[data-key="loose-more"]'))
    expect(qa('[data-loose]').length).toBe(PAGE + 3)
  })

  it('an engine that is not connected says so and draws no row', async () => {
    const f = fake({ loose: [rep('waiting', 'the paper engine is not connected yet', null)] })
    await open(f)
    expect(q('[data-said="loose"]')!.textContent).toBe('WAITING the paper engine is not connected yet')
    expect(qa('[data-loose]').length).toBe(0)
  })
})

describe('the pure parts', () => {
  it('R-01 rows: a paper with a subject or a solution sheet is not loose; the model pick is kept with its name', () => {
    expect(loosePaper({ id: 'a', subject: 'x' })).toBeNull()
    expect(loosePaper({ id: 'b', subject: '', role: 'solution' })).toBeNull()
    expect(loosePaper({ id: '', subject: '' })).toBeNull()
    expect(loosePaper({ id: 'c', subject: '', title: 'T', subject_suggestion: 'Fixture-Signals', subject_suggestion_model: 'fake:m' }))
      .toEqual({ id: 'c', title: 'T', filename: '', role: '', year: null, suggestion: 'fixture-signals', suggestionModel: 'fake:m' })
  })
  it("a rule's pick beats the model's on the same paper; the file name stands in for a missing title", () => {
    const rows = looseRows([LP('x', { title: '', suggestion: 'fixture-circuits', suggestionModel: 'm' })], [{ paper: 'x', subject: 'fixture-signals', rule: 'name', reason: "The subject's name is on it." }], SUBJECTS)
    expect(rows[0]).toMatchObject({ title: 'x.pdf', suggestion: 'fixture-signals', suggestionName: 'Fixture Signals', by: 'name' })
  })
})
