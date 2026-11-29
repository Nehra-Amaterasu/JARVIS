/**
 * Papers without a subject (queue item L1, 28 Nov). On his real store 60 of 89 papers had no subject, so their questions could be neither
 * accepted nor practised, and the engine's model had left 27 suggestions waiting for his press. The engine found 3 of those 27 wrong by
 * the paper's own title, so there is NO accept-all: each paper takes its own press, on a named button.
 *
 * Two reads when the face opens, and no write: R-01 (the papers, kept to those without a subject; the model's pick is on each paper as
 * `subject_suggestion`) and R-66 with apply false and no model (what the rules would set: course, code or name, with the engine's
 * sentence). A press is one R-04 {subject} on one paper. After an answer that wrote, the list and the counts are read again once; there
 * is no timer. A refusal (400, 409) prints the engine's sentence and keeps the row as it was.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Field, type LampState } from '../../../shared/kit'
import type { LoosePaper, PrepClient, SubjectsAnswer } from '../adapters/pyqPrep'
import type { ClientReply } from '../adapters/types'
import { looseRows, plural, type LooseRow } from './prepModel'
import { Line } from './Said'

/** Rows drawn at a time: 60 papers in one tray is a wall; 8 rows fit two screens of the tray at 1366 x 768. */
export const PAGE = 8
const MAX_NOTES = 5

interface Done { id: string; title: string; subject: string; state: LampState; text: string }

export interface SubjectSuggestionsProps {
  client: PrepClient
  /** His subjects, from R-65's rows (every subject of his plan has one, with 0 papers too). */
  subjects: readonly { subject: string; name: string }[]
  /** A preparation run is going: a press would race its subjects step, so presses wait and say why. */
  running: boolean
  /** Bumped by the face when a run ends: read the list again once. */
  reloadKey: number
  /** An answer wrote a subject: the face reads its counts and the desk its papers, once. */
  onWritten: () => void
}

