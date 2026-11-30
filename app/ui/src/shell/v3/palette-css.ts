/**
 * The palettes' stylesheet, as text, from the data of palettes.ts; and every contrast pair of a palette, computed. Used by the
 * writer of styles/design/v3/palettes.css and by src/__tests__/v3/palettes.test.ts (which fails when the file and the data
 * differ). No imports, so a plain `node` can load it; the palettes are passed in.
 */
import type { GroundSet, Palette } from './palettes'

type Ground = 'dark' | 'light'

const rgbOfHex = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
const triple = (hex: string) => rgbOfHex(hex).join(', ')
const rgba = (hex: string, a: number) => `rgba(${triple(hex)}, ${a})`

/** The token names glass.css reads, with this ground set's values. Alphas, radii, type, motion and shadow recipes are not here. */
export function tokensOf(g: GroundSet, ground: Ground): Record<string, string> {
  return {
    '--ground-rgb': triple(g.ground),
    '--spine-rgb': triple(g.ground),
    '--tray-rgb': triple(g.tray),
    '--trayn-rgb': triple(g.tray),
    '--trayl-rgb': triple(g.tray),
    '--well-rgb': triple(g.well),
    '--pop': g.pop,
    '--raised': g.raised,
    '--raised-hi': g.raisedHi,
    '--lit-a': g.lit,
    '--lit-b': g.lit,
    // the lit top edge of a tray or key: restated per ground, because a one-ground palette (Steel) on a light project would
    // otherwise keep the light block's .85 white rim (the first Steel pictures of Day showed it as a hairline on every tray)
    '--edge': ground === 'dark' ? 'inset 0 1px 0 rgba(255, 255, 255, 0.055)' : 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
    '--hi': g.hi,
    '--lo': g.lo,
    '--lot': g.lot,
    '--ink': g.ink,
    '--ink2': g.ink2,
    '--ink3': g.ink3,
    '--sim': g.ink2,
    '--locked': g.ink3,
    '--track': rgba(g.ink, 0.1),
    '--focus': g.ink,
    '--gap': g.ground,
    '--live': g.accent,
    '--live-ping': rgba(g.accent, ground === 'dark' ? 0.4 : 0.35),
    '--fault': g.fault,
    '--accent': g.accent,
    // the primary key's fill: the accent, unless the palette paints that key in ink (Neutral, package X); --accent-fill reads it
    '--accent-a': g.fill ?? g.accent,
    '--accent-b': g.fillPressed,
    '--on-accent': g.onFill,
    '--cap-fill': g.cap,
    '--cap-ink': g.capInk,
    '--data': g.data,
  }
}

/** The root form and the specimen-wrapper form of one palette's block on one ground (specificities in palettes.css's head). */
export function selectorsOf(id: string, ground: Ground): string[] {
  const p = `[data-palette='${id}']`
  return ground === 'dark'
    ? [`:root:root:root[data-look='v3']${p}:not([data-contrast='high'])`, `[data-look='v3'][data-look='v3'][data-look='v3']${p}:not([data-contrast='high'])`]
    : [
        `:root:root:root[data-look='v3']${p}[data-theme='clay-light']:not([data-ground='dark']):not([data-contrast='high'])`,
        `[data-look='v3'][data-look='v3'][data-look='v3']${p}[data-ground='light']:not([data-contrast='high'])`,
      ]
}

const HEAD = `/* ==========================================================================
   The palettes (package K, 28 Nov 2026). WRITTEN FROM src/shell/v3/palettes.ts by src/shell/v3/palette-css.ts: do not edit by
   hand; src/__tests__/v3/palettes.test.ts fails when this file and the module differ, and recomputes every contrast pair.

   One attribute, data-palette, on <html> (ShellV3 writes it) or on a specimen wrapper that also carries data-look='v3'. 'amber'
   has no block: it is the base of glass.css. A block redeclares colours only; the alphas, radii, type, motion and the shadow
   recipes stay glass.css's, so glass off, reduced motion and the calm switch work unchanged.

   SPECIFICITY decides, not file order, because glass.css is imported again by the kit and the art stylesheets and may come
   later: the root form (0,6,0 dark, 0,8,0 light) beats the light-ground block (0,4,0) and the per-project accent blocks (0,5,0);
   the wrapper form (0,5,0 / 0,6,0) beats their wrapper forms (0,4,0). Under data-contrast='high' the palettes step aside (the neutral,
   opaque high-contrast look of glass.css applies), and forced colours keep the system colours (every block sits in
   @media not (forced-colors: active)).
   ========================================================================== */
`

