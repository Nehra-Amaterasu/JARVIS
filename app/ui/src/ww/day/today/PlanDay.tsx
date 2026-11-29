// The Plan the day sheet, recomposed (package W, 30 Nov). The owner on 28 Nov: "Plan the day: fix the composition". Measured before at
// 1366 x 768: the sheet stacked the Life page's three cards (Add to day, Quest, Attendance) as they sit on that page's grid; in a 440 px
// sheet the five-way kind switch ran past the right edge ("Reel" cut at 1341 of 1366), the Quest card's empty text and the Attendance
// card's head were drawn over each other, there was no key to finish, and nothing said what the day already held.
//
// Now one order of operations, top to bottom, each a plain section of the sheet's own column (no card inside a sheet):
//   1 FIXED TODAY  what does not move: today's classes from the timetable, with their marks
//   2 PLANNED      today's blocks as the plan engine built them, and the optional quest
//   3 ADD          one line to add to the plan (the same add line as Today, Week and Month), and one line to log what was eaten or
//                  watched (the Life store, a real route), with today's logged rows and a delete on each
//   the one key    "Done", pinned to the foot of the sheet so it is on screen at every height
// Data is read once when the sheet opens (each hook's own read) and again only after a write.
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { Button, Drawer, IconButton } from '../../../shared/kit'
import { usePlan } from '../../../germoney/game/plan'
import { QuestCard } from '../../life/QuestCard'
import { KINDS } from '../../life/AddToDay'
import { classProgress } from '../../life/derive'
import { useAttendance, useLifeDay } from '../../life/useLife'
import { LampWord } from './Plate'
import { DayAdd } from '../week/DayAdd'
import { WEEK_PLAN } from '../week/plan-store'
import { fmtMinutes } from '../week/model'
import '../week/base.css'
import './plan-day.css'

const MARK: Record<string, string> = { present: 'marked present', absent: 'marked absent', cancelled: 'cancelled' }

function Section({ n, title, children, lamp }: { n: number; title: string; children: ReactNode; lamp?: ReactNode }) {
  return (
    <section className="pday-sec" aria-labelledby={`pday-h${n}`}>
      <header className="pday-head">
        <h3 id={`pday-h${n}`} className="pday-title"><span className="pday-n" aria-hidden="true">{n}</span><span className="pday-sr">Step {n}: </span>{title}</h3>
        {lamp}
      </header>
      {children}
    </section>
  )
}

