// JARVIS's face (owner, 28 Nov): eight formations a glance tells apart, a level only from a real frame, a neutral pose that
// never moves like a meter, and still poses that keep the eight apart. The formations are pure (face.ts), so these run fast.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount } from '../../../__tests__/ww/_stubs'
import { LOOK_KEY, resetLookForTests } from '../../../shell/look'
import { CoreFixture } from '../fixtures'
import {
  FACE_CELLS, FACE_GRID, FACE_STILL_T, LEVEL_ATTACK_S, LEVEL_RELEASE_S, NO_DRIVE, STEP_ROWS, emptyLogRows, faceField, faceLoops, followLevel,
  followMix, litMask, type FaceDrive,
} from '../face'
import { ORB_MODES, type OrbMode } from '../orb'

const N = FACE_CELLS.length
const fieldOf = (mode: OrbMode, t: number, drive: FaceDrive = NO_DRIVE) => {
  const f = new Float32Array(N)
  const a = new Float32Array(N)
  faceField(mode, t, drive, f, a)
  return { f, a }
}
/** Share of lit cells two masks have in common (intersection over union). */
const jaccard = (x: boolean[], y: boolean[]) => {
  let i = 0
  let u = 0
  for (let k = 0; k < x.length; k++) {
    if (x[k] && y[k]) i++
    if (x[k] || y[k]) u++
  }
  return u ? i / u : 1
}

describe('the grid', () => {
  it('is a round display of 277 dots, 19 across', () => {
    expect(N).toBe(277)
    expect(Math.max(...FACE_CELLS.map((c) => c.x))).toBe(18)
    expect(FACE_CELLS.every((c) => c.r <= 9.3)).toBe(true)
  })
})

describe('eight formations, told apart by shape', () => {
  it('every pair of still poses lights a different set of dots (overlap under half)', () => {
    const masks = ORB_MODES.map((m) => litMask(fieldOf(m, FACE_STILL_T[m]).f))
    for (let i = 0; i < ORB_MODES.length; i++) {
      expect(masks[i].some(Boolean), `${ORB_MODES[i]} lights something`).toBe(true)
      for (let j = i + 1; j < ORB_MODES.length; j++) {
        expect(jaccard(masks[i], masks[j]), `${ORB_MODES[i]} vs ${ORB_MODES[j]}`).toBeLessThan(0.5)
      }
    }
  })
  it('each looping mode moves within its cycle; asleep and stopped do not loop', () => {
    for (const m of ORB_MODES) {
      if (!faceLoops(m)) {
        expect(['asleep', 'fault']).toContain(m)
        expect(fieldOf(m, 0).f).toEqual(fieldOf(m, 3.3).f)
        continue
      }
      const a = fieldOf(m, 0.2).f
      const b = fieldOf(m, 0.9).f
      let d = 0
      for (let i = 0; i < N; i++) d += Math.abs(a[i] - b[i])
      expect(d, m).toBeGreaterThan(2)
    }
  })
  it('the path figures are 5 x 5 and differ from one another', () => {
    const rows = Object.values(STEP_ROWS)
    for (const r of rows) expect(r.map((x) => x.length)).toEqual([5, 5, 5, 5, 5])
    expect(new Set(rows.map((r) => r.join('/'))).size).toBe(4)
  })
  it('the empty log lights its cursor only while the core runs', () => {
    expect(emptyLogRows(true).join('')).toContain('#')
    expect(emptyLogRows(false).join('')).not.toContain('#')
  })
})

