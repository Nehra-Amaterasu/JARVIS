// The painter of JARVIS's face: one field (face.ts) onto one 2D canvas. Shared by the live face (CoreOrb.tsx) and its still
// specimens (FaceStill.tsx), so the gallery shows exactly the pixels the view draws.
import { FACE_CELLS, FACE_GRID, FACE_N } from './face'

export interface Inks { ink: string; accent: string; fault: string }
export const FALLBACK_INKS: Inks = { ink: 'currentColor', accent: 'currentColor', fault: 'currentColor' }
/** Alpha steps of a lit dot: 8 is enough that a ring's falloff reads smooth at 2 to 3 px dots, and it caps the fills at 2 x 8 + 1. */
const STEPS = 8

/** The inks from the tokens, read off three probe elements (their `color` is a token), so the canvas never holds a literal. */
export function readInks(probe: HTMLElement | null): Inks {
  if (!probe) return FALLBACK_INKS
  const get = (k: string) => {
    const el = probe.querySelector<HTMLElement>(`[data-ink='${k}']`)
    return el ? getComputedStyle(el).color : 'currentColor'
  }
  return { ink: get('ink'), accent: get('accent'), fault: get('fault') }
}

/** Paint one field: the faint grid in one fill, then the lit dots by alpha step, ink (or the fault ink) and accent apart. */
export function paint(ctx: CanvasRenderingContext2D, px: number, field: Float32Array, accent: Float32Array, inks: Inks, fault: boolean): void {
  ctx.clearRect(0, 0, px, px)
  const pitch = px / (FACE_N + 0.5)
  const off = (px - pitch * (FACE_N - 1)) / 2
  const grid = new Path2D()
  const ink: (Path2D | null)[] = new Array(STEPS + 1).fill(null)
  const acc: (Path2D | null)[] = new Array(STEPS + 1).fill(null)
  const gridR = pitch * 0.17
  const add = (set: (Path2D | null)[], q: number, x: number, y: number) => {
    const p = set[q] ?? (set[q] = new Path2D())
    // a brighter dot is a little larger (0.2 to 0.36 of the pitch): the formations gain depth without a glow
    const r = pitch * (0.2 + 0.16 * (q / STEPS))
    p.moveTo(x + r, y)
    p.arc(x, y, r, 0, Math.PI * 2)
  }
  for (let i = 0; i < FACE_CELLS.length; i++) {
    const c = FACE_CELLS[i]
    const x = off + c.x * pitch
    const y = off + c.y * pitch
    const v = field[i]
    const a = accent[i]
    const qi = v <= FACE_GRID + 1e-3 ? 0 : Math.round(v * (1 - a) * STEPS)
    const qa = v <= FACE_GRID + 1e-3 ? 0 : Math.round(v * a * STEPS)
    if (qi === 0 && qa === 0) {
      grid.moveTo(x + gridR, y)
      grid.arc(x, y, gridR, 0, Math.PI * 2)
      continue
    }
    if (qi > 0) add(ink, qi, x, y)
    if (qa > 0) add(acc, qa, x, y)
  }
  ctx.globalAlpha = FACE_GRID
  ctx.fillStyle = inks.ink
  ctx.fill(grid)
  for (let q = 1; q <= STEPS; q++) {
    const pi = ink[q]
    if (pi) {
      ctx.globalAlpha = q / STEPS
      ctx.fillStyle = fault ? inks.fault : inks.ink
      ctx.fill(pi)
    }
    const pa = acc[q]
    if (pa) {
      ctx.globalAlpha = q / STEPS
      ctx.fillStyle = inks.accent
      ctx.fill(pa)
    }
  }
  ctx.globalAlpha = 1
}
