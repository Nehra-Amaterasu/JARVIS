// Core, the Talk view of shell v2 (spec 20.9.1, 20.9.7, A.J01). One canvas, no document scroll at 1366 x 768: the
// JARVIS content box J is 1286 x 652 and every part below has a fixed share of it (core.css names the numbers).
//
//   left 720                                         right 550
//   controls 56   Wake (the one accent key), mode    header 44   [JRV] conversation, turns, Earlier
//   stage 360     VoiceHill + SigilRing + the art    strata      the last four turns as terminal rows
//   strip 64      voice state, level, Pause          composer 56 you> ... Send
//   ribbon 44     HEAR WRITE THINK SAY
//   organs 44     BRAIN VOICE ROOM SENSE MEM
//
// Tab order follows the spec: Wake, mode, Anatomy, Pause, ribbon, organs, turns, composer. Keys: Ctrl+Shift+Space
// wakes or puts to sleep from anywhere in the view; I (focus in the view, not in a field) or Alt+I opens Anatomy;
// J, K and F work inside the transcript. Below 900 px the view is the phone Talk tab: one column that scrolls inside
// itself, the ribbon as four rows, the organs as five lamps, the last three turns.
//
// Honesty: every number on this view is drawn only for LIVE or SIMULATED (shared/lamp showsNumber); the centrepiece art
// is aria-hidden, fills only the empty stage and steps aside the moment a real frame arrives (core.css, :has()).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { CoreInfo, Turn } from '../../lib/api'
import { ArtSlot } from '../../art/ArtSlot'
import { Lamp, showsNumber, type LampReading, type LampState } from '../../shared/lamp'
import { Chip } from '../../shared/kit/v3'
import { getPort, subscribePorts } from '../../shell/ports'
import { useShell } from '../../shell/store'
import { Zones, lookV3Enabled, useViewChrome, type ViewChromeSpec } from '../../shell/v3'
import { VoiceHill, type CoreView, type VoiceSignal } from '../voice'
import { Anatomy } from './Anatomy'
import { CoreDrawer } from './CoreDrawer'
import { LiveSigil } from './LiveSigil'
import { OrganStrip } from './OrganStrip'
import { PipelineRibbon } from './PipelineRibbon'
import { AsciiRuler, Eye, RestHill } from './StageRest'
import { ReviewStatus, ShareReviewKey, LIVE_REVIEW, useShareReview, type ReviewApi } from './ShareReview'
import { SpeechPanel, VoiceKey } from './SpeechPanel'
import { LIVE_SPEECH, type SpeechPort } from './speech'
import { useLastRecorded } from './lastRecorded'
import { TalkLog, Transcript, TurnRow } from './Transcript'
import { CoreOrb } from './CoreOrb'
import { PathLamps } from './PathLamps'
import { orbLine, orbModeOf } from './orb'
import { FIT_TURNS, FIT_TURNS_PHONE, fitTurns, type Organ, type OrganId, type RibbonStage, type StageId, type StageMedian } from './model'
import { useCoreLive, type CoreActions } from './useCoreLive'
import './core.css'
import './core-v3.css'

/** The phone layout begins below this width (the shell's own one-column break, D6). */
export const PHONE_MAX = 899
/** The most turns the desktop well tries to fit: it starts at FIT_TURNS and grows one turn at a time while the oldest
 *  row still clears the well's top edge, so the well fills with whole turns and never shows a cut one (the wave 6
 *  jury saw the upper half of the console empty with four short turns). */
const FIT_TURNS_MAX = 8
export const CORE_ART_ID = 'art.core.hill-ring'

