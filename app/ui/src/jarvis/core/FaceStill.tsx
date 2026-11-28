// One still of JARVIS's face: the same field (face.ts) and the same painter (facePaint.ts) as the live face, at a chosen moment,
// with no loop. For the gallery's poses and strips, so the specimen shows exactly the pixels the view draws. The inks are the
// tokens, read off a probe beside the canvas; a ground or palette change repaints it.
import { useEffect, useRef, type CSSProperties } from 'react'
import { FACE_CELLS, FACE_STILL_T, NO_DRIVE, faceField, type FaceDrive } from './face'
import { paint, readInks } from './facePaint'
import type { OrbMode } from './orb'

const PROBE: CSSProperties = { position: 'absolute', width: 0, height: 0, overflow: 'hidden' }

export function FaceStill({ mode, t, drive = NO_DRIVE, size = 160, label }: { mode: OrbMode; t?: number; drive?: FaceDrive; size?: number; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const at = t ?? FACE_STILL_T[mode]
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext?.('2d') ?? null
    if (!el || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const px = Math.round(size * dpr)
    el.width = px
    el.height = px
    const field = new Float32Array(FACE_CELLS.length)
    const accent = new Float32Array(FACE_CELLS.length)
    const draw = () => {
      faceField(mode, at, drive, field, accent)
      paint(ctx, px, field, accent, readInks(probe.current), mode === 'fault')
    }
    draw()
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(draw) : null
    mo?.observe(document.documentElement, { attributes: true })
    return () => mo?.disconnect()
  }, [mode, at, drive, size])
  return (
    <span style={{ position: 'relative', display: 'inline-block', width: size, height: size }} data-figure={mode}>
      <span ref={probe} style={PROBE} aria-hidden="true">
        <i data-ink="ink" style={{ color: 'var(--ink)' }} /><i data-ink="accent" style={{ color: 'var(--accent)' }} /><i data-ink="fault" style={{ color: 'var(--fault)' }} />
      </span>
      <canvas ref={canvas} style={{ display: 'block', width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
    </span>
  )
}
