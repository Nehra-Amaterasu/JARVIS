// The Classroom link as one panel: the state word and the engine's reason, the account dropdown, the keys that fit the state, the
// last sync, the counts and the faults of the last sync. The plate on the Intake desk draws it; the Classroom shelf draws the same
// parts in its four steps (Flow.tsx), so the two cannot disagree about what the link is doing.
//
// Keys per state (the route contract): PLANNED and a window with no engine draw no key at all, WAITING and FAULT from the engine
// draw Connect for the picked account, LIVE draws Sync now and Disconnect. Nothing here says "connected" before the engine says LIVE.
//
// Accounts (owner's review, 28 Nov: "Classroom accounts as a dropdown"): one select lists every account the engine knows with its
// state in words, and "Add account" is its last option. Only the picked account gets a key (Connect or Disconnect). Before, each
// account was a row with its own key, and two accounts took 216 px of a 566 px tray at 1366 x 768 before the first course.
import { useState } from 'react'
import { Button, Field } from '../../../shared/kit'
import { Lamp, LAMP_SPECS, readingOf, showsNumber, type LampReading, type LampState } from '../../../shared/lamp'
import type { GcrAccount, GcrJob } from '../adapters/gcrTypes'
import { formatStamp } from '../../../shared/stamp'
import { APPROVE_SENTENCE, type ClassroomLink } from './useClassroomLink'