describe('honest levels: the live formation only from a measured drive', () => {
  for (const mode of ['listening', 'speaking'] as const) {
    it(`${mode}: with no measured frame the level and the bands change nothing, and no dot is the accent`, () => {
      const loud: FaceDrive = { measured: false, level: 1, bands: new Float32Array(24).fill(1), mix: 0 }
      const a = fieldOf(mode, 0.7, NO_DRIVE)
      const b = fieldOf(mode, 0.7, loud)
      expect(b.f).toEqual(a.f)
      expect([...b.a].every((v) => v === 0)).toBe(true)
    })
    it(`${mode}: a measured drive lights more, and those dots are the accent`, () => {
      const quiet: FaceDrive = { measured: true, level: 0.1, bands: new Float32Array(24).fill(0.1), mix: 1 }
      const loud: FaceDrive = { measured: true, level: 0.9, bands: new Float32Array(24).fill(0.9), mix: 1 }
      const sum = (f: Float32Array) => f.reduce((s, v) => s + v, 0)
      const q = fieldOf(mode, 0.7, quiet)
      const l = fieldOf(mode, 0.7, loud)
      expect(sum(l.f)).toBeGreaterThan(sum(q.f) * 1.3)
      expect([...l.a].some((v) => v > 0)).toBe(true)
    })
  }
  it('neutral speaking holds the columns at one height: only light travels (it never moves like a meter)', () => {
    const shape = (t: number) => litMask(fieldOf('speaking', t).f, FACE_GRID + 0.01)
    expect(shape(0.1)).toEqual(shape(0.8))
    expect(shape(0.1)).toEqual(shape(1.7))
  })
  it('neutral listening rings keep one brightness: their peak is the same at every moment', () => {
    const peak = (t: number) => Math.max(...fieldOf('listening', t).f.filter((_, i) => FACE_CELLS[i].r > 1.2))
    expect(peak(0.3)).toBeCloseTo(peak(1.1), 1)
  })
})

describe('the follower: a short attack, a longer release', () => {
  it('rises about 63 percent in the attack time and falls about 63 percent in the release time', () => {
    expect(followLevel(0, 1, LEVEL_ATTACK_S)).toBeCloseTo(1 - Math.exp(-1), 3)
    expect(followLevel(1, 0, LEVEL_RELEASE_S)).toBeCloseTo(Math.exp(-1), 3)
    expect(LEVEL_RELEASE_S).toBeGreaterThan(LEVEL_ATTACK_S * 3)
  })
  it('the neutral-to-live mix only rises while measured', () => {
    expect(followMix(0, true, 0.1)).toBeCloseTo(0.5)
    expect(followMix(0.5, false, 0.1)).toBeCloseTo(0)
    expect(followMix(0, false, 1)).toBe(0)
  })
})

describe('the face in the view', () => {
  let m: ReturnType<typeof mount> | null = null
  beforeEach(() => {
    localStorage.setItem(LOOK_KEY, 'v3')
    resetLookForTests()
  })
  afterEach(() => {
    m?.unmount()
    m = null
    localStorage.removeItem(LOOK_KEY)
    resetLookForTests()
  })
  it('names its figure, and speaking with no frame shows the neutral pose with the "no level" mark', () => {
    m = mount(<CoreFixture kind="speaking" />)
    const c = m.container
    expect(c.querySelector('[data-testid="face"]')!.getAttribute('data-figure')).toBe('speaking')
    expect(c.querySelector('.jc3-hero')!.getAttribute('data-measured')).toBe('false')
    expect(c.querySelector('[data-testid="face-nolevel"]')).not.toBeNull()
    expect(c.querySelector('[data-testid="orb-level"]')!.textContent).toContain('no level')
    // the running step is SAY, raised, with its elapsed time; the others show the last turn's seconds
    const on = c.querySelector('.jc3-path-step[data-on]')!
    expect(on.getAttribute('data-stage')).toBe('say')
    expect(c.querySelector('[data-testid="path-sec-write"]')!.textContent).toBe('0.4 s')
  })
  it('thinking reads no level, so it carries no "no level" mark', () => {
    m = mount(<CoreFixture kind="thinking" />)
    const c = m.container
    expect(c.querySelector('[data-testid="face"]')!.getAttribute('data-figure')).toBe('thinking')
    expect(c.querySelector('[data-testid="face-nolevel"]')).toBeNull()
    expect(c.querySelector('[data-testid="face-meter"]')).toBeNull()
  })
})
