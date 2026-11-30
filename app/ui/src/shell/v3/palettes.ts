/**
 * The palettes of package K (28 Nov 2026, docs/design/design-reset-1128.md "Palettes", docs/research/_draft-K.md). The owner
 * rejected two accent schemes in a day ("i dont like these accents, try better crafted unsloped awwwards best category winning
 * color palettes"), so instead of a third guess the System carries a small set of COMPLETE palettes, each a designed system for
 * both grounds, and the owner switches between them live (More, Appearance, Palette) and chooses.
 *
 * ONE SOURCE. This module holds every value. The stylesheet styles/design/v3/palettes.css is written from it (one block per
 * palette and ground under `data-palette` on <html>, or on a specimen wrapper) and src/__tests__/v3/palettes.test.ts fails when
 * the two drift, and recomputes every contrast pair below. The picker's swatch strips and the gallery specimen read it too.
 *
 * NOTHING IMPORTED. Kept free of imports so a plain `node` (type stripping) can load it to write the stylesheet.
 *
 * 'amber' is the reset of 28 Nov as it was: its values are the base blocks of styles/design/v3/glass.css and it has no block of
 * its own (its swatches here are read from that file by the test). It stays so nothing breaks; it is no longer the default.
 */

export type PaletteId = 'amber' | 'neutral' | 'moss' | 'steel' | 'signal' | 'navy' | 'press'

/** Every colour a palette sets on one ground. All hex, so the contrast test reads them without a browser. */
export interface GroundSet {
  /** the bare ground (and the spine, which sits on it) */
  ground: string
  /** the one tray surface (all three tiers) */
  tray: string
  /** the raised step: every key at rest, and its hover */
  raised: string
  raisedHi: string
  /** a selected (lit) key */
  lit: string
  /** an opaque popover */
  pop: string
  /** a well: inputs, tracks, slots */
  well: string
  ink: string
  ink2: string
  /** never on the bare ground, only on a tray or a well */
  ink3: string
  /** the signal: a dot, a 2 px rule, a live value, a selected mark, an ON switch, and the fill of the ONE primary key of a view */
  accent: string
  /**
   * the fill of the ONE primary key, when it is not the accent (package X, 30 Nov: Neutral paints its primary key in ink, so the
   * accent stays a signal only). Absent: the accent is the fill, as in every palette before Neutral.
   */
  fill?: string
  /** the primary key pressed (two solids, never a gradient) */
  fillPressed: string
  /** the label on the fill */
  onFill: string
  /** a key cap pressed into the fill, and its label */
  cap: string
  capInk: string
  /** the second accent, for data and charts ONLY: never chrome, never a key, never a state */
  data: string
  /** FAULT: the only state with a colour of its own */
  fault: string
  /** the light from the top left (highlight) and the shade (lower right) of the soft relief; the tray's lower shade */
  hi: string
  lo: string
  lot: string
}

export interface Palette {
  id: PaletteId
  /** one plain word */
  name: string
  /** the idea, one line */
  idea: string
  dark: GroundSet
  light: GroundSet
  /** the palette's idea needs ONE ground for every project (its light set is its dark set): Steel */
  oneGround?: boolean
}

// The accent is ONE colour per ground: the views paint their primary key with --accent as well as their marks (Day's "Start a
// 10-minute block" does; the first Moss pictures showed a chartreuse mark split from a dark fill under a dark label), so the
// accent must hold 4.5 to 1 as text on the tray AND carry its label as a fill. On a light ground that rules out a pale signal
// (chartreuse, yellow): there the palette's colour is a deep, saturated one, never a browned-down copy of the dark one.

