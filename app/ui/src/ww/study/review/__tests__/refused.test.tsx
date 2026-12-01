// A write the engine did not take (plan 08 row V25, board request 34 item 5). On 30 Nov the engine answered 400 "Give its marks
// first." to an Accept and the desk kept showing the question accepted. The desk reads the answer now: a refused question goes back
// to what it was, the engine's words are printed where he can see them, and the owner of the counts is told once per answered write.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { mount } from '../../../../__tests__/ww/_stubs'
import { QUESTIONS, TOPICS, TRACE } from '../../papers/fixtures'
import { ReviewDesk, notSaved } from '../ReviewDesk'
import { initialReview, reduceReview } from '../reviewModel'

let m: ReturnType<typeof mount> | null = null
afterEach(() => { m?.unmount(); m = null })

const pending = QUESTIONS.filter((x) => x.year === 2024)
const REFUSAL = 'The engine refused it (HTTP 400): Give its marks first.'
const key = async (k: string) => { await act(async () => { m!.container.querySelector('[data-component="review-desk"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })) }) }
const q = (sel: string) => m!.container.querySelector(sel) as HTMLElement | null
const count = () => q('.rv-count')!.getAttribute('aria-label')

describe('notSaved', () => {
  it('is null for a write that was taken or a caller that answers nothing, and the engine\'s sentence otherwise', () => {
    expect(notSaved(undefined)).toBeNull()
    expect(notSaved({ state: 'live', reason: '' })).toBeNull()
    expect(notSaved({ state: 'simulated', reason: 'invented' })).toBeNull()
    expect(notSaved({ state: 'fault', reason: REFUSAL })).toBe(REFUSAL)
    expect(notSaved({ state: 'waiting', reason: '' })).toBe('the engine gave no reason')
  })
})

describe('restore', () => {
  it('puts a question back as it was, with the cursor on it, and drops an undo that belonged to it', () => {
    const s0 = initialReview(pending)
    const first = s0.items[0]
    const s1 = reduceReview(s0, { type: 'reject', id: first.id, now: 1_000 })
    expect(s1.items[0].status).toBe('rejected')
    expect(s1.undo?.id).toBe(first.id)
    const s2 = reduceReview(s1, { type: 'restore', item: first })
    expect(s2.items[0]).toEqual(first)
    expect(s2.cursorId).toBe(first.id)
    expect(s2.undo).toBeNull()
  })
})

describe('the review desk and a refused write', () => {
  it('an Accept the engine refuses goes back to pending and the engine\'s words are on the strip', async () => {
    const onDecide = vi.fn(async () => ({ state: 'fault', reason: REFUSAL, since: 1, data: null }))
    const onWritten = vi.fn()
    m = mount(<ReviewDesk questions={pending} topics={TOPICS} events={TRACE} state="live" paperLabel="Paper 2024" onDecide={onDecide} onWritten={onWritten} />)
    const before = count()
    const number = pending.find((x) => x.status === 'pending')!.number
    await key('a')
    expect(onDecide).toHaveBeenCalledWith(expect.objectContaining({ kind: 'accept' }))
    expect(count()).toBe(before)
    const line = q('[data-refused]')!
    // the lamp's state word stands before the sentence; the sentence is the last span
    expect(line.lastElementChild!.textContent).toBe(`${number} was not saved: ${REFUSAL}`)
    expect(line.closest('.ww-sr-only')).toBeNull()
    expect(onWritten).toHaveBeenCalledTimes(1)
  })

  it('an Accept the engine takes stays accepted, prints no refusal, and still tells the owner of the counts', async () => {
    const onDecide = vi.fn(async () => ({ state: 'live', reason: '', since: 1, data: { status: 'accepted' } }))
    const onWritten = vi.fn()
    m = mount(<ReviewDesk questions={pending} topics={TOPICS} events={TRACE} state="live" paperLabel="Paper 2024" onDecide={onDecide} onWritten={onWritten} />)
    const before = count()
    await key('a')
    expect(count()).not.toBe(before)
    expect(q('[data-refused]')).toBeNull()
    expect(onWritten).toHaveBeenCalledTimes(1)
  })

  it('the next decision clears the last refusal', async () => {
    let n = 0
    const onDecide = vi.fn(async () => (n++ === 0 ? { state: 'fault', reason: REFUSAL, since: 1, data: null } : { state: 'live', reason: '', since: 1, data: null }))
    m = mount(<ReviewDesk questions={pending} topics={TOPICS} events={TRACE} state="live" paperLabel="Paper 2024" onDecide={onDecide} />)
    await key('a')
    expect(q('[data-refused]')).not.toBeNull()
    await key('a')
    expect(q('[data-refused]')).toBeNull()
  })
})
