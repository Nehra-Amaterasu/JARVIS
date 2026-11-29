// The voice path under the face (v3 look): Hear, Write, Think, Say, read at a glance. The owner (28 Nov): "earlier I was able
// to easily understand which stage it's on ... now not". What was lost (git a917970, 25 Nov): the classic stage had the ribbon
// right under the picture with each step's seconds and a track filling against its median; v3 moved all of that one tray to
// the right and left four 11 px lamps with no number under the orb, the running one only blinking.
//
// Now each step is one cell of a pressed track, with:
//   - its own 5 x 5 dot figure, the face's formation in small (rings, lines, a ring with a head, columns);
//   - its word, and ONE number: while it runs, how long it has run (the core's own state change to now, re-read once a second
//     by useCoreLive); otherwise the last turn's seconds from the core's timings, or a dash when this run has none;
//   - the running step is RAISED out of the track, its figure in full ink, and a bar under it fills as elapsed over the
//     step's own 7-day median, only when a median exists (model.ts ribbonFill); with no median it shows no bar at all.
// A number is printed only for LIVE or SIMULATED (shared/lamp showsNumber), so a hollow step never shows a guess.
import type { CSSProperties } from 'react'
import { LAMP_SPECS, showsNumber } from '../../shared/lamp'
import { DotGlyph } from '../../shared/kit/v3'
import { STAGE_MEANS, ribbonFill, type RibbonStage } from './model'
import { PATH_WORD } from './orb'
import { STEP_ROWS } from './face'

const secText = (s: RibbonStage): string => (showsNumber(s.state) && typeof s.sec === 'number' ? `${s.sec.toFixed(1)} s` : '-')

export function PathLamps({ stages }: { stages: RibbonStage[] }) {
  const running = stages.find((s) => s.running)
  return (
    <ol className="jc3-path" aria-label={`Voice path: hear, write, think, say.${running ? ` ${PATH_WORD[running.id]} is running now.` : ''}`} data-running={running?.id}>
      {stages.map((s) => {
        const spec = LAMP_SPECS[s.state]
        const sec = secText(s)
        const fill = ribbonFill(s)
        const when = s.running ? 'running now' : s.reason === 'last turn' ? 'last turn' : spec.label.toLowerCase()
        const name = `${PATH_WORD[s.id]}: ${when}${sec !== '-' ? `, ${sec}` : ''}${s.median ? `, usually ${s.median.toFixed(1)} s` : ''}${!s.running && s.reason && s.reason !== 'last turn' ? `, ${s.reason}` : ''}. Measures ${STAGE_MEANS[s.id]}`
        return (
          <li key={s.id} className="jc3-path-step" data-stage={s.id} data-state={s.state} data-on={s.running ? 'true' : undefined}
            data-has={sec !== '-' ? 'true' : undefined} title={name} aria-label={name}
            style={{ ['--lamp-ink' as string]: `var(${spec.token})` } as CSSProperties}>
            <DotGlyph rows={STEP_ROWS[s.id]} pitch={3} className="jc3-path-fig" />
            <span className="jc3-path-words" aria-hidden="true">
              <span className="jc3-path-word">{PATH_WORD[s.id]}</span>
              <span className="jc3-path-sec" data-testid={`path-sec-${s.id}`}>{sec}</span>
            </span>
            {s.running && fill !== null && (
              <span className="jc3-path-bar" aria-hidden="true" style={{ ['--f' as string]: fill.toFixed(3) } as CSSProperties} />
            )}
          </li>
        )
      })}
    </ol>
  )
}
