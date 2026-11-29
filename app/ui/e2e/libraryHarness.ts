// Invented rows for the Library's Classroom workflow (package Y, plan row V9, 30 Nov), answered by page.route so the checks do not
// depend on what the sandbox holds (its Google link is switched off). Every name here is invented and neutral: "Fixture course 1",
// "Fixture file 3", accounts "main" and "college" (the short names the engine itself suggests). Nothing of the owner's is read.
//
// The lists are long on purpose (14 courses, 30 files in the first course, 18 assignments, 9 announcements): the owner's 28 Nov
// review found "the Classroom part cannot be scrolled", and a tray can only prove it scrolls when its content is taller than it is.
import type { Page, Route } from '@playwright/test'

export type LinkState = 'planned' | 'waiting' | 'connecting' | 'live' | 'fault'
export interface LibMock {
  link: LinkState
  accounts: { name: string; state: string; reason: string }[]
  /** When false, the engine has never pulled: no stamp, no counts, no courses or files. */
  pulled: boolean
  job: Record<string, unknown> | null
  jobPolls: number
  calls: string[]
  reminders: Record<string, { id: string; due: string; text: string }>
}

export const LIVE_REASON = 'Signed in and reading your Classroom.'
export const newLibMock = (over: Partial<LibMock> = {}): LibMock => ({
  link: 'live',
  accounts: [{ name: 'main', state: 'live', reason: LIVE_REASON }, { name: 'college', state: 'waiting', reason: 'Not signed in yet.' }],
  pulled: true, job: null, jobPolls: 0, calls: [], reminders: {}, ...over,
})

export const COURSE_N = 14
export const FILE_N = 30
export const COURSES = Array.from({ length: COURSE_N }, (_, i) => ({
  id: `c${i + 1}`, name: `Fixture course ${i + 1}`, section: i % 3 === 0 ? `Fixture section ${i + 1}` : '', subject: i === 0 ? 'fx1' : '', subject_source: i === 0 ? 'your plan' : '', include: i !== 5,
}))
const courseName = (id: string) => COURSES.find((c) => c.id === id)?.name ?? id

export function files() {
  return Array.from({ length: FILE_N }, (_, i) => {
    const course = i < 24 ? 'c1' : 'c2'
    const kind = i % 5 === 1 ? 'paper' : i % 7 === 6 ? 'other' : 'notes'
    return {
      id: `f${i + 1}`, course, course_name: courseName(course), subject: 'fx1', title: `Fixture file ${i + 1}`, ext: i % 6 === 5 ? 'png' : 'pdf', kind, kind_source: 'engine',
      state: i === 9 ? 'fault' : 'live', reason: i === 9 ? 'The download stopped at 40 percent.' : '',
      note_state: kind === 'notes' ? 'live' : 'waiting', note_reason: kind === 'notes' ? 'note written from 4 pages' : 'no note is written for this kind',
      pages: 4, words: 300, scanned_pages: 0, size: 2000, modified: '2026-11-20', post: { kind: 'material', title: `Fixture post ${i + 1}`, topic: `Fixture topic ${(i % 4) + 1}` },
      has_note: kind === 'notes', has_original: i !== 9, paper_id: null,
      ...(i === 2 ? { stale: true, also_in: [{ course: 'c2', post_title: 'Fixture post' }] } : {}),
    }
  })
}

