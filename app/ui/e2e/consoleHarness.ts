// Invented rows for Console > Hardware and Console > Crew (package C, plan row V5, 30 Nov), answered by page.route so the checks
// do not depend on the sandbox (it has no board, no relays and no staff). Every name is invented and generic ("Fixture relay 3",
// "Fixture watcher 2"); no address, port or name of the owner's room is used. The relay POST is answered here and recorded, so a
// spec can prove what a press sends; nothing reaches a real board (the target is the sandbox preview, never port 8777).
//
// The lists are long on purpose (8 relays, 12 config.h fields, 10 staff with long names, a 14-plate route): the owner's 28 Nov
// review found the settings tray overflowing and the staff and route lists "messed up", and a tray only proves it holds its
// content when that content is taller and wider than the tray.
import type { Page, Route } from '@playwright/test'

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

export const RELAY_N = 8
const LONG = 'with a long name that does not fit one line'
export function relays() {
  return Array.from({ length: RELAY_N }, (_, i) => {
    const n = i + 1
    // 1-3 confirmed by the board, 4 sent but not acknowledged, 5 the board did not answer, 6 virtual (planned), 7-8 confirmed
    const confirmed = n <= 3 || n >= 7
    return {
      id: `fx${n}`, name: n % 3 === 0 ? `Fixture relay ${n} ${LONG}` : `Fixture relay ${n}`, kind: n % 2 ? 'light' : 'fan', board: 'esp32', channel: n,
      state: { on: n % 2 === 1 }, link: n === 6 ? 'virtual' : 'wifi', hardware_on: confirmed ? n % 2 === 1 : n === 5 ? null : n % 2 === 0, confirmed, note: '',
    }
  })
}

export interface ConsoleMock {
  /** Every request the page sent to /api/limbs/*, as "METHOD path body". */
  limbsCalls: string[]
  /** When set, a relay POST is refused with this status and detail. */
  refuse: { status: number; detail: string } | null
  /** Milliseconds a relay POST waits before answering (to see the pending pose). */
  delayMs: number
  devices: ReturnType<typeof relays>
}
export const newConsoleMock = (over: Partial<ConsoleMock> = {}): ConsoleMock => ({ limbsCalls: [], refuse: null, delayMs: 0, devices: relays(), ...over })

const BOARD = {
  link: 'wifi', usb: null, session: null,
  status: { fw: '3.5.0', uptime_s: 5400, rssi: -58, csi_hz: 98, csi_dropped: 2, reset: 'power-on', relays: {} },
  wifi: { ip: '192.0.2.10', reachable: true, status: null, full: true, latency_ms: 9, note: null, checked_at: 0 }, ip: '192.0.2.10', ip_source: 'typed',
  firmware: { repo: '3.5.0', running: '3.5.0', differs: false, ota: true }, link_stats: {}, hub: { running: true, mode: 'hardware', kind: 'esp32', port: null, hold: null },
  build: { version: '3.5.0', at: 1_800_000_000, seconds: 41, image_bytes: 998101, flash_bytes: 998101, flash_max: 1310720, flash_pct: 76, ram_bytes: 51234, fresh: true, ota_in_build: true, relay_token_in_build: true },
  job: null, tools: { arduino_cli: true, espota: true },
}
const PORTS = {
  ports: [
    { device: 'COM-FIX1', verdict: 'aankhen', detail: 'sent a valid frame', vid: '303A', pid: '1001', chip: 'ESP32-S3', description: '', bytes: 4200, frame: null, fw: '3.5.0', listened_s: 2, at: 0, in_use: false },
    { device: 'COM-FIX2', verdict: 'foreign', detail: 'not an Aankhen board', vid: '0403', pid: '6001', chip: '', description: 'serial adapter', bytes: 0, frame: null, fw: null, listened_s: 2, at: 0, in_use: false },
  ],
  board: {}, hub: { running: true, mode: 'hardware', kind: 'esp32', scenario: null, requested_mode: null, port: null }, hotplug: { enabled: true, watching: true, interval_s: 5, requested_mode: null, announced: [], last: null },
}
const ESP32_LINK = {
  configured: true, fingerprint: 'fx12ab', address: '192.0.2.10', last_ip: '192.0.2.10', addresses: ['192.0.2.10', 'fixture-board.local'], prefer: 'auto',
  board_port: 4210, host_port: 4211, mdns: 'fixture-board.local', board_fingerprint: 'fx12ab', key_matches: true,
  firewall: 'New-NetFirewallRule -DisplayName "Fixture board UDP" -Direction Inbound -Protocol UDP -LocalPort 4211 -Profile Private -RemoteAddress LocalSubnet -Action Allow',
  secrets_file: 'aankhen/firmware/secrets.h',
}
export const CONFIG_N = 12
const CONFIG = {
  path: 'aankhen/firmware/config.h',
  values: Object.fromEntries(Array.from({ length: CONFIG_N }, (_, i) => [`FX_SETTING_${i + 1}${i % 4 === 3 ? '_HZ' : ''}`, i % 3 === 0 ? 1 : i % 3 === 1 ? 4 : 100])),
  readonly: { FX_READONLY_A: 1, FX_READONLY_B: 2, FX_READONLY_C: 3 },
  fields: Array.from({ length: CONFIG_N }, (_, i) => ({
    key: `FX_SETTING_${i + 1}${i % 4 === 3 ? '_HZ' : ''}`,
    label: i % 5 === 2 ? `Fixture setting ${i + 1} with a label long enough to need two lines` : `Fixture setting ${i + 1}`,
    kind: i % 3 === 0 ? 'bool' : i % 3 === 1 ? 'pin' : 'choice',
    options: i % 3 === 2 ? [50, 100, 200] : undefined,
    help: `What fixture setting ${i + 1} changes on the board, in one sentence that wraps in a narrow tray.`,
  })),
  safe_pins: [4, 5, 6, 7, 15, 16],
  pin_reasons: {},
}

