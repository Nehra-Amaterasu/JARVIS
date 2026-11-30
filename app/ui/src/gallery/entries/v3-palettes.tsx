// The specimen of package K (docs/design/design-reset-1128.md "Palettes"): every palette side by side, on each ground. Each panel
// is its own subtree with data-look='v3', data-palette and data-ground (palettes.css has a wrapper form for exactly this), and
// shows the swatches with their hex and the contrast computed from palettes.ts, then a tray with real kit components: keys at
// rest and the one primary key, the lamp in its five states, the chip row, a counter, a gauge and the project's dot-matrix mark.
//
// FIXTURES, NOT MEASUREMENTS. Every value sits under a SIMULATED or WAITING state with its reason; nothing here was read from a
// source. The contrast figures are computed from the palette's own hex values (the same function the unit test runs).
import type { CSSProperties } from 'react'
import { Chip, Counter, DotMark, Gauge, Key } from '../../shared/kit/v3'
import { Lamp } from '../../shared/lamp'
import { LAMP_STATES, type LampState } from '../../shared/lamp/types'
import { pairsOf } from '../../shell/v3/palette-css'
import { AMBER_SWATCH, DEFAULT_PALETTE, PALETTE_IDEA, PALETTE_IDS, PALETTE_NAME, paletteById, type PaletteId } from '../../shell/v3/palettes'
import '../../shell/v3/shell-v3-tokens.css'
import '../../shell/v3/shell-v3.css'
import type { GalleryEntryX } from '../types'

type GroundId = 'dark' | 'light'

/** The specimen's fixed clock (28 Nov 2026, 09:30 IST), so no lamp pretends to know the time. */
const SPECIMEN_NOW = Date.UTC(2026, 10, 28, 4, 0)
const READING: Record<LampState, string> = {
  live: 'a fixture standing for a source that reports',
  waiting: 'no report',
  simulated: 'generated sample, preview only',
  planned: 'not built yet',
  fault: 'the fixture source returned an error',
}

const PANEL: CSSProperties = {
  display: 'grid', alignContent: 'start', gap: 14, padding: 18, borderRadius: 20, minWidth: 0,
  backgroundColor: 'rgb(var(--ground-rgb))', color: 'var(--ink)', fontFamily: 'var(--f-ui)',
}
const TRAY: CSSProperties = { display: 'grid', gap: 12, padding: 16, borderRadius: 18, backgroundColor: 'rgba(var(--tray-rgb), var(--ta))', boxShadow: 'var(--sh-tray), var(--edge)', minWidth: 0 }
const CAP: CSSProperties = { margin: 0, font: '600 11px/1.2 var(--f-ui)', letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--ink2)' }
const ROW: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }
const MONO: CSSProperties = { font: '500 12px/1.3 var(--f-mono)', color: 'var(--ink2)' }

interface Swatch { name: string; hex: string; ratio?: string }

/** The swatches of one palette on one ground, with the contrast of each ink and the accent on the tray. */
function swatches(id: PaletteId, ground: GroundId): Swatch[] {
  if (id === 'amber') {
    const a = AMBER_SWATCH[ground]
    return [{ name: 'Ground', hex: a.ground }, { name: 'Tray', hex: a.tray }, { name: 'Ink', hex: a.ink }, { name: 'Accent', hex: a.accent }]
  }
  const g = paletteById(id)![ground]
  const r = Object.fromEntries(pairsOf(g, ground).map((p) => [p.name, p.ratio.toFixed(1)]))
  return [
    { name: 'Ground', hex: g.ground, ratio: `ink ${r['ink on ground']}` },
    { name: 'Tray', hex: g.tray, ratio: `ink ${r['ink on tray']}` },
    { name: 'Raised', hex: g.raised, ratio: `ink ${r['ink on raised']}` },
    { name: 'Well', hex: g.well, ratio: `ink3 ${r['ink3 on well']}` },
    { name: 'Ink', hex: g.ink },
    { name: 'Ink 2', hex: g.ink2, ratio: `tray ${r['ink2 on tray']}` },
    { name: 'Ink 3', hex: g.ink3, ratio: `tray ${r['ink3 on tray']}` },
    { name: 'Accent', hex: g.accent, ratio: `tray ${r['accent text on tray']}, label ${r['label on primary key']}` },
    { name: 'Data', hex: g.data, ratio: `tray ${r['data mark on tray']}` },
    { name: 'Fault', hex: g.fault, ratio: `tray ${r['fault text on tray']}` },
  ]
}

