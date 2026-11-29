/**
 * The harvester's manifest and the drop-in (plan row R27; engine routes R-43 and R-45, plan 9.0, the harvest lines of 25 Nov).
 *
 *   GET  /api/mission/harvest/manifest?source=   R-43 every file and pointer on record, newest first: {source, key, title, url, fetched,
 *                                                bytes, sha256, local, paper_id, terms_note, rights}; WAITING "Nothing fetched or dropped yet."
 *   POST /api/mission/harvest/dropin             R-45 {path, subject?, year?, exam_kind?} a file he already has joins the manifest and is
 *                                                read at the paper desk; 400 (a path the engine refuses) and 409 (the desk is reading)
 *                                                carry the engine's sentence
 *
 * What each line's state means is said from the line's own fields, never guessed: no hash is "a pointer: the site was not asked", a hash
 * with no paper is "on this PC, not on the paper desk", a hash with a paper id is "on the paper desk". The engine sends no sentence per
 * line (asked of the engine lane), so the terms note and the rights of the source are printed as sent.
 * Reads: one R-43 each time the Held pane opens (a fetch on Past papers is seen on the next visit), and one after a drop-in he pressed.
 * No timer: the reading itself shows on the paper desk, which polls only while its job runs.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { Lamp, type LampState } from '../../shared/kit/Lamp'
import { formatStamp } from '../../shared/stamp'
import { Button, Field } from '../kit'
import { PagerBar, usePaged } from './pager'

export interface ManifestLine {
  source: string; key: string; title: string; url: string; fetched: string; bytes: number | null; sha256: string | null
  local: string; paper_id: string | null; terms_note: string; rights: string
}
interface ManifestAnswer { state: string; reason: string; items?: ManifestLine[] }
interface DropinAnswer { state: string; reason: string; entry: ManifestLine | null; job: unknown }

const PATH = '/api/mission/harvest'
const LAMP: Record<string, LampState> = { live: 'live', waiting: 'waiting', planned: 'planned', fault: 'fault', simulated: 'simulated' }
const lampOf = (s: string): LampState => LAMP[s] ?? 'fault'

/** A line's state from its own fields: a pointer, a file on this PC, or a file the paper desk holds. */
export function lineState(m: ManifestLine): { word: string; text: string } {
  if (!m.sha256) return { word: 'Pointer', text: 'a link on record; the site was not asked and no file is kept' }
  if (m.paper_id) return { word: 'On the paper desk', text: `kept on this PC and read at the paper desk${m.bytes !== null ? ` (${Math.max(1, Math.round(m.bytes / 1024))} KB)` : ''}` }
  return { word: 'On this PC', text: 'kept on this PC; the paper desk holds no paper with this file yet' }
}
export const sourceName = (m: ManifestLine) => (m.source === 'manual' ? 'a file you added yourself' : m.source)

export function HarvestManifest({ version = 0 }: { version?: number }) {
  const [reply, setReply] = useState<ManifestAnswer | null>(null)
  const [path, setPath] = useState('')
  const [year, setYear] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<{ state: LampState; text: string } | null>(null)
  const alive = useRef(true)
  useEffect(() => () => { alive.current = false }, [])

  const read = useCallback(async () => {
    try {
      const r = await api<ManifestAnswer>(`${PATH}/manifest`)
      if (alive.current) setReply(r)
    } catch (e) {
      if (alive.current) setReply({ state: 'fault', reason: (e as Error).message || 'The manifest could not be read.', items: [] })
    }
  }, [])
  // one read when the pane opens (and when a parent bumps `version`); never on a clock
  useEffect(() => { void read() }, [read, version])

  const yearNum = year.trim() ? Number(year.trim()) : null
  const yearBad = yearNum !== null && !(Number.isInteger(yearNum) && yearNum >= 1900 && yearNum <= 2200)
  const drop = async () => {
    setBusy(true)
    setSaid(null)
    try {
      const r = await api<DropinAnswer>(`${PATH}/dropin`, { method: 'POST', body: { path: path.trim(), ...(yearNum !== null ? { year: yearNum } : {}) } })
      if (!alive.current) return
      setSaid({ state: lampOf(r.state), text: r.reason })
      if (r.state === 'live') { setPath(''); setYear(''); await read() }
    } catch (e) {
      // a 400 or a 409 is the engine's own sentence; nothing was added, so the manifest is not read again
      if (alive.current) setSaid({ state: 'fault', text: (e as Error).message || 'The engine refused that.' })
    } finally { if (alive.current) setBusy(false) }
  }

  const items = reply?.items ?? []
  const pg = usePaged(items.length, 4)
  return (
    <section className="su-hm" data-component="harvest-manifest" aria-label="What the harvester holds">
      <h3 className="su-sub">What the harvester holds</h3>
      {!reply && <p className="su-hint">Reading the manifest…</p>}
      {reply && (
        <p className="su-ps-count" data-manifest-said="" data-state={reply.state}>
          <Lamp state={lampOf(reply.state)} reason={reply.reason} />
          <span>{reply.reason}</span>
        </p>
      )}
      {items.length > 0 && (
        <ul className="su-hm-items" aria-label="Manifest">
          {pg.slice(items).map(({ item: m }) => {
            const s = lineState(m)
            return (
              <li key={`${m.source}-${m.key}`} data-manifest-key={m.key} data-line-state={s.word}>
                <span className="su-ps-item-title">{m.title || m.url || m.key}</span>
                <span className="su-ps-meta" data-line-source="">{`From ${sourceName(m)}${m.fetched ? `, ${formatStamp(m.fetched)}` : ''}`}</span>
                <span className="su-ps-meta" data-line-what=""><b>{s.word}</b>{`: ${s.text}.`}</span>
                <span className="su-ps-meta" data-line-terms="">{`Rights: ${m.rights}. ${m.terms_note}`}</span>
              </li>
            )
          })}
        </ul>
      )}
      <PagerBar p={pg} noun="files" nounSingular="File" />

      <div className="su-hm-drop" role="group" aria-label="Add a file you already have">
        <h3 className="su-sub">Add a file you already have</h3>
        <p className="su-hint">A paper you downloaded yourself: give its path on this PC. The file stays where it is; it joins the manifest and is read at the paper desk.</p>
        <Field label="Path of the file on this PC" kind="text" value={path} maxLength={400} autoComplete="off" onChange={(e) => setPath(e.target.value)} />
        <Field label="Year of the paper (optional)" kind="text" inputMode="numeric" value={year} maxLength={4} onChange={(e) => setYear(e.target.value)} />
        <Button size="lg" loading={busy} disabledReason={!path.trim() ? 'Give the path of the file first.' : yearBad ? 'The year is a whole year, such as 2024.' : undefined} onClick={() => void drop()} data-key="dropin">Add this file</Button>
        {said && <p className="su-ps-say" role={said.state === 'fault' ? 'alert' : 'status'} data-tone={said.state === 'fault' ? 'refused' : 'ok'} data-dropin-said="">{said.state === 'fault' ? `Refused: ${said.text}` : said.text}</p>}
      </div>
    </section>
  )
}

export default HarvestManifest
