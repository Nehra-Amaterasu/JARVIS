// Invented rows for Aankhen > Presence and Aankhen > Teach under the v3 look (package A, plan row V7, 30 Nov), answered by
// page.route and page.routeWebSocket so the checks do not depend on the sandbox (it has no board). Every name is invented and
// generic ("Room A", "desk", "door"); no address, room name or zone of the owner's home is used. Every request the page sends to
// /api/aankhen/*, /api/remote* is recorded with its time, so a spec can count what a view asks for at rest and prove that only
// a press starts or stops a recording. Nothing reaches a real board: the target is the sandbox preview, never port 8777.
import type { Page, Route, WebSocketRoute } from '@playwright/test'

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/** Six zones, so the plan has to place six names without one covering another. */
export const ZONES = [
  { id: 'desk', name: 'Desk', dwell_s: 30, polygon: [[0.3, 0.3], [1.6, 0.3], [1.6, 1.3], [0.3, 1.3]] },
  { id: 'chair', name: 'Reading chair', dwell_s: 30, polygon: [[1.8, 0.3], [2.6, 0.3], [2.6, 1.1], [1.8, 1.1]] },
  { id: 'bed', name: 'Bed', dwell_s: 30, polygon: [[2.4, 1.6], [4, 1.6], [4, 3.2], [2.4, 3.2]] },
  { id: 'window', name: 'Window', dwell_s: 20, polygon: [[3.2, 0.2], [4.0, 0.2], [4.0, 1.0], [3.2, 1.0]] },
  { id: 'door', name: 'Door', dwell_s: 4, polygon: [[0.2, 2.6], [1, 2.6], [1, 3.3], [0.2, 3.3]], is_exit: true },
  { id: 'out_of_room', name: 'Out of the room', dwell_s: 60, polygon: [[0.2, 3.35], [0.6, 3.35], [0.6, 3.5], [0.2, 3.5]], is_exit: true },
]

export const ROOM = {
  name: 'Room A', width: 4.2, depth: 3.5, height: 2.6, measured: false,
  zones: ZONES.filter((z) => z.id !== 'out_of_room').map((z) => ({ name: z.id, polygon: z.polygon, is_exit: (z as { is_exit?: boolean }).is_exit })),
  furniture: [
    { name: 'desk', x: 0.3, y: 0.3, w: 1.3, d: 0.7, h: 0.75 },
    { name: 'bed', x: 2.5, y: 1.7, w: 1.5, d: 1.6, h: 0.5 },
    { name: 'shelf', x: 0.05, y: 1.5, w: 0.3, d: 0.9, h: 1.8 },
  ],
  sensors: [
    { id: 'esp32', kind: 'esp32', x: 3.9, y: 0.4, z: 1.1, yaw_deg: 0, pitch_deg: 0, fov_deg: 360, range_m: 8 },
    { id: 'router', kind: 'router', x: 0.2, y: 3.1, z: 1.6, yaw_deg: 0, pitch_deg: 0, fov_deg: 360, range_m: 8 },
  ],
  links: [['router', 'esp32']],
}

