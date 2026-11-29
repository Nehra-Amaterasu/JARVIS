// Plan row V14: the study screens stay off timers. The engine measured 1.8 to 2.2 s a call on his real store (28 Nov) when screens asked
// again and again, so a screen asks once, after his press, or while a job of his runs, and never on a clock of its own.
//
// (a) Every setInterval( and setTimeout( in the source under src/ww/study (tests left out) is listed below with its count and the reason
//     it may stand. A new one fails this test until it is listed here with a reason someone can check; a poll that asks the engine is
//     allowed only while a job runs (POLLS); every other timer is one shot after his own press or typing, or asks nothing (QUIET),
//     and no QUIET timer's callback calls a client.
// (b) For each poll of POLLS: no request is made once its job is not running (fake timers, the client's calls counted).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '../../../__tests__/ww/_stubs'
import type { GcrClient } from '../adapters/gcr'
import { pollJob, POLL } from '../adapters/pyqIngest'
import type { PyqClient } from '../adapters/types'
import { useClassroomLink } from '../classroom/useClassroomLink'
import { OcrPanel } from '../papers/OcrPanel'
import type { PrepClient } from '../adapters/pyqPrep'
import { PrepFace } from '../prep/PrepFace'

type Kind = 'poll while a job runs' | 'one shot' | 'no request'
interface Allowed { setTimeout: number; setInterval: number; kind: Kind; reason: string }

/** The polls: each asks the engine, and only while a job he started runs. Proven in (b). */
const POLLS: Record<string, Allowed> = {
  'prep/PrepFace.tsx': { setTimeout: 1, setInterval: 0, kind: 'poll while a job runs', reason: 'R-73 every 2.5 s only while a preparation run (R-72) is running; a run of 89 papers took 240 to 510 s, so a screen cannot wait on one answer' },
  'papers/OcrPanel.tsx': { setTimeout: 1, setInterval: 0, kind: 'poll while a job runs', reason: 'R-28 every 2.5 s only while an OCR job runs; a page takes about 14 s on the CPU' },
  'classroom/useClassroomLink.ts': { setTimeout: 1, setInterval: 0, kind: 'poll while a job runs', reason: 'G-01 every 2 s while a sign-in is open in the browser, G-05 every 2 s while a sync runs' },
  // found on 28 Nov beside the three named in V14: the ingest job's poll lives in the adapter as a sleep between R-13 calls
  'adapters/pyq.ts': { setTimeout: 1, setInterval: 0, kind: 'poll while a job runs', reason: "the sleep between R-13 calls of pollJob (pyqIngest.ts): 250 ms growing to 2 s, only while a reading job he dropped runs, ended by the job's end, a 10-minute deadline or the view closing" },
}

/** Timers that never ask the engine: a one-shot after his press or his typing, or a clock on screen. */
const QUIET: Record<string, Allowed> = {
  'classroom/ClassroomShelf.tsx': { setTimeout: 1, setInterval: 0, kind: 'one shot', reason: 'search box debounce: one G-08 read once he stops typing (his own input), never repeated; the timer itself only sets the query' },
  'dmat/useDmat.ts': { setTimeout: 1, setInterval: 0, kind: 'no request', reason: "the practice test's countdown, one second a tick while a test he started runs; the only call is his own submit at zero" },
  'intake/TrayArt.tsx': { setTimeout: 0, setInterval: 1, kind: 'no request', reason: 'the moving tray drawing while a reading runs (still under reduced motion and in a hidden tab); it draws frames only' },
  'review/ReviewDesk.tsx': { setTimeout: 1, setInterval: 0, kind: 'one shot', reason: 'the undo window after his own decision closes once; no request' },
  'tonight/TonightView.tsx': { setTimeout: 1, setInterval: 0, kind: 'one shot', reason: 'removes the print frame 60 s after his press of Print; no request' },
}

const SOURCES = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
/** Comments may name a timer without making one; strings are left as they are (none of the study files builds code from a string). */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
const count = (s: string, name: string) => (code(s).match(new RegExp(`\\b${name}\\s*\\(`, 'g')) ?? []).length