/**
 * NEUTRAL (package X, 30 Nov, the default). The owner, after Moss: "i dont like ui, its gimiicky tints over screen". So the default is
 * TRUE grey: every ground, tray, key, well and ink has three equal channels (HSL saturation 0 on both grounds; Moss's light ground was
 * 22.6 percent, its tray 29.4, its keys 33.3, read from the pixels of the 30 Nov pictures). The light and shade of the soft keys are
 * black and white at an alpha, never a warm or green shadow. The primary key is INK (a light key on the dark ground, a dark key on the
 * light one), like Nothing's and Apple's controls, so the one colour left is a small blue SIGNAL: a lamp, the selected item's dot,
 * an ON switch, a live value. Blue sits 210 degrees from the fault red and is the colour a screen already means by "this one".
 */
const NEUTRAL: Palette = {
  id: 'neutral',
  name: 'Neutral',
  idea: 'True greys on both grounds and one small blue signal: the primary key is ink, colour only marks a state.',
  dark: {
    ground: '#0e0e0e', tray: '#171717', raised: '#212121', raisedHi: '#282828', lit: '#303030', pop: '#1c1c1c', well: '#090909',
    ink: '#ededed', ink2: '#b3b3b3', ink3: '#8e8e8e',
    accent: '#5aa0ff', fill: '#e8e8e8', fillPressed: '#d6d6d6', onFill: '#111111', cap: '#9e9e9e', capInk: '#0e0e0e',
    data: '#7fd1c1', fault: '#ff5f57',
    hi: 'rgba(255, 255, 255, 0.05)', lo: 'rgba(0, 0, 0, 0.62)', lot: 'rgba(0, 0, 0, 0.62)',
  },
  light: {
    ground: '#efefef', tray: '#f9f9f9', raised: '#fdfdfd', raisedHi: '#ffffff', lit: '#ffffff', pop: '#fbfbfb', well: '#e6e6e6',
    ink: '#161616', ink2: '#474747', ink3: '#5c5c5c',
    accent: '#1f5fd1', fill: '#1c1c1c', fillPressed: '#2e2e2e', onFill: '#f5f5f5', cap: '#4a4a4a', capInk: '#f5f5f5',
    data: '#2f7a6d', fault: '#b3261e',
    hi: 'rgba(255, 255, 255, 0.9)', lo: 'rgba(0, 0, 0, 0.2)', lot: 'rgba(0, 0, 0, 0.24)',
  },
}

/**
 * MOSS. The ground itself is the colour: a deep green-black with a green-grey ladder, one chartreuse signal. From the Awwwards
 * Site of the Year 2025 (landonorris.com: `--color--dark-green #282C20`, `--color--lime #D2FF00`, white `#F4F4ED`), taken darker
 * for a tool used for hours. Chartreuse sits at hue 75 degrees, 70 from the fault red, and does not read as "success" green.
 * Light ground: a sage paper (its hue is green, so it is not the cream band) and an olive leaf that holds 5.6 to 1 as text.
 */
const MOSS: Palette = {
  id: 'moss',
  name: 'Moss',
  idea: 'A green-black ground and one chartreuse signal: the colour is the ground, not a button.',
  dark: {
    ground: '#0f130d', tray: '#171c14', raised: '#20261c', raisedHi: '#272e22', lit: '#313a2b', pop: '#1b2118', well: '#0a0d08',
    ink: '#eef1e4', ink2: '#b3baa5', ink3: '#8f9882',
    accent: '#c8f23a', fillPressed: '#b6df2c', onFill: '#121804', cap: '#7f9e1a', capInk: '#0e1303',
    data: '#8fc2ff', fault: '#ff6b5e',
    hi: 'rgba(238, 241, 228, 0.05)', lo: 'rgba(3, 5, 2, 0.62)', lot: 'rgba(3, 5, 2, 0.62)',
  },
  light: {
    ground: '#e3e7d9', tray: '#f0f3e9', raised: '#f6f8f1', raisedHi: '#fbfcf8', lit: '#ffffff', pop: '#f3f5ee', well: '#d8ddcc',
    ink: '#12160e', ink2: '#3e4636', ink3: '#525b48',
    accent: '#4a6a00', fillPressed: '#3f5c00', onFill: '#f6fae8', cap: '#2c4000', capInk: '#eef7d6',
    data: '#2f5fb8', fault: '#b3261e',
    hi: 'rgba(255, 255, 255, 0.9)', lo: 'rgba(58, 70, 40, 0.26)', lot: 'rgba(58, 70, 40, 0.32)',
  },
}

