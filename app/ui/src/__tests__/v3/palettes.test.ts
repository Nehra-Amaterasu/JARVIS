// Package K, the palettes: the stylesheet is the module's data (no hand drift), every contrast pair holds on both grounds, the
// rules of the reset still hold inside every palette (no gradient, no glow, the accent never reads as the fault), the selectors
// win where they must, and amber is still the base of glass.css.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast, pairsOf, paletteCss, selectorsOf, tokensOf } from '../../shell/v3/palette-css'
import { AMBER_SWATCH, DEFAULT_PALETTE, PALETTES, PALETTE_IDS, PALETTE_NAME, isPaletteId, swatchOf } from '../../shell/v3/palettes'
import { parse, strip, tokens, tokensCss } from './css'

const SRC = join(__dirname, '..', '..')
const FILE = join(SRC, 'styles', 'design', 'v3', 'palettes.css')
const fileCss = () => readFileSync(FILE, 'utf8').replace(/\r\n/g, '\n')

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
/** Hue in degrees of a hex colour (HSL hue: enough to say how far two signals sit apart). */
function hue(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => c / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max === min) return 0
  const d = max - min
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}
const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
const sat = (hex: string) => {
  const c = rgb(hex)
  return Math.max(...c) - Math.min(...c)
}

describe('the palette set', () => {
  it('seven names: amber (the reset as it was) and six designed sets, each one plain word, and a default that is one of them', () => {
    // package X (30 Nov) added Neutral and made it the default: the owner read Moss's green ground as "gimmicky tints over screen"
    expect(PALETTE_IDS).toHaveLength(7)
    expect(PALETTE_IDS[0]).toBe('amber')
    for (const id of PALETTE_IDS) expect(PALETTE_NAME[id]).toMatch(/^[A-Z][a-z]+$/)
    expect(isPaletteId(DEFAULT_PALETTE)).toBe(true)
    expect(DEFAULT_PALETTE).not.toBe('amber')
    expect(DEFAULT_PALETTE).toBe('neutral')
  })
  it('the default is a TRUE neutral: ground, tray, every key step, the well and the three inks have equal channels on both grounds (HSL saturation 0, the limit is 3 percent), and its light and shade carry no hue', () => {
    const p = PALETTES.find((x) => x.id === DEFAULT_PALETTE)!
    for (const g of ['dark', 'light'] as const) {
      const s = p[g]
      for (const k of ['ground', 'tray', 'raised', 'raisedHi', 'lit', 'pop', 'well', 'ink', 'ink2', 'ink3', 'fill', 'fillPressed', 'onFill'] as const) expect(sat(s[k]!), `${g} ${k} ${s[k]}`).toBe(0)
      for (const k of ['hi', 'lo', 'lot'] as const) {
        const [r, gg, b] = /rgba\((\d+), (\d+), (\d+)/.exec(s[k])!.slice(1).map(Number)
        expect(r === gg && gg === b, `${g} ${k} ${s[k]}`).toBe(true)
      }
      // the accent is a signal, never the primary key's fill
      expect(s.fill).toBeTruthy()
      expect(s.fill).not.toBe(s.accent)
    }
    expect(new Set(PALETTES.map((p) => p.dark.accent)).size).toBe(PALETTES.length)
  })
  it('the amber swatch strip is the base of glass.css', () => {
    const d = tokens('dark', 'on')
    const l = tokens('light', 'on')
    const hex = (t: string) => `#${t.split(',').map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`
    expect(AMBER_SWATCH.dark).toEqual({ ground: hex(d['--ground-rgb']), tray: hex(d['--tray-rgb']), ink: d['--ink'], accent: d['--accent'] })
    expect(AMBER_SWATCH.light).toEqual({ ground: hex(l['--ground-rgb']), tray: hex(l['--tray-rgb']), ink: l['--ink'], accent: l['--accent'] })
    expect(swatchOf('amber', 'dark')).toEqual(AMBER_SWATCH.dark)
  })
  it('at least two palettes make the GROUND itself a colour, on the dark ground (a spread of 6 or more between channels)', () => {
    const coloured = PALETTES.filter((p) => sat(p.dark.ground) >= 6)
    expect(coloured.length, coloured.map((p) => p.id).join(',')).toBeGreaterThanOrEqual(2)
  })
})

describe('palettes.css is written from the module', () => {
  it('the file is exactly paletteCss(PALETTES): edit palettes.ts and rewrite it, never the other way', () => {
    expect(fileCss()).toBe(paletteCss(PALETTES))
  })
  it('the shell imports it after glass.css', () => {
    const shell = readFileSync(join(SRC, 'shell', 'v3', 'shell-v3-tokens.css'), 'utf8')
    expect(shell.indexOf("v3/palettes.css'")).toBeGreaterThan(shell.indexOf("v3/glass.css'"))
  })
  it('every block sits outside forced colours and steps aside under high contrast, and declares only custom properties (and color-scheme for a one-ground palette)', () => {
    const rules = parse(strip(fileCss()))
    expect(rules.length).toBe(PALETTES.length * 2)
    for (const r of rules) {
      expect(r.at).toEqual(['@media not (forced-colors: active)'])
      for (const s of r.selectors) {
        expect(s).toContain("[data-look='v3']")
        expect(s).toContain(":not([data-contrast='high'])")
      }
      for (const k of Object.keys(r.decls)) expect(k).toMatch(/^(--[\w-]+|color-scheme)$/)
    }
  })
  it('no gradient, no glow: colour comes from the ground, the accent and the data', () => {
    expect(fileCss()).not.toMatch(/gradient\(|blur\(|drop-shadow/)
  })
  it('a palette redeclares every colour token the base and light blocks of glass.css set (so nothing of amber leaks through)', () => {
    const colourKeys = ['--ground-rgb', '--spine-rgb', '--tray-rgb', '--trayn-rgb', '--trayl-rgb', '--well-rgb', '--pop', '--raised', '--raised-hi', '--lit-a', '--lit-b', '--hi', '--lo', '--lot', '--ink', '--ink2', '--ink3', '--live', '--live-ping', '--fault', '--sim', '--locked', '--track', '--focus', '--gap', '--accent', '--accent-a', '--accent-b', '--on-accent', '--cap-fill', '--cap-ink']
    const base = tokens('dark', 'on')
    for (const k of colourKeys) expect(base[k], `glass.css has ${k}`).toBeTruthy()
    for (const p of PALETTES) for (const g of ['dark', 'light'] as const) {
      const t = tokensOf(p[g], g)
      for (const k of colourKeys) expect(t[k], `${p.id} ${g} ${k}`).toBeTruthy()
    }
  })
  it('specificity: the root form beats the light-ground and per-project accent blocks of glass.css; the wrapper form beats their wrappers', () => {
    // the class-column specificity: each :root and each attribute counts one (a :not() adds only what it holds)
    const spec = (sel: string) => (sel.match(/:root|\[[^\]]+\]/g) ?? []).length
    // forced colours and high contrast are meant to win over a palette (the palettes step aside there), so they are not counted
    const glass = parse(tokensCss()).filter((r) => !r.at.some((a) => /forced-colors: active\)/.test(a) && !/not \(/.test(a)))
    const maxRoot = Math.max(...glass.flatMap((r) => r.selectors).filter((s) => s.startsWith(':root') && !/contrast|forced/.test(s) && !/\s/.test(s)).map(spec))
    const maxWrap = Math.max(...glass.flatMap((r) => r.selectors).filter((s) => !s.startsWith(':root') && !/contrast/.test(s) && !/\s/.test(s) && !/glass='off'/.test(s)).map(spec))
    const [dr, dw] = selectorsOf('x', 'dark')
    const [lr, lw] = selectorsOf('x', 'light')
    expect(spec(dr)).toBeGreaterThan(maxRoot)
    expect(spec(lr)).toBeGreaterThan(spec(dr))
    expect(spec(dw)).toBeGreaterThan(maxWrap)
    expect(spec(lw)).toBeGreaterThan(spec(dw))
  })
})

describe.each(PALETTES.map((p) => [p.id, p] as const))('%s', (_id, p) => {
  it.each(['dark', 'light'] as const)('every text pair at least 4.5 to 1, every mark and shape 3 to 1, on the %s ground', (g) => {
    const low = pairsOf(p[g], g).filter((x) => x.ratio < x.floor).map((x) => `${x.name} ${x.ratio.toFixed(2)} < ${x.floor}`)
    expect(low).toEqual([])
  })
  it.each(['dark', 'light'] as const)('the accent cannot be read as the fault on the %s ground (30 degrees of hue apart, or a clear lightness step)', (g) => {
    const s = p[g]
    expect(hueGap(hue(s.accent), hue(s.fault)), `${s.accent} against fault ${s.fault}`).toBeGreaterThanOrEqual(30)
  })
  it.each(['dark', 'light'] as const)('the data accent is not the signal accent and not the fault (%s)', (g) => {
    const s = p[g]
    expect(s.data).not.toBe(s.accent)
    expect(hueGap(hue(s.data), hue(s.fault))).toBeGreaterThanOrEqual(30)
  })
  it('the fault reads as a fault on both grounds: a red (hue within 20 degrees of 0) at 3 to 1 or more as a shape', () => {
    for (const g of ['dark', 'light'] as const) {
      expect(hueGap(hue(p[g].fault), 0)).toBeLessThanOrEqual(20)
      expect(contrast(rgb(p[g].fault), rgb(p[g].ground))).toBeGreaterThanOrEqual(3)
    }
  })
  it.skipIf(!!p.oneGround)('the light ground is light and the dark ground is dark (the project grounds stay as they are)', () => {
    const lum = (hex: string) => rgb(hex).reduce((a, b) => a + b, 0) / 3
    expect(lum(p.dark.ground)).toBeLessThan(40)
    expect(lum(p.light.ground)).toBeGreaterThan(200)
  })
})
