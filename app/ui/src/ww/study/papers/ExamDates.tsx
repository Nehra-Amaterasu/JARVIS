// The "Exam dates" face of Study > Papers under the v3 look (package X, plan row V15, 30 Nov). The owner: "exam dates screen ... fix
// them". Before, the desk loaded the old Papers page (ww/study/Papers.tsx) into its first tray as it was: its stylesheet reads tokens that
// exist only under the old frame's .ww wrapper, so in the v3 tray the paper rows ran together as one line of text ("Fixture paper
// threeEnd14 Dec18 d"), the stage strip printed as "●Bank0○Paper○Marks?Proficiency", the tentative note and the missing-sheet note were
// boxed by 1 px hairlines, the list kept the engine's order (a paper 18 days off above one 2 days off) and the detail was cut at the
// tray's foot. This face draws the same readings and the same actions with the v3 kit:
//   the list    one aligned grid, soonest first: date and time | paper and its kind | days left in words; a tentative date says so
//   the detail  the chosen paper's facts, its five stages in words, its topics by unit (one tap moves a topic on), its sheets, and Practice
// Nothing it reads or writes changed: the same study store calls in the same order (loadExams, loadHarvest, select, loadBank, loadDisk,
// tapTopic, makePaper), so the engine sees the same requests (e2e/no-tint.spec.ts compares them with the old page's).
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, Segmented } from '../../../shared/kit'
import { openOverlay } from '../../frame/overlayRegistry'
import { fillLine, plannedById } from '../../plannedFeatures'
import { kindOf, queueLine, type ExamPaper, type ExamTopic, type Kind, type Tier } from '../api'
import { fmtMin } from '../format'
import { stagesFor, TopicChip } from '../Papers'
import { useStudy } from '../studyStore'
import './exam-dates.css'

const KIND_WORD = { cie: 'CIE', end: 'End-sem', other: 'Other' } as const
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Sat 28 Nov" from an ISO date, or null when the sheet has no date (never a made-up one). */
export function dayDate(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '')
  if (!m) return null
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return `${DAYS[d.getUTCDay()]} ${+m[3]} ${MONTHS[+m[2] - 1]}`
}

/** Days left in words: "today", "tomorrow", "in 6 days", "passed"; nothing when the engine gave no count. */
export function daysWords(d: number | null | undefined): string {
  if (d == null || !Number.isFinite(d)) return 'no count'
  if (d < 0) return 'passed'
  if (d === 0) return 'today'
  if (d === 1) return 'tomorrow'
  return `in ${d} days`
}

/** Soonest first; a paper with no date goes last, in the engine's order. */
export function soonestFirst(papers: readonly ExamPaper[]): ExamPaper[] {
  const key = (p: ExamPaper) => (dayDate(p.date) ? p.date : '9999')
  return [...papers].map((p, i) => ({ p, i })).sort((a, b) => key(a.p).localeCompare(key(b.p)) || a.i - b.i).map((x) => x.p)
}

const STAGE_WORD = { done: 'done', current: 'next', todo: 'to do', unknown: 'not measured' } as const

function plannedLine(id: string, fill?: readonly (string | number)[]): string | null {
  const e = plannedById(id)
  return e ? fillLine(e.line, fill) : null
}

function Sec({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section className="exd-sec" aria-labelledby={id}>
      <h4 id={id} className="exd-h">{title}</h4>
      {children}
    </section>
  )
}

const freshSeed = () => (Date.now() % 9000) + 1

