// The rows of Console > Hardware and Console > Crew under the v3 look (package C, plan row V5, 30 Nov). The owner's 28 Nov review:
// "Hardware: the terminal buttons and the settings panels. Crew: the route and the staff lists are messed up." Measured before this
// file (docs/research/console.md, 2026-11-30): the relay rack hid rows 6 to 8 under its own clipped box (805 px of content in a 459 px
// box with overflow hidden), each relay was an "I ON | O OFF" rocker with the accent as a large fill, the staff rows put their Run key
// on a grid row of its own under the lamp column (a 3-column grid holding 5 cells), and the route's head squeezed "[PLN] Route" to
// one character. Here every list is one grid whose columns are shared by its rows (subgrid), text wraps and is never cut, and the
// only key is the kit's soft v3 Key.
//
// Nothing here sends anything new: the relay key calls the same onPress the rocker called (POST /api/limbs/{id} with the opposite
// of the commanded state, made by the caller), a virtual relay still sends nothing, Run and the route rows call the same callbacks.
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { Agent, FeedItem } from '../../lib/crew'
import { sinceTick } from '../../lib/crew'
import { clock } from '../../lib/format'
import type { LimbsView } from '../../lib/limbs'
import { Chip, Key, LockedKey } from '../../shared/kit/v3'
import { LampGlyph, PlannedGlyph, showsNumber, type LampReading, type LampState } from '../../shared/lamp'
import type { PlannedEntry } from '../../shared/planned/types'
import { PLATE_WORD, plateLine, plateSpoken, routePlates, type ConsoleRowData } from './model'

/* ------------------------------------------------------------------ shared pieces */

/** A sub-heading inside a tray: the tray's own label names the job, so this is one quiet line, no tag and no seal. */
export function SubHead({ title, right, id }: { title: string; right?: ReactNode; id?: string }) {
  return (
    <header className="cnr-sub">
      <h3 className="cnr-sub-title" id={id}>{title}</h3>
      {right && <span className="cnr-sub-right">{right}</span>}
    </header>
  )
}

/** A lamp with its sentence: the shape (never colour alone) and the words beside it. */
export function StateLine({ reading, className }: { reading: LampReading; className?: string }) {
  return (
    <span className={`cnr-state${className ? ` ${className}` : ''}`} data-lamp={reading.state}>
      {reading.state === 'planned' ? <PlannedGlyph width={14} height={14} /> : <LampGlyph state={reading.state} size={14} />}
      <span className="cnr-state-word">{reading.reason}</span>
    </span>
  )
}

/** The board report and the USB ports as rows: the line, the reason under it when the reading is hollow, the state chip. */
export function ReportList({ rows, label }: { rows: readonly ConsoleRowData[]; label: string }) {
  return (
    <ul className="cnr-list cnr-rep" aria-label={label}>
      {rows.map((r, i) => {
        const why = r.reading.reason && !showsNumber(r.reading.state) ? r.reading.reason : null
        return (
          <li key={`${r.tag}-${i}`} className="cnr-row" data-tag={r.tag} data-state={r.reading.state}>
            <span className="cnr-main">
              <span className="cnr-name">{r.text}</span>
              {why && <span className="cnr-why">{why}</span>}
            </span>
            <span className="cnr-side"><Chip state={r.reading.state} reason={r.reading.reason} /></span>
          </li>
        )
      })}
    </ul>
  )
}

/** One quiet line for an empty or waiting list: the lamp and the reason, never a dashed terminal box. */
export function EmptyLine({ reading }: { reading: LampReading }) {
  return <p className="cnr-empty"><StateLine reading={reading} /></p>
}

/* ------------------------------------------------------------------ Hardware: the switches */

type Device = LimbsView['devices'][number]

export interface SwitchLocal {
  /** A command was sent and the engine has not answered yet (or the relay list has not caught up with its answer). */
  pending?: boolean
  /** What that command asked for: true is on. */
  to?: boolean
  /** The engine's refusal of the last press, as a sentence. */
  refusal?: string
}

