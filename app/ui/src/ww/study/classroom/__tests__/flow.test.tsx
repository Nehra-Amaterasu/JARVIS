// The four steps of the Classroom face (package Y, plan row V9): connect, sync, read, send to the paper desk, each with what it does,
// what it waits on, and its key where the key lives in the first tray. Every name and sentence is invented.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { mount } from '../../../../__tests__/ww/_stubs'
import type { GcrClient } from '../../adapters/gcr'
import type { GcrAnswer, GcrJob, GcrStatusBody } from '../../adapters/gcrTypes'
import { nullIntakeDesk } from '../../intake/port'
import { ClassroomShelf } from '../ClassroomShelf'
import { flowSteps } from '../Flow'
import { APPROVE_SENTENCE, type ClassroomLink } from '../useClassroomLink'

let m: ReturnType<typeof mount> | null = null
afterEach(() => { m?.unmount(); m = null; document.body.innerHTML = '' })
const q = (sel: string) => document.body.querySelector(sel) as HTMLElement
const qa = (sel: string) => Array.from(document.body.querySelectorAll<HTMLElement>(sel))
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve() }) }
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) })

const COUNTS = { courses: 3, files: 12, notes: 7, papers: 2, faults: 0 }
const body = (over: Partial<GcrStatusBody> = {}): GcrStatusBody => ({ scopes: [], connecting: false, synced_at: '2026-11-30 08:15', counts: COUNTS, job: null, accounts: [{ name: 'main', state: 'live', reason: 'Signed in.' }, { name: 'college', state: 'waiting', reason: 'Not signed in yet.' }], ...over })
const answer = (state: GcrAnswer<GcrStatusBody>['state'], reason: string, data: GcrStatusBody | null, over: Partial<GcrAnswer<GcrStatusBody>> = {}): GcrAnswer<GcrStatusBody> =>
  ({ state, reason, source: 'the Classroom link', from: 'engine', status: 200, since: 1, data, ...over })
const link = (status: GcrAnswer<GcrStatusBody> | null, over: Partial<ClassroomLink> = {}): ClassroomLink => ({
  status, job: status?.data?.job ?? null, connecting: status?.data?.connecting === true, running: status?.data?.job?.status === 'running', say: null, finished: 0, stopping: false,
  connect: vi.fn(), disconnect: vi.fn(), syncNow: vi.fn(), stopSync: vi.fn(), refresh: vi.fn(), ...over,
})
const turns = (l: ClassroomLink, chosen = false) => flowSteps(l, chosen).map((s) => s.turn)
const says = (l: ClassroomLink, chosen = false) => flowSteps(l, chosen).map((s) => s.say)

describe('flowSteps: the four steps as words, from what the engine said', () => {
  it('PLANNED (switched off) or no engine in the window: step 1 is not available and every later step waits on the one before', () => {
    const l = link(answer('planned', 'The Google link is switched off here.', null, { from: 'app', status: 0 }))
    expect(turns(l)).toEqual(['off', 'waits', 'waits', 'waits'])
    expect(says(l).slice(1)).toEqual(['Waits on step 1: connect an account first.', 'Waits on step 2: sync first.', 'Waits on step 2: sync first.'])
  })
  it('WAITING from the engine: step 1 is the one to do, and it says what Connect will do in plain words', () => {
    const l = link(answer('waiting', 'Not signed in yet.', body({ synced_at: '', counts: null, accounts: [] })))
    expect(turns(l)).toEqual(['now', 'waits', 'waits', 'waits'])
    expect(says(l)[0]).toContain('Pick an account, then Connect')
    expect(says(l)[0]).toContain('approve in your browser')
  })
  it('a sign-in open in the browser says to approve it there', () => {
    const l = link(answer('waiting', 'Waiting for approval.', body({ connecting: true, synced_at: '', counts: null })))
    expect(says(l)[0]).toBe(APPROVE_SENTENCE)
  })
  it('LIVE, never synced: connected as the live account by name, sync is next, read and send wait on it', () => {
    const l = link(answer('live', 'Signed in.', body({ synced_at: '', counts: null })))
    expect(turns(l)).toEqual(['done', 'now', 'waits', 'waits'])
    expect(says(l)[0]).toBe('Connected as main.')
    expect(says(l)[1]).toContain('Not synced yet')
  })
  it('LIVE and synced: the last sync in words, the counts the engine sent, read is next and send waits on a chosen file', () => {
    const l = link(answer('live', 'Signed in.', body()))
    expect(turns(l)).toEqual(['done', 'done', 'now', 'waits'])
    expect(says(l)[1]).toBe('Last sync: 30 Nov 2026, 08:15.')
    expect(says(l)[2]).toBe('7 notes ready from 12 files. Pick a course and a file in Files, then Read note.')
    expect(says(l)[3]).toBe('Waits on step 3: choose a file. Marked as papers so far: 2.')
  })
  it('with a file chosen, step 4 says where its keys are and where the questions go', () => {
    const l = link(answer('live', 'Signed in.', body()))
    expect(turns(l, true)).toEqual(['done', 'done', 'done', 'now'])
    expect(says(l, true)[3]).toContain('In the reader: Mark as paper, then Send to paper desk')
  })
  it('a running sync is the step to do and its own sentence is shown, not a guess', () => {
    const job: GcrJob = { status: 'running', started: 'a', finished: null, text: 'Reading course 2 of 3', counts: null, fault_lines: [] }
    const l = link(answer('live', 'Signed in.', body({ job })))
    expect(turns(l)[1]).toBe('now')
    expect(says(l)[1]).toBe('A sync is running.')
  })
})