/** Practice for the chosen paper: the old Practice cell's readings and keys, drawn with the v3 kit (the same store calls). */
function Practice({ paper }: { paper: ExamPaper }) {
  const practice = useStudy((s) => (s.practice?.paperId === paper.id ? s.practice : null))
  const bank = useStudy((s) => (s.bankFor === paper.subject ? s.bank : null))
  const disk = useStudy((s) => s.disk[paper.subject])
  const harvest = useStudy((s) => s.harvest)
  const [tier, setTier] = useState<Tier>('exam')
  const [seed, setSeed] = useState(freshSeed)
  useEffect(() => { setTier('exam') }, [paper.id])
  const typedTotal = bank?.sizes.total
  const typedGate = bank?.sizes.tiers.gate ?? 0
  const known = typedTotal !== undefined
  const onDisk = disk ?? 0
  const total = (typedTotal ?? 0) + onDisk
  const empty = known && total === 0
  const queued = useMemo(() => queueLine(harvest, paper.subject), [harvest, paper.subject])
  const queuedForGate = harvest ? harvest.items.filter((i) => String(i.subject).toLowerCase() === paper.subject.toLowerCase() && i.status === 'waiting' && (i.tier ?? 'gate') === 'gate').length : 0
  const gateWhy = typedGate === 0 && onDisk === 0 ? `No GATE questions yet (${queuedForGate} queued).` : undefined
  const make = async (sd: number) => {
    const p = await useStudy.getState().makePaper(paper.id, tier, sd)
    if (p && !p.empty) openOverlay('reader', { kind: 'paper' })
  }
  const out = practice?.paper ?? null
  const kind = kindOf(paper)
  const add = (primary: boolean) => <Button size="sm" tone={primary ? 'primary' : 'quiet'} onClick={() => openOverlay('add')} data-act="add-questions">Add questions</Button>
  return (
    <div className="exd-practice" data-practice="">
      <Segmented<Tier> label="Question level" variant="compact" value={tier} onChange={setTier}
        options={[{ id: 'exam', label: 'Exam' }, { id: 'gate', label: 'GATE', disabledReason: gateWhy }]} />
      <p className="exd-line" data-bank="">{!known ? 'Reading the bank…' : `Bank: ${total} ${total === 1 ? 'question' : 'questions'} for this paper${onDisk ? ` (${onDisk} on disk)` : ''}.`}</p>
      {empty ? (
        <div className="exd-acts">
          <p className="exd-line">{kind === 'cie' ? plannedLine('cie-practice', paper.max ? [paper.max] : undefined) ?? 'No questions for this paper yet.' : 'No questions for this paper yet. Add one at a time; the generator uses them at once.'}</p>
          {add(true)}
        </div>
      ) : (
        <div className="exd-acts">
          <Button size="sm" tone="primary" loading={practice?.busy} onClick={() => void make(seed)} data-act="practice-paper">Practice paper</Button>
          <span className="exd-quiet">{kind === 'cie' && paper.max ? `A CIE paper is ${paper.max} marks. ` : ''}Seed {seed}. Opens in the Reader.</span>
        </div>
      )}
      {practice?.error && <p className="exd-line exd-fault" role="alert">{practice.error}</p>}
      {out?.empty && <div className="exd-acts"><p className="exd-line">No questions for {out.title} yet.</p>{add(false)}</div>}
      {out && !out.empty && (
        <div className="exd-out" data-paper-out="">
          <p className="exd-line">{out.tier === 'gate' ? 'GATE' : 'Exam'} paper · seed {out.seed} · {out.total_marks} marks{out.pattern_scaled ? ', scaled pattern' : ''}</p>
          {out.tier_note && <p className="exd-quiet">{out.tier_note}</p>}
          {out.pattern_missing && out.pattern_note && <p className="exd-quiet">{out.pattern_note}</p>}
          <div className="exd-acts">
            <Button size="sm" onClick={() => openOverlay('reader', { kind: 'paper' })}>Open in Reader</Button>
            <Button size="sm" loading={practice?.busy} onClick={() => { const n = (practice?.seed ?? seed) + 1; setSeed(n); void make(n) }}>New seed</Button>
          </div>
          {practice?.saved && <p className="exd-line" role="status" data-saved="">{practice.saved}</p>}
          {out.harvest?.short && out.harvest.note && <p className="exd-quiet" data-harvest-note="">{out.harvest.note}</p>}
        </div>
      )}
      {queued && <p className="exd-quiet" data-queue="">{queued}</p>}
    </div>
  )
}