/** What a relay row says, from what the limbs route reports and what this view is waiting for. The key shows the COMMANDED state;
 *  this line shows what the BOARD said, so a row can say "Sent on, the board still says off" and mean it. */
export function switchReading(d: Device, local: SwitchLocal = {}): LampReading {
  const cmd = d.state.on ? 'on' : 'off'
  if (d.link === 'virtual') return { state: 'planned', since: null, reason: 'Planned: a virtual switch, no board is wired to it' }
  if (local.pending) return { state: 'waiting', since: null, reason: `Sending ${(local.to ?? !d.state.on) ? 'on' : 'off'}, waiting for the engine to answer` }
  if (d.confirmed) return { state: 'live', since: null, reason: `${d.hardware_on ?? d.state.on ? 'On' : 'Off'}, the board confirmed` }
  if (d.hardware_on === null) return { state: 'waiting', since: null, reason: 'Not answering: the board has not reported this relay' }
  return { state: 'waiting', since: null, reason: `Sent ${cmd}, the board still says ${d.hardware_on ? 'on' : 'off'}` }
}

export interface SwitchListProps {
  devices: readonly Device[]
  local: Record<string, SwitchLocal>
  onPress: (d: Device) => void
}

/** Tray 2 of Hardware: one row per relay, its name and channel, what the board says, and ONE soft key that shows the commanded state
 *  (lit when on) and sends the other one. A virtual relay's key is locked (it sends nothing, as the planned rocker did). */
