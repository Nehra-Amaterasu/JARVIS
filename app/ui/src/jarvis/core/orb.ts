// The orb (JARVIS's face) of Core Talk under the v3 look: its mode, its words and its level. Pure functions only, so the
// honesty rules are unit-tested in one place (the formations themselves are face.ts):
//   - the face's mode is read from the core's OWN state word, never guessed from sound;
//   - a level is `measured` only from a real frame younger than 400 ms on the channel the mode reads (voiceState); with none
//     the face runs its neutral motion and the words say "no level";
//   - the words under the face are the engine's own sentence when the engine gave one (last_error, status_line).
import type { CoreInfo } from '../../lib/api'
import { T0_FULL_SCALE, voiceState, type CoreView, type VoiceSignal } from '../voice'

export type OrbMode = 'asleep' | 'waking' | 'ready' | 'listening' | 'writing' | 'thinking' | 'speaking' | 'fault'
export const ORB_MODES: readonly OrbMode[] = ['asleep', 'waking', 'ready', 'listening', 'writing', 'thinking', 'speaking', 'fault']

/** The one word under the face, in the reading face. */
export const ORB_WORD: Record<OrbMode, string> = {
  asleep: 'Asleep', waking: 'Waking', ready: 'Ready', listening: 'Listening', writing: 'Writing', thinking: 'Thinking', speaking: 'Speaking', fault: 'Stopped',
}

/** The core's state words (core/jarvis.py appio.emit("state", ...) and app/jarvis_app/core.py "booting"). */
const STATE_MODE: Record<string, OrbMode> = {
  booting: 'waking', listening: 'listening', followup: 'listening', transcribing: 'writing', thinking: 'thinking', replying: 'thinking', speaking: 'speaking',
}

/** The face's mode from what the core reported. A core that stopped with an error is `fault`; an unknown awake word is `ready`. */
export function orbModeOf(core: CoreInfo | null): OrbMode {
  if (!core) return 'asleep'
  if (!core.running) return core.last_error ? 'fault' : 'asleep'
  return STATE_MODE[core.state] ?? 'ready'
}

/** The plain line under the word. The engine's own sentence wins over ours (the jury of 25 Nov: "it does not work" was a
 *  screen that hid the reason the core gave); `actionError` is what the last Wake or Sleep press got back. */
export function orbLine(mode: OrbMode, core: CoreInfo | null, actionError: string | null = null): { text: string; fault: boolean } {
  if (actionError) return { text: actionError, fault: true }
  const status = core?.status_line?.trim() ?? ''
  switch (mode) {
    case 'fault': return { text: core?.last_error?.trim() || status || 'The voice process stopped.', fault: true }
    case 'asleep': return { text: status && status !== 'Offline' ? status : 'Wake JARVIS to talk or type', fault: false }
    case 'waking': return { text: core?.boot_step ? `Starting: ${core.boot_step}` : 'Starting the voice process', fault: false }
    case 'listening': return { text: core?.mode === 'text' ? 'Text only: type below' : 'Say "Hey Jarvis", or type below', fault: false }
    case 'writing': return { text: 'Turning what you said into text', fault: false }
    case 'thinking': return { text: 'Working on the reply', fault: false }
    case 'speaking': return { text: 'Speaking the reply', fault: false }
    case 'ready': return { text: status || (core?.mode === 'text' ? 'Text only: type below' : 'Say "Hey Jarvis", or type below'), fault: false }
  }
}

/* ------------------------------------------------------------------ the level */
export interface OrbLevel {
  /** True only while a frame younger than the stale limit exists for the channel the mode reads (voiceState `measured`). */
  measured: boolean
  channel: 'in' | 'out' | null
  /** 0..1, a display transform of the real frame; 0 when not measured. */
  value: number
  /** The frame's own dB, when the source sent one. */
  db: number | null
  /** The short machine text beside the word: "SPEAKER -21 dB", "MIC relative", "MIC no level yet". */
  text: string
}

/** dB to 0..1 over the meter's -60..0 range (the voice strip's own scale, jarvis/voice METER_MIN_DB). */
const dbUnit = (db: number): number => Math.max(0, Math.min(1, (db + 60) / 60))

/**
 * The mic's legacy scalar (`level` = norm(block) x 10, unbounded, uncalibrated; core/jarvis.py) to 0..1 on a log scale whose
 * floor is 50 dB under the voice module's full scale (T0_FULL_SCALE, 10). Linear (it was level x 4) saturated at 0.25, which a
 * normal voice passes many times over (about 1 to 10), so every syllable drew as full scale. Here the core's own silence
 * threshold (0.04) sits at 0.04, a quiet word (0.5) at 0.48, a loud one (5) at 0.88. A display transform of the real value;
 * the words beside it say "relative", never dB.
 */
export const scalarUnit = (level: number): number => (level > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(level / T0_FULL_SCALE) + 50) / 50)) : 0)

/**
 * What the face may show now. Bands (24 smoothed values, 0..255) give the liveliest real value: their mean over 160, the
 * level a normal voice reaches in the fixture and in the recordings of 12 Nov (mean band 120 to 170 while speaking). A dB frame
 * maps -60..0 dB; the mic's scalar goes through scalarUnit.
 */
export function orbLevel(signal: VoiceSignal, core: CoreView, now: number, mode: OrbMode): OrbLevel {
  const vs = voiceState(core, { input: signal.view('in', now), output: signal.view('out', now) }, now, 1)
  const reads = mode === 'listening' || mode === 'speaking'
  if (!reads || !vs.measured || !vs.channel) {
    return { measured: false, channel: null, value: 0, db: null, text: noLevelText(mode, core, vs.label) }
  }
  const ch = vs.channel
  const f = signal.latest(ch)
  const bands = signal.sampleBands(ch, now) ?? f?.smooth ?? null
  let value = 0
  if (bands && bands.length) {
    let s = 0
    for (let i = 0; i < bands.length; i++) s += bands[i]
    value = Math.min(1, s / bands.length / 160)
  } else if (f?.rmsDb != null) value = dbUnit(f.rmsDb)
  else if (f?.level != null) value = scalarUnit(f.level)
  const db = f?.rmsDb ?? null
  const src = ch === 'out' ? 'SPEAKER' : 'MIC'
  return { measured: true, channel: ch, value, db, text: db !== null ? `${src} ${Math.round(db)} dB` : `${src} relative` }
}

function noLevelText(mode: OrbMode, core: CoreView, label: string): string {
  if (core.muted && (mode === 'listening' || mode === 'ready')) return 'MIC OFF'
  switch (mode) {
    case 'listening': return 'MIC no level yet'
    case 'speaking': return label === 'BETWEEN SENTENCES' ? 'between sentences' : 'SPEAKER no level'
    case 'writing': return 'no level while writing'
    case 'thinking': return 'no level while thinking'
    default: return ''
  }
}

/** The face reads a level in this mode, so "no level" is a fact worth a mark (the others never read one). */
export const readsLevel = (mode: OrbMode): boolean => mode === 'listening' || mode === 'speaking'

/* ------------------------------------------------------------------ the four steps under the face */
export const PATH_STEPS = ['hear', 'write', 'think', 'say'] as const
export const PATH_WORD: Record<(typeof PATH_STEPS)[number], string> = { hear: 'Hear', write: 'Write', think: 'Think', say: 'Say' }