/**
 * STEEL. The cold instrument: a blue-black graphite (Linear `#08090A`, Raycast `#07080A` and its four ground steps), one signal
 * yellow (Nothing's `#FFC700`, Teenage Engineering's habit of one screen-printed colour). ONE GROUND FOR EVERY PROJECT: a yellow
 * signal cannot be text on paper, and a cold instrument has no paper mode, so under Steel Well Wisher is graphite too (the one
 * palette that changes a project's ground; the owner's "everything too white" is the other reason to offer it).
 */
const STEEL_GROUND: GroundSet = {
  ground: '#0b0d10', tray: '#14171c', raised: '#1d2128', raisedHi: '#242931', lit: '#2d333c', pop: '#1a1e24', well: '#07090b',
  ink: '#e8ecf1', ink2: '#a9b2bd', ink3: '#8a94a1',
  accent: '#ffd23f', fillPressed: '#f0c22c', onFill: '#161204', cap: '#6e5608', capInk: '#fff8dc',
  data: '#7fc7ff', fault: '#ff5f57',
  hi: 'rgba(210, 225, 255, 0.05)', lo: 'rgba(0, 0, 0, 0.62)', lot: 'rgba(0, 0, 0, 0.62)',
}
const STEEL: Palette = { id: 'steel', name: 'Steel', idea: 'Cold graphite and one signal yellow, for every project: an instrument has no paper mode.', dark: STEEL_GROUND, light: STEEL_GROUND, oneGround: true }

/**
 * SIGNAL. High chroma: a true black and a true paper white, and one electric ultramarine (Arc `#3139FB`, Lusion `#1A2FFB`, Klim's
 * `#0000FF`). On black the blue is lifted to `#6271ff` so it reads as text (4.9 to 1 on the tray) and carries a black label like a
 * Klein blue print; on white it is the full-strength `#2b39e0`. Hue 235 degrees: as far from the fault red as a colour gets.
 */
const SIGNAL: Palette = {
  id: 'signal',
  name: 'Signal',
  idea: 'True black, true white and one electric ultramarine: nothing else is allowed a colour.',
  dark: {
    ground: '#050505', tray: '#101010', raised: '#191919', raisedHi: '#202020', lit: '#2a2a2a', pop: '#151515', well: '#000000',
    ink: '#f3f3f1', ink2: '#b0b0ad', ink3: '#8c8c89',
    accent: '#6271ff', fillPressed: '#6a78ff', onFill: '#03041a', cap: '#2a35b0', capInk: '#eef0ff',
    data: '#c8ff3a', fault: '#ff5f57',
    hi: 'rgba(255, 255, 255, 0.05)', lo: 'rgba(0, 0, 0, 0.7)', lot: 'rgba(0, 0, 0, 0.7)',
  },
  light: {
    ground: '#efefed', tray: '#fafaf9', raised: '#ffffff', raisedHi: '#ffffff', lit: '#ffffff', pop: '#fcfcfb', well: '#e4e4e1',
    ink: '#0b0b0b', ink2: '#444442', ink3: '#5a5a57',
    accent: '#2b39e0', fillPressed: '#2330c4', onFill: '#ffffff', cap: '#18228f', capInk: '#eef0ff',
    data: '#4f7a00', fault: '#b3261e',
    hi: 'rgba(255, 255, 255, 0.95)', lo: 'rgba(20, 20, 30, 0.22)', lot: 'rgba(20, 20, 30, 0.28)',
  },
}