export function SwitchList({ devices, local, onPress }: SwitchListProps) {
  return (
    <ul className="cnr-list cnr-sw" aria-label="Relays">
      {devices.map((d) => {
        const l = local[d.id] ?? {}
        const reading = switchReading(d, l)
        const cmd = d.state.on ? 'On' : 'Off'
        return (
          <li key={d.id} className="cnr-row" data-relay={d.id} data-state={reading.state} data-pending={l.pending ? 'true' : undefined} data-refused={l.refusal ? 'true' : undefined}>
            <span className="cnr-main">
              <span className="cnr-name">{d.name}</span>
              <span className="cnr-meta">{`Channel ${d.channel}, ${d.link === 'virtual' ? 'virtual' : d.link === 'usb' ? 'USB' : 'Wi-Fi'}`}</span>
              <StateLine reading={reading} />
              {l.refusal && <span className="cnr-refusal" role="alert"><LampGlyph state="fault" size={14} /><span>{`Refused: ${l.refusal}`}</span></span>}
            </span>
            <span className="cnr-side">
              {d.link === 'virtual' ? (
                <LockedKey reason="virtual">{cmd}</LockedKey>
              ) : (
                <Key toggle lit={d.state.on} busy={l.pending} className="cnr-key" aria-label={`${d.name}: ${l.pending ? 'sending' : cmd.toLowerCase()}`} onClick={() => onPress(d)}>
                  {l.pending ? 'Sending' : cmd}
                </Key>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------------------------------------------ Crew: the staff */

export interface StaffListProps {
  agents: readonly Agent[]
  now: number
  reading: (a: Agent, now: number) => LampReading
  onRun?: (id: string) => void
}

/** Tray 1 of Crew: one row per member on one shared grid: the name, what it does, what it last said, and on the right its state chip,
 *  the time of its last check and the Run key. Names and lines wrap; nothing ends in an ellipsis. */
export function StaffList({ agents, now, reading, onRun }: StaffListProps) {
  return (
    <ul className="cnr-list cnr-st" aria-label="Staff roster">
      {agents.map((a) => {
        const r = reading(a, now)
        // a member that is off has said nothing: say that in a sentence, not the bare reason word "off" (pass 2)
        const said = a.summary || (a.state === 'off' ? 'Off: it is not running.' : r.reason)
        return (
          <li key={a.id} className="cnr-row" data-agent={a.id} data-state={r.state}>
            <span className="cnr-main">
              <span className="cnr-name">{a.name}</span>
              {a.role && <span className="cnr-why">{a.role}</span>}
              {said && <span className="cnr-say" data-state={r.state}>{r.state === 'fault' && <LampGlyph state="fault" size={14} />}<span>{said}</span></span>}
            </span>
            <span className="cnr-side">
              <Chip state={r.state} reason={r.reason} />
              <span className="cnr-meta">{sinceTick(a.health, now).text}</span>
              {onRun ? (
                <Key className="cnr-key" aria-label={`Run ${a.name}`} onClick={() => onRun(a.id)}>Run</Key>
              ) : (
                <LockedKey reason="no route">Run</LockedKey>
              )}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** Tray 2 of Crew: what the staff said, newest first: the time, who said it, the line. A simulated line says so in words. */
export function SaidList({ feed }: { feed: readonly FeedItem[] }) {
  return (
    <ol className="cnr-list cnr-said" aria-label="Staff narration, newest first">
      {feed.map((f) => (
        <li key={f.key} className="cnr-row" data-sim={f.sim ? 'true' : undefined}>
          <time className="cnr-time">{clock(f.ts)}</time>
          <span className="cnr-main">
            <span className="cnr-meta">{f.agent || 'staff'}{f.sim && <span className="cnr-sim"><LampGlyph state="simulated" size={12} /> simulated</span>}</span>
            <span className="cnr-text">{f.text}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/* ------------------------------------------------------------------ Crew: the route */

/** "core.sound" reads "Core / Sound", the way the top plate names a place. */
export function placeName(home: string): string {
  return home.split('.').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' / ')
}

const ROUTE_LAMP: Record<'passed' | 'waiting' | 'planned', LampState> = { passed: 'live', waiting: 'waiting', planned: 'planned' }

/** Tray 3 of Crew: the planned registry as a list, one row per item: what it is, where it lives, its one-line state, and the state
 *  word on the right. A row is a key that opens the "What is coming" card. One tab stop; Up, Down, Left, Right, Home and End move. */
export function RouteList({ registry, onOpen, max = 14 }: { registry: readonly PlannedEntry[]; onOpen?: (id: string) => void; max?: number }) {
  const plates = routePlates(registry, max)
  const list = useRef<HTMLOListElement>(null)
  const hint = useId()
  const onKeyDown = (e: KeyboardEvent<HTMLOListElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[data-plate]') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (i < 0) return
    e.preventDefault()
    const n = items.length
    const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight'
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : fwd ? (i + 1) % n : (i - 1 + n) % n
    items.forEach((el, j) => el.setAttribute('tabindex', j === next ? '0' : '-1'))
    items[next].focus()
  }
  return (
    <>
      <p className="cnr-hint" id={hint}>Press a row: what it is and what it needs.</p>
      <ol ref={list} className="cnr-list cnr-rt" aria-label="Route: what is planned, built and waiting" aria-describedby={hint} onKeyDown={onKeyDown}>
        {plates.map((p, i) => (
          <li key={p.id} className="cnr-rt-li" data-route={p.id} data-state={p.state}>
            <button
              type="button" className="cnr-row" data-plate={p.id} data-state={p.state} tabIndex={i === 0 ? 0 : -1}
              aria-label={`${p.label}, ${placeName(p.home)}: ${PLATE_WORD[p.state]}. ${plateSpoken(p.line, p.state)} Needs: ${p.needs}`}
              onClick={() => onOpen?.(p.id)}
            >
              <span className="cnr-main">
                <span className="cnr-name">{p.label}</span>
                <span className="cnr-meta">{placeName(p.home)}</span>
                <span className="cnr-why">{plateLine(p.line, p.state)}</span>
              </span>
              <span className="cnr-side">
                <span className="cnr-word" data-lamp={ROUTE_LAMP[p.state]}>
                  {p.state === 'planned' ? <PlannedGlyph width={14} height={14} /> : <LampGlyph state={ROUTE_LAMP[p.state]} size={14} />}
                  <span>{PLATE_WORD[p.state]}</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}