describe('V14 (a): every timer under src/ww/study is listed with its reason', () => {
  const files = Object.entries(SOURCES)
    .map(([p, s]) => [p.replace(/^\.\.\//, ''), s] as const)
    .filter(([p]) => !/(^|\/)__tests__\//.test(p) && !/\.test\.tsx?$/.test(p))
  it('reads the study sources (the glob is not empty)', () => {
    expect(files.length).toBeGreaterThan(50)
    expect(files.map(([p]) => p)).toContain('prep/PrepFace.tsx')
  })
  it('no file has a setInterval or setTimeout that is not listed, and no listed file has more than its count', () => {
    const allowed: Record<string, Allowed> = { ...POLLS, ...QUIET }
    const wrong: string[] = []
    for (const [p, s] of files) {
      const got = { setTimeout: count(s, 'setTimeout'), setInterval: count(s, 'setInterval') }
      const a = allowed[p]
      if (!a) { if (got.setTimeout || got.setInterval) wrong.push(`${p}: ${got.setTimeout} setTimeout and ${got.setInterval} setInterval, not listed. A study screen asks after his press or while his job runs; list it here with its reason, or drop the timer.`); continue }
      if (got.setTimeout !== a.setTimeout || got.setInterval !== a.setInterval) wrong.push(`${p}: ${got.setTimeout} setTimeout and ${got.setInterval} setInterval, listed as ${a.setTimeout} and ${a.setInterval}`)
    }
    expect(wrong).toEqual([])
  })
  it('every listed file still exists, and every entry says why', () => {
    const paths = new Set(files.map(([p]) => p))
    for (const [p, a] of Object.entries({ ...POLLS, ...QUIET })) {
      expect(paths.has(p), `${p} is listed but gone: drop it from the list`).toBe(true)
      expect(a.reason.length, `${p} has a reason`).toBeGreaterThan(30)
    }
  })
  it('no timer outside POLLS sits in a file that calls a client while it ticks: only the polls may ask the engine on a timer', () => {
    // a quiet timer's callback must not call client.*: read the callback bodies of the quiet files' timers
    for (const p of Object.keys(QUIET)) {
      const s = code(SOURCES[`../${p}`])
      const bodies = [...s.matchAll(/set(?:Timeout|Interval)\s*\(\s*\(\)\s*=>\s*([^\n]*)/g)].map((m) => m[1])
      for (const b of bodies) expect(b, `${p}: a quiet timer's callback calls a client`).not.toMatch(/client\.|fetch\(|api\(/)
    }
  })
})

// ------------------------------------------------------------------------------------------------ (b) the polls stop with their job
let m: ReturnType<typeof mount> | null = null
beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { m?.unmount(); m = null; vi.useRealTimers(); vi.unstubAllGlobals() })
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms) }) }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rep = (state: string, reason: string, data: unknown): any => ({ state, reason, since: 1, data })
const HOUR = 60 * 60 * 1000

describe('V14 (b): no request once the job is not running', () => {
  it('PrepFace asks R-73 once on opening when no run goes, and never again in an hour', async () => {
    const calls: string[] = []
    const none = async () => rep('waiting', 'x', null)
    const client = {
      counts: vi.fn(async () => { calls.push('counts'); return rep('waiting', 'No paper on file yet.', null) }),
      model: vi.fn(async () => { calls.push('model'); return rep('waiting', 'x', null) }),
      policy: vi.fn(async () => { calls.push('policy'); return rep('waiting', 'x', null) }),
      runStatus: vi.fn(async () => { calls.push('runStatus'); return rep('waiting', 'No preparation run yet.', null) }),
      loosePapers: vi.fn(async () => { calls.push('loosePapers'); return rep('live', 'ok', []) }),
      subjects: vi.fn(async () => { calls.push('subjects'); return rep('live', 'ok', null) }),
      setModel: vi.fn(none), reread: vi.fn(none), tags: vi.fn(none), setPolicy: vi.fn(none), accept: vi.fn(none), unaccept: vi.fn(none),
      runStart: vi.fn(none), runStop: vi.fn(none), setRole: vi.fn(none), setSubject: vi.fn(none), abortAll: vi.fn(),
    } as unknown as PrepClient
    m = mount(<PrepFace client={client} pollMs={2500} />)
    await flush(0)
    const n = calls.length
    await flush(HOUR)
    expect(calls.length, 'requests made on a timer with no run going').toBe(n)
    expect(calls.filter((c) => c === 'runStatus')).toEqual(['runStatus'])
  })

  it('PrepFace polls a running run and stops at its end', async () => {
    let i = 0
    const job = (status: string) => ({ id: 'r-1', status, steps: ['tags'], step: 'tags', unit: 'subjects', done: 0, total: 1, countsBefore: null, countsNow: null, seconds: 1, failures: 0, notes: [], started: 'x', finished: '', subjects: [], model: '', error: '' })
    const answers = [rep('live', 'Step tags.', job('running')), rep('live', 'Step tags.', job('running')), rep('live', 'Finished tags in 5 s.', job('done'))]
    const runStatus = vi.fn(async () => answers[Math.min(i++, answers.length - 1)])
    const none = async () => rep('waiting', 'x', null)
    const client = {
      counts: vi.fn(none), model: vi.fn(none), policy: vi.fn(none), runStatus, loosePapers: vi.fn(async () => rep('live', 'ok', [])), subjects: vi.fn(none),
      setModel: vi.fn(none), reread: vi.fn(none), tags: vi.fn(none), setPolicy: vi.fn(none), accept: vi.fn(none), unaccept: vi.fn(none),
      runStart: vi.fn(none), runStop: vi.fn(none), setRole: vi.fn(none), setSubject: vi.fn(none), abortAll: vi.fn(),
    } as unknown as PrepClient
    m = mount(<PrepFace client={client} pollMs={2500} />)
    await flush(0)
    for (let k = 0; k < 4; k++) await flush(2500)
    expect(runStatus).toHaveBeenCalledTimes(3)
    await flush(HOUR)
    expect(runStatus, 'no poll after the run ended').toHaveBeenCalledTimes(3)
  })

  it('OcrPanel asks R-28 once for a paper when no job runs, then polls a running job only until it ends', async () => {
    const paper = { id: 'p-1', year: 2024, label: 'Invented scan', examAt: null, questions: 0, reviewed: 0, pages: 2, faults: ['p. 1: no text layer; run OCR on this paper'] }
    const status = (s: string | null) => rep(s ? 'live' : 'waiting', 'x', { engine: { name: 'fake', version: '1', device: 'cpu', installed: true }, gate: 0.85, waiting: { papers: 1, pages: 1 }, job: s ? { id: 'o-1', status: s, paperId: 'p-1', pagesTotal: 2, pagesDone: 1, pageNow: 2, pagesRead: 1, pagesBelowGate: 0, questions: 0, started: 'x', finished: '', secondsPerPage: 14 } : null })
    const idle = vi.fn(async () => status(null))
    m = mount(<OcrPanel client={{ ocrStatus: idle } as unknown as PyqClient} paper={paper} pollMs={2500} />)
    await flush(0)
    await flush(HOUR)
    expect(idle, 'R-28 with no job: asked once, never on a timer').toHaveBeenCalledTimes(1)
    m.unmount(); m = null
    let i = 0
    const seq = [status('running'), status('running'), status('done')]
    const busy = vi.fn(async () => seq[Math.min(i++, seq.length - 1)])
    m = mount(<OcrPanel client={{ ocrStatus: busy } as unknown as PyqClient} paper={paper} pollMs={2500} />)
    await flush(0)
    for (let k = 0; k < 4; k++) await flush(2500)
    expect(busy).toHaveBeenCalledTimes(3)
    await flush(HOUR)
    expect(busy, 'no poll after the job ended').toHaveBeenCalledTimes(3)
  })

  it('useClassroomLink asks G-01 once when no sign-in is open and no sync runs, and polls a sync only until it ends', async () => {
    const body = (job: string | null, connecting = false) => ({ state: 'live', reason: 'x', source: 'x', data: { scopes: [], connecting, synced_at: '', counts: null, job: job ? { status: job, started: null, finished: null, text: '', counts: null, fault_lines: [] } : null } })
    function Probe({ client }: { client: GcrClient }) { useClassroomLink(client); return null }
    const idle = { status: vi.fn(async () => body(null)), job: vi.fn(async () => body(null)) }
    m = mount(<Probe client={idle as unknown as GcrClient} />)
    await flush(0)
    await flush(HOUR)
    expect(idle.status).toHaveBeenCalledTimes(1)
    expect(idle.job).not.toHaveBeenCalled()
    m.unmount(); m = null
    let i = 0
    const jobs = [body('running'), body('done')]
    const syncing = { status: vi.fn(async () => body(i === 0 ? 'running' : 'done')), job: vi.fn(async () => { const r = jobs[Math.min(i, jobs.length - 1)]; i++; return { ...r, data: { job: r.data.job } } }) }
    m = mount(<Probe client={syncing as unknown as GcrClient} />)
    await flush(0)
    for (let k = 0; k < 4; k++) await flush(2000)
    const n = syncing.status.mock.calls.length + syncing.job.mock.calls.length
    await flush(HOUR)
    expect(syncing.status.mock.calls.length + syncing.job.mock.calls.length, 'no poll after the sync ended').toBe(n)
    expect(syncing.job).toHaveBeenCalled()
  })

  it('pollJob (the ingest job of a dropped file) stops asking R-13 when the job leaves running', async () => {
    let i = 0
    const answers = ['running', 'running', 'done']
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ state: 'live', reason: 'x', source: 'x', job: { id: 'j-1', status: answers[Math.min(i++, answers.length - 1)], files: [] } }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    vi.useRealTimers()
    const sleeps: number[] = []
    const env = await pollJob('j-1', { signal: new AbortController().signal, now: () => 0, sleep: async (ms) => { sleeps.push(ms) }, subject: null })
    expect(env.job?.status).toBe('done')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(sleeps).toEqual([POLL.first, Math.round(POLL.first * POLL.grow)])
  })
})