/** The Life store's log line: what was eaten or watched, one kind choice, one field, Enter adds (a real route: /api/mission/life/item). */
function LogLine({ day }: { day: ReturnType<typeof useLifeDay> }) {
  const [kind, setKind] = useState<string>('meal')
  const [text, setText] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    const keep = text
    setText('')
    if (!(await day.add(kind, keep))) setText(keep)
  }
  const rows = day.data ? [...day.data.item_rows].reverse() : []
  return (
    <div className="pday-log">
      <form className="dadd" onSubmit={(e) => void submit(e)} noValidate aria-label="Log to today">
        <div className="dadd-row">
          <span className="dadd-day">
            <label className="dadd-label" htmlFor="pday-kind">Log</label>
            <select id="pday-kind" className="dadd-select" value={kind} onChange={(e) => setKind(e.target.value)}>
              {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </span>
          <span className="dadd-what">
            <label className="dadd-label" htmlFor="pday-what">{kind === 'meal' ? 'What you ate' : kind === 'reel' ? 'What it taught' : 'Title'}</label>
            <input id="pday-what" className="dadd-input" value={text} maxLength={500} autoComplete="off" onChange={(e) => setText(e.target.value)} />
          </span>
          <Button type="submit" grouped className="dadd-key" data-act="log-item">Log</Button>
        </div>
        <p className="dadd-say" role="status">{day.notice?.text ?? (day.error && !day.data ? `The day's log could not be read: ${day.error}` : '')}</p>
      </form>
      {rows.length > 0 && (
        <ul className="pday-rows" aria-label="Logged today">
          {rows.map((r) => (
            <li key={`${r.index}:${r.kind}:${r.text}`} className="pday-row">
              <span className="pday-time">{r.kind}</span>
              <span className="pday-what">{r.text}{r.minutes ? ` · ${r.minutes} min` : ''}</span>
              <IconButton label={`Delete ${r.kind}: ${r.text}`} size="sm" onClick={() => void day.remove(r)} data-delete=""><Trash2 size={16} aria-hidden="true" /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PlanDaySheet({ open, onClose, today }: { open: boolean; onClose: () => void; today: string }) {
  return (
    <Drawer open={open} onClose={onClose} title="Plan the day" place={typeof window !== 'undefined' && window.innerWidth < 700 ? 'bottom' : 'right'} className="td-plan dy-sheet pday-sheet">
      {open && <PlanDayBody onClose={onClose} today={today} />}
    </Drawer>
  )
}

function PlanDayBody({ onClose, today }: { onClose: () => void; today: string }) {
  const att = useAttendance()
  const day = useLifeDay()
  const blocks = usePlan((s) => s.today?.blocks ?? null)
  const offline = usePlan((s) => s.offline)
  const hasQuest = usePlan((s) => !!s.today?.contracts?.some((c) => c.source === 'quest' && c.quest))
  const classes = useMemo(() => [...(att.data?.status === 'ok' ? att.data.today : [])].sort((a, b) => a.start.localeCompare(b.start)), [att.data])
  const pending = classProgress(att.data?.today).pending > 0
  const attState = att.loading && !att.data ? 'waiting' : att.data?.status === 'ok' ? 'live' : att.error ? 'fault' : 'waiting'
  const planState = blocks ? 'live' : offline ? 'fault' : 'waiting'
  return (
    <div className="pday" data-pday="">
      <div className="pday-scroll">
        <Section n={1} title="Fixed today" lamp={<LampWord state={attState} />}>
          {classes.length > 0 ? (
            <ol className="pday-rows" aria-label="Today's classes">
              {classes.map((c) => (
                <li key={c.id} className="pday-row" data-status={c.status ?? 'open'}>
                  <span className="pday-time">{c.start}{c.end ? `–${c.end}` : ''}</span>
                  <span className="pday-what">{c.name}</span>
                  <span className="pday-meta">{c.status ? MARK[c.status] : 'not marked yet'}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="pday-quiet">{attState === 'live' ? 'No class is on the timetable today.' : attState === 'fault' ? 'The timetable could not be read.' : 'Reading the timetable.'}</p>
          )}
        </Section>
        <Section n={2} title="Planned" lamp={<LampWord state={planState} />}>
          {blocks && blocks.length > 0 ? (
            <ol className="pday-rows" aria-label="Today's blocks">
              {blocks.map((b) => (
                <li key={b.id} className="pday-row">
                  <span className="pday-time">{b.start}</span>
                  <span className="pday-what">{b.label}</span>
                  <span className="pday-meta">{fmtMinutes(b.minutes)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="pday-quiet">{planState === 'fault' ? 'Your plan could not be read.' : blocks ? 'No block is planned today.' : 'Reading your plan.'}</p>
          )}
          {/* the optional quest: its own form when one is on today, else one quiet line (its empty card was a box inside the sheet) */}
          {hasQuest ? <div className="pday-quest"><QuestCard classPending={pending} /></div> : blocks && <p className="pday-quiet">No quest is on today. Quest lines are optional.</p>}
        </Section>
        <Section n={3} title="Add">
          <DayAdd store={WEEK_PLAN} dates={[today]} date={today} today={today} primary={false} />
          <LogLine day={day} />
        </Section>
      </div>
      <footer className="pday-foot">
        <Button tone="primary" size="lg" className="pday-done" onClick={onClose} data-act="plan-done">Done</Button>
      </footer>
    </div>
  )
}