/** "1 paper", "2 papers": the engine sends bare numbers, and "1 papers, 1 faults" was on screen (27 Nov). */
export const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`

/** How many fault lines are listed before "and N more", which is a key that lists the rest. */
export const FAULTS_SHOWN = 5

/** The rest of a long list, one press away. It was a plain "and N more" line, so the rows past the first few could not be read at all. */
export function MoreKey({ rest, open, onToggle, what }: { rest: number; open: boolean; onToggle: () => void; what: string }) {
  if (rest <= 0) return null
  return (
    <li className="lbw-more">
      <Button size="sm" grouped aria-expanded={open} aria-label={open ? `Show fewer ${what}` : `Show ${rest} more ${what}`} onClick={onToggle}>
        {open ? 'Show fewer' : `and ${rest} more`}
      </Button>
    </li>
  )
}

export function FaultLines({ lines }: { lines: readonly string[] }) {
  const [all, setAll] = useState(false)
  if (lines.length === 0) return null
  const rest = lines.length - FAULTS_SHOWN
  return (
    <ul className="cr-faults" aria-label="Faults of the last sync" data-component="classroom-faults">
      {(all ? lines : lines.slice(0, FAULTS_SHOWN)).map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}
      <MoreKey rest={rest} open={all} onToggle={() => setAll((v) => !v)} what="faults" />
    </ul>
  )
}

/** The short name of an account: lower-case letters, digits and `-`, at most 20 (the engine refuses anything else with a 400). */
export const ACCOUNT_NAME = /^[a-z0-9-]{1,20}$/
export const ACCOUNT_RULE = 'Use 1 to 20 lower-case letters, digits or - only.'
export function accountProblem(name: string): string | null {
  if (!name.trim()) return 'Type a short name first.'
  return ACCOUNT_NAME.test(name) ? null : ACCOUNT_RULE
}

/** The job's own sentence with a word for how it ended; "stopped" and "failed" are not lamp states, so they are plain words here. */
export function JobLine({ job }: { job: GcrJob }) {
  if (job.status === 'idle') return null
  const word = job.status === 'running' ? '' : `${job.status[0].toUpperCase()}${job.status.slice(1)}. `
  return <p className="cr-note" data-component="classroom-job" data-status={job.status}>{`${word}${job.text}`}</p>
}

export function linkReading(link: ClassroomLink): LampReading {
  const s = link.status
  return s ? readingOf({ state: s.state, since: s.since, reason: s.reason }) : readingOf({ state: 'waiting', reason: 'asking the engine' })
}

/** An account's state said in words inside the dropdown (an <option> cannot hold the lamp glyph): the engine's state, never a guess. */
export function accountWord(state: LampState): string {
  return state === 'live' ? 'connected' : state === 'waiting' ? 'not connected' : LAMP_SPECS[state].label.toLowerCase()
}

/** The option that opens the name field. Not a valid account name (the engine takes [a-z0-9-] only), so it never collides with one. */
export const ADD = '+add'
/** The account an engine with no account list signs in: G-02 with no name. */
export const MAIN_LABEL = 'Main account'

/** The accounts the dropdown lists: the engine's, or the one main account when it sends none (an older engine). */
export function accountRows(link: ClassroomLink): GcrAccount[] {
  const listed = link.status?.data?.accounts ?? []
  if (listed.length) return listed
  const r = linkReading(link)
  return [{ name: '', state: r.state, reason: r.reason }]
}

/** Which accounts are signed in, by name, for "Connected as ...". */
export function liveNames(link: ClassroomLink): string[] {
  return (link.status?.data?.accounts ?? []).filter((a) => a.state === 'live').map((a) => a.name)
}

function AddAccount({ onAdd, onCancel, disabledReason }: { onAdd: (name: string) => void; onCancel: () => void; disabledReason?: string }) {
  const [name, setName] = useState('')
  const [touched, setTouched] = useState(false)
  const problem = touched ? accountProblem(name) : null
  const go = () => {
    setTouched(true)
    if (accountProblem(name)) return
    onAdd(name)
  }
  return (
    <div className="cr-add" data-component="classroom-add-account">
      <Field label="Short name for the account" value={name} maxLength={40} error={problem ?? undefined} hint="For example: college" onChange={(e) => { setName(e.target.value); setTouched(true) }} onKeyDown={(e) => { if (e.key === 'Enter') go() }} />
      <div className="cr-keys">
        <Button size="sm" grouped onClick={go} disabledReason={disabledReason}>Connect this account</Button>
        <Button size="sm" grouped onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  )
}

/**
 * The account dropdown: one select ("Account") with every account and its state in words, "Add account" as the last option, and
 * the one key that fits the picked account. Drawn only when the engine itself answered and the link is not PLANNED: with no engine
 * there is nothing to connect to.
 */
export function AccountPicker({ link }: { link: ClassroomLink }) {
  const rows = accountRows(link)
  const [picked, setPicked] = useState<string>(rows[0]?.name ?? '')
  const reading = linkReading(link)
  const fromEngine = link.status?.from === 'engine'
  if (!fromEngine || reading.state === 'planned') return null
  const adding = picked === ADD
  const row = rows.find((a) => a.name === picked) ?? rows[0]
  const label = (a: GcrAccount) => a.name || MAIN_LABEL
  const connecting = link.connecting
  const arg = row.name || undefined
  return (
    <div className="lbw-acct" data-component="classroom-accounts" data-picked={adding ? 'add' : row.name || 'main'}>
      <div className="lbw-acct-row">
        <Field kind="select" label="Account" className="lbw-acct-pick" value={adding ? ADD : row.name} onChange={(e) => setPicked(e.target.value)}>
          {rows.map((a) => <option key={a.name || 'main'} value={a.name}>{`${label(a)}: ${accountWord(a.state)}`}</option>)}
          <option value={ADD}>Add account…</option>
        </Field>
        {!adding && row.state === 'live' && (
          <Button size="sm" grouped aria-label={row.name ? `Disconnect ${row.name}` : undefined} onClick={() => void link.disconnect(arg)}>Disconnect</Button>
        )}
        {!adding && (row.state === 'waiting' || row.state === 'fault') && (
          <Button size="sm" grouped aria-label={row.name ? `Connect ${row.name}` : undefined} onClick={() => void link.connect(arg)} disabledReason={connecting ? APPROVE_SENTENCE : undefined}>Connect</Button>
        )}
      </div>
      {/* the picked account's own word and sentence when they add something to the link's line: a state of its own, or, with two
          accounts or more, a sentence of its own. A lone account in the link's state repeated it (36 px, pass 2: step 4 then ran 6 px
          under the first tray's edge at 1366 x 768 with nothing connected) */}
      {!adding && row.name && (row.state !== reading.state || (rows.length > 1 && row.reason !== reading.reason)) && (
        <p className="cr-state lbw-acct-state" data-account={row.name} data-state={row.state}><Lamp reading={readingOf({ state: row.state, reason: row.reason })} />{row.reason && <span className="cr-why">{row.reason}</span>}</p>
      )}
      {adding && (
        <AddAccount
          onAdd={(name) => { void link.connect(name); setPicked(name) }}
          onCancel={() => setPicked(rows[0]?.name ?? '')}
          disabledReason={connecting ? APPROVE_SENTENCE : undefined}
        />
      )}
    </div>
  )
}

/** The engine's sentence for the last press (a refusal, a busy job). */
export function SayLine({ link }: { link: ClassroomLink }) {
  const { say } = link
  if (!say) return null
  return <p className="cr-say" role="status" data-component="classroom-say"><Lamp reading={readingOf({ state: say.state, reason: say.text })} showLabel={false} /><span>{say.text}</span></p>
}

/** Sync now, and Stop sync while one runs: the same two keys on the plate and in the shelf's step 2. */
export function SyncKeys({ link }: { link: ClassroomLink }) {
  return (
    <>
      <Button size="sm" grouped onClick={() => void link.syncNow()} disabledReason={link.running ? 'A sync is running.' : undefined}>Sync now</Button>
      {link.running && (
        <Button size="sm" grouped onClick={() => void link.stopSync()} disabledReason={link.stopping ? 'Stopping after the file being fetched.' : undefined}>Stop sync</Button>
      )}
    </>
  )
}

/** The counts of the last sync, drawn only beside a state word that may carry a number. */
export function CountsLine({ link }: { link: ClassroomLink }) {
  const reading = linkReading(link)
  const counts = link.status?.data?.counts ?? link.job?.counts ?? null
  if (!counts || !showsNumber(reading.state)) return null
  return <p className="cr-counts" data-component="classroom-counts">{`${n(counts.courses, 'course')}, ${n(counts.files, 'file')}, ${n(counts.notes, 'note')}, ${n(counts.papers, 'paper')}, ${n(counts.faults, 'fault')}`}</p>
}

export interface LinkPanelProps {
  link: ClassroomLink
  /** Present when a shelf exists to open (the plate on the desk); the shelf itself passes nothing. */
  onShelf?: () => void
}

export function LinkPanel({ link, onShelf }: LinkPanelProps) {
  const { status, job, connecting } = link
  const reading = linkReading(link)
  const body = status?.data ?? null
  const live = reading.state === 'live'
  const missing = (body?.scopes ?? []).filter((s) => !s.granted)
  return (
    <div className="cr-linkbox" data-component="classroom-link" data-state={reading.state}>
      <p className="cr-state"><Lamp reading={reading} />{!connecting && reading.reason && <span className="cr-why">{reading.reason}</span>}</p>
      {missing.length > 0 && <p className="cr-note">{`Not allowed yet: ${missing.map((s) => s.label).join(', ')}.`}</p>}
      {live && (
        <>
          <p className="cr-note" data-component="classroom-synced">{body?.synced_at ? `Last sync: ${formatStamp(body.synced_at)}` : 'Not synced yet.'}</p>
          <CountsLine link={link} />
          {job && <JobLine job={job} />}
          <FaultLines lines={job?.fault_lines ?? []} />
        </>
      )}
      <AccountPicker link={link} />
      <SayLine link={link} />
      {live && (
        <div className="cr-keys">
          <SyncKeys link={link} />
          {onShelf && <Button size="sm" grouped onClick={onShelf}>Open the shelf</Button>}
        </div>
      )}
    </div>
  )
}
