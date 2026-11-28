/**
 * The top plate (design-language-v3.md 3.3): 64 px, always visible, never replaced. Left to right: the location three
 * levels deep (project over "Section / View"), the view switch, ONE lamp pill, More, the window keys. It replaces the title
 * bar and the view strip of the current shell.
 */
import { useCallback, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { APP_PLACES, PRODUCT_LABEL, VIEW_LABEL, isAppPlace, sectionById, type Place } from '../ids'
import type { MoreAction } from './contract'
import type { AccentScheme } from './ShellV3'
import { WinGlyph } from './Glyphs'
import { LampPill } from './LampPill'
import type { LampRow } from './lamps'
import { Popover, usePopoverChoose } from './Popover'
import { subProjectOfPlace } from './subprojects'
import { ViewChip } from './ViewChip'
import { PALETTE_IDEA, PALETTE_IDS, PALETTE_NAME, swatchOf, type PaletteId } from './palettes'

export type PlateMenu = 'pill' | 'more' | 'views' | null

export interface TopPlateProps {
  place: Place
  rows: readonly LampRow[]
  /** Everything under "RARELY NEEDED": the view's own actions, then the shell's. */
  more: readonly MoreAction[]
  glass: boolean
  onGlass: (on: boolean) => void
  /** The accent scheme of the design reset: one accent for the System, or one per project (glass.css, 2b). */
  accent?: AccentScheme
  onAccent?: (next: AccentScheme) => void
  /** The palette (package K, palettes.ts): the picker under Appearance applies one at once and keeps it for the next start. */
  palette?: PaletteId
  onPalette?: (next: PaletteId) => void
  /** The shell's ground, so the picker's swatch strips show each palette on the ground the person is looking at. */
  ground?: 'dark' | 'light'
  /** The slim one-line form (the view is scrolled or the window is short); ShellV3 also marks it on .s3 for the CSS. */
  slim?: boolean
  onGoSection: (section: string) => void
  onSetView: (view: string) => void
  onShortcuts: () => void
  /** Setup (R18): a second way in beside the spine row, so the phone's tab bar, which has no row for it, still reaches it from More. */
  onSetup?: () => void
  /** Window keys show only inside the desktop window. */
  windowKeys: boolean
}

export function projectNameOf(place: Place): string {
  if (isAppPlace(place)) return PRODUCT_LABEL[place.product]
  return subProjectOfPlace(place)?.name ?? PRODUCT_LABEL[place.product]
}

export function TopPlate({ place, rows, more, glass, onGlass, accent = 'one', onAccent, palette, onPalette, ground = 'dark', slim = false, onGoSection, onSetView, onShortcuts, onSetup, windowKeys }: TopPlateProps) {
  const [menu, setMenu] = useState<PlateMenu>(null)
  const moreBtn = useRef<HTMLButtonElement>(null)
  const app = isAppPlace(place)
  const section = sectionById(place.section)
  const sectionLabel = app ? (APP_PLACES[place.view] ?? place.view) : (section?.label ?? place.section)
  const views = section?.views ?? []
  const viewLabel = VIEW_LABEL[place.view] ?? place.view
  const setOpen = (m: Exclude<PlateMenu, null>) => (open: boolean) => setMenu(open ? m : (cur) => (cur === m ? null : cur))
  const close = useCallback(() => setMenu(null), [])
  const lampOpen = setOpen('pill')
  const pickView = (v: string) => onSetView(v)
  return (
    <header className="s3-top pywebview-drag-region" aria-label="Place and state" data-slim={slim ? 'true' : 'false'}>
      <div className="s3-loc">
        <span className="s3-loc-p">{projectNameOf(place)}</span>
        <h1 className="s3-loc-s" aria-label={app ? sectionLabel : `${sectionLabel}, ${viewLabel}`}>
          {sectionLabel}
          {!app && views.length > 0 && <em aria-hidden="true"> / {viewLabel}</em>}
        </h1>
      </div>
      {views.length > 1 && (
        <div className="s3-seg" role="group" aria-label={`${sectionLabel} views`}>
          {views.map((v) => (
            <button key={v} id={`s3-view-${v}`} type="button" data-view={v} aria-current={v === place.view ? 'page' : undefined} onClick={() => pickView(v)}>
              {VIEW_LABEL[v] ?? v}
            </button>
          ))}
        </div>
      )}
      {views.length > 1 && (
        <div className="s3-chiprow">
          <ViewChip sectionLabel={sectionLabel} views={views} view={place.view} open={menu === 'views'} onOpenChange={setOpen('views')} onSelect={pickView} />
        </div>
      )}
      <div className="s3-spacer" />
      <LampPill rows={rows} open={menu === 'pill'} onOpenChange={lampOpen} onGoSection={onGoSection} />
      <Popover open={menu === 'more'} onClose={close} triggerRef={moreBtn} label="More" className="s3-morewrap"
        trigger={
          <button ref={moreBtn} type="button" className="s3-key s3-iconkey" aria-haspopup="dialog" aria-expanded={menu === 'more'}
            aria-label={more.length ? `More: ${more.length} rarely needed ${more.length === 1 ? 'action' : 'actions'}` : 'More: appearance and keys'} data-tip={more.length ? `${more.length} more ${more.length === 1 ? 'action' : 'actions'}` : 'Appearance and keys'}
            onClick={() => setMenu(menu === 'more' ? null : 'more')}>
            {WinGlyph.dots}
          </button>
        }>
        <p className="s3-cap">APPEARANCE</p>
        <button type="button" className="s3-switch" role="switch" aria-checked={glass} onClick={() => onGlass(!glass)}>
          <span>Frosted glass</span>
          <em>{glass ? 'ON' : 'OFF'}</em>
          <span className="s3-track" aria-hidden="true" />
        </button>
        {onPalette && palette && <PalettePicker palette={palette} ground={ground} onPalette={onPalette} />}
        {/* the per-project accent is a scheme of the amber palette only: every other palette is one designed set */}
        {onAccent && (!palette || palette === 'amber') && (
          <button type="button" className="s3-switch" role="switch" aria-checked={accent === 'project'} data-switch="accent" onClick={() => onAccent(accent === 'project' ? 'one' : 'project')}>
            <span>Colour per project</span>
            <em>{accent === 'project' ? 'ON' : 'OFF'}</em>
            <span className="s3-track" aria-hidden="true" />
          </button>
        )}
        <p className="s3-cap">KEYS</p>
        <div className="s3-keys">
          <p><kbd>Alt</kbd> <kbd>{'↑'}</kbd> <kbd>{'↓'}</kbd> sections</p>
          <p><kbd>Alt</kbd> <kbd>{'←'}</kbd> <kbd>{'→'}</kbd> views</p>
          <p><kbd>/</kbd> type in the dock</p>
        </div>
        <MoreRows more={more} onShortcuts={onShortcuts} onSetup={onSetup} />
      </Popover>
      {windowKeys && (
        <div className="s3-wc" role="group" aria-label="Window">
          <button type="button" className="s3-key s3-iconkey s3-flat" aria-label="Minimise" onClick={() => window.pywebview?.api.minimize()}>{WinGlyph.min}</button>
          <button type="button" className="s3-key s3-iconkey s3-flat" aria-label="Maximise" onClick={() => void window.pywebview?.api.toggle_maximize()}>{WinGlyph.max}</button>
          <button type="button" className="s3-key s3-iconkey s3-flat" aria-label="Close" onClick={() => window.pywebview?.api.close()}>{WinGlyph.close}</button>
        </div>
      )}
    </header>
  )
}

/**
 * The palette picker: the six names, each with its strip of four swatches (ground, surface, ink, accent) on the ground in view.
 * A radio group: arrows move and choose, as a native radio set does; pressing one applies it to the whole app at once (one
 * attribute on <html>) and keeps it. The popover stays open, so the owner can walk through all six and compare.
 */
function PalettePicker({ palette, ground, onPalette }: { palette: PaletteId; ground: 'dark' | 'light'; onPalette: (p: PaletteId) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: ReactKeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const n = (i + step + PALETTE_IDS.length) % PALETTE_IDS.length
    onPalette(PALETTE_IDS[n])
    refs.current[n]?.focus()
  }
  return (
    <>
      <p className="s3-cap" id="s3-palette-cap">PALETTE</p>
      <div className="s3-palettes" role="radiogroup" aria-labelledby="s3-palette-cap">
        {PALETTE_IDS.map((id, i) => {
          const s = swatchOf(id, ground)
          const on = id === palette
          return (
            <button key={id} ref={(el) => { refs.current[i] = el }} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
              className="s3-pal" data-palette-id={id} title={PALETTE_IDEA[id]} onClick={() => onPalette(id)} onKeyDown={(e) => onKey(e, i)}>
              <span className="s3-pal-strip" aria-hidden="true">
                {[s.ground, s.tray, s.ink, s.accent].map((c, k) => <i key={k} style={{ backgroundColor: c }} />)}
              </span>
              <span className="s3-pal-name">{PALETTE_NAME[id]}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function MoreRows({ more, onShortcuts, onSetup }: { more: readonly MoreAction[]; onShortcuts: () => void; onSetup?: () => void }) {
  const choose = usePopoverChoose()
  return (
    <>
      {onSetup && <button type="button" className="s3-popitem" data-more="setup" onClick={() => choose(onSetup)}>Setup <kbd>Alt</kbd> <kbd>6</kbd></button>}
      <button type="button" className="s3-popitem" onClick={() => choose(onShortcuts)}>All shortcuts</button>
      {more.length > 0 && <p className="s3-cap">RARELY NEEDED {'·'} {more.length}</p>}
      {more.map((a) => (
        <button key={a.id} type="button" className="s3-popitem" data-more={a.id} onClick={() => choose(a.onSelect)}>{a.label}</button>
      ))}
    </>
  )
}
