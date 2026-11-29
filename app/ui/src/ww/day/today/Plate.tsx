// The callout plate of Today: a raised clay tablet with four corner ticks (the one idea taken from the technical-diagram
// references: the corners say "this is a measured region" without drawing a box around it). A quiet sans label, the lamp
// beside it, then the plate's own forms. No hairline outline: the edge is the clay's shadow.
import type { ReactNode } from 'react'
import type { LampState } from '../../../shared/lamp'
import { LampWord } from '../../left/LampWord'

export { LampWord }

export interface TodayPlateProps {
  id: string
  label: string
  state: LampState
  /** Why the state is what it is, in a few words (read by a screen reader with the label). */
  reason: string
  children: ReactNode
  /** A key at the top right (Undo, Edit). */
  corner?: ReactNode
  /** The reason line carries a sentence said after a press (a refused count): it is a live status, and its whole text is its title. */
  reasonSaid?: boolean
}

export function TodayPlate({ id, label, state, reason, children, corner, reasonSaid }: TodayPlateProps) {
  return (
    <section className="td-plate" data-callout={id} data-lamp={state} data-corner={corner ? 'true' : undefined} aria-label={`${label}, ${state === 'live' ? reason : `${state}: ${reason}`}`}>
      <span className="td-corners" aria-hidden="true"><i /><i /><i /><i /></span>
      <header className="td-plate-head">
        <h3 className="td-plate-label">{label}</h3>
        <LampWord state={state} />
        <span className="td-plate-why" role={reasonSaid ? 'status' : undefined} title={reasonSaid ? reason : undefined} data-said={reasonSaid ? '' : undefined}>{reason}</span>
        {corner && <span className="td-plate-corner">{corner}</span>}
      </header>
      <div className="td-plate-body">{children}</div>
    </section>
  )
}

/** A number is drawn only for LIVE and SIMULATED; otherwise a hollow form that says why (the lamp rule). */
export function Num({ value, unit, state }: { value: number | null; unit?: string; state: LampState }) {
  const shown = (state === 'live' || state === 'simulated') && value !== null
  return (
    <span className="td-num" data-hollow={shown ? undefined : 'true'}>
      {shown ? value : '– –'}
      {unit && <small>{unit}</small>}
    </span>
  )
}
