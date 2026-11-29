// JARVIS's face (Core, Talk, v3; owner 28 Nov): the vocabularies tried, the chosen one in its eight still poses, and a strip of
// six frames across one cycle of each looping pose, so the motion can be judged from stills. A product entry (entries/jarvis).
//
// FIXTURES, NOT MEASUREMENTS. Every frame here is the face's own formation at a chosen moment (face.ts), drawn by the same
// painter the view uses. The "measured" columns are given a FIXTURE drive (a formula below), stamped SIMULATED; no level here
// was read from a microphone or a speaker.
import type { CSSProperties, ReactNode } from 'react'
import { FaceStill } from '../../../jarvis/core/FaceStill'
import { FACE_CELLS, FACE_SPEC, faceField, NO_DRIVE, type FaceDrive } from '../../../jarvis/core/face'
import { ORB_MODES, ORB_WORD, type OrbMode } from '../../../jarvis/core/orb'
import type { GalleryEntryX } from '../../types'

const ROW: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }
const CAP: CSSProperties = { margin: '8px 0 0', font: '600 13px/1.3 var(--f-ui, system-ui)', color: 'var(--ink)' }
const SUB: CSSProperties = { margin: '2px 0 0', maxWidth: 190, font: '400 12px/1.4 var(--f-ui, system-ui)', color: 'var(--ink2)' }
const WELL: CSSProperties = { display: 'grid', placeItems: 'center', borderRadius: '50%', padding: 10, backgroundColor: 'var(--acc-soft, transparent)' }

function Pose({ mode, t, size = 150, drive, caption, sub }: { mode: OrbMode; t?: number; size?: number; drive?: FaceDrive; caption?: ReactNode; sub?: ReactNode }) {
  return (
    <figure style={{ margin: 0 }}>
      <span style={WELL}><FaceStill mode={mode} t={t} size={size} drive={drive} label={`${ORB_WORD[mode]}, still`} /></span>
      {caption && <figcaption style={CAP}>{caption}</figcaption>}
      {sub && <p style={SUB}>{sub}</p>}
    </figure>
  )
}

/** A fixture drive for the "with a level" specimens: a formula, stamped SIMULATED where it is shown. */
const FIXTURE_DRIVE: FaceDrive = {
  measured: true, level: 0.7, mix: 1,
  bands: Float32Array.from({ length: 24 }, (_, i) => Math.max(0.1, Math.exp(-((i - 4) ** 2) / 18) * 0.95 + 0.25 * Math.exp(-((i - 13) ** 2) / 8))),
}

function Strip({ mode }: { mode: OrbMode }) {
  const p = FACE_SPEC[mode].period ?? 1
  return (
    <div>
      <p style={CAP}>{ORB_WORD[mode]}: {FACE_SPEC[mode].period ? `${p} s cycle, six frames` : 'still'}</p>
      <div style={{ ...ROW, gap: 8 }}>
        {Array.from({ length: 6 }, (_, k) => <FaceStill key={k} mode={mode} t={(k * p) / 6} size={84} />)}
      </div>
    </div>
  )
}

