// Package W (30 Nov): the week read from what the plan engine keeps, the one add line, the editing keys, and the month's words.
// Invented rows only; the fixture week is Mon 16 to Sun 22 Nov 2026 with Wednesday 18 as today.
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { DAY_PORT } from '../../ports'
import { WeekPage } from '../Week'
import { DayAdd } from '../DayAdd'
import { FIXTURE_ATTENDANCE, FIXTURE_TODAY, createEditablePort, createWeekPort } from '../fixtures'
import { datedItems, keptDays, keptRows, keptText, scheduleRows, summarise, summaryWords, type KeptEvent, type KeptPlan } from '../kept'
import { NULL_WEEK_PLAN, parsePlanLine } from '../plan-store'
import { cellView, cellWords } from '../../../../shared/almanac'
import { buttons, cleanup, click, flush, keyDown, render } from '../../../../shared/almanac/__tests__/dom'

afterEach(cleanup)

const EV: KeptEvent[] = [
  { id: 'a', date: '2026-11-16', kind: 'log', minutes: 45, track: 'math', note: 'Fixture series practice' },
  { id: 'b', date: '2026-11-16', kind: 'contract', minutes: 60, title: 'Fixture topic 1' },
  { id: 'c', date: '2026-11-17', kind: 'learning', minutes: 20, note: '' },
  { id: 'd', date: '2026-11-17', kind: 'xp', note: 'a game' },
  { id: 'e', date: '2026-11-17', kind: 'node', note: 'started' },
  { id: 'f', date: '2026-11-17', kind: 'quest', track: 'body' },
]
const PLAN: KeptPlan = {
  events: EV,
  rotation: { 1: { track: 'digital', label: 'Track A' }, 2: { track: 'math', label: 'Track B' } },
  schedule: { library: { start: '10:00', minutes: 180 }, evening: { start: '19:30', minutes: 60 }, protected: { start: '17:30', minutes: 90, label: 'Social' }, weekend: { start: '11:00', minutes: 60 } },
  todayBlocks: [{ id: 'library', label: 'Library · exam plan', start: '09:00', minutes: 120, kind: 'library' }],
  todayDate: '2026-11-18',
}

describe('what the plan engine keeps, as rows of a week', () => {
  it('turns things he did into done rows, LIVE, and leaves out XP and node changes', () => {
    const mon = keptRows(EV, '2026-11-16')
    expect(mon.map((r) => r.text)).toEqual(['Fixture series practice', 'Fixture topic 1'])
    expect(mon.every((r) => r.status === 'done' && r.state === 'live' && r.source === 'kept' && !r.movable)).toBe(true)
    expect(mon[0].minutes).toBe(45)
    const tue = keptRows(EV, '2026-11-17')
    expect(tue.map((r) => r.text)).toEqual(['Learning entry', 'Quest session, body'])
    expect(tue[1].kind).toBe('body')
    expect(keptRows(null, '2026-11-16')).toEqual([])
    expect(keptText({ id: 'x', date: 'd', kind: 'log', track: 'ml' })).toBe('Time logged, ML')
  })
  it('builds each weekday from the weekly schedule as the engine does, and uses today\'s own blocks for today', () => {
    const mon = scheduleRows(PLAN, '2026-11-16', '2026-11-18')
    expect(mon.map((r) => `${r.time} ${r.text}`)).toEqual(['10:00 Library · Track A', '17:30 Social', '19:30 Evening · practice questions'])
    expect(mon.every((r) => r.status === 'planned' && r.past && r.source === 'schedule')).toBe(true)
    expect(mon[1].kind).toBe('rest')
    const sat = scheduleRows(PLAN, '2026-11-21', '2026-11-18')
    expect(sat.map((r) => `${r.time} ${r.minutes}`)).toEqual(['11:00 60', '18:00 240'])
    expect(sat.some((r) => r.past)).toBe(false)
    expect(scheduleRows(PLAN, '2026-11-18', '2026-11-18').map((r) => r.text)).toEqual(['Library · exam plan'])
    expect(scheduleRows({ ...PLAN, schedule: null, todayDate: null }, '2026-11-16', '2026-11-18')).toEqual([])
  })
  it('says a day in words: done and planned counts, never a word of failure', () => {
    const rows = [...keptRows(EV, '2026-11-16'), ...scheduleRows(PLAN, '2026-11-16', '2026-11-18')]
    const s = summarise(rows)
    expect(s).toEqual({ done: 2, planned: 3, minutes: 105 })
    expect(summaryWords(s, true)).toBe('2 done · 3 planned')
    expect(summaryWords({ done: 0, planned: 0, minutes: 0 }, true)).toBe('nothing kept')
  })
  it('gives the month a done mark per contract, learning entry and quest session, and leaves the time logs to liveDays', () => {
    const days = keptDays(EV)
    expect(days.map((d) => [d.date, d.marks.map((m) => `${m.kind}:${m.count}`).join(',')])).toEqual([['2026-11-16', 'study:1'], ['2026-11-17', 'study:1,body:1']])
  })
  it('names exams and deadlines as dated items', () => {
    expect(datedItems([{ date: '2026-11-30', title: 'Paper one' }], [{ closes: '2026-12-04', org: 'Lab' }, { closes: null, org: 'None' }])).toEqual([
      { date: '2026-11-30', label: 'Paper one', kind: 'exam' }, { date: '2026-12-04', label: 'Lab', kind: 'deadline' },
    ])
  })
  it('reads a leading time off an added line', () => {
    expect(parsePlanLine('16:00 revise the notes')).toEqual({ time: '16:00', text: 'revise the notes' })
    expect(parsePlanLine('9.30 walk')).toEqual({ time: '09:30', text: 'walk' })
    expect(parsePlanLine('read 25:00 pages')).toEqual({ time: null, text: 'read 25:00 pages' })
  })
})

