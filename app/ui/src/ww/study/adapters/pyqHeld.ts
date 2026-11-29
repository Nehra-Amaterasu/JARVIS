// What acceptance by rule holds back (plan row V13; R-06 as extended by wave EW14 W2, docs/design/well-wisher-engine-plan.md 9.0).
// R-06 gives every pending question `held` ("" when the rule would take it, else the first reason it will not) and the answer
// carries `held_counts` {reason: n} over the WHOLE filter, not one page. The review desk asks this once when it opens and once
// after each of his writes, never on a clock (plan row V14: R-06 took 1.8 to 2.2 s a call on his real store, so it is ONE call:
// status=pending with limit=1 gives `total`, every pending question, and `held_counts`, the held ones by reason; the rule
// would take the rest, total minus the held sum, both numbers the engine's).
//   - an engine older than EW14 sends no `held_counts`: `supported` is false and the desk behaves as before, saying only that.
//   - a refusal (400) is the engine's own sentence as FAULT; gate off or no token: nothing is called.
// It is its own file so pyq.ts (the port, frozen at sixteen members) does not grow.
import { isLampState, type LampState } from '../../../shared/lamp'
import { TOKEN } from '../../../lib/api'
import { classify, faultReason, getJson } from './http'
import { BASE } from './pyqIngest'
import { NOT_CONNECTED } from './pyqPrep'
import type { ClientReply } from './types'

const ABSENT = 'engine routes not found'
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)

/** One reason the rule gave, in the engine's words, and how many pending questions it holds back for it. */
export interface HeldReason { reason: string; n: number }
export interface HeldTotals {
  /** False when the engine sent no `held_counts` (older than wave EW14): nothing below is a count then. */
  supported: boolean
  /** Every pending question under the filter, as the engine counted it. */
  pending: number | null
  /** Held back by the rule: the sum of `held_counts`. */
  held: number | null
  /** The rule would take these: pending minus held. */
  take: number | null
  /** The reasons with their counts, most first (ties by the words). */
  reasons: HeldReason[]
}

interface Env { state?: unknown; reason?: unknown; total?: unknown; held_counts?: unknown; [k: string]: unknown }

/** R-06's envelope as totals. A count the engine did not send stays null; a reason with no positive whole count is dropped. */
export function heldTotals(e: Env): HeldTotals {
  const raw = e.held_counts
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { supported: false, pending: null, held: null, take: null, reasons: [] }
  const reasons = Object.entries(raw as Record<string, unknown>)
    .flatMap(([reason, n]) => (reason && Number.isInteger(n) && (n as number) > 0 ? [{ reason, n: n as number }] : []))
    .sort((a, b) => b.n - a.n || a.reason.localeCompare(b.reason))
  const held = reasons.reduce((s, r) => s + r.n, 0)
  const pending = num(e.total)
  return { supported: true, pending, held, take: pending === null ? null : Math.max(0, pending - held), reasons }
}

export interface HeldClient {
  /** The totals of one paper's pending questions (or of every paper when none is named). */
  totals(paperId?: string, signal?: AbortSignal): Promise<ClientReply<HeldTotals>>
}

export interface HeldClientDeps { gate: () => boolean; token: () => string; now?: () => number }

export function createHeldClient(deps: HeldClientDeps): HeldClient {
  const now = deps.now ?? Date.now
  const bare = (state: LampState, reason: string): ClientReply<HeldTotals> => ({ state, reason, since: now(), data: null })
  return {
    async totals(paperId, signal) {
      if (!deps.gate() || !deps.token()) return { state: 'waiting', reason: NOT_CONNECTED, since: null, data: null }
      const q = new URLSearchParams({ status: 'pending', limit: '1' })
      if (paperId) q.set('paper', paperId)
      try {
        const e = await getJson<Env>(`${BASE}/questions?${q}`, signal)
        if (!e || !isLampState(e.state)) return bare('fault', 'The engine answered without a state, so nothing is shown.')
        const state: LampState = e.state
        const reason = typeof e.reason === 'string' && e.reason ? e.reason : state === 'fault' ? 'no reason given' : ''
        // "No questions match." is WAITING with total 0 and held_counts {}: the counts travel with it, so the desk can say "nothing held back"
        return { state, reason, since: now(), data: state === 'fault' ? null : heldTotals(e) }
      } catch (err) {
        const f = classify(err)
        if (f.cls === 'absent') return { state: 'waiting', reason: ABSENT, since: null, data: null }
        if (f.cls === 'aborted') return bare('waiting', 'Stopped: the view was closed.')
        if (f.cls === 'refused') return bare('fault', f.detail)
        return bare('fault', faultReason(f))
      }
    },
  }
}

/** The one client the desk uses; a test hands the desk another. */
export const heldClient: HeldClient = createHeldClient({ gate: () => import.meta.env.VITE_PRODUCT !== 'jarvis', token: () => TOKEN })
