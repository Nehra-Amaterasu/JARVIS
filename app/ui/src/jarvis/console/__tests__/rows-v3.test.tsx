// Console > Hardware and Console > Crew under the v3 look (package C, plan row V5, 30 Nov): the switches are the kit's soft v3 Key and
// say their state in words, a press sends the same command as the rocker did and shows Sending until the engine answers, a refusal
// is a sentence in the row, a virtual relay sends nothing; the staff and the route are one row per item. The look is read once per
// page load, so the test stands it in with a mock of shell/look (as ww/focus/__tests__/v3.test.tsx does).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { mount } from '../../../__tests__/ww/_stubs'

vi.mock('../../../shell/look', () => ({ lookV3Enabled: () => true, glassEnabled: () => true, setLookV3: () => {}, setGlass: () => {}, LOOK_KEY: 'app.look', GLASS_KEY: 'app.glass' }))

import { CrewView } from '../Crew'
import { HardwareView } from '../Hardware'
import { BOARD_WIFI, FEED, FIXED_NOW, LIMBS, PORTS } from '../fixtures'
import { placeName, switchReading } from '../rows'
import { JARVIS_PLANNED } from '../../planned'
import type { LimbsView } from '../../../lib/limbs'

let m: ReturnType<typeof mount> | null = null
beforeEach(() => { window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia })
afterEach(() => { m?.unmount(); m = null })

const click = (el: Element | null) => { act(() => { (el as HTMLElement).click() }) }
const text = (root: ParentNode = document.body) => (root.textContent ?? '').replace(/\s+/g, ' ')
type Device = LimbsView['devices'][number]
const dev = (over: Partial<Device>): Device => ({ id: 'fx', name: 'Fixture relay', kind: 'light', board: 'esp32', channel: 1, state: { on: false }, link: 'wifi', hardware_on: false, confirmed: true, note: '', ...over })
const VIRTUAL: LimbsView = { ...LIMBS, devices: [...LIMBS.devices, dev({ id: 'virt', name: 'Fixture virtual', link: 'virtual', confirmed: false, hardware_on: null })] }

describe('switchReading: what the board said, in words', () => {
  it('says on or off only when the board confirmed it', () => {
    expect(switchReading(dev({ state: { on: true }, hardware_on: true, confirmed: true }))).toMatchObject({ state: 'live', reason: 'On, the board confirmed' })
    expect(switchReading(dev({ state: { on: false }, hardware_on: false, confirmed: true }))).toMatchObject({ state: 'live', reason: 'Off, the board confirmed' })
  })
  it('a relay the board never reported is not answering; a mismatch says both sides', () => {
    expect(switchReading(dev({ confirmed: false, hardware_on: null }))).toMatchObject({ state: 'waiting', reason: 'Not answering: the board has not reported this relay' })
    expect(switchReading(dev({ state: { on: true }, confirmed: false, hardware_on: false }))).toMatchObject({ state: 'waiting', reason: 'Sent on, the board still says off' })
  })
  it('a command in flight says what it asked for; a virtual relay is planned', () => {
    expect(switchReading(dev({ state: { on: false } }), { pending: true, to: true }).reason).toBe('Sending on, waiting for the engine to answer')
    expect(switchReading(dev({ link: 'virtual' }), { pending: true, to: true }).state).toBe('planned')
  })
})

describe('placeName', () => {
  it('reads a view id the way the top plate names a place', () => {
    expect(placeName('core.sound')).toBe('Core / Sound')
    expect(placeName('phone')).toBe('Phone')
  })
})