export interface CoreTalkViewProps {
  core: CoreInfo | null
  coreView: CoreView
  turns: Turn[]
  organs: Organ[]
  stages: RibbonStage[]
  last: Record<StageId, number | null>
  medians: Record<StageId, StageMedian>
  signal: VoiceSignal
  now: number
  actions: CoreActions
  /** A fixture (gallery, jury bench): every LIVE is drawn SIMULATED and the stage is stamped. */
  simulated?: boolean
  /** The `notify` port: Well Wisher is in this build, so a hand-off chip may link. */
  notifyPresent?: boolean
  onHandoff?: (place: { product: 'ww'; section: string; view: string }) => void
  /** `none` forces the static voice picture (the gallery); default `auto`. */
  motion?: 'auto' | 'none'
  /** "Share a review" (parity O1): the key in the conversation header and the status line under the rows. Absent: no key. */
  review?: ReviewApi
  /** The last real exchange from an earlier run, drawn only while this run has no turns. */
  recorded?: Turn[]
  /** The voice and spoken-words Trim (parity O4b, O4d) and the port it talks to. Absent: no key. */
  speech?: SpeechPort
  /** The mic's gate threshold the core last sent with a `level` frame; null or absent until one arrives. */
  micThreshold?: number | null
}

/** LIVE becomes SIMULATED for a fixture; nothing else changes. */
const simState = (s: LampState, sim: boolean): LampState => (sim && s === 'live' ? 'simulated' : s)

/** The v3 shell's own phone break (shell-v3.css: 700 px); the current look keeps PHONE_MAX. */
const PHONE_MAX_V3 = 700

function useNarrow(max: number = PHONE_MAX): boolean {
  const q = `(max-width: ${max}px)`
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q)?.matches)
  useEffect(() => {
    const mq = window.matchMedia?.(q)
    if (!mq) return
    const on = () => setNarrow(mq.matches)
    on()
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [q])
  return narrow
}

/** The notify port's presence, re-read when the composition root installs a port. */
function useNotifyPresent(): boolean {
  const [present, setPresent] = useState(() => getPort('notify').present)
  useEffect(() => subscribePorts(() => setPresent(getPort('notify').present)), [])
  return present
}

const uptimeText = (s: number | null | undefined): string | null => {
  if (typeof s !== 'number' || !Number.isFinite(s) || s < 0) return null
  if (s < 90) return `${Math.round(s)} s`
  const m = Math.round(s / 60)
  return m < 90 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

/* ------------------------------------------------------------------ controls */
function Controls({ core, busy, onWake, onSleep, mode, setMode, onAnatomy, simulated, v3 = false }: {
  core: CoreInfo | null
  busy: boolean
  onWake: () => void
  onSleep: () => void
  mode: 'voice' | 'text'
  setMode: (m: 'voice' | 'text') => void
  onAnatomy: () => void
  simulated: boolean
  /** v3: Anatomy is a rare action and lives under More; the organ chips in the third tray also open it. */
  v3?: boolean
}) {
  const running = !!core?.running
  const booting = core?.state === 'booting'
  const reading: LampReading = core?.last_error && !running
    ? { state: 'fault', since: null, reason: core.last_error }
    : running
      ? { state: simState(booting ? 'waiting' : 'live', simulated), since: core?.started_at ? core.started_at * 1000 : null, reason: booting ? `waking: ${core?.boot_step ?? 'starting'}` : `${core?.mode ?? 'voice'} mode` }
      : { state: 'waiting', since: null, reason: 'asleep' }
  const up = running && !booting && showsNumber(reading.state) ? uptimeText(core?.uptime_s) : null
  const hint = running
    ? core?.status_line || (core?.mode === 'voice' ? 'Say "Hey Jarvis", or type.' : 'Text only: no microphone, no speech.')
    : mode === 'voice' ? 'Voice opens the mic.' : 'Text only: no mic.'
  const onRadioKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const next = mode === 'voice' ? 'text' : 'voice'
    setMode(next)
    const group = e.currentTarget // React clears currentTarget once the handler returns: the frame callback would read null
    requestAnimationFrame(() => group.querySelector<HTMLElement>(`[data-mode='${next}']`)?.focus())
  }
  return (
    <div className="jc-controls">
      {running ? (
        <button type="button" className="jc-key jc-sleep" onClick={onSleep} aria-disabled={busy || undefined} aria-keyshortcuts="Control+Shift+Space">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2v6M4.6 4.2a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          {booting ? 'Waking' : 'Put to sleep'}
        </button>
      ) : (
        <button type="button" className="jc-wake" onClick={onWake} aria-disabled={busy || undefined} aria-keyshortcuts="Control+Shift+Space">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2v6M4.6 4.2a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          <span>Wake JARVIS</span>
          <kbd aria-hidden="true">Ctrl Shift Space</kbd>
        </button>
      )}
      {!running && (
        <div className="jc-mode" role="radiogroup" aria-label="How to wake him" onKeyDown={onRadioKey}>
          {(['voice', 'text'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1} data-mode={m} onClick={() => setMode(m)}>
              {m === 'voice' ? 'Voice' : 'Text only'}
            </button>
          ))}
        </div>
      )}
      <div className="jc-status">
        <Lamp reading={reading} subject="JARVIS" />
        <span className="jc-status-line">
          {up && <span className="jc-up">up {up} · </span>}
          {hint}
        </span>
      </div>
      {!v3 && <button type="button" className="jc-key jc-anat-key" onClick={onAnatomy} aria-keyshortcuts="Alt+I">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="2" fill="currentColor" /><path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.4 3.4l2.1 2.1M10.5 10.5l2.1 2.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
        Anatomy
      </button>}
    </div>
  )
}