function Detail({ p }: { p: ExamPaper }) {
  const bank = useStudy((s) => (s.bankFor === p.subject ? s.bank : null))
  const disk = useStudy((s) => s.disk[p.subject])
  const practice = useStudy((s) => (s.practice?.paperId === p.id ? s.practice : null))
  const bankTotal = bank ? bank.sizes.total + (disk ?? 0) : undefined
  const stages = stagesFor(p, { bankTotal, paperMarks: practice?.paper && !practice.paper.empty ? practice.paper.total_marks : null, saved: practice?.saved ?? null })
  const units = useMemo(() => {
    const m = new Map<number, ExamTopic[]>()
    p.topics.forEach((t) => m.set(t.unit, [...(m.get(t.unit) ?? []), t]))
    return [...m.entries()]
  }, [p.topics])
  const weakest = useMemo(() => {
    const rank = { high: 0, med: 1, low: 2 }
    return p.topics.filter((t) => t.state === 'none').sort((a, b) => rank[a.weight] - rank[b.weight])[0]
  }, [p.topics])
  const nUnits = p.units.length || new Set(p.topics.map((t) => t.unit)).size
  const onTap = (t: ExamTopic, next: ExamTopic['state']) => { void useStudy.getState().tapTopic(p.subject, t.key, next) }
  const s = p.paper_score
  const date = dayDate(p.date)
  return (
    <article className="exd-detail" data-paper-detail={p.id} aria-labelledby="exd-title">
      <header className="exd-dhead">
        <h3 id="exd-title" className="exd-title">{p.title}</h3>
        <p className="exd-quiet">{KIND_WORD[kindOf(p)]} · {date ?? 'no date on the sheet'}{p.start ? ` · ${p.start}` : ''} · {daysWords(p.days_left)}{p.approx ? ' · tentative' : ''}</p>
      </header>
      <dl className="exd-facts">
        <div><dt>Covered</dt><dd>{p.coverage === null || !p.topics.length ? 'not measured' : `${Math.round(p.coverage * 100)} % of ${p.topics.length} topics`}</dd></div>
        <div><dt>Aim</dt><dd>{p.target != null ? `${p.target} of ${p.max ?? 20}` : 'not set'}</dd></div>
        <div><dt>Length</dt><dd>{p.duration_min ? fmtMin(p.duration_min) : 'not on the sheet'}</dd></div>
        <div><dt>Marks</dt><dd>{s ? `${s.score} of ${s.max} (${dayDate(s.date) ?? s.date})` : 'none taken yet'}</dd></div>
      </dl>
      <ol className="exd-stages" aria-label="Paper stages">
        {stages.map((st) => (
          <li key={st.id} className="exd-stage" data-state={st.state}>
            <span className="exd-stage-name">{st.label}</span>
            <span className="exd-stage-word">{st.state === 'done' && st.count !== undefined ? st.count : STAGE_WORD[st.state as keyof typeof STAGE_WORD] ?? st.state}</span>
          </li>
        ))}
      </ol>
      <Sec title="Topics" id={`exd-topics-${p.id}`}>
        {weakest && <p className="exd-line" data-weakest="">Weakest topic first, from your taps: {weakest.topic} (unit {weakest.unit}, {weakest.weight} weight).</p>}
        {!p.topics.length && <p className="exd-quiet">No unit list for this subject yet.</p>}
        {units.map(([u, ts]) => (
          <div key={u} className="exd-unit">
            <p className="exd-unit-head">Unit {u}: {ts[0].unit_title}</p>
            <div className="exd-chips">{ts.map((t) => <TopicChip key={t.key} t={t} onTap={onTap} />)}</div>
          </div>
        ))}
      </Sec>
      <Sec title="Sheets" id={`exd-sheets-${p.id}`}>
        <div className="exd-acts" data-sheets="">
          {(p.files?.length ?? 0) > 0
            ? p.files!.map((f) => <Button key={f.path} size="sm" title={f.name} onClick={() => openOverlay('reader', { kind: 'file', path: f.path, title: f.name })}>Read {f.name.replace(/\.(md|txt|pdf)$/i, '').replace(/-/g, ' ')}</Button>)
            : <p className="exd-quiet">{plannedLine('sheets-rewritten', nUnits ? [0, nUnits] : undefined) ?? 'No sheet is linked to this paper yet.'}</p>}
        </div>
      </Sec>
      <Sec title="Practice" id={`exd-practice-${p.id}`}>
        <Practice paper={p} />
      </Sec>
    </article>
  )
}

