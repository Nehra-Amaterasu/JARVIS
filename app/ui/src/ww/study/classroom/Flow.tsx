// The Classroom face in the order a person does it (owner's review, 28 Nov: "A new user would not understand the Library"): four
// numbered steps, always on screen at the top of the first tray, each with what it does in plain words, what it waits on, and its
// key where the key lives here.
//
//   1 Connect   the account dropdown and Connect or Disconnect for the picked account (LinkPanel.tsx)
//   2 Sync      Sync now and Stop sync; the last sync, the counts, the job's sentence and its faults
//   3 Read      where to go: a course, a file in Files, then Read note in the reader
//   4 Send      in the reader: Mark as paper, then Send to paper desk; its questions wait for review in Papers
//
// Every state word and number is the engine's (G-01's state, reason, accounts, synced_at and counts; G-05's job). A step that cannot
// start says which step it waits on instead of showing a key that would only be refused. Nothing asks the engine here: the shelf's
// useClassroomLink owns the one status read and the poll that runs only while a sign-in or a sync is open.
import type { ReactNode } from 'react'
import { Lamp, showsNumber } from '../../../shared/lamp'
import { formatStamp } from '../../../shared/stamp'
import { AccountPicker, CountsLine, FaultLines, JobLine, linkReading, liveNames, n, SayLine, SyncKeys } from './LinkPanel'
import { APPROVE_SENTENCE, type ClassroomLink } from './useClassroomLink'
import './flow.css'

/** done: finished; now: the step to do; waits: cannot start yet; off: the engine says the link is not available here. */
export type Turn = 'done' | 'now' | 'waits' | 'off'

export interface StepView { n: 1 | 2 | 3 | 4; name: string; turn: Turn; say: string }

/** The four steps as data, from the link and whether a file is chosen. Pure, so the words are tested without a screen. */
export function flowSteps(link: ClassroomLink, fileChosen: boolean): StepView[] {
  const reading = linkReading(link)
  const fromEngine = link.status?.from === 'engine'
  const live = reading.state === 'live'
  const body = link.status?.data ?? null
  const counts = body?.counts ?? link.job?.counts ?? null
  const synced = live && !!body?.synced_at
  const names = liveNames(link)

  const s1: StepView = live
    ? { n: 1, name: 'Connect', turn: 'done', say: names.length ? `Connected as ${names.join(', ')}.` : 'Connected.' }
    : link.connecting
      ? { n: 1, name: 'Connect', turn: 'now', say: APPROVE_SENTENCE }
      : fromEngine && (reading.state === 'waiting' || reading.state === 'fault')
        ? { n: 1, name: 'Connect', turn: 'now', say: 'Pick an account, then Connect. Google asks you to approve in your browser; the app can then read your Classroom courses and files.' }
        : { n: 1, name: 'Connect', turn: 'off', say: 'Classroom cannot be connected from this window yet. The line below says why.' }

  const s2: StepView = !live
    ? { n: 2, name: 'Sync', turn: 'waits', say: 'Waits on step 1: connect an account first.' }
    : link.running
      ? { n: 2, name: 'Sync', turn: 'now', say: 'A sync is running.' }
      : synced
        ? { n: 2, name: 'Sync', turn: 'done', say: `Last sync: ${formatStamp(body!.synced_at)}.` }
        : { n: 2, name: 'Sync', turn: 'now', say: 'Not synced yet. Sync now copies your courses, files and what is due onto this PC.' }

  const ready = counts && showsNumber(reading.state) ? `${n(counts.notes, 'note')} ready from ${n(counts.files, 'file')}. ` : ''
  const s3: StepView = !synced
    ? { n: 3, name: 'Read', turn: 'waits', say: 'Waits on step 2: sync first.' }
    : { n: 3, name: 'Read', turn: fileChosen ? 'done' : 'now', say: `${ready}Pick a course and a file in Files, then Read note.` }

  const sent = counts && showsNumber(reading.state) ? ` Marked as papers so far: ${counts.papers}.` : ''
  const s4: StepView = !synced
    ? { n: 4, name: 'Send to the paper desk', turn: 'waits', say: 'Waits on step 2: sync first.' }
    : !fileChosen
      ? { n: 4, name: 'Send to the paper desk', turn: 'waits', say: `Waits on step 3: choose a file.${sent}` }
      : { n: 4, name: 'Send to the paper desk', turn: 'now', say: `In the reader: Mark as paper, then Send to paper desk. Its questions wait for your review in Papers.${sent}` }

  return [s1, s2, s3, s4]
}

const TURN_WORD: Record<Turn, string> = { done: 'Done', now: 'Next', waits: 'Waiting', off: 'Not available' }

function Step({ step, sayAs, children }: { step: StepView; sayAs?: string; children?: ReactNode }) {
  return (
    <li className="lbw-step" data-flow-step={step.n} data-turn={step.turn} aria-current={step.turn === 'now' ? 'step' : undefined}>
      <span className="lbw-n" aria-hidden="true">{step.n}</span>
      <div className="lbw-main">
        <h3 className="lbw-name"><span className="lbw-vis">{`Step ${step.n}: `}</span>{step.name}<span className="lbw-turn">{TURN_WORD[step.turn]}</span></h3>
        <p className="lbw-say" data-component={sayAs}>{step.say}</p>
        {children}
      </div>
    </li>
  )
}

export interface ClassroomFlowProps {
  link: ClassroomLink
  /** True once a file is chosen in Files (step 3 is under way and step 4 can start). */
  fileChosen: boolean
}

export function ClassroomFlow({ link, fileChosen }: ClassroomFlowProps) {
  const reading = linkReading(link)
  const live = reading.state === 'live'
  const body = link.status?.data ?? null
  const missing = (body?.scopes ?? []).filter((s) => !s.granted)
  const [s1, s2, s3, s4] = flowSteps(link, fileChosen)
  // The whole list is the link's panel (data-component classroom-link, as on the plate): its state word, the engine's sentence, the
  // last sync, the counts and the sync keys are all inside it, so a reader of the link (real-classroom.spec.ts) finds them where the
  // plate keeps them. The engine's line is always drawn, even once "Connected as main." says the same: a fixture sandbox says
  // "Fixture mode" only in that sentence, and fixture data is never shown as a real sign-in.
  return (
    <div className="lbw-wrap" data-component="classroom-link" data-state={reading.state}>
      <ol className="lbw-flow" aria-label="Classroom in four steps" data-component="classroom-flow">
        <Step step={s1}>
          <div className="cr-linkbox lbw-link">
            <p className="cr-state"><Lamp reading={reading} />{!link.connecting && reading.reason && <span className="cr-why">{reading.reason}</span>}</p>
            {missing.length > 0 && <p className="cr-note">{`Not allowed yet: ${missing.map((s) => s.label).join(', ')}.`}</p>}
            <AccountPicker link={link} />
            <SayLine link={link} />
          </div>
        </Step>
        <Step step={s2} sayAs={live && body?.synced_at ? 'classroom-synced' : undefined}>
          {live && (
            <>
              {link.job && <JobLine job={link.job} />}
              <FaultLines lines={link.job?.fault_lines ?? []} />
              {/* the counts and the key share a row: one line less in the first tray */}
              <div className="lbw-row"><CountsLine link={link} /><span className="cr-keys"><SyncKeys link={link} /></span></div>
            </>
          )}
        </Step>
        <Step step={s3} />
        <Step step={s4} />
      </ol>
    </div>
  )
}