/**
 * NAVY. The owner's own design law made a system (Deep Navy `#0F172A`, Warm Amber `#C89B3C`, Soft Sand `#FAF7F2`): two colours
 * that swap, the way Stripe Press swaps paper and ink. Dark ground: navy ink with gold signals. Light ground: sand paper with
 * navy signals (the gold there would be the brown the owner rejected, so it is kept for data). No award source: none was found.
 */
const NAVY: Palette = {
  id: 'navy',
  name: 'Navy',
  idea: 'Navy ink and gold that swap places: gold signals on navy, navy signals on sand.',
  dark: {
    ground: '#0a1120', tray: '#111a2c', raised: '#19233a', raisedHi: '#1f2a43', lit: '#28354f', pop: '#152036', well: '#060b16',
    ink: '#f2ede3', ink2: '#bcb8ae', ink3: '#9a978f',
    accent: '#d9ad52', fillPressed: '#c99d43', onFill: '#0c1322', cap: '#8a6a26', capInk: '#fff6e0',
    data: '#8cc0ff', fault: '#ff6a5f',
    hi: 'rgba(220, 230, 255, 0.05)', lo: 'rgba(1, 4, 12, 0.65)', lot: 'rgba(1, 4, 12, 0.65)',
  },
  light: {
    ground: '#efeae0', tray: '#faf7f1', raised: '#fdfbf7', raisedHi: '#ffffff', lit: '#ffffff', pop: '#fbf9f4', well: '#e4ded2',
    ink: '#0f172a', ink2: '#3a4356', ink3: '#4f586b',
    accent: '#1d3b7c', fillPressed: '#172f66', onFill: '#f6f1e6', cap: '#0f2350', capInk: '#f6f1e6',
    data: '#8a6416', fault: '#b3261e',
    hi: 'rgba(255, 255, 255, 0.9)', lo: 'rgba(60, 52, 36, 0.24)', lot: 'rgba(60, 52, 36, 0.3)',
  },
}

/**
 * PRESS. Paper and ink, the way a printed book is two colours plus one spot (Stripe Press `--surface-bg #E8E7E0` and
 * `--surface-fg #191715`, Bang & Olufsen's warm black `#191817`): a warm paper, a warm black, and one viridian spot ink (hue 160,
 * the green of a cloth binding, not "success": LIVE uses it, and a state never uses it alone, it has its shape and word).
 */
const PRESS: Palette = {
  id: 'press',
  name: 'Press',
  idea: 'Warm paper, warm black and one viridian spot ink: two colours and a stamp, like a printed book.',
  dark: {
    ground: '#161412', tray: '#1f1c19', raised: '#282521', raisedHi: '#2f2b27', lit: '#38342f', pop: '#24211d', well: '#0f0d0b',
    ink: '#ede7da', ink2: '#c0b8aa', ink3: '#958d80',
    accent: '#5ecfa0', fillPressed: '#4fbf91', onFill: '#04140d', cap: '#2a7a5a', capInk: '#effbf5',
    data: '#9aa8ff', fault: '#ff6359',
    hi: 'rgba(237, 231, 218, 0.05)', lo: 'rgba(0, 0, 0, 0.6)', lot: 'rgba(0, 0, 0, 0.6)',
  },
  light: {
    ground: '#e6e2d7', tray: '#f3f0e8', raised: '#f8f6f0', raisedHi: '#fdfcf8', lit: '#ffffff', pop: '#f5f2ea', well: '#dbd6c9',
    ink: '#1a1712', ink2: '#4a443a', ink3: '#5c564b',
    accent: '#0b6a4c', fillPressed: '#095c42', onFill: '#f3fbf6', cap: '#063d2c', capInk: '#e6f7ee',
    data: '#2f45b5', fault: '#b3261e',
    hi: 'rgba(255, 255, 255, 0.85)', lo: 'rgba(70, 60, 40, 0.24)', lot: 'rgba(70, 60, 40, 0.3)',
  },
}