function Panel({ id, ground }: { id: PaletteId; ground: GroundId }) {
  const one = id !== 'amber' && paletteById(id)?.oneGround && ground === 'light'
  const mark = ground === 'light' ? 'wellwisher' : 'jarvis'
  return (
    <section style={PANEL} data-look="v3" data-palette={id} data-ground={ground} data-glass="off" data-palette-panel={`${id}-${ground}`} aria-label={`${PALETTE_NAME[id]} on the ${ground} ground`}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ color: 'var(--accent)', display: 'inline-flex' }}><DotMark kind={mark} pitch={4} title={`${PALETTE_NAME[id]} mark`} /></span>
        <div style={{ display: 'grid', gap: 2, minWidth: 0 }}>
          <h3 style={{ margin: 0, font: '600 20px/1.2 var(--f-ui)', letterSpacing: '-0.015em' }}>{PALETTE_NAME[id]}{id === DEFAULT_PALETTE ? ' (default)' : ''}</h3>
          <p style={{ margin: 0, font: '400 13px/1.4 var(--f-ui)', color: 'var(--ink2)' }}>{PALETTE_IDEA[id]}{one ? ' Shown here on a light project: the same graphite.' : ''}</p>
        </div>
      </header>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(7.5rem, 1fr))', gap: 10 }}>
        {swatches(id, ground).map((s) => (
          <figure key={s.name} style={{ margin: 0, display: 'grid', gap: 4 }}>
            <span style={{ height: 32, borderRadius: 10, backgroundColor: s.hex, boxShadow: 'var(--sh-later)' }} />
            <figcaption style={{ display: 'grid', gap: 1 }}>
              <b style={{ font: '600 12px/1.2 var(--f-ui)' }}>{s.name}</b>
              <span style={MONO}>{s.hex}</span>
              {s.ratio && <span style={MONO}>{s.ratio}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
      <div style={TRAY}>
        <p style={CAP}>Keys</p>
        <div style={ROW}>
          <Key>Rest</Key>
          <Key accent>The one primary key</Key>
          <Key lit toggle>Lit</Key>
        </div>
        <p style={CAP}>The lamp: five shapes, five words</p>
        <div style={{ display: 'grid', gap: 6 }}>
          {LAMP_STATES.map((s) => <Lamp key={s} reading={{ state: s, since: null, reason: READING[s] }} now={SPECIMEN_NOW} />)}
        </div>
        <div style={ROW}>{LAMP_STATES.map((s) => <Chip key={s} state={s} />)}</div>
        <div style={ROW}>
          <Counter name="Specimen tap" state="simulated" count={3} onTap={() => undefined} />
          <Gauge name="Sample" state="simulated" value={0.6} max={1} reason="generated sample" />
        </div>
      </div>
    </section>
  )
}

function Sheet({ ground }: { ground: GroundId }) {
  return (
    <div data-palettes-sheet={ground} style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 26rem), 1fr))', width: 'min(96rem, calc(100vw - 4rem))' }}>
      {PALETTE_IDS.map((id) => <Panel key={id} id={id} ground={ground} />)}
    </div>
  )
}

const entries: GalleryEntryX[] = [
  {
    id: 'v3/Palettes',
    title: 'Palettes: the seven sets side by side',
    group: 'kit',
    note: 'Package K: amber (the reset of 28 Nov) and five designed palettes, each on the dark and the light ground, with hex and contrast, and real kit components on a tray. Fixtures only.',
    merged: 'K, 28 Nov 2026',
    states: [
      { label: 'dark ground', node: <Sheet ground="dark" /> },
      { label: 'light ground', node: <Sheet ground="light" /> },
    ],
  },
]
export default entries