/* ---- the two vocabularies that were not chosen, drawn from the same formations so the comparison is fair */
const CHARS = ' .:-=+*#'
/** B, character cells: the field as mono characters, one per dot (an ASCII face). */
function AsciiSketch({ mode }: { mode: OrbMode }) {
  const f = new Float32Array(FACE_CELLS.length)
  const a = new Float32Array(FACE_CELLS.length)
  faceField(mode, FACE_SPEC[mode].period ? FACE_SPEC[mode].period! * 0.3 : 0, NO_DRIVE, f, a)
  const grid = Array.from({ length: 19 }, () => Array(19).fill(' '))
  FACE_CELLS.forEach((c, i) => { grid[c.y][c.x] = CHARS[Math.min(CHARS.length - 1, Math.round(f[i] * (CHARS.length - 1)))] })
  return <pre aria-hidden="true" style={{ margin: 0, font: '500 11px/11px var(--f-mono, monospace)', letterSpacing: 3, color: 'var(--ink)' }}>{grid.map((r) => r.join('')).join('\n')}</pre>
}
/** C, one ring of 48 dots: the field sampled on the outer ring only (the existing DotRing's language). */
function RingSketch({ mode }: { mode: OrbMode }) {
  const f = new Float32Array(FACE_CELLS.length)
  const a = new Float32Array(FACE_CELLS.length)
  faceField(mode, FACE_SPEC[mode].period ? FACE_SPEC[mode].period! * 0.3 : 0, NO_DRIVE, f, a)
  const dots = Array.from({ length: 48 }, (_, k) => {
    const ang = (k / 48) * Math.PI * 2 - Math.PI
    let best = 0
    FACE_CELLS.forEach((c, i) => { if (c.r > 5.5 && Math.abs(Math.atan2(Math.sin(c.a - ang), Math.cos(c.a - ang))) < 0.09) best = Math.max(best, f[i]) })
    return <circle key={k} cx={50 + 44 * Math.cos(ang)} cy={50 + 44 * Math.sin(ang)} r={2.2} fill="currentColor" opacity={Math.max(0.12, best)} />
  })
  return <svg viewBox="0 0 100 100" width={130} height={130} aria-hidden="true" style={{ color: 'var(--ink)' }}>{dots}</svg>
}

const SKETCH_MODES: OrbMode[] = ['listening', 'writing', 'thinking', 'speaking']

const entries: GalleryEntryX[] = [
  {
    id: 'section/CoreFace',
    title: 'Core, the face of JARVIS',
    group: 'section',
    merged: 'F, 28 Nov',
    also: ['FaceStill', 'CoreOrb', 'PathLamps'],
    note: 'Fixtures. A round dot-matrix display of 277 dots; each of the eight modes is its own formation and rhythm. Only listening and speaking read a level, and only from a fresh real frame; without one they run a neutral motion (shape fixed, light travelling). The accent is the live level and nothing else.',
    states: [
      {
        label: 'eight still poses (reduced motion, Pause, the shape alone)',
        node: (
          <div style={ROW}>
            {ORB_MODES.map((m) => <Pose key={m} mode={m} caption={ORB_WORD[m]} sub={`${FACE_SPEC[m].figure}. ${FACE_SPEC[m].drive}.`} />)}
          </div>
        ),
      },
      {
        label: 'with a level (FIXTURE drive, SIMULATED): the accent shows only here',
        node: (
          <div style={ROW}>
            <Pose mode="listening" caption="Listening, no level" sub="neutral: rings of one fixed brightness" />
            <Pose mode="listening" drive={FIXTURE_DRIVE} caption="Listening, SIMULATED level" sub="brighter, wider rings in the accent" />
            <Pose mode="speaking" caption="Speaking, no level" sub="neutral: fixed short columns, light travels" />
            <Pose mode="speaking" drive={FIXTURE_DRIVE} caption="Speaking, SIMULATED bands" sub="one column per band, low at the centre" />
          </div>
        ),
      },
      {
        label: 'strips: six frames across one cycle',
        node: <div style={{ display: 'grid', gap: 14 }}>{ORB_MODES.map((m) => <Strip key={m} mode={m} />)}</div>,
      },
      {
        label: 'vocabularies tried: A dot matrix (chosen), B character cells, C one ring of dots',
        node: (
          <div style={{ display: 'grid', gap: 18 }}>
            {SKETCH_MODES.map((m) => (
              <div key={m} style={{ ...ROW, alignItems: 'center' }}>
                <p style={{ ...CAP, width: 90, margin: 0 }}>{ORB_WORD[m]}</p>
                <Pose mode={m} size={120} caption="A" />
                <figure style={{ margin: 0 }}><AsciiSketch mode={m} /><figcaption style={CAP}>B</figcaption></figure>
                <figure style={{ margin: 0 }}><RingSketch mode={m} /><figcaption style={CAP}>C</figcaption></figure>
              </div>
            ))}
          </div>
        ),
      },
    ],
  },
]

export default entries