describe('HardwareView under the v3 look', () => {
  it('draws one soft v3 key per relay, lit when commanded on, and no rocker or rack', () => {
    m = mount(<HardwareView board={BOARD_WIFI} ports={PORTS} limbs={LIMBS} now={FIXED_NOW * 1000} />)
    const rows = [...m.container.querySelectorAll('[data-relay]')]
    expect(rows).toHaveLength(LIMBS.devices.length)
    expect(m.container.querySelector('.k-rocker, .sp-rack')).toBeNull()
    for (const [i, r] of rows.entries()) {
      const key = r.querySelector('.v3-key')!
      expect(key.getAttribute('aria-pressed')).toBe(String(LIMBS.devices[i].state.on))
      expect(key.getAttribute('aria-label')).toContain(LIMBS.devices[i].name)
    }
    // the unconfirmed one (the desk lamp in the fixture: hardware_on null) says it is not answering
    expect(text(m.container.querySelector('[data-relay="lamp"]')!)).toContain('Not answering')
  })
  it('one press sends the opposite of the commanded state, shows Sending until the answer, and a refusal in a sentence', async () => {
    let settle: (v: string | void) => void = () => {}
    const onRelay = vi.fn(() => new Promise<string | void>((res) => { settle = res }))
    m = mount(<HardwareView board={BOARD_WIFI} ports={PORTS} limbs={LIMBS} onRelay={onRelay} />)
    const fan = () => m!.container.querySelector('[data-relay="fan"]')!
    click(fan().querySelector('.v3-key'))
    expect(onRelay).toHaveBeenCalledWith('fan', true)
    expect(fan().getAttribute('data-pending')).toBe('true')
    expect(fan().querySelector('.v3-key')!.textContent).toBe('Sending')
    expect(text(fan())).toContain('Sending on, waiting for the engine to answer')
    // a second press while it is in flight sends nothing
    click(fan().querySelector('.v3-key'))
    expect(onRelay).toHaveBeenCalledTimes(1)
    await act(async () => { settle('The relay board is not linked.') })
    expect(fan().getAttribute('data-pending')).toBeNull()
    expect(text(fan().querySelector('.cnr-refusal')!)).toBe('Refused: The relay board is not linked.')
  })
  it('after a taken command the row waits for the next relay list, then shows what the board said', async () => {
    let settle: (v: string | void) => void = () => {}
    const onRelay = vi.fn(() => new Promise<string | void>((res) => { settle = res }))
    m = mount(<HardwareView board={BOARD_WIFI} ports={PORTS} limbs={LIMBS} onRelay={onRelay} />)
    click(m.container.querySelector('[data-relay="fan"] .v3-key'))
    await act(async () => { settle() })
    expect(m.container.querySelector('[data-relay="fan"]')!.getAttribute('data-pending')).toBe('true')
    const next = { ...LIMBS, devices: LIMBS.devices.map((d) => (d.id === 'fan' ? { ...d, state: { on: true }, hardware_on: true } : d)) }
    m.render(<HardwareView board={BOARD_WIFI} ports={PORTS} limbs={next} onRelay={onRelay} />)
    const fan = m.container.querySelector('[data-relay="fan"]')!
    expect(fan.getAttribute('data-pending')).toBeNull()
    expect(text(fan)).toContain('On, the board confirmed')
    expect(fan.querySelector('.v3-key')!.getAttribute('aria-pressed')).toBe('true')
  })
  it('a virtual relay has a locked key and a press sends nothing', () => {
    const onRelay = vi.fn()
    m = mount(<HardwareView board={BOARD_WIFI} ports={PORTS} limbs={VIRTUAL} onRelay={onRelay} />)
    const row = m.container.querySelector('[data-relay="virt"]')!
    expect(row.querySelector('.v3-key')!.getAttribute('data-kind')).toBe('locked')
    click(row.querySelector('.v3-key'))
    expect(onRelay).not.toHaveBeenCalled()
    expect(text(row)).toContain('Planned: a virtual switch')
  })
  it('keeps the settings folder: three tabs, the firmware gate, the pins', () => {
    m = mount(<HardwareView board={BOARD_WIFI} ports={PORTS} limbs={LIMBS} panels={{ link: <p id="classic-link">link</p> }} />)
    expect([...m.container.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Wi-Fi link', 'Firmware', 'Pins'])
    expect(m.container.querySelector('#classic-link')).not.toBeNull()
    expect(m.container.querySelector('.cnr-pane[role="tabpanel"]')).not.toBeNull()
  })
})

describe('CrewView under the v3 look', () => {
  const agent = (id: string, state: 'idle' | 'error' | 'off', name = id) => ({ id, name, role: `does ${id}`, state, summary: state === 'idle' ? 'all well' : '', data: {}, health: { runs: 1, errors: 0, last_error: state === 'error' ? 'locked' : null, avg_ms: 1, last_tick: FIXED_NOW - 5, cadence_s: 60 } })
  const load = { status: 'ok' as const, view: { agents: Array.from({ length: 10 }, (_, i) => agent(`a${i}`, i % 3 === 1 ? 'error' : i % 3 === 2 ? 'off' : 'idle')), events: [] } }
  it('lists every member (no cap of eight) with its name, role, state chip and a Run key', () => {
    const run = vi.fn()
    m = mount(<CrewView load={load} feed={FEED} now={FIXED_NOW} onRun={run} />)
    const rows = [...m.container.querySelectorAll('[data-agent]')]
    expect(rows).toHaveLength(10)
    expect(rows[1].getAttribute('data-state')).toBe('fault')
    expect(text(rows[1])).toContain('locked')
    expect(rows[1].querySelector('.v3-chip')!.textContent).toContain('FAULT')
    click(rows[0].querySelector('.v3-key'))
    expect(run).toHaveBeenCalledWith('a0')
  })
  it('the route is one row per planned item: what, where, its line, its state word; a press opens it', () => {
    const open = vi.fn()
    m = mount(<CrewView load={{ status: 'absent' }} feed={[]} now={FIXED_NOW} onOpenPlate={open} />)
    const rows = [...m.container.querySelectorAll('[data-route]')]
    expect(rows).toHaveLength(Math.min(14, JARVIS_PLANNED.length))
    expect(text(rows[0])).toContain('Agents')
    expect(text(rows[0])).toContain('Console / Crew')
    expect(text(rows[0])).toContain('PLANNED')
    click(rows[0].querySelector('button'))
    expect(open).toHaveBeenCalledWith(JARVIS_PLANNED[0].id)
    expect(text(m.container)).toContain('the staff is not running yet')
  })
  it('a simulated line of the narration says so in words', () => {
    m = mount(<CrewView load={load} feed={FEED} now={FIXED_NOW} />)
    expect(text(m.container.querySelector('.cnr-said')!)).toContain('simulated')
  })
})
