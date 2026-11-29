// V13, the review desk that leads with the exceptions: on 28 Nov he accepted 65 questions on 13 papers unread. When the engine says
// what acceptance by rule holds back (R-06 `held`, wave EW14 W2), the desk opens on those, prints each reason in the engine's words,
// takes its numbers from the engine's totals (never from what it loaded), has no bulk accept, and asks again only after his write.
// An older engine leaves the desk as it was, with one line. Every question and count here is invented.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { mount } from '../../../../__tests__/ww/_stubs'
import { QUESTIONS, TOPICS, TRACE } from '../../papers/fixtures'
import { ReviewDesk, heldScope, RULE_SWITCH, TOO_OLD } from '../ReviewDesk'
import { initialReview, reduceReview } from '../reviewModel'
import { COPY } from '../../papers/copy'
import type { ClientReply } from '../../adapters/types'
import type { HeldTotals } from '../../adapters/pyqHeld'
import type { QuestionRow } from '../../ports'

let m: ReturnType<typeof mount> | null = null
afterEach(() => { m?.unmount(); m = null })

// the seven pending questions of the invented 2024 paper, three of them held back by the rule
const REASONS: (string | null)[] = ['', 'no marks', '', 'not from a text layer', 'no marks', '', '']
const BASE = QUESTIONS.filter((x) => x.year === 2024)
const HELD: QuestionRow[] = BASE.map((q, i) => ({ ...q, held: REASONS[i] }))
const OLD: QuestionRow[] = BASE

// the engine's totals are deliberately larger than what this desk loaded, so a count taken from the page would show
const TOTALS: HeldTotals = { supported: true, pending: 52, held: 40, take: 12, reasons: [{ reason: 'no marks', n: 31 }, { reason: 'not from a text layer', n: 9 }] }
const live = (data: HeldTotals): ClientReply<HeldTotals> => ({ state: 'live', reason: '52 questions.', since: 1, data })

const key = (el: Element, k: string, init: KeyboardEventInit = {}) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })) })
const q = (sel: string) => m!.container.querySelector(sel) as HTMLElement
const qa = (sel: string) => Array.from(m!.container.querySelectorAll<HTMLElement>(sel))
const click = (el: Element) => act(() => (el as HTMLElement).click())
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve() })
const desk = () => q('[data-component="review-desk"]')
const options = () => qa('.rv-held [role="radio"]').map((b) => b.textContent)
const boxes = () => qa('.rv-box').map((b) => b.getAttribute('aria-label') ?? '')

async function open(rows: QuestionRow[], reply: ClientReply<HeldTotals> | (() => Promise<ClientReply<HeldTotals>>), extra: Partial<React.ComponentProps<typeof ReviewDesk>> = {}) {
  const onDecide = vi.fn(async () => ({ state: 'live' }))
  const heldTotals = vi.fn(typeof reply === 'function' ? reply : async () => reply)
  m = mount(<ReviewDesk questions={rows} topics={TOPICS} events={TRACE} state="live" paperLabel="Paper 2024" onDecide={onDecide} heldTotals={heldTotals} {...extra} />)
  await flush()
  return { onDecide, heldTotals }
}

