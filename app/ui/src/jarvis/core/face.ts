// JARVIS's face (owner, 28 Nov: "the circle is jarvis's face ... these separate states need separate animations"). A round
// dot-matrix display: a square grid of dots clipped to a circle, the way an instrument's glyph display is built. Each of the
// eight modes of the core is its own FORMATION of lit dots and its own RHYTHM, so a half-second glance tells them apart with
// the words covered:
//
//   asleep     a short dim dash across the middle                still
//   waking     the disc switching on clockwise from twelve         a sweep, 2.4 s, again and again
//   ready      a small disc of dots at the centre                  breathes, 4.8 s
//   listening  rings travelling INWARD from the rim                1.8 s per ring; brightness and width follow the MIC level
//   writing    four lines of "text" typed left to right            a cursor, 2.8 s a page
//   thinking   one comet of dots orbiting a ring                   1.6 s a lap, eased
//   speaking   vertical columns, mirrored about the middle         heights follow the SPEAKER's own 24 bands
//   fault      a broken ring with an exclamation mark, fault ink   still
//
// HONESTY. Only listening and speaking ever read a level, and only from a fresh real frame (orb.ts orbLevel says `measured`).
// Without one they show their NEUTRAL motion: the shape stays fixed and only light travels through it (rings of a fixed
// brightness, columns of a fixed height), so it never moves like a meter. Nothing here reads a timer, a random number or the
// words as a level. Pure functions only; the component draws the field on one canvas.
import type { CoreView, VoiceSignal } from '../voice'
import { orbLevel, type OrbMode } from './orb'

/* ------------------------------------------------------------------ the grid */
/** 19 x 19 cells, centre at 9: 277 dots fall inside the circle. 19 decided it: at the 208 px face of 1366 x 768 the well is
 *  162 px, a pitch of 8.5 px, so a dot is 2 to 3 px and the formations still have 9 cells of radius to move in. */
export const FACE_N = 19
export const FACE_C = 9
/** Cells whose centre is within this radius are dots; 9.3 keeps the 4 rim cells on the axes and rounds the outline. */
export const FACE_R = 9.3

export interface FaceCell { x: number; y: number; dx: number; dy: number; r: number; a: number; hash: number }

