// The engine's sentence beside its state word, and the scroll that brings an answer into view: shared by the Prepare face's trays
// and its list of papers without a subject (moved out of PrepFace.tsx so the list can live in its own file).
import { useEffect, useRef } from 'react'
import { Lamp, LAMP_WORD, type LampState } from '../../../shared/kit'

/** The answer to a press lands below the keys, where a long tray may have scrolled it out of sight: bring it into view, never past the tray. */
export function useReveal<T extends HTMLElement>(on: boolean, key: unknown) {
  const ref = useRef<T>(null)
  useEffect(() => { if (on) ref.current?.scrollIntoView?.({ block: 'nearest' }) }, [on, key])
  return ref
}

/** An engine sentence beside its lamp. A sentence is never printed without the state it came with. */
export function Line({ state, text, id, role = 'status', reveal }: { state: LampState; text: string; id?: string; role?: 'status' | 'alert'; reveal?: boolean }) {
  const ref = useReveal<HTMLParagraphElement>(!!reveal, text)
  return (
    <p ref={ref} className="prp-said" role={role} data-state={state} data-said={id ?? ''}>
      <Lamp state={state} bare />
      <span><span className="prp-word">{LAMP_WORD[state]}</span> {text}</span>
    </p>
  )
}