describe('the month says a day in words', () => {
  it('counts done and planned across kinds, names an exam or a deadline, and has a short form for the phone', () => {
    const v = cellView('2026-11-16', { date: '2026-11-16', marks: [{ kind: 'study', done: true, count: 2, state: 'live' }, { kind: 'class', done: false, count: 3, state: 'live' }], minutes: 70, state: 'live' }, { date: '2026-11-16', label: 'Paper one', kind: 'exam' })
    expect(v.say.map((s) => s.text)).toEqual(['Exam: Paper one', '2 done · 1 h 10 m', '3 planned'])
    expect(v.say.map((s) => s.short)).toEqual(['Exam', '2 done', '3 to do'])
    expect(cellWords([], { date: 'd', label: 'Lab', kind: 'deadline' }, false, null)).toEqual([{ kind: 'deadline', text: 'Deadline: Lab', short: 'Due' }])
    // a source with no figure yet is said "planned", with no number
    expect(cellWords([{ kind: 'google', done: false, count: null, state: 'planned' }], undefined, false, null).map((s) => s.text)).toEqual(['planned'])
  })
})

describe('the one add line', () => {
  it('says "Not saved" and why on the null store, and keeps the typed line', async () => {
    const r = render(<DayAdd store={NULL_WEEK_PLAN} dates={['2026-11-18']} date="2026-11-18" today="2026-11-18" />)
    const input = r.container.querySelector<HTMLInputElement>('.dadd-input')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => { setter.call(input, 'revise'); input.dispatchEvent(new Event('input', { bubbles: true })) })
    act(() => { r.container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    await flush(4)
    expect(r.container.querySelector('.dadd-say')!.textContent).toContain('Not saved: the day plan has no route')
    expect(input.value).toBe('revise')
    expect(r.container.querySelector('select')).toBeNull() // one day: no day choice
  })
})

describe('the week on the bench port that takes rows', () => {
  const mount = async () => {
    const e = createEditablePort(createWeekPort())
    const r = render(<WeekPage today={FIXTURE_TODAY} form="desk" port={e.port} planStore={e.store} attendance={FIXTURE_ATTENDANCE} simulated kept={PLAN} />)
    await flush(8)
    return { c: r.container, e }
  }
  const type = (input: HTMLInputElement, v: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => { setter.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  it('shows the kept rows first on a day gone, then its plan', async () => {
    const { c } = await mount()
    const mon = [...c.querySelectorAll<HTMLElement>('.wk-day[data-date="2026-11-16"] .wk-block')]
    expect(mon[0].dataset.status).toBe('done')
    // the fixture port adds its own rows to Monday, so a column of six shows the kept rows first and at least one schedule row
    expect(mon.slice(0, 2).every((b) => b.dataset.status === 'done')).toBe(true)
    expect(mon.some((b) => b.dataset.source === 'schedule')).toBe(true)
    // the head counts every row of the day (the fixture port's three done rows and the two kept ones), not only the six drawn
    expect(c.querySelector('.wk-day[data-date="2026-11-16"] .wk-sum')!.textContent).toBe('5 done · 3 planned')
  })
  it('adds a row to any day, then moves it, marks it done and removes it, each through the port', async () => {
    const { c, e } = await mount()
    const sel = c.querySelector<HTMLSelectElement>('.wk-adder select')!
    act(() => { sel.value = '2026-11-20'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    type(c.querySelector<HTMLInputElement>('.wk-adder .dadd-input')!, '16:00 fixture added')
    act(() => { c.querySelector('.wk-adder form, form.wk-adder')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    await flush(10)
    expect(e.added()).toEqual([{ id: 'fx-add-1', time: '16:00', kind: 'intent', text: 'fixture added', status: 'planned' }])
    const block = () => c.querySelector<HTMLElement>('.wk-block[data-id="fx-add-1"]')
    expect(block()!.closest('.wk-day')!.getAttribute('data-date')).toBe('2026-11-20')
    act(() => { block()!.focus() })
    await flush(2)
    keyDown(block()!, 'm')
    keyDown(block()!, 'ArrowRight')
    keyDown(block()!, 'Enter')
    await flush(10)
    expect(block()!.closest('.wk-day')!.getAttribute('data-date')).toBe('2026-11-21')
    act(() => { block()!.focus() })
    await flush(2)
    click(buttons(c, 'Done')[0])
    await flush(10)
    expect(block()!.dataset.status).toBe('done')
    act(() => { block()!.focus() })
    await flush(2)
    click(buttons(c, 'Remove')[0])
    await flush(10)
    expect(block()).toBeNull()
    expect(c.querySelector('.wk-line')!.textContent).toContain('Removed in the fixture only')
  })
  it('on the null port says once that changes are not kept, and a schedule row says where it changes', async () => {
    const r = render(<WeekPage today={FIXTURE_TODAY} form="desk" port={DAY_PORT} attendance={null} kept={PLAN} />)
    await flush(8)
    expect(r.container.querySelectorAll('[data-noroute]')).toHaveLength(1)
    const sched = r.container.querySelector<HTMLElement>('.wk-block[data-source="schedule"]')!
    act(() => { sched.focus() })
    await flush(2)
    expect(r.container.querySelector('[data-where]')!.textContent).toContain('weekly schedule')
    expect(buttons(r.container, 'Remove')).toHaveLength(0)
  })
})
