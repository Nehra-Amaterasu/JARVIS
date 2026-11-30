// Package A (plan row V7, 30 Nov): the room plan as the main thing of Presence and Teach as one plan for making a recording,
// under the v3 look (the look is switched on here by a mock: vitest builds with the older frame as the default). Pure rules
// first (the mark, the note, label placement, the row status, the signal in words), then the drawing and the two views.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '../../../__tests__/ww/_stubs'
import { readBelief } from '../../../lib/belief'
import { clock, rowStatus, signalWords, type DrillBlock } from '../../../lib/teachTrain'
import { FIXTURE_ROOM, FIXTURE_ZONES, fixtureState, fixtureStore } from '../fixtures'
import { PlanLegend, RoomPlan, placeLabel, planMark, planNote } from '../RoomPlan'

vi.mock('../TwinStage', () => ({ default: () => <div data-testid="twin-host" /> }))
vi.mock('../../../shell/v3', async (orig) => ({ ...(await orig<typeof import('../../../shell/v3')>()), lookV3Enabled: () => true }))

const { PresenceView } = await import('../PresenceView')
const { TeachView } = await import('../TeachView')

let m: ReturnType<typeof mount> | null = null
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') })) })
afterEach(() => { m?.unmount(); m = null; vi.unstubAllGlobals() })
const text = (c: Element) => (c.textContent ?? '').replace(/\s+/g, ' ')

const belief = (over: Record<string, unknown> = {}) => readBelief({
  state: 'in_room', confidence: 0.5, motion: 0.3, zones_trusted: false,
  zones: [{ id: 'desk', name: 'desk', p: 0.5, x: 1, y: 0.8, r: 0.5 }, { id: 'bed', name: 'bed', p: 0.2, x: 3, y: 2.4, r: 0.6 }], ...over,
})

describe('the mark', () => {
  it('untrusted zones give one room-wide spot, "in the room, not sure where", its confidence capped like the twin', () => {
    const mk = planMark(belief({ confidence: 0.97 }), 'live', FIXTURE_ZONES)!
    expect(mk.place).toBe('in the room, not sure where')
    expect(mk.roomWide).toBe(true)
    expect(mk.conf).toBe(0.9)
  })
  it('trusted zones name the best zone by the zone map; under the 30 % line nothing is drawn', () => {
    expect(planMark(belief({ zones_trusted: true }), 'live', FIXTURE_ZONES)?.place).toBe('At the desk')
    expect(planMark(belief({ zones_trusted: true, zones: [{ id: 'desk', name: 'desk', p: 0.2, x: 1, y: 1 }] }), 'live', FIXTURE_ZONES)).toBeNull()
  })
  it('no board, no mark; an empty room, no mark', () => {
    expect(planMark(belief(), 'none', FIXTURE_ZONES)).toBeNull()
    expect(planMark(belief({ state: 'empty' }), 'live', FIXTURE_ZONES)).toBeNull()
  })
})

describe('the note says what the plan is drawn from, in words', () => {
  it('estimated layout, no board', () => {
    expect(planNote(FIXTURE_ROOM, 'none', false, null, null, 'predicting')).toEqual(['Drawn from an estimated layout, not a measured one.', 'No board connected: no position is predicted.'])
  })
  it('no layout read; the server not answering', () => {
    expect(planNote(null, 'none', true, null, null, 'predicting')).toEqual(['The layout has not been read yet: the floor is a placeholder.', 'The app server is not answering, so nothing is predicted.'])
  })
  it('simulated frames are stamped and the prediction says predicting with its confidence', () => {
    const mk = planMark(belief(), 'simulated', FIXTURE_ZONES)
    const n = planNote(FIXTURE_ROOM, 'simulated', false, mk, belief(), 'predicting')
    expect(n[1]).toBe('SIMULATED frames: the mark is generated, not measured.')
    // the mark says the place and confidence; the note does not repeat it
    expect(n).toHaveLength(2)
    expect(planNote(FIXTURE_ROOM, 'live', false, null, readBelief({ state: 'empty', confidence: 0.7 }), 'predicting')[1]).toBe('Predicting: no motion seen, confidence 70 %.')
  })
})

describe('label placement', () => {
  it('takes the anchor when it is free and moves off a taken spot without covering it', () => {
    const a = placeLabel({ x: 100, y: 100 }, 60, 20, [], { w: 400, h: 300 })
    expect(a).toMatchObject({ clear: true, moved: false })
    const b = placeLabel({ x: 100, y: 100 }, 60, 20, [a], { w: 400, h: 300 })
    expect(b.clear).toBe(true)
    expect(b.moved).toBe(true)
    expect(b.x + b.w <= a.x || a.x + a.w <= b.x || b.y + b.h <= a.y || a.y + a.h <= b.y).toBe(true)
  })
})