describe('the held-back desk', () => {
  it('opens on "Held back" with the engine\'s counts, not a count of the loaded page', async () => {
    const { heldTotals } = await open(HELD, live(TOTALS))
    expect(heldTotals).toHaveBeenCalledTimes(1)
    expect(options()).toEqual(['Held back (40)', 'The rule would take (12)', 'All pending (52)'])
    expect(q('.rv-held [role="radio"][aria-checked="true"]').textContent).toBe('Held back (40)')
    // only the three held questions are on the page, and the desk says it holds 3 of the engine's 40
    expect(qa('.rv-box')).toHaveLength(3)
    expect(q('[data-partial]').textContent).toBe('3 of the 40 held back are loaded on this desk.')
    expect(q('.rv-count b').textContent).toBe('0 of 3')
  })

  it('prints each reason as text beside the question, and the summary as "reason: n" keys', async () => {
    await open(HELD, live(TOTALS))
    expect(q('.rv-held-why').textContent).toBe('Held back by the rule: no marks.')
    expect(qa('.rv-why-key').map((b) => b.textContent)).toEqual(['no marks: 31', 'not from a text layer: 9'])
    expect(boxes()[0]).toContain('held back: no marks')
    key(desk(), 'j')
    expect(q('.rv-held-why').textContent).toBe('Held back by the rule: not from a text layer.')
  })

  it('a reason key filters the loaded list and says it is this page only (the engine has no filter by reason)', async () => {
    const { heldTotals } = await open(HELD, live(TOTALS))
    click(q('.rv-why-key[data-reason="not from a text layer"]'))
    expect(qa('.rv-box')).toHaveLength(1)
    expect(q('.rv-why-key[data-reason="not from a text layer"]').getAttribute('aria-pressed')).toBe('true')
    expect(q('[data-page-only]').textContent).toBe('This page only: the engine does not filter by reason, so these are the 1 loaded here of the 9 it counts for "not from a text layer".')
    // pressed again it lets go; no reason press asks the engine
    click(q('.rv-why-key[data-reason="not from a text layer"]'))
    expect(qa('.rv-box')).toHaveLength(3)
    expect(heldTotals).toHaveBeenCalledTimes(1)
  })

  it('"The rule would take" and "All pending" are one press away, and the rule\'s switch is named, not offered', async () => {
    await open(HELD, live(TOTALS))
    expect(q('[data-rule-switch]').textContent).toBe(`The rule would take 12. ${RULE_SWITCH}`)
    click(qa('.rv-held [role="radio"]')[1])
    expect(qa('.rv-box')).toHaveLength(4)
    expect(q('.rv-held-why').textContent).toContain('The rule would take this one')
    click(qa('.rv-held [role="radio"]')[2])
    expect(qa('.rv-box')).toHaveLength(7)
  })

  it('has no bulk accept: no "Accept all certain" key, and Shift+A takes nothing', async () => {
    const { onDecide } = await open(HELD, live(TOTALS))
    expect(q('.rv-primary')).toBeNull()
    expect(m!.container.textContent).not.toContain(COPY.acceptCertain)
    key(desk(), 'A', { shiftKey: true })
    expect(onDecide).not.toHaveBeenCalled()
  })

  it('A accepts the question under the cursor, Enter does nothing, and the totals are read once more after the write lands', async () => {
    const after: HeldTotals = { ...TOTALS, pending: 51, held: 39, reasons: [{ reason: 'no marks', n: 30 }, { reason: 'not from a text layer', n: 9 }] }
    let n = 0
    const { onDecide, heldTotals } = await open(HELD, async () => live(n++ === 0 ? TOTALS : after))
    key(desk(), 'Enter')
    expect(onDecide).not.toHaveBeenCalled()
    expect(heldTotals).toHaveBeenCalledTimes(1)
    key(desk(), 'a')
    expect(onDecide).toHaveBeenCalledTimes(1)
    expect(onDecide).toHaveBeenCalledWith({ kind: 'accept', qid: BASE[1].id })
    await flush()
    expect(heldTotals).toHaveBeenCalledTimes(2)
    expect(options()[0]).toBe('Held back (39)')
    // the accepted question stays where he left it, marked, until he changes the filter
    expect(boxes()[0]).toMatch(/accepted/)
    expect(q('.rv-count b').textContent).toBe('1 of 3')
  })

  it('makes no write without a press: opening, filtering and choosing a reason write nothing', async () => {
    const { onDecide } = await open(HELD, live(TOTALS))
    click(qa('.rv-held [role="radio"]')[1])
    click(qa('.rv-held [role="radio"]')[0])
    click(q('.rv-why-key'))
    key(desk(), 'j')
    expect(onDecide).not.toHaveBeenCalled()
  })

  it('says "nothing held back" in words when the engine counts none', async () => {
    const none: QuestionRow[] = BASE.map((x) => ({ ...x, held: '' }))
    await open(none, live({ supported: true, pending: 7, held: 0, take: 7, reasons: [] }))
    expect(options()[0]).toBe('Held back (0)')
    expect(q('.rv-none').textContent).toBe('Nothing is held back: the rule would take every pending question here.')
    expect(qa('.rv-why-key')).toHaveLength(0)
  })

  it('a refusal prints the engine\'s reason as it is, and the desk keeps the rows\' own words', async () => {
    const said = 'held is 1 (only what the rule holds back) or 0 (only what it would take).'
    await open(HELD, { state: 'fault', reason: said, since: 1, data: null })
    expect(q('.rv-held-say').textContent).toContain(said)
    expect(q('.rv-held-say [data-lamp="fault"]')).not.toBeNull()
    // no number is invented while the engine could not count
    expect(options()).toEqual(['Held back', 'The rule would take', 'All pending'])
    expect(qa('.rv-box')).toHaveLength(3)
  })

  it('opened at one question (a Strata cell) it opens on every pending question, so that question is on screen', async () => {
    await open(HELD, live(TOTALS), { startId: BASE[0].id })
    expect(q('.rv-held [role="radio"][aria-checked="true"]').textContent).toBe('All pending (52)')
    expect(q('.rv-box[data-sel="true"]').getAttribute('aria-label')).toContain(BASE[0].number)
  })
})