export const PALETTES: readonly Palette[] = [NEUTRAL, MOSS, STEEL, SIGNAL, NAVY, PRESS]

/**
 * The palette shown when nothing is stored: Neutral since 30 Nov (it was Moss, which the owner read as a tint over the screen). Only
 * the picker and the `palette=` fragment ever write `app.palette`, so whoever never chose lands on Neutral and whoever chose any
 * palette, Moss included, keeps it: no stored value is rewritten.
 */
export const DEFAULT_PALETTE: PaletteId = 'neutral'
export const PALETTE_KEY = 'app.palette'
/** Every name the picker offers, amber first (it is the reset as it was), then the designed sets. */
export const PALETTE_IDS: readonly PaletteId[] = ['amber', ...PALETTES.map((p) => p.id)]

export function isPaletteId(v: unknown): v is PaletteId {
  return typeof v === 'string' && (PALETTE_IDS as readonly string[]).includes(v)
}

export function paletteById(id: PaletteId): Palette | undefined {
  return PALETTES.find((p) => p.id === id)
}

/** The amber set as glass.css draws it, for the swatch strip only (the values live in that file; the test holds the two equal). */
export const AMBER_SWATCH = {
  dark: { ground: '#0c0c0d', tray: '#161617', ink: '#ededea', accent: '#edaa3a' },
  light: { ground: '#f1f0ec', tray: '#faf9f6', ink: '#161614', accent: '#8a5806' },
} as const

/** Ground, tray, ink and accent of a palette on one ground: the four swatches of the picker. */
export function swatchOf(id: PaletteId, ground: 'dark' | 'light'): { ground: string; tray: string; ink: string; accent: string } {
  if (id === 'amber') return AMBER_SWATCH[ground]
  const g = paletteById(id)![ground]
  return { ground: g.ground, tray: g.tray, ink: g.ink, accent: g.accent }
}

export const PALETTE_NAME: Record<PaletteId, string> = { amber: 'Amber', ...Object.fromEntries(PALETTES.map((p) => [p.id, p.name])) } as Record<PaletteId, string>
export const PALETTE_IDEA: Record<PaletteId, string> = {
  amber: 'The reset of 28 Nov: neutral graphite and one instrument amber.',
  ...Object.fromEntries(PALETTES.map((p) => [p.id, p.idea])),
} as Record<PaletteId, string>

/**
 * The palette for this load: the fragment `palette=<name>` (written to storage so a reopen keeps it), else the stored choice,
 * else the default. lib/api.ts wipes the fragment after reading its token, before the lazy shell chunk runs; the navigation
 * entry still holds the URL the page was opened with (the same recovery as shell/look.ts).
 */
export function paletteChoice(): PaletteId {
  try {
    let hash = typeof location === 'undefined' ? '' : location.hash
    if (!/palette=/.test(hash)) {
      const nav = typeof performance === 'undefined' ? undefined : (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)
      const i = nav?.name.indexOf('#') ?? -1
      if (nav && i >= 0) hash = nav.name.slice(i)
    }
    const m = /(?:^|[#&])palette=([a-z]+)(?![\w-])/.exec(hash)
    if (m && isPaletteId(m[1])) {
      localStorage.setItem(PALETTE_KEY, m[1])
      return m[1]
    }
    const s = localStorage.getItem(PALETTE_KEY)
    return isPaletteId(s) ? s : DEFAULT_PALETTE
  } catch {
    return DEFAULT_PALETTE
  }
}

/** The picker: stored for the next start, and told to the desktop host when it listens (the same path as the Frosted switch). */
export function storePalette(id: PaletteId): void {
  try {
    localStorage.setItem(PALETTE_KEY, id)
  } catch {
    /* storage blocked: the choice holds for this load */
  }
  try {
    window.jarvisHost?.setPalette?.(id)
  } catch {
    /* the host has no palette call: the page alone changes */
  }
}