/** What the drill plan route answers: eight blocks, the engine's own shape (to_dict + prompt). */
export const PLAN = {
  minutes: 14.3,
  blocks: [
    { idx: 0, zone: 'out_of_room', activity: 'none', fan: false, seconds: 120, kind: 'empty', retry_of: null, prompt: 'Empty room, fan off. Say ready, then leave the room and close the door. I record for 120 seconds; come back when the chime sounds.' },
    { idx: 1, zone: 'desk', activity: 'typing', fan: false, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: sit at the desk, typing normally. Fan off.' },
    { idx: 2, zone: 'bed', activity: 'lying', fan: false, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: lie on the bed, still. Fan off.' },
    { idx: 3, zone: 'chair', activity: 'still', fan: false, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: sit in the reading chair, still. Fan off.' },
    { idx: 4, zone: 'out_of_room', activity: 'none', fan: true, seconds: 120, kind: 'empty', retry_of: null, prompt: 'Empty room, fan on. Say ready, then leave the room and close the door. I record for 120 seconds; come back when the chime sounds.' },
    { idx: 5, zone: 'window', activity: 'still', fan: true, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: stand at the window, still. Fan on.' },
    { idx: 6, zone: 'door', activity: 'still', fan: true, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: stand at the door, inside, still. Fan on.' },
    { idx: 7, zone: 'desk', activity: 'still', fan: true, seconds: 50, kind: 'zone', retry_of: null, prompt: 'Next: sit at the desk, still. Fan on.' },
  ],
}

const idleJob = (name: string) => ({ name, state: 'idle', stage: '', fraction: 0, error: null, started: null, finished: null })
const readiness = {
  ready: false, zones_trusted: false, zone_floor: null, layout_measured: false, drill_days: 2,
  items: [
    { id: 'layout', ok: false, label: 'Room measured with a tape', detail: 'not yet', how: 'Open Measure my room and enter the walls, furniture, board and router.' },
    { id: 'baseline_fan_off', ok: true, label: 'Quiet baseline, fan off', detail: 'done', how: 'python -m aankhen calibrate --seconds 120' },
    { id: 'drill_days', ok: false, label: 'Drill days (2 of 7)', detail: 'not yet', how: 'Do the drill once a day: python -m aankhen drill' },
  ],
  missing: ['Room measured with a tape', 'Drill days (2 of 7)'],
}
const train2 = {
  status: 'predicting', model: { status: 'predicting' }, job: idleJob('train'), available: { train_job: true, add_span: true, missing: [] },
  report: {
    status: 'predicting', model: null, balanced: null, baseline: null, interval: null, clears_baseline: null, recall: [], per_place_s: 30, days: 2, sessions: 3, last_trained: null, error: null, lines: [],
    seconds: [
      { place: 'desk', name: 'Desk', have: 140, need: 150, missing: 10 },
      { place: 'bed', name: 'Bed', have: 150, need: 150, missing: 0 },
      { place: 'chair', name: 'Reading chair', have: 20, need: 150, missing: 130 },
    ],
  },
}

export type SourceKind = 'live' | 'simulated' | 'none'

export interface AankhenMock {
  /** Every request to /api/aankhen/* and /api/remote*: "METHOD path body" with the time it left the page. */
  calls: { at: number; line: string }[]
  /** Which source the socket's frames come from; 'none' sends no frames at all. */
  source: SourceKind
  /** While true the socket stops sending frames (the board went quiet). */
  silent: boolean
  /** The mini drill as the engine would hold it. */
  mini: { recording: string | null; started: number | null; open: { zone: string; name: string; t0: number } | null; spans: { zone: string; t0: number; t1: number }[]; dropped: { zone: string; t0: number; t1: number; why: string }[] }
  /** Phone access: off, or on with this many paired phones. */
  phone: { enabled: boolean; devices: number }
  /** When true the drill plan route answers 500 (the engine refuses). */
  planFails: boolean
}
export const newAankhenMock = (over: Partial<AankhenMock> = {}): AankhenMock => ({
  calls: [], source: 'live', silent: false, mini: { recording: null, started: null, open: null, spans: [], dropped: [] }, phone: { enabled: true, devices: 1 }, planFails: false, ...over,
})

const nameOf = (id: string) => ZONES.find((z) => z.id === id)?.name ?? id
function miniView(m: AankhenMock) {
  const now = Date.now() / 1000
  const o = m.mini.open
  const seconds: Record<string, number> = {}
  for (const s of m.mini.spans) seconds[s.zone] = Math.round(((seconds[s.zone] ?? 0) + s.t1 - s.t0) * 10) / 10
  return { recording: m.mini.recording, started: m.mini.started, fan: null, open: o ? { ...o, seconds: Math.round((now - o.t0) * 10) / 10 } : null, spans: m.mini.spans, dropped: m.mini.dropped, seconds }
}

function frame(k: number, source: SourceKind) {
  const amps = Array.from({ length: 51 }, (_, i) => 1.1 + 0.5 * Math.sin(i * 0.33 + k * 0.4) + 0.2 * Math.sin(i * 0.9 - k * 0.7))
  return {
    type: 'frame', seq: k, source: source === 'live' ? 'hardware' : 'simulation', t: Date.now() / 1000, tracks: [], motion: 0.4, zones: {}, zone_seconds: {},
    presence: { state: 'uncertain', p: 0.55, confidence: 0.5, count: null, evidence: { wifi: 0.45, absence: -0.03 }, reason: 'fixture' },
    motion_detail: { state: 'motion', score: 3.1, threshold: 1.8, baseline: 'fixture', reason: 'fixture', breathing_bpm: null, breathing_conf: null, breathing_note: null, human_band: { energy: 2.4, threshold: 1.6, ratio: 1.5, recent: 2.1, start_gate: 1.6 }, fan: { relay: false } },
    belief: { state: 'in_room', confidence: 0.46, motion: 0.4, activity: null, updated: 0, zones_trusted: false, zones: [
      { id: 'desk', name: 'desk', p: 0.44, x: 0.95, y: 0.8, r: 0.5 }, { id: 'bed', name: 'bed', p: 0.16, x: 3.2, y: 2.4, r: 0.6 }, { id: 'chair', name: 'chair', p: 0.08, x: 2.2, y: 0.7, r: 0.4 },
    ] },
    csi: { channel: 6, n_subcarriers: 51, rate_hz: 10, rssi: -52, fill_ratio: 0.94, amplitudes: amps },
    rates: { csi_hz: 98, radar_hz: 0 },
    events: [],
  }
}
const status = (source: SourceKind) => ({
  type: 'status', source: source === 'live' ? 'hardware' : source === 'simulated' ? 'simulation' : 'unknown', room_measured: false,
  sensors: source === 'none' ? {} : { 'Wi-Fi CSI': { state: source === 'live' ? 'live' : 'simulated', detail: 'fixture' } },
  link: source === 'none' ? {} : { frames_ok: 18000, crc_errors: 2, loss_ratio: 0.004, port: null },
  hub: { running: source !== 'none', mode: source === 'live' ? 'hardware' : source === 'simulated' ? 'simulation' : null, kind: null, scenario: source === 'simulated' ? 'walk' : null, scenarios: ['evening', 'walk', 'still', 'empty'], baseline: 'fixture', error: null },
})

/** Answers every route Presence and Teach read, records them, and serves /ws/aankhen with invented frames. */
export async function mockAankhen(page: Page, m: AankhenMock) {
  const log = (route: Route) => {
    const r = route.request()
    const u = new URL(r.url())
    m.calls.push({ at: Date.now(), line: `${r.method()} ${u.pathname} ${r.postData() ?? ''}`.trim() })
    return { method: r.method(), path: u.pathname, body: JSON.parse(r.postData() || '{}') as Record<string, unknown> }
  }
  await page.route(/\/api\/aankhen(\/.*)?(\?.*)?$/, async (route) => {
    const { method, path, body } = log(route)
    if (path === '/api/aankhen/readiness') return json(route, readiness)
    if (path === '/api/aankhen/train2') return json(route, train2)
    if (path === '/api/aankhen/zones') return json(route, { source: 'fixture', zones: ZONES.map(({ polygon: _p, ...z }) => z) })
    if (path === '/api/aankhen/drill/plan') return m.planFails ? json(route, { detail: 'the drill module is not in this build' }, 500) : json(route, PLAN)
    if (path === '/api/aankhen/drill') return json(route, { state: 'idle', waiting_for: null, result: null, history: [] })
    if (path === '/api/aankhen/minidrill' && method === 'GET') return json(route, miniView(m))
    if (path === '/api/aankhen/minidrill/start') {
      if (m.source !== 'live') return json(route, { detail: 'a mini drill records the real board: start Aankhen on the ESP32 first' }, 400)
      m.mini = { recording: 'fixture/raw.akr', started: Date.now() / 1000, open: null, spans: [], dropped: [] }
      return json(route, miniView(m))
    }
    if (path === '/api/aankhen/minidrill/tap') {
      if (!m.mini.recording) return json(route, { detail: 'no mini drill is recording: press Start first' }, 400)
      const now = Date.now() / 1000
      const o = m.mini.open
      let closed = null
      if (o) { if (now - o.t0 < 1) m.mini.dropped.push({ zone: o.zone, t0: o.t0, t1: now, why: 'shorter than a second' }); else { closed = { zone: o.zone, t0: o.t0, t1: now }; m.mini.spans.push(closed) } }
      const z = body.zone as string | null
      m.mini.open = z ? { zone: z, name: nameOf(z), t0: now } : null
      return json(route, { ...miniView(m), closed })
    }
    if (path === '/api/aankhen/minidrill/stop') {
      const now = Date.now() / 1000
      const o = m.mini.open
      let closed = null
      if (o) { if (now - o.t0 < 1) m.mini.dropped.push({ zone: o.zone, t0: o.t0, t1: now, why: 'shorter than a second' }); else { closed = { zone: o.zone, t0: o.t0, t1: now }; m.mini.spans.push(closed) } }
      m.mini.open = null
      const v = { ...miniView(m), closed, recording: null }
      m.mini.recording = null
      return json(route, v)
    }
    if (path === '/api/aankhen/narrate/sessions') return json(route, { sessions: [{ day: '2026-11-20', session: '090000-narrate', folder: 'fixture/2026-11-20/090000-narrate', labelled: true, has_raw: true }, { day: '2026-11-22', session: '183000-narrate', folder: 'fixture/2026-11-22/183000-narrate', labelled: false, has_raw: true }], audio: [{ path: 'C:/fixture/inbox/walk-1.m4a', name: 'walk-1.m4a', mb: 3.2, modified: 0 }], job: idleJob('narrate') })
    if (path === '/api/aankhen/narrate/label') return json(route, { job: idleJob('narrate'), summary: null })
    if (path === '/api/aankhen/correct') return json(route, { ok: true, zone: body.zone, name: nameOf(String(body.zone)), seconds: 10, source: 'confirmed' })
    if (path === '/api/aankhen/start') return json(route, { running: true, mode: body.mode, kind: body.mode })
    if (path === '/api/aankhen/drill/fan') return json(route, { ok: true })
    return json(route, { detail: `the fixture does not answer ${path}` }, 404)
  })
  await page.route(/\/api\/remote(\/.*)?$/, async (route) => {
    const { path, method } = log(route)
    if (path === '/api/remote/pair' && method === 'POST') {
      return json(route, { code: 'FX12-34', url: 'https://phone.invalid/phone', link: 'https://phone.invalid/phone#pair=FX1234', qr_svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><rect x="2" y="2" width="6" height="6" fill="#000"/></svg>', expires_in: 300 })
    }
    if (path === '/api/remote/pair') return json(route, { ok: true })
    const devices = Array.from({ length: m.phone.devices }, (_, i) => ({ id: `fx-phone-${i + 1}`, name: `Fixture phone ${i + 1}`, created: 0, last_seen: Date.now() / 1000 - 30 }))
    return json(route, {
      enabled: m.phone.enabled, forced: null, saved_enabled: m.phone.enabled, running: m.phone.enabled, listening_on: [], error: null, port: 8443, bind: 'lan', https: true, cert: '', key: '',
      urls: m.phone.enabled ? ['https://phone.invalid'] : [], addresses: [], open_at: m.phone.enabled ? ['https://phone.invalid/phone'] : [], devices, pairing: { active: false, expires_in: 0 }, firewall_cmd: '', mic_ready: false,
    })
  })
  await page.routeWebSocket(/\/ws\/aankhen/, (ws: WebSocketRoute) => {
    let k = 0
    const send = (o: unknown) => { try { ws.send(JSON.stringify(o)) } catch { /* closed */ } }
    const hello = () => { send({ type: 'room', room: ROOM }); send(status(m.source)) }
    hello()
    ws.onMessage(() => hello())
    const t = setInterval(() => { if (m.source !== 'none' && !m.silent) send(frame(k++, m.source)) }, 150)
    const s = setInterval(() => send(status(m.source)), 2000)
    ws.onClose(() => { clearInterval(t); clearInterval(s) })
  })
}

/** Open the built app (dist-e2e) at Aankhen Senses > {view} under the v3 look. */
export async function openAankhen(page: Page, size: { w: number; h: number }, view: 'presence' | 'signal' | 'teach') {
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await page.locator('[data-shell="v2"]').waitFor({ timeout: 20_000 })
  await page.evaluate((v) => { location.hash = `#senses/${v}` }, view)
  await page.locator(`.s2-page[data-view="${view}"] .js`).first().waitFor({ timeout: 25_000 })
  await page.waitForTimeout(1200)
}

/** Requests sent in a window of `ms` after now, with what they were. */
export async function requestsDuring(page: Page, m: AankhenMock, ms: number): Promise<string[]> {
  const t0 = Date.now()
  await page.waitForTimeout(ms)
  return m.calls.filter((c) => c.at >= t0).map((c) => c.line)
}