/** v3: Voice or Text only, beside the Wake key (the same radiogroup and arrow keys as the classic controls). */
function ModeSwitch({ mode, setMode }: { mode: 'voice' | 'text'; setMode: (m: 'voice' | 'text') => void }) {
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    const next = mode === 'voice' ? 'text' : 'voice'
    setMode(next)
    const group = e.currentTarget
    requestAnimationFrame(() => group.querySelector<HTMLElement>(`[data-mode='${next}']`)?.focus())
  }
  return (
    <div className="jc-mode jc3-mode" role="radiogroup" aria-label="How to wake him" onKeyDown={onKey}>
      {(['voice', 'text'] as const).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} tabIndex={mode === m ? 0 : -1} data-mode={m} onClick={() => setMode(m)}>
          {m === 'voice' ? 'Voice' : 'Text only'}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ the stage */
/** The pose of an empty stage: asleep (the core is off) or thinking (the core says so); null when the picture may draw. */
function restPose(running: boolean, coreView: CoreView): 'asleep' | 'thinking' | null {
  if (!running) return 'asleep'
  if (coreView.state === 'thinking' && !coreView.lastError) return 'thinking'
  return null
}

function Stage({ signal, coreView, running, simulated, motion, onVoice }: { signal: VoiceSignal; coreView: CoreView; running: boolean; simulated: boolean; motion: 'auto' | 'none'; onVoice?: () => void }) {
  const pose = restPose(running, coreView)
  return (
    <div className="jc-stage" data-running={running ? 'true' : 'false'} data-pose={pose ?? undefined}>
      {/* the Voice key hangs at the end of the strip, beside the picture of the voice it tunes (the controls row has no room) */}
      <VoiceHill
        signal={signal} core={coreView} motion={motion} className="jc-vh" strip="core" simulated={simulated}
        aside={onVoice ? <VoiceKey onOpen={onVoice} /> : undefined}
      />
      {/* over the stage only (the top 720 x 360 of the hill): the art, the rest form, the sigil ring, the HUD and the pose
          words. The plane is the canvas's own 720 x 360 box (the whole stage on the desktop, the upper 70 percent of the
          square phone stage), so every layer in it lands on the canvas's geometry at both sizes. */}
      <div className="jc-over" data-scene="immersive">
        <div className="jc-art" aria-hidden="true"><ArtSlot id={CORE_ART_ID} fit="cover" ratio={2} /></div>
        <div className="jc-plane">
          <RestHill />
          <AsciiRuler />
          <div className="jc-sigil-at"><LiveSigil signal={signal} core={coreView} simulated={simulated} /></div>
          {pose && <Eye pose={pose} />}
        </div>
        <span className="jc-hud" data-c="tl" aria-hidden="true">VOICE STAGE</span>
        <span className="jc-hud" data-c="tr">{simulated ? 'FIXTURE · SIMULATED' : <span aria-hidden="true">MIC · SPEAKER</span>}</span>
        {pose === 'asleep' && (
          <div className="jc-pose jc-asleep">
            <span className="jc-asleep-word">ASLEEP</span>
            <span className="jc-asleep-line">Wake JARVIS, or type</span>
          </div>
        )}
        {pose === 'thinking' && (
          <div className="jc-pose jc-thinking">
            <span className="jc-asleep-word">THINKING</span>
            <span className="jc-asleep-line">no level while thinking</span>
          </div>
        )}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ the composer */
function Composer({ running, onSay }: { running: boolean; onSay: (t: string) => Promise<void> }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t || !running || sending) return
    setSending(true)
    try {
      await onSay(t)
      setText('')
    } catch {
      /* the toast says why; the text stays so nothing typed is lost */
    } finally {
      setSending(false)
    }
  }
  return (
    <form className="jc-composer" onSubmit={submit} aria-label="Type to JARVIS">
      <label className="jc-composer-ps" htmlFor="jc-say">you&gt;</label>
      <input
        id="jc-say" className="jc-composer-field" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off"
        placeholder={running ? 'Type to JARVIS' : 'Wake JARVIS, then type'} aria-disabled={!running || undefined} readOnly={!running}
      />
      <button type="submit" className="jc-key jc-send" aria-disabled={!running || sending || !text.trim() || undefined}>Send</button>
    </form>
  )
}

/* ------------------------------------------------------------------ the view */
export function CoreTalkView(p: CoreTalkViewProps) {
  const { core, coreView, turns, organs, stages, last, medians, signal, now, actions, simulated = false, notifyPresent = true, onHandoff, motion = 'auto', review, recorded, speech, micThreshold = null } = p
  const running = !!core?.running
  const v3 = lookV3Enabled()
  const narrow = useNarrow(v3 ? PHONE_MAX_V3 : PHONE_MAX)
  const [mode, setMode] = useState<'voice' | 'text'>('voice')
  const [busy, setBusy] = useState(false)
  const [anat, setAnat] = useState<{ open: boolean; focus: OrganId | null }>({ open: false, focus: null })
  const [earlier, setEarlier] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  // v3: the orb's Pause key, and the sentence the last Wake or Sleep press got back (shown under the orb, not only in a toast)
  const [paused, setPaused] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)

  const run = useCallback(async (fn: () => Promise<void>, label: string) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
      setActionError(null)
    } catch (e) {
      // the action toasts too; the toast goes in 4 s, this line stays until the next press or the core wakes
      setActionError(`${label}: ${(e as Error)?.message || 'the engine did not answer'}`)
    } finally {
      setBusy(false)
    }
  }, [busy])
  useEffect(() => { if (running) setActionError(null) }, [running])
  const wake = useCallback(() => void run(() => actions.wake(mode), 'Could not wake'), [run, actions, mode])
  const sleep = useCallback(() => void run(() => actions.sleep(), 'Could not put him to sleep'), [run, actions])
  const openAnat = useCallback((focus: OrganId | null = null) => setAnat({ open: true, focus }), [])

  // Ctrl+Shift+Space anywhere while the view is mounted; Alt+I anywhere; I only with focus inside the view
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.code === 'Space' || e.key === ' ')) {
        e.preventDefault()
        if (running) sleep()
        else wake()
        return
      }
      if (e.altKey && !e.ctrlKey && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault()
        openAnat()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [running, sleep, wake, openAnat])
  const onRootKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
    const t = e.target as HTMLElement
    // a Trim popover is portalled to <body> but its key presses still bubble here through React: they are not the view's
    if (!root.current?.contains(t)) return
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return
    if (e.key === 'i' || e.key === 'I') {
      e.preventDefault()
      openAnat()
    }
  }

  const ribbon = useMemo(() => stages.map((s) => ({ ...s, state: simState(s.state, simulated) })), [stages, simulated])
  const organsShown = useMemo(() => organs.map((o) => ({ ...o, reading: { ...o.reading, state: simState(o.reading.state, simulated) } })), [organs, simulated])
  // the desktop well fills itself with whole turns: start at FIT_TURNS, add one while the oldest row clears the well's
  // top, take one back when it does not, and settle for that well height and turn count (no loop: each key settles once)
  const [cap, setCap] = useState(FIT_TURNS)
  const [wellH, setWellH] = useState(0)
  const settled = useRef('')
  const fit = fitTurns(turns, narrow ? FIT_TURNS_PHONE : Math.min(cap, FIT_TURNS_MAX))
  useEffect(() => {
    const well = root.current?.querySelector<HTMLElement>('.jc-strata')
    if (!well || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setWellH(Math.round(well.clientHeight)))
    ro.observe(well)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (narrow) return
    const ol = root.current?.querySelector<HTMLElement>('.jc-strata .jc-turns')
    const first = ol?.querySelector<HTMLElement>('.jc-turn')
    if (!ol || !first || !ol.clientHeight) return
    const key = `${ol.clientHeight}:${turns.length}`
    if (first.getBoundingClientRect().top < ol.getBoundingClientRect().top - 0.5) {
      if (cap > 1) setCap((c) => c - 1)
      settled.current = key
      return
    }
    if (settled.current === key) return
    if (cap < Math.min(turns.length, FIT_TURNS_MAX)) setCap((c) => c + 1)
    else settled.current = key
  }, [cap, turns.length, wellH, narrow])
  const count: LampReading = turns.length
    ? { state: simState('live', simulated), since: null, reason: 'turns of this run, from the core' }
    : { state: 'waiting', since: null, reason: running ? 'no turn yet' : 'asleep' }

  // v3: the capture line goes to the dock (mode Type) and the rare keys to More. The spec is rebuilt only when what More
  // lists changes; the handlers read the latest props through a ref, so a new `actions` object never re-registers the dock.
  const live = useRef({ running, say: actions.say, openAnat })
  live.current = { running, say: actions.say, openAnat }
  const hasEarlier = fit.earlier.length > 0
  const chrome = useMemo<ViewChromeSpec>(() => ({
    dock: {
      modes: [{ id: 'type', label: 'Type', prefix: 'you>', example: 'Wake JARVIS, then type', action: 'Send' }],
      onSubmit: async (_mode, text) => {
        const t = text.trim()
        if (!t || !live.current.running) return false
        await live.current.say(t) // a failure throws: the dock keeps the text
      },
    },
    more: [
      { id: 'anatomy', label: 'Anatomy', onSelect: () => live.current.openAnat() },
      ...(speech ? [{ id: 'voice', label: 'Voice and spoken words', onSelect: () => setVoiceOpen(true) }] : []),
      ...(hasEarlier ? [{ id: 'earlier', label: 'Earlier turns', onSelect: () => setEarlier(true) }] : []),
    ],
  }), [speech, hasEarlier])
  useViewChrome(v3 ? chrome : null)

  if (v3) {
    const wakeState: LampState = core?.last_error && !running ? 'fault' : running ? simState(core?.state === 'booting' ? 'waiting' : 'live', simulated) : 'waiting'
    const pathState: LampState = ribbon.some((r) => r.state === 'fault') ? 'fault' : ribbon.some((r) => r.state === 'live' || r.state === 'simulated') ? simState('live', simulated) : 'waiting'
    const healthState: LampState = organsShown.some((o) => o.reading.state === 'fault') ? 'fault' : organsShown.some((o) => o.reading.state === 'live' || o.reading.state === 'simulated') ? simState('live', simulated) : 'waiting'
    const orbMode = orbModeOf(core)
    const asleep = !running
    const up = running && core?.state !== 'booting' && showsNumber(wakeState) ? uptimeText(core?.uptime_s) : null
    const statusReading: LampReading = { state: wakeState, since: null, reason: core?.status_line || (running ? `${core?.mode ?? 'voice'} mode` : 'asleep') }
    return (
      <div className="jc jc3" ref={root} data-core={running ? 'awake' : 'asleep'} data-narrow={narrow ? 'true' : undefined} data-simulated={simulated ? 'true' : undefined} onKeyDown={onRootKey}>
        <Zones
          ratio={[2.7, 1, 0.9]}
          first={{
            job: 'CONVERSATION', chip: <Chip state={wakeState} reason={statusReading.reason} />, flare: running ? 1 : 0,
            children: (
              <div className="jc3-talk">
                <CoreOrb
                  mode={orbMode} signal={signal} coreView={coreView} line={orbLine(orbMode, core, actionError)} simulated={simulated} motion={motion}
                  paused={paused} onTogglePause={() => setPaused((x) => !x)} onWake={asleep ? wake : undefined} busy={busy} threshold={micThreshold}
                  corners={{
                    left: (
                      <>
                        <span className="jc3-status">
                          <Lamp reading={statusReading} subject="JARVIS" />
                          <span className="jc3-status-word">{running ? (core?.mode === 'text' ? 'Text only' : 'Voice') : 'Off'}</span>
                          {up && <span className="jc3-mono">up {up}</span>}
                        </span>
                        <button type="button" className="jc-key jc-key-sm" aria-pressed={paused} onClick={() => setPaused((x) => !x)} aria-label={paused ? 'Resume voice picture' : 'Pause voice picture'} title="P with focus in the stage">
                          {paused ? 'Resume' : 'Pause'}
                        </button>
                      </>
                    ),
                    right: (
                      <>
                        {speech && <VoiceKey onOpen={() => setVoiceOpen(true)} />}
                        <button type="button" className="jc-key jc-key-sm" onClick={() => { if (fit.earlier.length) setEarlier(true) }} aria-disabled={!fit.earlier.length || undefined}
                          aria-label={fit.earlier.length ? `Earlier turns, ${fit.earlier.length}` : 'Earlier turns: none yet'}>
                          Earlier{fit.earlier.length > 0 && showsNumber(count.state) ? ` ${fit.earlier.length}` : ''}
                        </button>
                        {review && <ShareReviewKey review={review} short />}
                      </>
                    ),
                  }}
                >
                  {asleep ? (
                    <div className="jc3-act">
                      <ModeSwitch mode={mode} setMode={setMode} />
                      <button type="button" className="jc-wake jc3-wake" onClick={wake} aria-disabled={busy || undefined} aria-keyshortcuts="Control+Shift+Space">
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2v6M4.6 4.2a5 5 0 1 0 6.8 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                        <span>{busy ? 'Waking' : 'Wake JARVIS'}</span>
                        <kbd aria-hidden="true">Ctrl Shift Space</kbd>
                      </button>
                    </div>
                  ) : (
                    <div className="jc3-act">
                      <PathLamps stages={ribbon} />
                      <button type="button" className="jc-key jc-key-sm jc-sleep" onClick={sleep} aria-disabled={busy || undefined} aria-keyshortcuts="Control+Shift+Space">Put to sleep</button>
                    </div>
                  )}
                </CoreOrb>
                <TalkLog
                  turns={turns} all={turns} running={running} simulated={simulated} notifyPresent={notifyPresent} onFlag={actions.flag} onHandoff={onHandoff}
                  recorded={recorded} footer={review ? <ReviewStatus review={review} /> : undefined}
                />
              </div>
            ),
          }}
          second={{
            job: 'VOICE PATH', chip: <Chip state={pathState} />,
            peek: { name: 'Voice path', lamp: pathState, note: pathState === 'waiting' ? (running ? 'nothing timed yet' : 'core off') : undefined },
            children: <PipelineRibbon stages={ribbon} orientation="column" />,
          }}
          third={{
            job: 'HEALTH', chip: <Chip state={healthState} />,
            peek: { name: 'Health', lamp: healthState, note: healthState === 'waiting' ? (running ? 'no fresh report' : 'core off') : undefined },
            children: <OrganStrip organs={organsShown} onOpen={(id) => openAnat(id)} />,
          }}
        />
        <CoreDrawer open={anat.open} onClose={() => setAnat({ open: false, focus: null })} title="Anatomy" tag="SYS">
          <Anatomy organs={organsShown} last={last} medians={medians} focus={anat.focus} now={now} simulated={simulated} />
          <p className="jc-anat-note"><span className="jc-tag">[SYS]</span> Stage art <code>{CORE_ART_ID}</code>: drawn only on the private art track and only on an empty stage; it steps aside for a measured frame.</p>
        </CoreDrawer>
        {speech && (
          <CoreDrawer open={voiceOpen} onClose={() => setVoiceOpen(false)} title="Voice" tag="JRV">
            <SpeechPanel port={speech} simulated={simulated} />
          </CoreDrawer>
        )}
        <CoreDrawer open={earlier} onClose={() => setEarlier(false)} title="Earlier turns" tag="JRV">
          <ol className="jc-turns jc-earlier">
            {fit.earlier.map((t) => <TurnRow key={t.id} turn={t} simulated={simulated} notifyPresent={notifyPresent} onHandoff={onHandoff} />)}
          </ol>
        </CoreDrawer>
      </div>
    )
  }

  return (
    <div className="jc" ref={root} data-core={running ? 'awake' : 'asleep'} data-narrow={narrow ? 'true' : undefined} data-simulated={simulated ? 'true' : undefined} onKeyDown={onRootKey}>
      <section className="jc-left" aria-label="Voice">
        <Controls core={core} busy={busy} onWake={wake} onSleep={sleep} mode={mode} setMode={setMode} onAnatomy={() => openAnat()} simulated={simulated} />
        <Stage signal={signal} coreView={coreView} running={running} simulated={simulated} motion={motion} onVoice={speech ? () => setVoiceOpen(true) : undefined} />
        {/* the phone puts the input right under the stage, above the pipeline: the thumb reaches it first (jury, 14 Nov) */}
        {narrow && <Composer running={running} onSay={actions.say} />}
        <PipelineRibbon stages={ribbon} />
        <OrganStrip organs={organsShown} onOpen={(id) => openAnat(id)} compact={narrow} />
      </section>

      <section className="jc-right" aria-label="Conversation">
        <header className="jc-convo-head">
          <h2><span className="jc-tag">[JRV]</span> Conversation</h2>
          <span className="jc-count">
            <Lamp reading={count} showLabel={false} subject="Turns" />
            {showsNumber(count.state) ? <span>{fit.shown.length} of {turns.length} turns</span> : <span className="jc-dim">{count.reason}</span>}
          </span>
          {review && <ShareReviewKey review={review} />}
          <button type="button" className="jc-key jc-key-sm" onClick={() => { if (fit.earlier.length) setEarlier(true) }} aria-disabled={!fit.earlier.length || undefined}>
            Earlier{fit.earlier.length > 0 && showsNumber(count.state) ? ` ${fit.earlier.length}` : ''}
          </button>
        </header>
        <Transcript
          turns={fit.shown} all={turns} running={running} simulated={simulated} notifyPresent={notifyPresent} onFlag={actions.flag} onHandoff={onHandoff}
          recorded={recorded} footer={review ? <ReviewStatus review={review} /> : undefined}
          header={fit.earlier.length > 0 ? <div className="g-line jc-earlier-rule" aria-hidden="true">── earlier turns are under Earlier ──</div> : undefined}
        />
        {!narrow && <Composer running={running} onSay={actions.say} />}
      </section>

      <CoreDrawer open={anat.open} onClose={() => setAnat({ open: false, focus: null })} title="Anatomy" tag="SYS">
        <Anatomy organs={organsShown} last={last} medians={medians} focus={anat.focus} now={now} simulated={simulated} />
        {/* internal ids live here, not on the stage (jury, 14 Nov: "art.core.hill-ring" read as a developer string) */}
        <p className="jc-anat-note"><span className="jc-tag">[SYS]</span> Stage art <code>{CORE_ART_ID}</code>: drawn only on the private art track and only on an empty stage; it steps aside for a measured frame.</p>
      </CoreDrawer>
      {speech && (
        <CoreDrawer open={voiceOpen} onClose={() => setVoiceOpen(false)} title="Voice" tag="JRV">
          <SpeechPanel port={speech} simulated={simulated} />
        </CoreDrawer>
      )}
      <CoreDrawer open={earlier} onClose={() => setEarlier(false)} title="Earlier turns" tag="JRV">
        <ol className="jc-turns jc-earlier">
          {fit.earlier.map((t) => <TurnRow key={t.id} turn={t} simulated={simulated} notifyPresent={notifyPresent} onHandoff={onHandoff} />)}
        </ol>
      </CoreDrawer>
    </div>
  )
}

/** The registered view (shell/views/core.view.ts): the live data, the ports and the shell's navigation. */
export default function CoreTalk() {
  const live = useCoreLive()
  const review = useShareReview(LIVE_REVIEW)
  const recorded = useLastRecorded(live.turns.length === 0)
  const notifyPresent = useNotifyPresent()
  const onHandoff = useCallback((place: { product: 'ww'; section: string; view: string }) => useShell.getState().go(place), [])
  return <CoreTalkView {...live} notifyPresent={notifyPresent} onHandoff={onHandoff} review={review} recorded={recorded} speech={LIVE_SPEECH} />
}