export function SubjectSuggestions({ client, subjects, running, reloadKey, onWritten }: SubjectSuggestionsProps) {
  const [loose, setLoose] = useState<ClientReply<LoosePaper[]> | null>(null)
  const [rules, setRules] = useState<ClientReply<SubjectsAnswer> | null>(null)
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [refused, setRefused] = useState<Record<string, { state: LampState; text: string }>>({})
  const [done, setDone] = useState<Done[]>([])
  const [shown, setShown] = useState(PAGE)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const readLoose = useCallback(async () => {
    const r = await client.loosePapers()
    if (alive.current) setLoose(r)
  }, [client])

  useEffect(() => {
    alive.current = true
    void readLoose()
    // the rules' look writes nothing (apply false) and asks no model (use_model false)
    void client.subjects({ apply: false, useModel: false }).then((r) => { if (alive.current) setRules(r) })
  }, [client, readLoose])

  // a run that ended may have set subjects by rule: the list is read again once (the rules' look stays; a paper with a subject drops out)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    void readLoose()
  }, [reloadKey, readLoose])

  const papers = loose?.data ?? []
  const rows: LooseRow[] = looseRows(papers, rules?.data?.items ?? [], subjects)
  const nameOf = (sid: string) => subjects.find((s) => s.subject === sid)?.name ?? sid
  const waitReason = running ? 'A preparation run is going; wait for it or stop it.' : busy ? 'Another paper is being set now.' : undefined

  const set = async (row: LooseRow, sid: string, how: 'accept' | 'set') => {
    setBusy(`${row.id}:${how}`)
    setRefused((x) => { const rest = { ...x }; delete rest[row.id]; return rest })
    const r = await client.setSubject(row.id, sid)
    if (!alive.current) return
    setBusy(null)
    if (r.data && (r.state === 'live' || r.state === 'simulated')) {
      setDone((d) => [{ id: row.id, title: row.title, subject: nameOf(sid), state: r.state, text: r.reason }, ...d].slice(0, MAX_NOTES))
      // ask again after the write, once: the paper leaves the list when the engine says it has a subject, not before
      await readLoose()
      onWritten()
    } else {
      setRefused((x) => ({ ...x, [row.id]: { state: r.state, text: r.reason } }))
    }
  }

  const total = loose?.data ? rows.length : null
  return (
    <section className="prp-block prp-loose" aria-label="Papers without a subject" data-loose-list="">
      <h3 className="prp-h">Papers without a subject</h3>
      <p className="prp-note">
        A paper without a subject is in no subject&apos;s count, so its questions can be neither accepted nor practised. Each paper takes its own
        press: a suggestion can be wrong, and the paper&apos;s own title is shown so you can tell.
      </p>
      {!loose && <p className="prp-line">Reading the papers…</p>}
      {loose && (loose.state !== 'live' || !loose.data) && <Line state={loose.state} text={loose.reason} id="loose" />}
      {rules && rules.state !== 'live' && <Line state={rules.state} text={`The rules' look: ${rules.reason}`} id="loose-rules" />}
      {total !== null && (
        <p className="prp-line" data-loose-count="">
          {total === 0 ? 'Every paper on file has a subject.' : `${plural(total, 'paper has', 'papers have')} no subject; ${plural(rows.filter((r) => r.suggestion).length, 'has a suggestion', 'have a suggestion')}.`}
        </p>
      )}
      {done.length > 0 && (
        <ul className="prp-lines" aria-label="Subjects set by your press" data-loose-done="">
          {done.map((d, i) => <li key={`${d.id}-${i}`}><Line state={d.state} text={`${d.title}: ${d.subject}. ${d.text}`} id={`set-${d.id}`} /></li>)}
        </ul>
      )}
      {rows.length > 0 && (
        <ol className="prp-loose-rows">
          {rows.slice(0, shown).map((row) => {
            const pick = chosen[row.id] ?? ''
            const can = !!row.suggestion && !!row.suggestionName
            return (
              <li key={row.id} className="prp-loose-row" data-loose={row.id} data-by={row.by || 'none'}>
                <p className="prp-sh" data-title="">{row.title}</p>
                {row.suggestion ? (
                  <p className="prp-line" data-suggestion="">
                    Suggested: <strong>{row.suggestionName || row.suggestion}</strong>, by {row.byWords}.
                    {!row.suggestionName && ` "${row.suggestion}" is not one of your subjects, so it cannot be accepted as it is.`}
                  </p>
                ) : (
                  <p className="prp-line" data-suggestion="">No suggestion: neither a rule nor the model named a subject for it.</p>
                )}
                {row.reason && <p className="prp-note" data-reason="">The rules' look: {row.reason}</p>}
                <div className="prp-acts">
                  {can && (
                    <Button size="lg" grouped loading={busy === `${row.id}:accept`} disabledReason={waitReason} onClick={() => void set(row, row.suggestion, 'accept')} data-key="accept-suggestion">
                      Accept {row.suggestionName}
                    </Button>
                  )}
                </div>
                <div className="prp-loose-choose">
                  <Field kind="select" label={can ? 'Or choose another subject' : 'Choose its subject'} value={pick}
                    onChange={(e) => { const v = (e.target as unknown as HTMLSelectElement).value; setChosen((x) => ({ ...x, [row.id]: v })) }}>
                    <option value="">Choose a subject</option>
                    {subjects.map((s) => <option key={s.subject} value={s.subject}>{s.name}</option>)}
                  </Field>
                  <Button size="lg" grouped loading={busy === `${row.id}:set`}
                    disabledReason={waitReason ?? (subjects.length ? (pick ? undefined : 'Choose a subject first.') : 'Your subjects have not been read yet.')}
                    onClick={() => void set(row, pick, 'set')} data-key="set-chosen">
                    {pick ? `Set ${nameOf(pick)}` : 'Set this subject'}
                  </Button>
                </div>
                {refused[row.id] && <Line state={refused[row.id].state} text={refused[row.id].text} id={`refused-${row.id}`} role="alert" reveal />}
              </li>
            )
          })}
        </ol>
      )}
      {rows.length > shown && (
        <div className="prp-acts">
          <Button size="md" grouped onClick={() => setShown((n) => n + PAGE)} data-key="loose-more">Show {plural(Math.min(PAGE, rows.length - shown), 'more paper', 'more papers')} of {rows.length - shown}</Button>
        </div>
      )}
    </section>
  )
}

export default SubjectSuggestions
