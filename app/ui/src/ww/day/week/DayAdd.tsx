// The one add step of the Day section (package W, 30 Nov). The owner on 28 Nov: "adding information is hard". Before, a row was
// added from Week by "Plan a block" (a drawer, a capture line pre-typed with "remind me today ", the grammar to change the day), from
// Month by a day's menu of three entries, and from Today only through the Plan the day sheet or the dock. Now Today, Week and Month
// each show this one line: a visible field and the Add key; Enter or one press adds. Where the screen spans days (Week) the day is a
// plain choice beside the field, already set to today. The result is said in the line under it, word for word what the store answered:
// "Added" only when the store says the row was kept, else "Not saved" and why.
import { useId, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../shared/kit'
import { shortDate } from '../../../shared/almanac'
import { showsNumber } from '../../../shared/lamp'
import { SAVE_FAILED } from './hooks'
import { parsePlanLine, type WeekPlanStore } from './plan-store'
import './dayadd.css'

export interface DayAddProps {
  store: WeekPlanStore
  /** The days the row may go to; one date hides the choice. */
  dates: readonly string[]
  /** The day chosen now (one of `dates`). */
  date: string
  onDate?: (date: string) => void
  today: string
  /** Called after the store kept a row, so the screen reads its rows again (one read after a write). */
  onSaved?: () => void
  /** The field's label; "Add to the plan" by default. */
  label?: string
  className?: string
  /** The Add key is the view's one accent key (Week, Month); false where another key holds that place (Today's Start, the sheet's Done). */
  primary?: boolean
}

const dayWord = (d: string, today: string) => (d === today ? `Today, ${shortDate(d)}` : shortDate(d))

export function DayAdd({ store, dates, date, onDate, today, onSaved, label = 'Add to the plan', className, primary = true }: DayAddProps) {
  const [text, setText] = useState('')
  const [say, setSay] = useState<{ text: string; saved: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const id = useId()

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (busy) return
    const line = parsePlanLine(text)
    if (!line.text) { setSay({ text: 'Write what to add first.', saved: false }); field.current?.focus(); return }
    setBusy(true)
    try {
      const r = await store.add({ date, time: line.time, text: line.text })
      const saved = !!r.data?.applied && showsNumber(r.state)
      // the typed line stays in the field when nothing was kept, so it is never lost
      if (saved) { setText(''); onSaved?.() }
      setSay({ saved, text: saved ? (r.data?.message || `Added to ${dayWord(date, today)}.`) : `Not saved: ${r.reason}.` })
    } catch {
      setSay({ saved: false, text: SAVE_FAILED })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className={`dadd${className ? ` ${className}` : ''}`} onSubmit={(e) => void submit(e)} noValidate aria-label={label}>
      <div className="dadd-row">
        {dates.length > 1 && (
          <span className="dadd-day">
            <label className="dadd-label" htmlFor={`${id}-day`}>Day</label>
            <select id={`${id}-day`} className="dadd-select" value={date} onChange={(e) => onDate?.(e.target.value)}>
              {dates.map((d) => <option key={d} value={d}>{dayWord(d, today)}</option>)}
            </select>
          </span>
        )}
        <span className="dadd-what">
          <label className="dadd-label" htmlFor={`${id}-what`}>{dates.length > 1 ? label : `${label}, ${dayWord(date, today)}`}</label>
          <input ref={field} id={`${id}-what`} className="dadd-input" value={text} maxLength={160} autoComplete="off"
            placeholder="16:00 revise the notes" aria-describedby={say ? `${id}-say` : undefined}
            onChange={(e) => { setText(e.target.value); if (say) setSay(null) }} />
        </span>
        <Button type="submit" tone={primary ? 'primary' : 'quiet'} grouped className="dadd-key" data-act="add-row" loading={busy}>Add</Button>
      </div>
      <p id={`${id}-say`} className="dadd-say" role="status" aria-live="polite" data-saved={say ? String(say.saved) : undefined}>{say?.text ?? ''}</p>
    </form>
  )
}
