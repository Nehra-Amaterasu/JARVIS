// Teach under the v3 look, re-planned around making a recording (package A, plan row V7, 30 Nov).
//
// WHY. On 28 Nov the owner asked that "Teach needs to be better planned": he wants to make a recording, and to understand the
// phone recording. Before this change Teach opened on a tile grid (Mini drill) with Start at its foot: nothing said WHAT to
// record or for how long, the engine's own plan of what to record (POST /api/aankhen/drill/plan) was never called, nothing
// said whether the board's frames were arriving while it recorded, and the phone recording was a second tab that started
// with a file path. Two presses made a labelled recording (Start, then a place), with no guidance in between.
//
// NOW, in order, on one page:
//   RECORD  1 What to record   the engine's plan: what, where, how long, fan, and done or not (in this recording)
//           2 Record           Start for the chosen row (one press: the recording opens on that row's place), then while it runs:
//                              elapsed against the row's length, what to do now, the board's frames arriving or NOT, in words;
//                              the places to tap when you move, Pause, Stop and save
//           3 Check            what the engine kept and what it dropped, and why
//           4 What is kept     seconds per place over every labelled recording, and the narration sessions
//   PHONE   the phone's part as its own numbered flow (TeachPhone below)
// Every step uses a route that exists; a step whose route does not exist says WAITING and why (docs/research/_draft-A.md lists
// each as an engine request). Timers: only the mini drill's 1 s read while a recording runs, as before; nothing at rest.
// No request starts or stops a recording without a press.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Lamp, type LampReading } from '../../shared/lamp'
import { cancelPairing, loadPhone, startPairing, svgSrc, type PairCode, type PhoneView } from '../../lib/phone'
import {
  clock, getMini, placeButtons, planDrill, rowStatus, signalWords, startMini, stopMini, tapMini,
  type DrillBlock, type MiniView, type NarrateSession,
} from '../../lib/teachTrain'
import { KeyBtn } from './parts'
import { zoneName } from './RoomPlan'
import { PhoneRecording } from './TeachDesk'
import type { SensesState } from './store'

type Toast = (m: string, tone?: 'live' | 'sim' | 'fault' | 'info') => void
type StepState = 'live' | 'waiting' | 'done' | 'fault' | 'simulated'

/** One numbered step: its number, its title, its state in a word (the lamp), then its body. */
export function Step({ n, title, state, reason, children, testId }: { n: number; title: string; state: StepState; reason: string; children?: ReactNode; testId?: string }) {
  const reading: LampReading = { state: state === 'done' ? 'live' : state, since: null, reason }
  return (
    <li className="aan3-step" data-state={state} data-testid={testId}>
      <div className="aan3-step-head">
        <span className="aan3-step-n" aria-hidden="true">{n}</span>
        <h3 className="aan3-step-title"><span className="js-sr">Step {n}: </span>{title}</h3>
        <span className="aan3-step-word">{state === 'done' ? <span className="aan3-done">DONE</span> : <Lamp reading={reading} subject={title} />}</span>
      </div>
      {children && <div className="aan3-step-body">{children}</div>}
    </li>
  )
}

/** A WAITING line: what is missing and why, worded once (the engine request is in the notes file). */
const Waiting = ({ children }: { children: ReactNode }) => <p className="aan3-wait"><b>WAITING</b> {children}</p>