describe('an older engine', () => {
  it('sends no held on its rows: the desk is as before, asks for no totals, and says so in one line', async () => {
    const { heldTotals } = await open(OLD, live(TOTALS))
    expect(heldTotals).not.toHaveBeenCalled()
    expect(q('.rv-held')).toBeNull()
    expect(q('[data-too-old]').textContent).toBe(TOO_OLD)
    expect(qa('.rv-box')).toHaveLength(7)
    expect(q('.rv-primary')).not.toBeNull()
  })
  it('answers without held_counts: the same', async () => {
    await open(HELD, live({ supported: false, pending: null, held: null, take: null, reasons: [] }))
    expect(q('.rv-held')).toBeNull()
    expect(q('[data-too-old]').textContent).toBe(TOO_OLD)
    expect(qa('.rv-box')).toHaveLength(7)
  })
  it('with no totals source at all (the gallery) the desk never speaks of it', () => {
    m = mount(<ReviewDesk questions={HELD} topics={TOPICS} events={TRACE} state="simulated" />)
    expect(q('.rv-held')).toBeNull()
    expect(q('[data-too-old]')).toBeNull()
  })
})

describe('the scope in the reducer', () => {
  const items = initialReview(HELD).items
  it('heldScope picks by the engine\'s word on each row', () => {
    expect(heldScope(items, 'held', null)).toEqual([BASE[1].id, BASE[3].id, BASE[4].id])
    expect(heldScope(items, 'held', 'no marks')).toEqual([BASE[1].id, BASE[4].id])
    expect(heldScope(items, 'take', null)).toEqual([BASE[0].id, BASE[2].id, BASE[5].id, BASE[6].id])
    expect(heldScope(items, 'all', null)).toHaveLength(7)
  })
  it('stepping and the next pending question stay inside the scope; a split part joins it', () => {
    let s = reduceReview(initialReview(HELD), { type: 'scope', ids: heldScope(items, 'held', null) })
    expect(s.cursorId).toBe(BASE[1].id)
    s = reduceReview(s, { type: 'step', by: 1 })
    expect(s.cursorId).toBe(BASE[3].id)
    s = reduceReview(s, { type: 'accept' })
    expect(s.cursorId).toBe(BASE[4].id)
    s = reduceReview(s, { type: 'split' })
    expect(s.scope).toContain(`${BASE[4].id}b`)
    s = reduceReview(s, { type: 'scope', ids: [] })
    expect(s.cursorId).toBeNull()
  })
})