describe('Teach rules', () => {
  const blk: DrillBlock = { idx: 1, zone: 'desk', activity: 'still', fan: false, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: sit at the desk, still. Fan off.' }
  it('a row is done when this recording kept its length for the place', () => {
    expect(rowStatus(blk, undefined)).toEqual({ done: false, text: 'not yet' })
    expect(rowStatus(blk, { desk: 20 })).toEqual({ done: false, text: '20 of 50 s kept' })
    expect(rowStatus(blk, { desk: 52 })).toEqual({ done: true, text: 'done, 52 s kept' })
  })
  it('clock reads seconds and minutes', () => {
    expect(clock(42)).toBe('42 s')
    expect(clock(125)).toBe('2 min 05 s')
  })
  it('the signal in words: arriving, silent, simulated, no server', () => {
    const base = { online: true, source: 'hardware', lastAt: 10_000, now: 10_300, fps: 98 }
    expect(signalWords(base)).toEqual({ arriving: true, text: 'Arriving from the board: 98 frames a second, the last one 0.3 s ago.' })
    expect(signalWords({ ...base, now: 18_000 }).text).toBe('NOT arriving: no frame for 8 s. Until frames return this stretch keeps nothing usable.')
    expect(signalWords({ ...base, source: 'simulation' }).arriving).toBe(false)
    expect(signalWords({ ...base, online: false }).text).toBe('NOT arriving: the app server is not answering.')
  })
})

describe('the plan drawing', () => {
  it('names every zone and both link ends, and the mark says PREDICTING with its confidence', () => {
    m = mount(<RoomPlan room={FIXTURE_ROOM} source="live" names={FIXTURE_ZONES} belief={belief()} trusted={false} status="predicting" />)
    const svg = m.container.querySelector('.aan3-plan-svg')!
    const labels = [...svg.querySelectorAll('.aan3-label')].map((g) => text(g))
    expect(labels).toEqual(expect.arrayContaining(['At the desk', 'On the bed', 'By the door', 'ESP32 board', 'Router']))
    expect(text(svg.querySelector('.aan3-mark')!)).toBe('PREDICTINGin the room, not sure whereconfidence 50 %')
    expect(svg.querySelectorAll('.aan3-zone')).toHaveLength(3)
    expect(svg.querySelectorAll('[data-clear="false"]')).toHaveLength(0)
  })
  it('no board draws no mark, and the legend says what each mark means in words', () => {
    m = mount(<><RoomPlan room={FIXTURE_ROOM} source="none" names={FIXTURE_ZONES} belief={belief()} trusted={false} status="predicting" /><PlanLegend source="none" mark={false} /></>)
    expect(m.container.querySelector('.aan3-mark')).toBeNull()
    expect(text(m.container.querySelector('.aan3-legend')!)).toContain('Zone (an area, not a position)')
  })
})

describe('v3 Presence: the plan is the first tray', () => {
  it('draws the plan, its note and legend in tray 1, one canvas (the terrain) in tray 2', () => {
    m = mount(<PresenceView state={fixtureState('simulated')} store={fixtureStore()} fixture />)
    const c = m.container
    const t1 = c.querySelector('.s3-tray[data-step="1"]')!
    expect(t1.querySelector('.aan3-plan-svg')).not.toBeNull()
    expect(t1.querySelector('.aan3-legend')).not.toBeNull()
    expect(text(t1.querySelector('[data-testid="aan3-plan-note"]')!)).toContain('SIMULATED frames')
    expect(c.querySelectorAll('canvas')).toHaveLength(1)
    expect(c.querySelector('.s3-tray[data-step="2"] canvas')).not.toBeNull()
    // nothing lost: the source key, the corrections, the fan rocker, the arc and the tape are all still drawn
    for (const s of ['.js-start', '.js-pred', '.js-core', '[data-testid="motion-tape"]', '.js-linkrow']) expect(c.querySelector(s), s).not.toBeNull()
  })
})

describe('v3 Teach: one plan for making a recording', () => {
  it('shows the four recording steps, the six phone steps and the model tray, and reads no plan in a specimen', () => {
    m = mount(<TeachView state={fixtureState('simulated')} store={fixtureStore()} fixture />)
    const c = m.container
    const t1 = text(c.querySelector('.s3-tray[data-step="1"]')!)
    for (const s of ['What to record', 'Record', 'Check what was kept', 'What is kept']) expect(t1).toContain(s)
    const t2 = c.querySelector('.s3-tray[data-step="2"]')!
    expect(t2.querySelectorAll('.aan3-step')).toHaveLength(6)
    expect(text(t2)).toContain('python -m aankhen narrate record')
    const t3 = c.querySelector('.s3-tray[data-step="3"]')!
    expect(t3.querySelectorAll('.js-ring')).toHaveLength(4)
    expect(text(t3)).toContain('Train')
    expect(text(t3)).toContain('Measure my room')
    // no key starts a recording in a specimen: the plan is not read, so there is no row to start
    expect(c.querySelector('[data-testid="aan3-step-record"] .js-primary')?.getAttribute('aria-disabled')).toBe('true')
  })
})