/** The whole stylesheet. LF line ends; the writer and the test compare ignoring CR. */
export function paletteCss(palettes: readonly Palette[]): string {
  let css = HEAD
  for (const p of palettes) {
    for (const ground of ['dark', 'light'] as const) {
      // a one-ground palette (Steel) draws its dark set where a light project stands, and says so to the form controls
      const one = p.oneGround && ground === 'light'
      css += `\n/* ${p.name}, ${ground} ground${one ? ': the dark set, the palette has one ground for every project' : ''} */\n@media not (forced-colors: active) {\n  ${selectorsOf(p.id, ground).join(',\n  ')} {\n`
      if (one) css += '    color-scheme: dark;\n'
      for (const [k, v] of Object.entries(tokensOf(p[ground], one ? 'dark' : ground))) css += `    ${k}: ${v};\n`
      css += '  }\n}\n'
    }
  }
  return css
}

// ---------------------------------------------------------------------------------------------- contrast

const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
export const contrast = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
const over = (fg: number[], a: number, bg: number[]) => fg.map((c, i) => c * a + bg[i] * (1 - a))

export interface Pair {
  name: string
  ratio: number
  /** 4.5 for text, 3 for a large display line, a mark or a shape */
  floor: number
}

/**
 * Every pair a palette must hold on one ground. OPAQUE layers (the window is opaque in a browser and whenever the host cannot make
 * it translucent), plus the frosted case for the text a view puts on the bare ground and on a tray: the ground at the glass alpha
 * (.78 dark, .82 light, glass.css) over the worst desktop (white behind dark, black behind light), the tray at .94 / .95 over it.
 */
export function pairsOf(g: GroundSet, ground: Ground): Pair[] {
  const h = rgbOfHex
  const P = (name: string, fg: string | number[], bg: string | number[], floor = 4.5): Pair => ({ name, ratio: contrast(typeof fg === 'string' ? h(fg) : fg, typeof bg === 'string' ? h(bg) : bg), floor })
  const worst = ground === 'dark' ? [255, 255, 255] : [0, 0, 0]
  const fg = over(h(g.ground), ground === 'dark' ? 0.78 : 0.82, worst)
  const ft = over(h(g.tray), ground === 'dark' ? 0.94 : 0.95, fg)
  return [
    P('ink on ground', g.ink, g.ground),
    P('ink2 on ground', g.ink2, g.ground),
    P('ink on tray', g.ink, g.tray),
    P('ink2 on tray', g.ink2, g.tray),
    P('ink3 on tray', g.ink3, g.tray),
    P('ink3 on well', g.ink3, g.well),
    P('ink on raised', g.ink, g.raised),
    P('ink2 on raised', g.ink2, g.raised),
    P('ink on raised hover', g.ink, g.raisedHi),
    P('ink on lit', g.ink, g.lit),
    P('ink2 on lit', g.ink2, g.lit),
    P('ink on popover', g.ink, g.pop),
    P('ink2 on popover', g.ink2, g.pop),
    P('accent text on tray', g.accent, g.tray),
    P('accent mark on ground', g.accent, g.ground, 3),
    P('accent mark on raised', g.accent, g.raised, 3),
    P('label on primary key', g.onFill, g.fill ?? g.accent),
    P('label on pressed key', g.onFill, g.fillPressed),
    P('primary key on tray (non-text)', g.fill ?? g.accent, g.tray, 3),
    P('cap label on cap', g.capInk, g.cap),
    P('fault shape on ground', g.fault, g.ground, 3),
    P('fault text on tray', g.fault, g.tray),
    P('data mark on tray', g.data, g.tray, 3),
    P('focus ring on its gap', g.ink, g.ground, 3),
    P('frosted: ink on ground, worst desktop', h(g.ink), fg),
    P('frosted: ink2 on ground, worst desktop', h(g.ink2), fg),
    P('frosted: ink2 on tray, worst desktop', h(g.ink2), ft),
    P('frosted: ink3 on tray, worst desktop', h(g.ink3), ft),
  ]
}