/* ------------------------------------------------------------------ the recording flow */
export function TeachRecord({ state, toast, fixture, sessions }: { state: SensesState; toast?: Toast; fixture?: boolean; sessions: NarrateSession[] | null | undefined }) {
  const [plan, setPlan] = useState<DrillBlock[] | null>(null)
  const [planErr, setPlanErr] = useState<string | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const [v, setV] = useState<MiniView | null>(null)
  const [kept, setKept] = useState<MiniView | null>(null)
  const [busy, setBusy] = useState(false)
  const recording = !!v?.recording

  // one read of the plan and of the mini drill on mount; a specimen reads nothing
  useEffect(() => {
    if (fixture) return
    planDrill().then((r) => { setPlan(r.blocks); setChosen((c) => c ?? (r.blocks.find((b) => b.kind === 'zone')?.idx ?? r.blocks[0]?.idx ?? null)) }).catch((e: Error) => setPlanErr(e.message || 'the engine did not answer'))
  }, [fixture])
  const load = useCallback(async () => { try { setV(await getMini()) } catch { /* keep the last */ } }, [])
  useEffect(() => {
    if (fixture) return
    void load()
    if (!recording) return
    // the same 1 s read the mini drill made before this change, and only while a recording runs
    const id = window.setInterval(load, 1000)
    return () => window.clearInterval(id)
  }, [recording, load, fixture])

  const row = plan?.find((b) => b.idx === chosen) ?? null
  const live = state.online && state.latest?.source === 'hardware' && state.lastAt != null && state.now - state.lastAt < 5000
  const known = new Set(state.zones.map((z) => z.id))
  const inMap = !row || !state.zones.length || known.has(row.zone)
  const startReason = !row ? 'Choose a row in step 1 first' : recording ? 'A recording is already running' : busy ? 'Starting...' : !live ? 'Needs frames from the board: start the ESP32 in Presence, in the Signal tray' : !inMap ? `${zoneName(row.zone, state.zones)} is not in the zone map` : undefined
  const run = async (fn: () => Promise<MiniView>) => { try { setV(await fn()) } catch (e) { toast?.((e as Error).message, 'fault') } }
  const start = async () => {
    if (!row) return
    setBusy(true)
    setKept(null)
    try {
      setV(await startMini(row.fan))
      // the same press opens the stretch on the chosen row's place, so the recording is labelled from its first second
      setV(await tapMini(row.zone))
      // the list of rows sits above: bring the running step into view so elapsed and Stop are on screen
      window.requestAnimationFrame(() => document.querySelector('[data-testid="aan3-step-record"]')?.scrollIntoView?.({ block: 'nearest' }))
    } catch (e) { toast?.((e as Error).message, 'fault'); void load() } finally { setBusy(false) }
  }
  const stop = async () => { try { const r = await stopMini(); setV(r); setKept(r) } catch (e) { toast?.((e as Error).message, 'fault') } }

  const sig = signalWords({ online: state.online, source: state.latest?.source, lastAt: state.lastAt, now: state.now, fps: state.latest?.csi?.rate_hz ?? null })
  const open = v?.open
  const elapsed = open?.seconds ?? 0
  const target = row && open?.zone === row.zone ? row.seconds : null
  const { places, transit } = placeButtons(state.zones)
  const doNow = !open
    ? 'Paused: the time is not labelled. Tap the place you are at to go on.'
    : row && open.zone === row.zone
      ? (target != null && elapsed >= target ? 'Long enough for this row: press Stop and save, or stay for more.' : row.prompt.replace(/^Next:\s*/, '').replace(/^./, (c) => c.toUpperCase()))
      : `You are at ${open.name}: stay there, or tap where you are when you move.`
  const tile = (z: { id: string; name: string }, small: boolean) => (
    <button key={z.id} type="button" className="js-tile" data-small={small ? 'true' : undefined} aria-pressed={open?.zone === z.id}
      aria-disabled={!recording || undefined} onClick={() => { if (recording) void run(() => tapMini(z.id)) }}>
      <span>{z.name}</span>
      <small>{open?.zone === z.id ? `now ${Math.round(open.seconds)} s` : `${Math.round(v?.seconds?.[z.id] ?? 0)} s`}</small>
    </button>
  )
  const report = state.train?.report
  const step1State: StepState = planErr ? 'fault' : plan ? 'live' : 'waiting'

  return (
    <ol className="aan3-steps" aria-label="Make a recording">
      <Step n={1} title="What to record" state={fixture ? 'waiting' : step1State} reason={planErr ?? (plan ? `${plan.length} rows from the engine's plan` : 'reading the plan')} testId="aan3-step-plan">
        {fixture && <p className="aan3-p">A specimen reads no plan.</p>}
        {planErr && <p className="aan3-p" role="alert">The engine did not give a plan: {planErr}</p>}
        {!plan && !planErr && !fixture && <p className="aan3-p">Reading the engine's plan...</p>}
        {plan && (
          <>
            <p className="aan3-p">The engine's plan for today. Choose a row, then press Start in step 2: the recording is labelled with that row's place.</p>
            <div className="aan3-rows" role="radiogroup" aria-label="What to record">
              <div className="aan3-row aan3-row-head" aria-hidden="true"><span>What</span><span>Where</span><span>How long</span><span>Done</span></div>
              {plan.map((b) => {
                const st = rowStatus(b, v?.seconds)
                const on = b.idx === chosen
                return (
                  <button key={b.idx} type="button" role="radio" aria-checked={on} className="aan3-row" data-done={st.done ? 'true' : undefined}
                    tabIndex={on || (chosen == null && b.idx === plan[0].idx) ? 0 : -1} disabled={recording}
                    onClick={() => setChosen(b.idx)}
                    onKeyDown={(e) => {
                      const i = plan.indexOf(b)
                      const n = e.key === 'ArrowDown' ? Math.min(plan.length - 1, i + 1) : e.key === 'ArrowUp' ? Math.max(0, i - 1) : -1
                      if (n < 0) return
                      e.preventDefault()
                      setChosen(plan[n].idx)
                      ;(e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button.aan3-row')[n])?.focus()
                    }}>
                    <span className="aan3-what">{b.kind === 'empty' ? 'Leave the room empty' : b.prompt.replace(/^Next:\s*/, '').replace(/\.\s*Fan (on|off)\.$/i, '')}</span>
                    <span>{zoneName(b.zone, state.zones)}<small>fan {b.fan ? 'on' : 'off'}</small></span>
                    <span>{clock(b.seconds)}</span>
                    <span className="aan3-st">{st.text}</span>
                  </button>
                )
              })}
            </div>
            <Waiting>Done counts this recording only: the engine does not report which rows earlier days already recorded.</Waiting>
          </>
        )}
      </Step>

      <Step n={2} title="Record" state={recording ? (sig.arriving ? 'live' : 'fault') : 'waiting'} reason={recording ? sig.text : startReason ?? 'ready to start'} testId="aan3-step-record">
        {!recording ? (
          <>
            <p className="aan3-p">{row ? <>Start records the board and labels it <b>{zoneName(row.zone, state.zones)}</b> from the first second. {row.kind === 'empty' ? 'Leave the room after pressing Start and come back when the time is up.' : `Then: ${row.prompt.replace(/^Next:\s*/, '')}`}</> : 'Choose a row in step 1.'}</p>
            <p className="aan3-sig" data-arriving={sig.arriving ? 'true' : 'false'} role="status">{sig.text}</p>
            <div className="aan3-actions">
              <KeyBtn primary disabledReason={startReason} onClick={() => void start()} aria-label={row ? `Start recording: ${zoneName(row.zone, state.zones)}` : 'Start recording'}><span data-testid="aan3-start">Start</span></KeyBtn>
              {startReason && <span className="aan3-why">{startReason}.</span>}
            </div>
          </>
        ) : (
          <>
            <dl className="aan3-now" aria-live="polite">
              <div><dt>Elapsed</dt><dd data-testid="aan3-elapsed">{clock(elapsed)}{target != null ? ` of ${clock(target)}` : ''}</dd></div>
              <div><dt>Place</dt><dd>{open ? open.name : 'paused, not labelled'}</dd></div>
            </dl>
            <p className="aan3-p"><b>Now:</b> {doNow}</p>
            <p className="aan3-sig" data-arriving={sig.arriving ? 'true' : 'false'} role="status" data-testid="aan3-signal">{sig.text}</p>
            <p className="aan3-eyebrow">Moved? Tap where you are</p>
            <div className="js-tiles aan3-tiles">{places.map((z) => tile(z, false))}{transit.map((z) => tile(z, true))}</div>
            <div className="aan3-actions">
              <KeyBtn onClick={() => void run(() => tapMini(null))}>Pause</KeyBtn>
              <KeyBtn primary onClick={() => void stop()}>Stop and save</KeyBtn>
            </div>
          </>
        )}
      </Step>

      <Step n={3} title="Check what was kept" state={kept ? (kept.spans.length ? 'done' : 'waiting') : 'waiting'} reason={kept ? `${kept.spans.length} stretches kept` : 'after Stop'} testId="aan3-step-check">
        {!kept ? <p className="aan3-p">After Stop and save, each stretch the engine kept is listed here with its place and length, and any it dropped with the reason.</p> : (
          <ul className="aan3-list" aria-label="Stretches kept">
            {kept.spans.map((s, i) => <li key={`${s.zone}-${i}`}><span>{zoneName(s.zone, state.zones)}</span><span>{clock(s.t1 - s.t0)}</span><span className="aan3-ok">kept</span></li>)}
            {kept.dropped.map((s, i) => <li key={`d-${s.zone}-${i}`}><span>{zoneName(s.zone, state.zones)}</span><span>{clock(s.t1 - s.t0)}</span><span>dropped: {s.why}</span></li>)}
            {kept.spans.length + kept.dropped.length === 0 && <li><span>Nothing was labelled in this recording.</span></li>}
          </ul>
        )}
        <Waiting>Relabelling a saved stretch: the engine has no route for it yet. While recording, tap the right place instead.</Waiting>
      </Step>

      <Step n={4} title="What is kept" state={report?.seconds.length || sessions?.length ? 'live' : 'waiting'} reason="every labelled recording, from the server" testId="aan3-step-kept">
        {report && report.seconds.length > 0 ? (
          <ul className="aan3-list" aria-label="Seconds per place, every labelled recording">
            {report.seconds.map((s) => <li key={s.place}><span>{s.name}</span><span>{Math.round(s.have)} of {Math.round(s.need)} s</span><span>{s.missing > 0 ? `${Math.round(s.missing)} s short` : 'enough'}</span></li>)}
          </ul>
        ) : <p className="aan3-p">The engine has not reported seconds per place yet.</p>}
        {sessions && sessions.length > 0 && (
          <ul className="aan3-list" aria-label="Narration sessions">
            {sessions.map((s) => <li key={s.folder}><span>Phone narration {s.day}</span><span>{s.session}</span><span>{s.labelled ? 'labelled' : 'not labelled yet'}</span></li>)}
          </ul>
        )}
        <Waiting>The list of mini drill and drill recordings: the engine has no route that lists them, only the seconds above.</Waiting>
      </Step>
    </ol>
  )
}

/* ------------------------------------------------------------------ the phone's part */
const NARRATE_CMD = 'python -m aankhen narrate record'

export function TeachPhone({ toast, fixture, onSessions }: { toast?: Toast; fixture?: boolean; onSessions?: (s: NarrateSession[] | null) => void }) {
  const [phone, setPhone] = useState<PhoneView | null>(null)
  const [phoneErr, setPhoneErr] = useState<string | null>(null)
  const [code, setCode] = useState<PairCode | null>(null)
  useEffect(() => { if (!fixture) loadPhone().then(setPhone).catch((e: Error) => setPhoneErr(e.message || 'not answering')) }, [fixture])
  const paired = phone?.devices.length ?? 0
  const s1: StepState = phoneErr ? 'fault' : !phone ? 'waiting' : !phone.enabled || !phone.running ? 'waiting' : paired ? 'live' : 'waiting'
  const s1Reason = phoneErr ? `phone access did not answer: ${phoneErr}` : !phone ? 'reading phone access' : !phone.enabled ? 'phone access is off' : !phone.running ? 'phone access is not listening' : paired ? `${paired} phone${paired > 1 ? 's' : ''} paired` : 'no phone paired yet'
  const pair = async () => { try { setCode(await startPairing()) } catch (e) { toast?.((e as Error).message, 'fault') } }
  const copy = async () => { try { await navigator.clipboard.writeText(NARRATE_CMD); toast?.('Command copied', 'info') } catch { toast?.(`The browser did not allow copying. The command is: ${NARRATE_CMD}`, 'fault') } }
  const where = useMemo(() => phone?.open_at?.[0] ?? phone?.urls?.[0] ?? null, [phone])
  return (
    <ol className="aan3-steps" aria-label="The phone recording">
      <li className="aan3-intro"><p className="aan3-p">The phone recording is a longer, real-life drill: the laptop records the board, you walk your routine and say each place aloud into the phone's own voice recorder, and the words become labels. The laptop's chirps at the start and the end line the phone's clock up with the board's. The phone is not a sensor here: the board is.</p></li>
      <Step n={1} title="Pair the phone" state={s1} reason={s1Reason} testId="aan3-phone-pair">
        {phone && phone.enabled && phone.running ? (
          <>
            <p className="aan3-p">{paired ? `${paired} phone${paired > 1 ? 's are' : ' is'} paired.` : 'No phone is paired yet.'}{where ? ' The phone page opens at the address the pairing code gives.' : ''}</p>
            {code ? (
              <div className="aan3-pair">
                <img src={svgSrc(code.qr_svg)} alt={`Pairing code ${code.code} as a QR code`} width={132} height={132} />
                <p className="aan3-p">Scan it with the phone, or open {code.url} and type <b>{code.code}</b>. It lasts {Math.round(code.expires_in / 60)} minutes.</p>
                <KeyBtn onClick={() => { void cancelPairing().catch(() => undefined); setCode(null) }}>Cancel the code</KeyBtn>
              </div>
            ) : <div className="aan3-actions"><KeyBtn onClick={() => void pair()}>{paired ? 'Pair another phone' : 'Show a pairing code'}</KeyBtn></div>}
          </>
        ) : <p className="aan3-p">{fixture ? 'A specimen reads no phone access.' : phone ? 'Phone access is off: switch it on where phone access is set up (the phone page), then come back.' : phoneErr ? 'Phone access did not answer.' : 'Reading phone access...'}</p>}
      </Step>
      <Step n={2} title="What the phone shows" state="waiting" reason="the phone page has no Teach screen">
        <p className="aan3-p">Today the phone page shows the room's switches, Aankhen's reading and the talk. It has no Teach screen, so it cannot start, tap or stop a recording.</p>
        <Waiting>A Teach screen on the phone page: the engine has no phone route for it yet.</Waiting>
      </Step>
      <Step n={3} title="Start the recording" state="waiting" reason="started from the laptop's command line" testId="aan3-phone-start">
        <p className="aan3-p">The narration recording starts on the laptop, from a terminal: it records the board and plays the start chirp. Start the phone's voice recorder first, so it hears the chirp.</p>
        <div className="aan3-cmd"><code>{NARRATE_CMD}</code><KeyBtn onClick={() => void copy()} aria-label="Copy the narration command">Copy</KeyBtn></div>
        <Waiting>A Start key here: the engine has no app route that starts a narration session.</Waiting>
      </Step>
      <Step n={4} title="Walk and say where you are" state="waiting" reason="you, not the app">
        <p className="aan3-p">Live normally and say each place as you reach it ("desk", "bed", "door", "leaving the room"). Each word holds until the next one; "pause" leaves time unlabelled.</p>
        <Waiting>Tapping places on the phone while walking: the mini drill's taps are a laptop route only.</Waiting>
      </Step>
      <Step n={5} title="Stop" state="waiting" reason="stopped in the same terminal">
        <p className="aan3-p">Stop the command in its terminal (Ctrl+C): it plays the end chirp. Then stop the phone's voice recorder and copy its file to the laptop.</p>
      </Step>
      <Step n={6} title="Label it" state="live" reason="the narration labelling route" testId="aan3-phone-label">
        <PhoneRecording toast={toast} onSessions={onSessions} primary={false} />
      </Step>
      <li className="aan3-intro"><Waiting>The phone as a second radio transmitter (a second link): no route lets the phone take part as one.</Waiting></li>
    </ol>
  )
}