const asg = (i: number) => {
  const course = i % 2 ? 'c2' : 'c1'
  const days = i - 4
  const d = new Date(Date.UTC(2026, 10, 30 + days))
  const due = i === 7 ? '' : d.toISOString().slice(0, 10)
  return {
    id: `a${i + 1}`, course, course_name: courseName(course), subject: '', title: `Fixture assignment ${i + 1}`, due, due_time: due ? '18:00' : '', days_left: due ? days : null,
    link: `https://classroom.google.com/c/fixture/a/${i + 1}`, work: i % 4 === 3 ? 'turned_in' : 'assigned', late: days < 0 && i % 4 !== 3, reminder: null,
  }
}
export const ASSIGNMENT_N = 18
const ASSIGNMENTS = Array.from({ length: ASSIGNMENT_N }, (_, i) => asg(i))
const ANNOUNCEMENTS = Array.from({ length: 9 }, (_, i) => ({ id: `n${i + 1}`, course: 'c1', course_name: 'Fixture course 1', text: `Fixture announcement ${i + 1}: a line long enough to wrap onto two lines in the narrow third tray of the desk.`, posted: `2026-11-${String(20 + i).padStart(2, '0')}T08:30:00Z`, link: '' }))
const EVENTS = Array.from({ length: 8 }, (_, i) => ({ id: `e${i + 1}`, title: `Fixture event ${i + 1}`, start: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00`, end: `2026-12-${String(i + 1).padStart(2, '0')}T11:00:00`, all_day: false, calendar: 'Fixture', link: '' }))

export const COUNTS = { courses: COURSE_N, files: FILE_N, notes: 18, papers: 6, faults: 1 }
export const SYNCED_AT = '2026-11-30 08:15'

function statusBody(m: LibMock) {
  const scopes = [{ name: 's', label: 'Read your courses', granted: true }, { name: 't', label: 'Read the files you may see', granted: true }]
  const base = { scopes, connecting: false, synced_at: '', counts: null as unknown, job: m.job, accounts: m.accounts }
  switch (m.link) {
    case 'planned': return { ...base, state: 'planned', reason: 'The Google link is switched off in this instance.', scopes: [], accounts: [] }
    case 'waiting': return { ...base, state: 'waiting', reason: 'Not signed in yet: press Connect to sign in with Google.' }
    case 'connecting': return { ...base, state: 'waiting', reason: 'Waiting for you to approve in the browser.', connecting: true }
    case 'fault': return { ...base, state: 'fault', reason: 'Google refused the sign-in: the approval window was closed too early. Press Connect to try again.' }
    default: return { ...base, state: 'live', reason: LIVE_REASON, synced_at: m.pulled ? SYNCED_AT : '', counts: m.pulled ? COUNTS : null }
  }
}

/** Answers every /api/mission/gcr route (and DELETE /api/reminders/{id}) from the mock; records each call. */
export async function mockLibrary(page: Page, m: LibMock) {
  const fileRows = files()
  await page.route('**/api/reminders/**', async (route: Route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop()!
    m.calls.push(`${route.request().method()} /api/reminders/${id}`)
    for (const k of Object.keys(m.reminders)) if (m.reminders[k].id === id) delete m.reminders[k]
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, reminder: { id } }) })
  })
  await page.route('**/api/mission/gcr/**', async (route: Route) => {
    const req = route.request()
    const u = new URL(req.url())
    const path = u.pathname.replace('/api/mission/gcr', '')
    const method = req.method()
    const body = req.postData() ?? ''
    m.calls.push(`${method} ${path}${u.search} ${body}`.trim())
    const json = (data: Record<string, unknown>, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ source: 'your Google Classroom', ...data }) })
    const live = m.link === 'live'
    if (path === '/status') return json(statusBody(m))
    if (path === '/connect' && method === 'POST') {
      const acc = (JSON.parse(body || '{}') as { account?: string }).account
      if (acc && !m.accounts.some((a) => a.name === acc)) m.accounts = [...m.accounts, { name: acc, state: 'waiting', reason: 'Waiting for you to approve in the browser.' }]
      m.link = 'connecting'
      return json(statusBody(m))
    }
    if (path === '/disconnect' && method === 'POST') {
      const acc = (JSON.parse(body || '{}') as { account?: string }).account
      m.accounts = m.accounts.map((a) => (!acc || a.name === acc ? { ...a, state: 'waiting', reason: 'Signed out.' } : a))
      if (!m.accounts.some((a) => a.state === 'live')) m.link = 'waiting'
      return json(statusBody(m))
    }
    if (path === '/sync' && method === 'POST') {
      m.job = { status: 'running', started: '2026-11-30 09:00', finished: null, text: 'Reading course 1 of 14', counts: null, fault_lines: [] }
      m.jobPolls = 0
      return json({ state: 'live', reason: 'A sync started.', job: m.job })
    }
    if (path === '/sync' && method === 'DELETE') return json({ state: 'waiting', reason: 'Stopping after the file being fetched.', job: m.job })
    if (path === '/sync') {
      m.jobPolls++
      if (m.job && m.jobPolls >= 2) { m.job = { status: 'done', started: '2026-11-30 09:00', finished: '2026-11-30 09:01', text: 'Read 14 courses.', counts: COUNTS, fault_lines: [] }; m.pulled = true }
      return json({ state: 'live', reason: 'ok', job: m.job })
    }
    if (path === '/courses') {
      if (!live || !m.pulled) return json({ state: 'waiting', reason: 'No courses read yet: press Sync now.', items: [] })
      return json({ state: 'live', reason: 'ok', items: COURSES.map((c) => ({ ...c, state: 'active', files: fileRows.filter((f) => f.course === c.id).length, notes: 1, papers: 0, read_at: '2026-11-30', link: '' })) })
    }
    if (path.startsWith('/courses/') && method === 'PATCH') {
      const c = COURSES.find((x) => path.endsWith(`/${x.id}`))!
      return json({ state: 'live', reason: 'Saved.', course: { ...c, ...JSON.parse(body || '{}'), state: 'active', files: 1, notes: 1, papers: 0, read_at: '2026-11-30', link: '' } })
    }
    if (path === '/files') {
      if (!live || !m.pulled) return json({ state: 'waiting', reason: 'No files read yet: press Sync now.', items: [] })
      const course = u.searchParams.get('course'), kind = u.searchParams.get('kind'), q = (u.searchParams.get('q') ?? '').toLowerCase()
      return json({ state: 'live', reason: 'ok', items: fileRows.filter((f) => (!course || f.course === course) && (!kind || f.kind === kind) && (!q || f.title.toLowerCase().includes(q))) })
    }
    const fid = /^\/files\/([^/]+)/.exec(path)?.[1]
    const f = fileRows.find((x) => x.id === fid)
    if (f && path.endsWith('/note')) return json({ state: 'live', reason: 'ok', markdown: `# ${f.title}\n\n${Array.from({ length: 40 }, (_, k) => `Fixture paragraph ${k + 1} of the note, long enough to wrap in the reader.`).join('\n\n')}`, title: f.title, words: 300, pages: 4, scanned_pages: 0 })
    if (f && path.endsWith('/open')) return json({ state: 'live', reason: 'Opened in the PC program for PDF.' })
    if (f && path.endsWith('/to-papers')) { f.paper_id = 'p-1'; return json({ state: 'live', reason: 'Sent to the paper desk: its questions wait for your review.', paper_id: 'p-1' }) }
    if (f && method === 'PATCH') {
      f.kind = (JSON.parse(body) as { kind: string }).kind
      return json({ state: 'live', reason: `Marked as ${f.kind === 'paper' ? 'a paper' : 'notes'}.`, file: { ...f, kind_source: 'you' } })
    }
    if (path === '/assignments') {
      if (!live || !m.pulled) return json({ state: 'waiting', reason: 'No coursework read yet: run a sync.', items: [], counts: null, read_at: '' })
      const all = u.searchParams.get('show') === 'all'
      const items = ASSIGNMENTS.filter((a) => all || a.work !== 'turned_in').map((a) => ({ ...a, reminder: m.reminders[a.id] ?? null }))
      return json({ state: 'live', reason: `${items.length} shown.`, items, counts: { open: 14, turned_in: 4, late: 3, no_due_date: 1 }, read_at: SYNCED_AT })
    }
    const aid = /^\/assignments\/([^/]+)\/(open|remind)$/.exec(path)
    if (aid && aid[2] === 'open') return json({ state: 'live', reason: 'Opened in your browser.' })
    if (aid && aid[2] === 'remind') {
      const r = { id: `rem-${aid[1]}`, due: '2026-12-01T18:00', text: 'Fixture reminder' }
      m.reminders[aid[1]] = r
      return json({ state: 'live', reason: 'I will remind you on 1 Dec at 18:00.', reminder: r })
    }
    if (path === '/announcements') return json({ state: 'live', reason: 'ok', items: ANNOUNCEMENTS })
    if (path === '/calendar') return json({ state: 'live', reason: 'ok', items: EVENTS })
    return json({ state: 'waiting', reason: 'No such route in the mock.' }, 404)
  })
}

/** Open the built app (dist-e2e) at Study > Library under a look ('v3' by default, the production look). */
export async function openLibrary(page: Page, size: { w: number; h: number }, look: 'v3' | 'off' = 'v3') {
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.goto(`/#t=ww-e2e&shell=v2&look=${look}`)
  await page.locator('[data-shell="v2"]').waitFor({ timeout: 15_000 })
  await page.evaluate(() => { location.hash = '#study/library' })
  await page.locator('.s2-page[data-view="library"]').waitFor({ timeout: 20_000 })
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
  await page.waitForTimeout(400)
}