// ------------------------------------------------------------------------------------------------ on the shelf
function client(status: GcrAnswer<GcrStatusBody>): GcrClient {
  const none = vi.fn(async () => ({ state: 'waiting', reason: 'x', source: 'x', from: 'engine', status: 200, since: 1, data: null }))
  return {
    status: vi.fn(async () => status), connect: none, disconnect: none, sync: vi.fn(async () => ({ ...status, data: { job: { status: 'running', started: 'a', finished: null, text: 'Reading course 1 of 3', counts: null, fault_lines: [] } } })), job: none,
    courses: vi.fn(async () => ({ state: 'live', reason: 'ok', source: 'x', from: 'engine', status: 200, since: 1, data: { items: [] } })), patchCourse: none,
    files: vi.fn(async () => ({ state: 'live', reason: 'ok', source: 'x', from: 'engine', status: 200, since: 1, data: { items: [] } })), setKind: none, note: none, original: none, revokeOriginal: vi.fn(),
    openInProgram: none, toPapers: none, stopSync: none, assignments: none, openAssignment: none, remind: none, removeReminder: none, announcements: none, calendar: none,
  } as unknown as GcrClient
}

describe('the shelf leads with the four steps', () => {
  it('the steps come first in the first pane, numbered 1 to 4, before the view switch and the courses', async () => {
    m = mount(<ClassroomShelf client={client(answer('live', 'Signed in.', body()))} desk={nullIntakeDesk} />)
    await flush()
    const steps = qa('[data-component="classroom-flow"] [data-flow-step]')
    expect(steps.map((s) => s.querySelector('.lbw-name')!.textContent)).toEqual(['Step 1: ConnectDone', 'Step 2: SyncDone', 'Step 3: ReadNext', 'Step 4: Send to the paper deskWaiting'])
    expect(steps[2].getAttribute('aria-current')).toBe('step')
    const flow = q('[data-component="classroom-flow"]')
    const sw = q('[role="radiogroup"][aria-label="Classroom view"]')
    expect(flow.compareDocumentPosition(sw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // step 1 holds the account dropdown, step 2 the sync key: each key sits in the step it belongs to
    expect(steps[0].querySelector('[data-component="classroom-accounts"] select')).not.toBeNull()
    expect([...steps[1].querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Sync now'])
    expect(steps[1].querySelector('[data-component="classroom-counts"]')!.textContent).toBe('3 courses, 12 files, 7 notes, 2 papers, 0 faults')
  })
  it('Files has its own course picker, so the Read step (a course, a file) happens in one tray', async () => {
    const c = client(answer('live', 'Signed in.', body()))
    c.courses = vi.fn(async () => ({ state: 'live', reason: 'ok', source: 'x', from: 'engine', status: 200, since: 1, data: { items: [{ id: 'c-1', name: 'Fixture course 1', section: '', state: 'live', subject: '', subject_source: '', include: true, files: 1, notes: 0, papers: 0, read_at: '', link: '' }] } })) as GcrClient['courses']
    m = mount(<ClassroomShelf client={c} desk={nullIntakeDesk} />)
    await flush()
    const sel = q('.lbw-course select') as HTMLSelectElement
    expect([...sel.options].map((o) => o.textContent)).toEqual(['Every course', 'Fixture course 1'])
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(sel, 'c-1')
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush()
    expect(c.files).toHaveBeenLastCalledWith({ course: 'c-1', kind: '', q: '' }, expect.anything())
    expect(q('[data-course="c-1"] .cr-pick').getAttribute('aria-pressed')).toBe('true')
  })
  it('Sync now in step 2 starts a sync and the step shows the job sentence', async () => {
    const c = client(answer('live', 'Signed in.', body()))
    m = mount(<ClassroomShelf client={c} desk={nullIntakeDesk} />)
    await flush()
    click([...qa('[data-flow-step="2"] button')].find((b) => b.textContent === 'Sync now')!)
    await flush()
    expect(c.sync).toHaveBeenCalledWith(undefined, expect.anything())
    expect(q('[data-flow-step="2"] [data-component="classroom-job"]').textContent).toBe('Reading course 1 of 3')
  })
  it('with no engine the steps still draw, with the state word and the reason, and no key at all', async () => {
    m = mount(<ClassroomShelf client={client(answer('planned', 'The Google link is switched off here.', null, { from: 'app', status: 0 }))} desk={nullIntakeDesk} />)
    await flush()
    expect(q('[data-flow-step="1"]').textContent).toContain('PLANNED')
    expect(q('[data-flow-step="1"]').textContent).toContain('The Google link is switched off here.')
    expect(qa('[data-component="classroom-flow"] button')).toHaveLength(0)
    expect(qa('[data-component="classroom-flow"] select')).toHaveLength(0)
  })
})
