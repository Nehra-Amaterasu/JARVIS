// JARVIS's face (v3 look, owner 28 Nov): one round dot-matrix display set in the soft clay of the stage, a raised rim around
// a sunk well, the dots inside the well. Each of the eight modes is its own formation and rhythm (face.ts); under the face
// the state word, one plain line, and the level row.
//
// What drives it:
//   - the MODE is the core's own state word (orb.ts orbModeOf);
//   - listening and speaking follow a level ONLY while a real frame is fresh (orbLevel `measured`), through the face's attack
//     and release (60 ms, 280 ms; face.ts); the dots the level lights are the accent, the one use of colour here. Without a
//     frame the face runs that mode's neutral motion and the level row carries the "no level" mark;
//   - asleep and stopped are still poses: no frame callback runs while he is off.
// Drawing: ONE canvas, one requestAnimationFrame loop (jarvis/voice VoiceLoop, capped at 60 fps), the 277 dots batched into at
// most 18 fills a frame; no React render and no layout per frame (the level row's lit dots are one custom property). The loop
// stops when the tab is hidden, when the stage is off screen (IntersectionObserver), on Pause, in reduced motion and under
// the app's calm setting; each mode then holds its still pose, still distinct by shape (FACE_STILL_T).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { VoiceLoop, browserLoopDeps, type CoreView, type VoiceSignal } from '../voice'
import { Glint } from '../../shell/v3'
import { LampGlyph } from '../../shared/lamp'
import { DotGlyph } from '../../shared/kit/v3'
import { ORB_WORD, orbLevel, readsLevel, scalarUnit, type OrbLevel, type OrbMode } from './orb'
import {
  FACE_CELLS, FACE_CHANGE_S, FACE_STILL_T, NO_DRIVE, faceField, faceLoops, faceTarget, followLevel, followMix, type FaceDrive,
} from './face'
import { paint, readInks } from './facePaint'

/** The face's frame cap (see the loop). */
export const FACE_FPS = 30

/** Reduced motion (the OS) and calm (the app, html[data-motion='calm']) both stop the loop; data-motion='full' is the review override. */
function readStill(): boolean {
  if (typeof document === 'undefined') return true
  const attr = document.documentElement.getAttribute('data-motion') ?? ''
  if (attr === 'calm') return true
  if (attr === 'full') return false
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

function useStillPreference(): boolean {
  const [still, setStill] = useState(readStill)
  useEffect(() => {
    const update = () => setStill(readStill())
    let mq: MediaQueryList | null = null
    try { mq = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null } catch { mq = null }
    mq?.addEventListener?.('change', update)
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(update) : null
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] })
    return () => {
      mq?.removeEventListener?.('change', update)
      mo?.disconnect()
    }
  }, [])
  return still
}

/** The level as React state for the words, re-read on each frame that arrives (at most 4 times a second) and once when stale. */
function useOrbLevel(signal: VoiceSignal, core: CoreView, mode: OrbMode): OrbLevel {
  const [lvl, setLvl] = useState<OrbLevel>(() => orbLevel(signal, core, Date.now(), mode))
  useEffect(() => {
    let last = 0
    let stale: ReturnType<typeof setTimeout> | null = null
    const read = () => setLvl((p) => {
      const n = orbLevel(signal, core, Date.now(), mode)
      return p.measured === n.measured && p.text === n.text && p.channel === n.channel ? p : n
    })
    read()
    const off = signal.subscribe(() => {
      const now = Date.now()
      if (now - last >= 250) {
        last = now
        read()
      }
      if (stale) clearTimeout(stale)
      stale = setTimeout(() => { stale = null; read() }, 450) // STALE_MS (400) and a margin: the "no level" words come back on their own
    })
    return () => {
      off()
      if (stale) clearTimeout(stale)
    }
  }, [signal, core, mode])
  return lvl
}

/* ------------------------------------------------------------------ the component */
export interface CoreOrbProps {
  mode: OrbMode
  signal: VoiceSignal
  coreView: CoreView
  /** The plain line under the word and whether it is the engine's fault sentence. */
  line: { text: string; fault: boolean }
  simulated?: boolean
  /** `none` holds the still pose (the gallery). */
  motion?: 'auto' | 'none'
  paused: boolean
  onTogglePause: () => void
  /** Asleep or stopped: pressing the face wakes him. Absent while awake (the face is then a picture). */
  onWake?: () => void
  busy?: boolean
  /** Under the words: the wake row or the voice path. */
  children?: ReactNode
  /** The two upper corners of the stage, beside the face: the state at the left, the small keys at the right. */
  corners?: { left?: ReactNode; right?: ReactNode }
  /** The mic's gate threshold as the core sent it (the unit of `level`); marked on the level row while listening. */
  threshold?: number | null
}