/** A small integer hash to [0, 1): a fixed grain per dot (waking), the same on every machine. */
const hash01 = (x: number, y: number): number => {
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const FACE_CELLS: readonly FaceCell[] = (() => {
  const out: FaceCell[] = []
  for (let y = 0; y < FACE_N; y++) for (let x = 0; x < FACE_N; x++) {
    const dx = x - FACE_C
    const dy = y - FACE_C
    const r = Math.hypot(dx, dy)
    if (r > FACE_R) continue
    out.push({ x, y, dx, dy, r, a: Math.atan2(dy, dx), hash: hash01(x, y) })
  }
  return out
})()

/* ------------------------------------------------------------------ the drive (what may move it) */
export interface FaceDrive {
  /** True only while a fresh real frame exists for the channel this mode reads. */
  measured: boolean
  /** 0..1 level after the face's own attack and release (followLevel); 0 when not measured. */
  level: number
  /** 24 bands 0..1 (speaker only, smoothed on ingest by the signal); null when none. */
  bands: Float32Array | null
  /** 0..1: how far the live formation has replaced the neutral one (follows `measured` over FACE_MIX_S). */
  mix: number
}

export const NO_DRIVE: FaceDrive = { measured: false, level: 0, bands: null, mix: 0 }

/**
 * The level follower. Attack 60 ms: the mic sends one scalar every 80 to 96 ms (core/jarvis.py, `level` at most every 0.08 s),
 * so an attack under one frame shows a syllable's onset on the frame it arrives. Release 280 ms: about three mic frames, so
 * the dots do not strobe at 12 Hz between frames, and still shorter than a syllable (about 250 to 300 ms) plus a frame, so a
 * pause reads as a pause. The speaker (20 Hz, already smoothed 40/160 ms on ingest) gets the same envelope on its mean.
 */
export const LEVEL_ATTACK_S = 0.06
export const LEVEL_RELEASE_S = 0.28
/** Neutral to live and back: 200 ms, the view's own state duration (--s3-d-state). */
export const FACE_MIX_S = 0.2
/** One formation to the next on a mode change: 240 ms, eased out. */
export const FACE_CHANGE_S = 0.24

export function followLevel(prev: number, target: number, dt: number): number {
  const tau = target > prev ? LEVEL_ATTACK_S : LEVEL_RELEASE_S
  return prev + (target - prev) * (1 - Math.exp(-Math.max(0, dt) / tau))
}

export function followMix(prev: number, measured: boolean, dt: number): number {
  const step = Math.max(0, dt) / FACE_MIX_S
  return measured ? Math.min(1, prev + step) : Math.max(0, prev - step)
}

/**
 * The raw target for this frame: orbLevel's value (bands mean, or the dB, or the scalar) and the speaker's bands. A mode that
 * reads no level, or a channel with no fresh frame, gives `measured: false` and nothing else.
 */
export function faceTarget(signal: VoiceSignal, core: CoreView, now: number, mode: OrbMode): { measured: boolean; value: number; bands: Float32Array | null } {
  const lv = orbLevel(signal, core, now, mode)
  if (!lv.measured || !lv.channel) return { measured: false, value: 0, bands: null }
  const raw = lv.channel === 'out' ? signal.sampleBands('out', now) : null
  let bands: Float32Array | null = null
  if (raw) {
    bands = new Float32Array(raw.length)
    for (let i = 0; i < raw.length; i++) bands[i] = raw[i] / 255
  }
  return { measured: true, value: lv.value, bands }
}

/* ------------------------------------------------------------------ the formations */
/** The figure, motion and drive of each mode, as words: the gallery table and the notes file print this. */
export const FACE_SPEC: Record<OrbMode, { figure: string; motion: string; period: number | null; drive: string }> = {
  asleep: { figure: 'a short dim dash across the middle', motion: 'still', period: null, drive: 'nothing: no loop runs' },
  waking: { figure: 'the disc switching on clockwise from twelve, a bright sweep edge', motion: 'fills in 1.8 s (ease-out), fades in 0.6 s', period: 2.4, drive: 'the core says booting' },
  ready: { figure: 'a small disc of dots at the centre', motion: 'breathes, radius 2.2 to 2.8 cells, sine', period: 4.8, drive: 'the core is awake and waiting for the wake word' },
  listening: { figure: 'rings travelling inward from the rim', motion: 'three rings, constant speed, one every 0.6 s', period: 1.8, drive: 'MIC level: ring brightness 0.48 to 1 and width' },
  writing: { figure: 'four lines of dots typed left to right', motion: 'a cursor, one dot at a time, a hold at the end', period: 2.8, drive: 'the core says transcribing' },
  thinking: { figure: 'one comet orbiting a ring', motion: 'a lap, eased faster and slower, a 1.8 rad tail', period: 1.6, drive: 'the core says thinking or replying' },
  speaking: { figure: 'vertical columns mirrored about the middle', motion: 'neutral: a fixed spindle of columns, light travels outward', period: 2.0, drive: 'SPEAKER bands: one column per band, low at the centre' },
  fault: { figure: 'a broken ring and an exclamation mark, in the fault ink', motion: 'still', period: null, drive: 'nothing: no loop runs' },
}

/** The time each mode's still pose is drawn at (reduced motion, calm, Pause, the gallery): a moment that shows its shape best. */
export const FACE_STILL_T: Record<OrbMode, number> = { asleep: 0, waking: 0.75, ready: 1.2, listening: 0.45, writing: 1.9, thinking: 0.5, speaking: 0.4, fault: 0 }

/** Does the mode run the frame loop? Asleep and stopped hold a still pose: no frame callback while he is off. */
export const faceLoops = (mode: OrbMode): boolean => mode !== 'asleep' && mode !== 'fault'

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
const TAU = Math.PI * 2
/** The faint grid every dot shows when unlit: the face reads as a display, not as scattered dots. */
export const FACE_GRID = 0.1

/** The four text lines of writing: their row and their length as a share of the room the circle leaves on that row. */
const WRITE_LINES = [{ dy: -3, f: 1 }, { dy: -1, f: 0.82 }, { dy: 1, f: 1 }, { dy: 3, f: 0.55 }]
/** Gaps between "words" on each line (columns, from the line's start), so the typed lines read as text, not bars. */
const WRITE_GAPS = [[4, 9], [3, 10], [5, 11], [4]]
const WRITE_ORDER: { cell: number; k: number }[] = []
let WRITE_TOTAL = 0
for (const [li, line] of WRITE_LINES.entries()) {
  const room = Math.floor(Math.sqrt(FACE_R * FACE_R - line.dy * line.dy)) - 1
  const start = -room
  const end = start + Math.max(2, Math.round(2 * room * line.f))
  for (let dx = start; dx <= end; dx++) {
    const col = dx - start
    if (WRITE_GAPS[li].includes(col)) { WRITE_TOTAL++; continue }
    const idx = FACE_CELLS.findIndex((c) => c.dx === dx && c.dy === line.dy)
    if (idx >= 0) WRITE_ORDER.push({ cell: idx, k: WRITE_TOTAL })
    WRITE_TOTAL++
  }
}
/** Cells of the dash, the exclamation mark and the broken ring, decided once. */
const isDash = (c: FaceCell) => c.dy === 0 && Math.abs(c.dx) <= 3
const isBang = (c: FaceCell) => c.dx === 0 && ((c.dy >= -5 && c.dy <= 1) || c.dy === 3)
const isBrokenRing = (c: FaceCell) => c.r > 7.5 && c.r < 8.7 && Math.round(((c.a + Math.PI) / TAU) * 40) % 2 === 0

/**
 * The field of one formation at time `t` (seconds since the mode began): `out[i]` is 0..1 for FACE_CELLS[i], FACE_GRID being
 * an unlit dot. `accent[i]` is 0..1, how much of that dot is the live level (drawn in the accent); it is non-zero only while
 * the drive is measured. Allocation-free: the caller owns both arrays.
 */
export function faceField(mode: OrbMode, t: number, drive: FaceDrive, out: Float32Array, accent: Float32Array): void {
  const n = FACE_CELLS.length
  out.fill(FACE_GRID)
  accent.fill(0)
  switch (mode) {
    case 'asleep':
      for (let i = 0; i < n; i++) if (isDash(FACE_CELLS[i])) out[i] = 0.42
      return
    case 'fault':
      for (let i = 0; i < n; i++) {
        const c = FACE_CELLS[i]
        if (isBang(c)) out[i] = 1
        else if (isBrokenRing(c)) out[i] = 0.5
      }
      return
    case 'waking': {
      // the display switches on clockwise from twelve: a sweep fills the disc in 1.8 s (ease-out), holds, and fades in 0.6 s.
      // A grainy bloom was tried first (28 Nov) and read as noise at 200 px; one sweep reads as "starting", like a dial filling
      const u = ((t / 2.4) % 1 + 1) % 1
      const fill = u < 0.75 ? 1 - (1 - u / 0.75) ** 2 : 1
      const S = TAU * fill
      const fade = u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25
      for (let i = 0; i < n; i++) {
        const c = FACE_CELLS[i]
        if (c.r < 0.5) { out[i] = 0.7 * fade; continue }
        const th = ((c.a + Math.PI / 2) % TAU + TAU) % TAU
        const behind = S - th
        const body = 0.5 * clamp01(behind / 0.6)
        const edge = u < 0.75 ? Math.exp(-((behind / 0.22) ** 2)) : 0
        out[i] = Math.max(FACE_GRID, Math.max(body, edge) * fade)
      }
      return
    }
    case 'ready': {
      const breath = 0.5 - 0.5 * Math.cos((TAU * t) / 4.8)
      const R = 2.2 + 0.6 * breath
      for (let i = 0; i < n; i++) {
        const r = FACE_CELLS[i].r
        const core = clamp01(R - r + 0.5)
        const halo = r > R && r < R + 1.6 ? 0.22 * (1 - (r - R) / 1.6) : 0
        out[i] = Math.max(FACE_GRID, 0.9 * core, halo)
      }
      return
    }
    case 'listening': {
      // three rings travel from the rim to the centre at a constant speed; the level makes them brighter and wider, never faster
      const lv = drive.mix * drive.level
      // 0.48 neutral: at 0.36 the first browser run (28 Nov) measured the neutral rings only 1.3 of 255 away from asleep's dash
      const amp = 0.48 + 0.52 * lv
      // half-width 0.85 cell neutral: at 0.55 the first run's rings fell between the grid's rows and read as scattered dots
      const half = 0.85 + 0.65 * lv
      for (let i = 0; i < n; i++) {
        const r = FACE_CELLS[i].r
        let v = 0
        for (let k = 0; k < 3; k++) {
          const rho = FACE_R * (1 - ((((t / 1.8 + k / 3) % 1) + 1) % 1))
          const fade = Math.min(1, rho / 2.5) * Math.min(1, (FACE_R + 0.4 - rho) / 1.2)
          const d = Math.abs(r - rho)
          if (d < half) v = Math.max(v, (1 - d / half) * fade)
        }
        // the centre receives: a steady small dot, so the inward flow lands somewhere
        if (r < 1.1) v = Math.max(v, 0.55)
        out[i] = Math.max(FACE_GRID, amp * v)
        if (drive.mix > 0 && v > 0 && r >= 1.1) accent[i] = drive.mix
      }
      return
    }
    case 'writing': {
      // a cursor walks the four lines one dot at a time, then holds the full page for 0.4 s and starts again
      const span = WRITE_TOTAL + 3
      const u = ((t % 2.8) + 2.8) % 2.8
      const pos = u < 2.4 ? (u / 2.4) * span : span
      for (const w of WRITE_ORDER) {
        if (w.k < Math.floor(pos)) out[w.cell] = 0.55
        else if (w.k === Math.floor(pos)) out[w.cell] = 1
        // the lines still to be typed stay visible at 0.26: at 0.16 a frame caught at the page's reset read as asleep's dash
        // (the first browser run, 28 Nov), so the four lines are the figure at every moment and the cursor is the motion
        else out[w.cell] = 0.26
      }
      return
    }
    case 'thinking': {
      // one comet on the ring of radius 6; the lap is eased (a sine on the angle), so it gathers and releases speed
      const ph = t / 1.6
      const head = TAU * ph + 0.35 * Math.sin(TAU * ph)
      for (let i = 0; i < n; i++) {
        const c = FACE_CELLS[i]
        if (c.r < 1.6) { out[i] = 0.3; continue }
        const dr = Math.abs(c.r - 6)
        if (dr > 0.95) continue
        const behind = ((((head - (c.a + Math.PI / 2)) % TAU) + TAU) % TAU)
        const tail = behind < 1.8 ? (1 - behind / 1.8) ** 1.5 : 0
        // the track the comet runs on stays faintly lit (0.24), so a still frame reads "orbit" and not "a stray dash"
        out[i] = Math.max(FACE_GRID, 0.24 * (1 - dr), tail * (1 - 0.45 * dr))
      }
      return
    }
    case 'speaking': {
      const m = drive.mix
      const bands = drive.bands
      for (let i = 0; i < n; i++) {
        const c = FACE_CELLS[i]
        const col = Math.abs(c.dx)
        const room = Math.sqrt(FACE_R * FACE_R - c.dx * c.dx)
        // neutral: a FIXED spindle (3 cells each way at the centre, 0.8 at the rim) with light travelling outward from the
        // middle; no height ever moves. A flat 1.5-cell band was tried first and read as a second asleep dash (28 Nov)
        // (snapped to whole cells plus a half, so every dot of the spindle is fully in or fully out: no edge dot flickers)
        const hN = Math.round(0.8 + 2.2 * (1 - (col / FACE_R) ** 2)) + 0.5
        const lightN = 0.3 + 0.38 * Math.max(0, Math.cos(TAU * (t / 2.0) - col * 0.55))
        // live: the column's half-height is its band (low frequencies at the centre, mirrored), times the envelope
        let hL = 0
        if (bands && bands.length) {
          const b = Math.min(bands.length - 1, Math.round((col / FACE_C) * (bands.length - 1) * 0.75))
          hL = room * clamp01(bands[b] * 1.2) * (0.35 + 0.65 * drive.level)
        }
        const h = hN + (hL - hN) * m
        const edge = clamp01(h - Math.abs(c.dy) + 0.5)
        if (edge <= 0) continue
        const light = lightN + (0.95 - lightN) * m
        out[i] = Math.max(FACE_GRID, edge * light)
        if (m > 0) accent[i] = m
      }
      return
    }
  }
}

/** The number of dots a field lights above `min`: the tests compare formations by it, and by which cells they light. */
export function litMask(field: Float32Array, min = 0.3): boolean[] {
  return Array.from(field, (v) => v >= min)
}

/* ------------------------------------------------------------------ the path step glyphs (5 x 5) */
/** Each step of the voice path carries a small figure of its own formation, so the strip and the face speak one language. */
export const STEP_ROWS: Record<'hear' | 'write' | 'think' | 'say', readonly string[]> = {
  hear: ['.###.', '#...#', '#.#.#', '#...#', '.###.'],
  write: ['####.', '.....', '#####', '.....', '###..'],
  think: ['.###.', '#....', '#....', '#...#', '.###.'],
  say: ['..#..', '#.#.#', '#####', '#.#.#', '..#..'],
}

/** The empty log's figure: three unlit lines of text and, only while the core runs, a lit cursor waiting at the start. */
export function emptyLogRows(running: boolean): string[] {
  return [running ? '#.........' : '..........', '          ', '.......   ', '          ', '.....     ']
}