export const STAFF_N = 10
export function staff(nowS: number) {
  const states = ['running', 'idle', 'error', 'off'] as const
  return Array.from({ length: STAFF_N }, (_, i) => {
    const n = i + 1
    const state = states[i % 4]
    return {
      id: `fx-watcher-${n}`,
      name: n % 3 === 1 ? `Fixture watcher ${n} ${LONG} at all` : `Fixture watcher ${n}`,
      role: n % 2 ? `watches fixture thing ${n} and says what it sees, in a role line long enough to wrap` : `counts fixture thing ${n}`,
      state, summary: state === 'error' ? '' : state === 'off' ? '' : `fixture summary ${n}: everything it watches looked as expected on the last check, nothing to report`,
      data: {}, health: { runs: 10 * n, errors: state === 'error' ? 2 : 0, last_error: state === 'error' ? `fixture error ${n}: the thing it reads was locked` : null, avg_ms: 5, last_tick: state === 'off' ? null : nowS - 3 * n, cadence_s: 60 },
    }
  })
}
const EVENTS = (nowS: number) => Array.from({ length: 12 }, (_, i) => ({ id: i + 1, ts: nowS - 40 * (i + 1), agent: `fx-watcher-${(i % STAFF_N) + 1}`, kind: 'note', text: `Fixture line ${i + 1}: what a watcher said, long enough to wrap onto a second line in the tray.` }))

/** Answers every route Console > Hardware and Console > Crew read, and records the relay requests. */
export async function mockConsole(page: Page, m: ConsoleMock) {
  await page.route(/\/api\/board(\?.*)?$/, (r) => json(r, BOARD))
  await page.route(/\/api\/board\/job$/, (r) => json(r, { job: null }))
  await page.route(/\/api\/board\/config$/, (r) => json(r, CONFIG))
  await page.route(/\/api\/board\/source/, (r) => json(r, { text: Array.from({ length: 30 }, (_, i) => `// fixture line ${i + 1}`).join('\n'), lines: 30, version: '3.5.0' }))
  await page.route(/\/api\/boards$/, (r) => json(r, PORTS))
  await page.route(/\/api\/esp32-link$/, (r) => json(r, ESP32_LINK))
  await page.route(/\/api\/crew$/, (r) => { const now = Date.now() / 1000; return json(r, { agents: staff(now), events: EVENTS(now) }) })
  await page.route(/\/api\/crew\/[^/]+\/run$/, (r) => json(r, { ok: true }))
  await page.route(/\/api\/limbs(\/.*)?$/, async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (req.method() === 'GET' && path === '/api/limbs') {
      return json(route, { devices: m.devices, modes: [], last_mode: null, core_running: true, usb: true, links: ['wifi'], hardware: 'fixture', relay_board: null, problems: [] })
    }
    m.limbsCalls.push(`${req.method()} ${path} ${req.postData() ?? ''}`.trim())
    if (m.delayMs) await new Promise((res) => setTimeout(res, m.delayMs))
    if (m.refuse) return json(route, { detail: m.refuse.detail }, m.refuse.status)
    const id = decodeURIComponent(path.split('/').pop() ?? '')
    const action = (JSON.parse(req.postData() || '{}') as { action?: string }).action
    m.devices = m.devices.map((d) => (d.id === id ? { ...d, state: { on: action === 'on' }, hardware_on: action === 'on', confirmed: true } : d))
    return json(route, { ok: true, delivered: { [id]: true } })
  })
}

/** Open the built app (dist-e2e) at Console > {view} under the v3 look. */
export async function openConsole(page: Page, size: { w: number; h: number }, view: 'hardware' | 'crew' | 'health' | 'events' | 'connections') {
  await page.setViewportSize({ width: size.w, height: size.h })
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await page.locator('[data-shell="v2"]').waitFor({ timeout: 15_000 })
  await page.evaluate((v) => { location.hash = `#console/${v}` }, view)
  await page.locator(`.s2-page[data-view="${view}"] .jx[data-view="${view}"]`).waitFor({ timeout: 20_000 })
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => undefined)
  await page.waitForTimeout(600)
}