/** The "no level" mark: a hollow ring of dots, the shape the kit gives WAITING, small enough to sit in the level row. */
const NO_LEVEL_ROWS = ['.#.', '#.#', '.#.'] as const
/** The level row's 12 dots: one is about 4 percent of the follower's range, enough to see a syllable rise and fall. */
const METER_ROWS = ['############'] as const

export function CoreOrb({ mode, signal, coreView, line, simulated = false, motion = 'auto', paused, onTogglePause, onWake, busy, children, corners, threshold = null }: CoreOrbProps) {
  const prefersStill = useStillPreference()
  const still = motion === 'none' || prefersStill || paused
  const level = useOrbLevel(signal, coreView, mode)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const probe = useRef<HTMLSpanElement>(null)
  const meter = useRef<HTMLSpanElement>(null)
  // the loop reads the latest props through a ref, so a new level or mode never re-creates it
  const live = useRef({ mode, signal, coreView })
  live.current = { mode, signal, coreView }

  useEffect(() => {
    const el = canvas.current
    const st = stage.current
    const ctx = el?.getContext?.('2d') ?? null
    if (!el || !st || !ctx) return
    let inks = readInks(probe.current)
    let px = 0
    const field = new Float32Array(FACE_CELLS.length)
    const accent = new Float32Array(FACE_CELLS.length)
    const prevField = new Float32Array(FACE_CELLS.length)
    const prevAccent = new Float32Array(FACE_CELLS.length)
    const fit = (): boolean => {
      const w = el.clientWidth
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const n = Math.max(1, Math.round(w * dpr))
      if (n === px) return false
      px = n
      el.width = n
      el.height = n
      return true
    }
    const drawStill = () => {
      faceField(mode, FACE_STILL_T[mode], NO_DRIVE, field, accent)
      paint(ctx, px, field, accent, inks, mode === 'fault')
    }
    fit()
    const animate = !still && faceLoops(mode)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { if (fit() && !animate) drawStill() }) : null
    ro?.observe(el)
    // a palette change next door (data-theme, a scheme, the OS ground) re-reads the inks; a still face is repainted at once
    const onInk = () => { inks = readInks(probe.current); if (!animate) drawStill() }
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(onInk) : null
    mo?.observe(document.documentElement, { attributes: true })
    let scheme: MediaQueryList | null = null
    try { scheme = window.matchMedia?.('(prefers-color-scheme: dark)') ?? null } catch { scheme = null }
    scheme?.addEventListener?.('change', onInk)
    const cleanup = () => {
      ro?.disconnect()
      mo?.disconnect()
      scheme?.removeEventListener?.('change', onInk)
      meter.current?.style.removeProperty('--lv')
    }
    if (!animate) {
      drawStill()
      return cleanup
    }

    const deps = browserLoopDeps()
    let lastT = performance.now()
    let t = 0
    let shown: OrbMode = mode
    let from: OrbMode | null = null
    let fromT = 0
    let k = 1
    const drive: FaceDrive = { measured: false, level: 0, bands: null, mix: 0 }
    const tick = (now: number): boolean => {
      const { mode: m, signal: s, coreView: c } = live.current
      const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000))
      lastT = now
      if (m !== shown) {
        // a new mode: the old formation keeps running while the new one fades in over FACE_CHANGE_S
        from = shown
        fromT = t
        shown = m
        t = 0
        k = 0
      }
      t += dt
      fromT += dt
      const target = faceTarget(s, c, Date.now(), shown)
      drive.measured = target.measured
      drive.level = followLevel(drive.level, target.measured ? target.value : 0, dt)
      drive.mix = followMix(drive.mix, target.measured, dt)
      drive.bands = target.bands
      faceField(shown, t, drive, field, accent)
      if (from && k < 1) {
        k = Math.min(1, k + dt / FACE_CHANGE_S)
        const e = 1 - (1 - k) ** 3 // ease-out cubic: the new shape arrives fast and settles
        faceField(from, fromT, NO_DRIVE, prevField, prevAccent)
        for (let i = 0; i < field.length; i++) {
          field[i] = prevField[i] + (field[i] - prevField[i]) * e
          accent[i] *= e
        }
      } else from = null
      paint(ctx, px, field, accent, inks, shown === 'fault')
      // the row has 12 dots, so the clip moves in twelfths and is written only when it changes: a custom property written
      // every frame cost 1.75 ms of style per frame in the first run (28 Nov), for a value that changes a few times a second
      const lit = Math.round(drive.mix * drive.level * 12)
      if (lit !== shownLit) {
        shownLit = lit
        meter.current?.style.setProperty('--lv', (lit / 12).toFixed(4))
      }
      return true
    }
    let shownLit = -1
    // 30 frames a second: a dot display steps by whole dots (a ring moves 5 cells a second, 0.17 of a cell a frame), so 60 adds
    // nothing the eye can use and doubles the main-thread time of a view that stays open for hours
    const loop = new VoiceLoop(deps, tick, () => performance.now(), FACE_FPS)
    let onScreen = true
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => {
        onScreen = es.some((e) => e.isIntersecting)
        loop.setHidden(!onScreen || deps.hidden())
      })
      : null
    io?.observe(st)
    const onVis = () => {
      lastT = performance.now() // a hidden stretch is not a frame step: the formation resumes where it stopped
      loop.setHidden(!onScreen || deps.hidden())
    }
    document.addEventListener('visibilitychange', onVis)
    loop.request()
    return () => {
      loop.dispose()
      io?.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      cleanup()
    }
    // the loop follows mode changes itself (live ref); it is rebuilt only when it must start or stop
  }, [still, still || !faceLoops(mode) ? mode : 'loop']) // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // WCAG 2.1.4: the single-key shortcut works only while focus is inside the stage (VoiceHill's own rule)
    if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault()
      onTogglePause()
    }
  }

  const word = ORB_WORD[mode]
  const levelWord = level.measured ? (simulated ? 'SIMULATED' : 'LIVE') : null
  const label = `${word}. ${line.text}`
  const reads = readsLevel(mode)
  const face = (
    <>
      <span className="jc3-orb-rim" aria-hidden="true" />
      <span className="jc3-orb-well" aria-hidden="true">
        <canvas className="jc3-face" ref={canvas} data-figure={mode} data-testid="face" />
      </span>
    </>
  )
  return (
    <div className="jc3-hero" data-mode={mode} data-measured={level.measured ? 'true' : 'false'} data-form={still ? 'still' : 'live'} data-paused={paused ? 'true' : undefined} onKeyDown={onKey}>
      <span className="jc3-face-inks" ref={probe} aria-hidden="true"><i data-ink="ink" /><i data-ink="accent" /><i data-ink="fault" /></span>
      <div className="jc3-stage" ref={stage}>
        {onWake ? (
          <button type="button" className="jc3-orb" onClick={onWake} aria-disabled={busy || undefined} aria-label={`Wake JARVIS. ${line.text}`} aria-keyshortcuts="Control+Shift+Space" data-testid="orb">
            {face}
          </button>
        ) : (
          <div className="jc3-orb" role="img" aria-label={label} data-testid="orb">{face}</div>
        )}
        {corners?.left && <div className="jc3-corner" data-side="left">{corners.left}</div>}
        {corners?.right && <div className="jc3-corner" data-side="right">{corners.right}</div>}
        <Glint />
      </div>
      <div className="jc3-say">
        <p className="jc3-word" data-testid="orb-word">{word}</p>
        {/* a fault sentence is ink on the tray with the FAULT lamp before it: the fault red itself reads 3.1 to 1 on the
            dark tray, under the 4.5 a sentence needs, so the colour sits on the glyph and the word, not on the text */}
        <p className="jc3-line" data-fault={line.fault ? 'true' : undefined} data-testid="orb-line">
          {line.fault && <span className="jc3-fault"><LampGlyph state="fault" /> FAULT</span>}
          {line.text}
        </p>
        {level.text && (
          <p className="jc3-level" data-testid="orb-level" data-measured={level.measured ? 'true' : 'false'} data-reads={reads ? 'true' : undefined}>
            {reads && (
              <span className="jc3-meter" ref={meter} aria-hidden="true" data-testid="face-meter"
                // still (reduced motion, Pause): the words' own reading, at most 4 times a second; live, the loop writes --lv per frame
                style={still ? ({ ['--lv' as string]: level.measured ? level.value.toFixed(3) : '0' }) : undefined}>
                <DotGlyph rows={METER_ROWS} pitch={4} className="jc3-meter-base" />
                <DotGlyph rows={METER_ROWS} pitch={4} className="jc3-meter-lit" />
                {mode === 'listening' && typeof threshold === 'number' && (
                  <span className="jc3-meter-thr" data-testid="face-threshold" style={{ ['--thr' as string]: scalarUnit(threshold).toFixed(3) }} />
                )}
              </span>
            )}
            {reads && !level.measured && (
              <span className="jc3-nolevel" data-testid="face-nolevel" aria-hidden="true"><DotGlyph rows={NO_LEVEL_ROWS} pitch={4} /></span>
            )}
            <span role="meter" aria-label="Voice level" aria-valuemin={0} aria-valuemax={100}
              aria-valuenow={level.measured ? Math.round(level.value * 100) : undefined}
              aria-valuetext={level.measured ? `${level.text}, ${levelWord}` : 'no reading'}>
              {level.text}
            </span>
            {levelWord && <b className="jc3-level-word">{levelWord}</b>}
          </p>
        )}
        <div className="jc-sr" role="status" aria-live="polite">{word}</div>
      </div>
      {children}
    </div>
  )
}