export function ExamDates({ faceSwitch }: { faceSwitch?: ReactNode }) {
  const exams = useStudy((s) => s.exams)
  const failed = useStudy((s) => s.examsFailed)
  const selected = useStudy((s) => s.selected)
  const [kind, setKind] = useState<Kind>('all')
  useEffect(() => {
    const st = useStudy.getState()
    void st.loadExams()
    void st.loadHarvest()
  }, [])
  const chosen = exams?.papers.find((p) => p.id === selected)
  useEffect(() => {
    if (!chosen) return
    void useStudy.getState().loadBank(chosen.subject)
    void useStudy.getState().loadDisk(chosen.subject)
  }, [chosen?.id, chosen?.subject]) // eslint-disable-line react-hooks/exhaustive-deps
  const ordered = useMemo(() => soonestFirst(exams?.papers ?? []), [exams])
  const shown = ordered.filter((p) => kind === 'all' || kindOf(p) === kind)
  const next = ordered.find((p) => p.days_left >= 0)
  const undated = ordered.filter((p) => !dayDate(p.date)).length

  let body: ReactNode
  if (failed && !exams) body = (
    <div className="exd-acts"><p className="exd-line">The papers could not be read: the app did not answer.</p><Button size="sm" onClick={() => void useStudy.getState().loadExams()}>Try again</Button></div>
  )
  else if (!exams) body = <p className="exd-line" role="status">Reading the papers…</p>
  else if (!exams.papers.length) body = <p className="exd-line">No paper on the date sheet is still ahead. Add the next ones in the date sheet and the plan builds itself.</p>
  else body = (
    <>
      <p className="exd-sum" role="status">
        {exams.papers.length} {exams.papers.length === 1 ? 'paper' : 'papers'} ahead{next ? `; the next is ${next.title}, ${daysWords(next.days_left)}` : ''}.
        {exams.papers.some((p) => p.approx) ? ' Dates marked tentative can move until the final sheet.' : ''}
        {undated ? ` ${undated} ${undated === 1 ? 'paper has' : 'papers have'} no date on the sheet yet.` : ''}
      </p>
      <Segmented<Kind> label="Show papers" variant="compact" value={kind} onChange={setKind}
        options={[{ id: 'all', label: 'All' }, { id: 'cie', label: 'CIE' }, { id: 'end', label: 'End' }, { id: 'other', label: 'Other' }]} />
      {shown.length === 0 ? <p className="exd-quiet">No paper of that kind is ahead.</p> : (
        <ol className="exd-list" aria-label="Exam dates, soonest first">
          {shown.map((p) => {
            const date = dayDate(p.date)
            return (
              <li key={p.id}>
                <button type="button" className="exd-row" aria-pressed={p.id === selected} data-paper={p.id} data-next={p === next ? 'true' : undefined} onClick={() => useStudy.getState().select(p.id)}>
                  <span className="exd-when"><span className="exd-date" title={p.date}>{date ?? 'no date'}</span><span className="exd-time">{p.start ?? '– –:– –'}</span></span>
                  <span className="exd-what"><span className="exd-name">{p.title}</span><span className="exd-kind">{KIND_WORD[kindOf(p)]}{p.approx ? ' · tentative' : ''}</span></span>
                  <span className="exd-days">{date ? daysWords(p.days_left) : 'not dated'}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {chosen ? <Detail key={chosen.id} p={chosen} /> : <p className="exd-quiet">Pick a paper.</p>}
    </>
  )
  return (
    <div className="exd" data-face="exam-dates">
      {faceSwitch}
      {body}
    </div>
  )
}
