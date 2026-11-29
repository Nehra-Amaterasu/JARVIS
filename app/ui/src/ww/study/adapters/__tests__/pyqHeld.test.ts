// The held-back totals (V13; R-06 with wave EW14 W2's `held` and `held_counts`) against a fake engine: ONE call, status=pending with
// limit=1 (R-06 took 1.8 to 2.2 s a call on his real store), the engine's numbers kept as sent, an older engine said apart, a refusal
// passed through word for word, and no call at all with the gate off. Every record is invented.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHeldClient, heldTotals } from '../pyqHeld'
import { questionRow } from '../pyqMap'
import { env, fakeEngine, QUESTION, refuse } from './fakeEngine'

const R06 = 'GET /api/mission/pyq/questions'
const make = (over: { gate?: () => boolean; token?: () => string } = {}) => createHeldClient({ gate: () => true, token: () => 'tok', now: () => 5000, ...over })
afterEach(() => { vi.unstubAllGlobals() })

describe('heldTotals', () => {
  it('sums the reasons, takes the rest from the total, and orders the reasons most first', () => {
    const t = heldTotals(env('live', '52 questions.', { total: 52, held_counts: { 'not from a text layer': 9, 'no marks': 31 } }))
    expect(t).toEqual({ supported: true, pending: 52, held: 40, take: 12, reasons: [{ reason: 'no marks', n: 31 }, { reason: 'not from a text layer', n: 9 }] })
  })
  it('an engine with no held_counts is not supported, and nothing is a count', () => {
    expect(heldTotals(env('live', 'x', { total: 7 }))).toEqual({ supported: false, pending: null, held: null, take: null, reasons: [] })
  })
  it('a count that is not a positive whole number is dropped, not drawn', () => {
    expect(heldTotals(env('live', 'x', { total: 3, held_counts: { 'no marks': 2, '': 4, 'no subject': -1, 'no unit and topic': 1.5 } })).reasons).toEqual([{ reason: 'no marks', n: 2 }])
  })
})

describe('the client', () => {
  it('asks R-06 once, for pending questions of the paper, one row, and keeps the engine\'s state and sentence', async () => {
    const eng = fakeEngine({ [R06]: { json: env('live', '52 questions. The rule holds back 40 of the pending ones; each says why.', { items: [QUESTION], total: 52, held_counts: { 'no marks': 40 } }) } })
    const r = await make().totals('p-aaaaaaaaaaaa')
    expect(eng.calls).toHaveLength(1)
    const qy = eng.calls[0].query
    expect([qy.get('status'), qy.get('limit'), qy.get('paper'), qy.get('held')]).toEqual(['pending', '1', 'p-aaaaaaaaaaaa', null])
    expect(r.state).toBe('live')
    expect(r.reason).toBe('52 questions. The rule holds back 40 of the pending ones; each says why.')
    expect(r.data).toMatchObject({ supported: true, pending: 52, held: 40, take: 12 })
  })
  it('"No questions match." is WAITING with its zero counts, so the desk can say nothing is held back', async () => {
    fakeEngine({ [R06]: { json: env('waiting', 'No questions match.', { items: [], total: 0, held_counts: {} }) } })
    const r = await make().totals()
    expect(r.state).toBe('waiting')
    expect(r.data).toEqual({ supported: true, pending: 0, held: 0, take: 0, reasons: [] })
  })
  it('a 400 is the engine\'s own sentence as FAULT', async () => {
    fakeEngine({ [R06]: refuse(400, 'held is 1 (only what the rule holds back) or 0 (only what it would take).') })
    const r = await make().totals()
    expect(r).toMatchObject({ state: 'fault', reason: 'held is 1 (only what the rule holds back) or 0 (only what it would take).', data: null })
  })
  it('gate off or no token: no call, WAITING', async () => {
    const eng = fakeEngine({ [R06]: { json: env('live', 'x', { total: 1, held_counts: {} }) } })
    expect((await make({ gate: () => false }).totals()).state).toBe('waiting')
    expect((await make({ token: () => '' }).totals()).state).toBe('waiting')
    expect(eng.calls).toHaveLength(0)
  })
})

describe('the row mapper', () => {
  it('passes held word for word, null as null, and leaves it out for an older engine', () => {
    expect(questionRow({ ...QUESTION, held: 'no marks' }, undefined).held).toBe('no marks')
    expect(questionRow({ ...QUESTION, held: '' }, undefined).held).toBe('')
    expect(questionRow({ ...QUESTION, status: 'accepted', held: null }, undefined).held).toBeNull()
    expect('held' in questionRow(QUESTION, undefined)).toBe(false)
  })
})
