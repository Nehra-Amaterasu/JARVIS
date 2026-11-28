/**
 * Shell v3, "the frosted deck" (design-language-v3.md 3 and 8.3). ShellV2.tsx renders this, and returns, when the look is
 * v3 (shell/look.ts); with the look off none of this code or its CSS is downloaded. It replaces the title bar, the rail and
 * the view strip with TWO pieces that are always visible: the spine on the left and the top plate above the canvas, and it
 * adds the dock below. Everything the canvas shows is unchanged: views still come from shell/views (collectViews) and mount in
 * the same Canvas the current shell uses, the store, the key table and the ids are the same, the root keeps data-shell="v2"
 * and data-product, the page wrapper keeps `s2-page` with data-section and data-view, the scroller keeps `s2-canvas`.
 *
 * The ground is a SIBLING behind the content, never its parent (spec 2.1): an opacity, filter, mask or transform on a
 * wrapper that held both would make a new backdrop root and the blur would see nothing. Only the ground blurs; the spine, the
 * top plate, the trays and the dock carry a tint.
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type RefObject } from 'react'
import { Toasts } from '../../components/Shell'
import { useNow } from '../../lib/format'
import { useStore } from '../../lib/store'
import { loadJarvisRegistry, loadWwSetup, loadWwShell, type WwShellBridge } from '../../pageLoaders'
import { WhatIsComing } from '../../shared/overlays/WhatIsComing'
import { openPlanned, setPlannedOpener } from '../../shared/planned/open'
import type { Registry } from '../../shared/planned/types'
import { isAppPlace, isSetupPlace, setupPlace, type Place, type ProductId } from '../ids'
import { glassEnabled, setGlass } from '../look'
import { paletteChoice, storePalette, type PaletteId } from './palettes'
import { Palette } from '../Palette'
import { confirmRecord, readRecord } from '../record'
import { SkipLink } from '../SkipLink'
import { Slot } from '../slots'
import { PRODUCTS, currentPlace, touchRecord, useShell } from '../store'
import type { ShellV2Props } from '../ShellV2'
import { ChromeProvider, useChromeSpec, type MoreAction } from './contract'
import { Dock } from './Dock'
import { collectLamps } from './lamps'
import { Spine, TabBar } from './Spine'
import { hashOfPlace, placeOfHash, stepSection, stepViewOf, subProjectOfPlace } from './subprojects'
import { TopPlate } from './TopPlate'
import '../../styles/design/clay/index.css'
import '../../shared/kit/clay.css'
import '../../shared/planned/planned.css'
import '../shell.css'
import './shell-v3-tokens.css'
import './shell-v3.css'

/** The pieces of the current frame that v3 reuses as they are. ShellV2.tsx passes them in, so nothing there is exported or edited. */
export interface ShellFrameParts {
  Canvas: ComponentType<{ place: Place; pages: ShellV2Props['pages']; wwRoot: ComponentType | null; ww: WwShellBridge | null; registries: Registry[] }>
  useShellKeys: () => void
  ShortcutsSheet: ComponentType<{ onClose: () => void }>
}

export type ShellV3Props = ShellV2Props & { frame: ShellFrameParts }

const THEME: Record<ProductId, string> = { jarvis: 'clay-dark', ww: 'clay-light' }

/** The Setup page (R18), a lazy chunk. The product test is written in place so a JARVIS only build drops the import and holds no ww/ module here. */
const Absent: ComponentType = () => null
const SetupHost = lazy<ComponentType>(() => (loadWwSetup ? loadWwSetup() : Promise.resolve({ default: Absent })))

/** Open Setup: the same place the spine row, More and Alt+6 reach. Nothing is read or reset on the way in. */
export function goSetup(): void {
  if (!PRODUCTS.includes('ww')) return
  useShell.getState().go(setupPlace())
}

/** The spine's fold (184 px full, 64 px icon rail) is a per-person convenience: kept in localStorage, never needed to render.
 *  Since 28 Nov the key holds a PIN: 'rail' or 'full' when the person chose one that differs from the automatic fold below,
 *  absent when the sidebar follows the window. */
export const SPINE_KEY = 'app.spine'
type SpinePin = 'rail' | 'full' | null
function spinePin(): SpinePin {
  try {
    const v = localStorage.getItem(SPINE_KEY)
    return v === 'rail' || v === 'full' ? v : null
  } catch {
    return null
  }
}

/**
 * Below this window width the spine folds to its rail by itself (V1, 28 Nov). Measured from the grid, not guessed: the three
 * trays split the canvas 1.85 : 1.05 : .95 after the main padding (16 px), the zones padding (16) and two gaps (28). With the
 * 184 px spine at 1366 px the third tray is (1366 - 184 - 60) x .95 / 3.85 = 277 px, under the 288 px (18rem) a third tray
 * needs for a row with its state word and a key; at 1420 it is 290. With the 64 px rail at 1366 it is 306. So the rail is the
 * default on the owner's 1366 x 768 screen and the full spine returns from 1420 px up, unless the sidebar is pinned.
 */
export const AUTO_RAIL_BELOW = 1420
/** Under this window height the top plate stays slim (one 44 px line) whatever the scroll: a 768 px screen maximised leaves about 720. */
export const SLIM_PLATE_BELOW_HEIGHT = 760

function useWindowSize(): { w: number; h: number } {
  const read = () => (typeof window === 'undefined' ? { w: 1600, h: 900 } : { w: window.innerWidth, h: window.innerHeight })
  const [size, setSize] = useState(read)
  useEffect(() => {
    let raf = 0
    const on = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        setSize((o) => {
          const n = read()
          return o.w === n.w && o.h === n.h ? o : n
        })
      })
    }
    window.addEventListener('resize', on)
    return () => {
      window.removeEventListener('resize', on)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])
  return size
}

/** The accent scheme (design reset, 28 Nov): 'one' accent for the whole System (default) or one 'project' accent each. The
 *  fragment `accent=one|project` sets and stores it, so the owner can compare the two from pictures. */
export const ACCENT_KEY = 'app.accent'
export type AccentScheme = 'one' | 'project'
export function accentScheme(): AccentScheme {
  try {
    // lib/api.ts wipes the fragment after reading its token, before this lazy chunk runs; the navigation entry still holds
    // the URL the page was opened with (the same recovery as shell/look.ts)
    let hash = typeof location === 'undefined' ? '' : location.hash
    if (!/accent=/.test(hash)) {
      const nav = typeof performance === 'undefined' ? undefined : (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)
      const i = nav?.name.indexOf('#') ?? -1
      if (nav && i >= 0) hash = nav.name.slice(i)
    }
    const m = /(?:^|[#&])accent=(one|project)(?![\w-])/.exec(hash)
    if (m) {
      localStorage.setItem(ACCENT_KEY, m[1])
      return m[1] as AccentScheme
    }
    return localStorage.getItem(ACCENT_KEY) === 'project' ? 'project' : 'one'
  } catch {
    return 'one'
  }
}

/**
 * The top plate compresses when the view's content is scrolled: a scroll anywhere inside the stage (a tray body, a view's own
 * list, the canvas) past 24 px makes it slim, and it opens again when that scroller is back at its top. Listened for on the
 * stage in the capture phase (scroll does not bubble), throttled to one read a frame, and reset on every place change.
 */
function useScrolledStage(stage: RefObject<HTMLElement | null>, placeKey: string): boolean {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    setScrolled(false)
    const el = stage.current
    if (!el) return
    let raf = 0
    let last: HTMLElement | null = null
    const read = () => {
      raf = 0
      const t = last
      if (!t) return
      const top = t.scrollTop
      setScrolled((was) => (was ? top > 0 : top > 24))
    }
    const on = (e: Event) => {
      const t = e.target
      if (!(t instanceof HTMLElement)) return
      // a sideways scroller (a strip of keys) is not a scroll of the page's content
      if (t.scrollHeight <= t.clientHeight + 1) return
      last = t
      if (!raf) raf = requestAnimationFrame(read)
    }
    el.addEventListener('scroll', on, { capture: true, passive: true })
    return () => {
      el.removeEventListener('scroll', on, { capture: true })
      if (raf) cancelAnimationFrame(raf)
    }
  }, [stage, placeKey])
  return scrolled
}

/** Alt with the arrows (3.5): Up and Down walk the ten sections in spine order, Left and Right the views of the section.
 *  It registers BEFORE the current key handler and claims these four combinations, so the Back binding on Alt+Left does not
 *  win under this look (the spec gives Alt+Left to the views). Every other key is left to keymap.ts. */
export function useV3Keys(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      // Alt+6 was the older frame's key for Setup; keymap.ts has no slot 6 (it swallows the key), so v3 claims it first
      if (e.code === 'Digit6' || e.code === 'Numpad6' || e.key === '6') {
        if (useShell.getState().overlay || !PRODUCTS.includes('ww')) return
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        goSetup()
        return
      }
      const k = e.key
      if (k !== 'ArrowUp' && k !== 'ArrowDown' && k !== 'ArrowLeft' && k !== 'ArrowRight') return
      const s = useShell.getState()
      if (s.overlay) return
      const cur = currentPlace(s)
      if (isAppPlace(cur)) return
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const next = stepSection(cur.section, k === 'ArrowDown' ? 1 : -1)
        if (!next) return
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        s.goSection(next)
        return
      }
      const view = stepViewOf(cur.section, cur.view, k === 'ArrowRight' ? 1 : -1)
      if (!view) return // a one-view section: Alt+Left stays the old Back
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      s.setView(view)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}

/** The pane ids of Setup, so a hash `#setup/<pane>` is checked without importing the panes. Kept equal to ww/setup INDEX by a test. */
export const INDEX_IDS: ReadonlySet<string> = new Set(['rotation', 'dates', 'subjects', 'goals', 'timetable', 'attendance', 'deadlines', 'study', 'about', 'budget', 'style', 'calibration', 'career', 'connections', 'phone', 'backup', 'appearance', 'harvester'])

/** `#section/view` onto the place store and back (3.4). The store stays the one place model. */
function useHashRoute(place: Place): void {
  useEffect(() => {
    const apply = () => {
      const p = placeOfHash(location.hash)
      if (!p) return
      if (isSetupPlace(p)) {
        if (!PRODUCTS.includes('ww')) return
        // `#setup/subjects` opens that pane; an unknown pane leaves the one that was open
        const pane = location.hash.replace(/^#\/?/, '').toLowerCase().split('/')[1]
        if (pane && INDEX_IDS.has(pane)) void loadWwSetup?.().then((m) => m.showSetupPane(pane))
      }
      useShell.getState().go(p)
    }
    apply()
    window.addEventListener('hashchange', apply)
    return () => window.removeEventListener('hashchange', apply)
  }, [])
  useEffect(() => {
    if (isAppPlace(place) && !isSetupPlace(place)) return
    const h = hashOfPlace(place)
    if (location.hash === h) return
    try {
      history.replaceState(null, '', `${location.pathname}${location.search}${h}`)
    } catch {
      /* a sandboxed frame without history: the place still lives in the store */
    }
  }, [place.section, place.view]) // eslint-disable-line react-hooks/exhaustive-deps
}

export default function ShellV3(props: ShellV3Props) {
  return (
    <ChromeProvider>
      <Frame {...props} />
    </ChromeProvider>
  )
}

function Frame({ pages, wwRoot, verbs, serverUp, frame }: ShellV3Props) {
  const { Canvas, ShortcutsSheet } = frame
  const product = useShell((s) => s.product)
  const place = useShell(currentPlace)
  const overlay = useShell((s) => s.overlay)
  const roadmapFocus = useShell((s) => s.roadmapFocus)
  const closeOverlay = useShell((s) => s.closeOverlay)
  const goSection = useShell((s) => s.goSection)
  const setView = useShell((s) => s.setView)
  const readings = useStore((s) => s.readings)
  const chrome = useChromeSpec()
  const [registries, setRegistries] = useState<Registry[]>([])
  const [ww, setWw] = useState<WwShellBridge | null>(null)
  const [glass, setGlassOn] = useState(glassEnabled)
  const [deck, setDeck] = useState(false)
  const [pin, setPin] = useState<SpinePin>(spinePin)
  const [accent, setAccentState] = useState<AccentScheme>(accentScheme)
  const [palette, setPaletteState] = useState<PaletteId>(paletteChoice)
  const win = useWindowSize()
  const autoRail = win.w < AUTO_RAIL_BELOW
  const folded = pin ? pin === 'rail' : autoRail
  const stageRef = useRef<HTMLDivElement>(null)
  const scrolled = useScrolledStage(stageRef, `${place.section}/${place.view}`)
  const slim = scrolled || win.h < SLIM_PLATE_BELOW_HEIGHT
  const now = useNow(15_000)
  const open = subProjectOfPlace(place)
  const ground = open?.ground ?? (product === 'ww' ? 'light' : 'dark')
  // the open project's hue: on the root so portals (popovers, sheets, the planned pose) read the same accent as the shell
  const hue = open?.id ?? (product === 'ww' ? 'wellwisher' : 'jarvis')

  // the root of the page carries the look and the glass choice (2.6: one attribute turns the whole look on and off)
  useLayoutEffect(() => {
    const html = document.documentElement
    html.setAttribute('data-look', 'v3')
    html.setAttribute('data-glass', glass ? 'on' : 'off')
    if (window.pywebview) html.setAttribute('data-host', 'desktop')
    return () => {
      html.removeAttribute('data-look')
      html.removeAttribute('data-glass')
      html.removeAttribute('data-host')
    }
  }, [glass])

  useLayoutEffect(() => {
    const html = document.documentElement
    html.setAttribute('data-hue', hue)
    return () => html.removeAttribute('data-hue')
  }, [hue])

  useLayoutEffect(() => {
    const html = document.documentElement
    html.setAttribute('data-accent', accent)
    return () => html.removeAttribute('data-accent')
  }, [accent])
  // the palette (package K): one attribute on <html>, so every view, portal and popover repaints at once, with no reload
  useLayoutEffect(() => {
    const html = document.documentElement
    html.setAttribute('data-palette', palette)
    return () => html.removeAttribute('data-palette')
  }, [palette])
  const onPalette = useCallback((next: PaletteId) => {
    setPaletteState(next)
    storePalette(next)
  }, [])
  const onAccent = useCallback((next: AccentScheme) => {
    setAccentState(next)
    try {
      localStorage.setItem(ACCENT_KEY, next)
    } catch {
      /* storage blocked: the choice holds for this load */
    }
  }, [])

  // the fold key always does what it shows; the choice is kept as a pin only while it differs from what the window would
  // choose, so folding back to the automatic state returns the sidebar to automatic
  const onFold = useCallback((on: boolean) => {
    const next: SpinePin = on === autoRail ? null : on ? 'rail' : 'full'
    setPin(next)
    try {
      if (next) localStorage.setItem(SPINE_KEY, next)
      else localStorage.removeItem(SPINE_KEY)
    } catch {
      /* storage blocked: the fold still holds for this load */
    }
  }, [autoRail])

  // the clay theme and product belong to <html>, as in the current shell (same observer, same reason)
  useLayoutEffect(() => {
    const html = document.documentElement
    const apply = () => {
      if (html.getAttribute('data-theme') !== THEME[product]) html.setAttribute('data-theme', THEME[product])
      if (html.getAttribute('data-product') !== product) html.setAttribute('data-product', product)
    }
    apply()
    const mo = new MutationObserver(apply)
    mo.observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-product'] })
    return () => {
      mo.disconnect()
      html.removeAttribute('data-theme')
      html.removeAttribute('data-product')
    }
  }, [product])

  useEffect(() => {
    let live = true
    void Promise.all([loadJarvisRegistry?.() ?? null, loadWwShell?.() ?? null]).then(([j, w]) => {
      if (!live) return
      setRegistries([j, w?.registry ?? null].filter((r): r is Registry => !!r))
      setWw(w)
    }).catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  useEffect(() => setPlannedOpener((id) => useShell.getState().openOverlay('roadmap', id)), [])

  useV3Keys() // before the current handler, so it claims Alt with the arrows first
  frame.useShellKeys()
  useHashRoute(place)

  // focus goes back to whatever opened an overlay
  const opener = useRef<HTMLElement | null>(null)
  const wasOpen = useRef(false)
  useLayoutEffect(() => {
    if (overlay && !wasOpen.current) opener.current = document.activeElement as HTMLElement | null
    if (!overlay && wasOpen.current) {
      const back = opener.current
      opener.current = null
      if (back && document.contains(back)) back.focus()
    }
    wasOpen.current = !!overlay
  }, [overlay])

  // the open view stays confirmed, as in the current shell (the resume record keeps working for the palette and Alt+R)
  useEffect(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    if (isAppPlace(place)) return
    const r = readRecord(place.product)
    if (!r || r.section !== place.section || r.view !== place.view) touchRecord(place)
    else confirmRecord(place.product, place.section, place.view, now)
  }, [now, place.product, place.section, place.view]) // eslint-disable-line react-hooks/exhaustive-deps

  // the phone's project sheet closes when the place changes and on Escape
  useEffect(() => setDeck(false), [place.section, place.view])
  // the sheet is modal: focus moves to its first key on open, Tab wraps inside it, and closing returns focus to the Projects tab
  const deckWas = useRef(false)
  useEffect(() => {
    if (!deck) {
      if (deckWas.current) document.querySelector<HTMLElement>('.s3-tabbar .s3-tab')?.focus()
      deckWas.current = false
      return
    }
    deckWas.current = true
    const spine = document.getElementById('s3-spine')
    // the fold key is hidden on the phone, so it is not a stop of the sheet
    const keys = () => [...(spine?.querySelectorAll<HTMLElement>('button:not([disabled]):not(.s3-fold)') ?? [])]
    keys()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setDeck(false)
        return
      }
      if (e.key !== 'Tab') return
      const ks = keys()
      if (!ks.length) return
      const at = document.activeElement as HTMLElement | null
      const inside = !!at && !!spine?.contains(at)
      if (e.shiftKey && (!inside || at === ks[0])) {
        e.preventDefault()
        ks[ks.length - 1].focus()
      } else if (!e.shiftKey && (!inside || at === ks[ks.length - 1])) {
        e.preventDefault()
        ks[0].focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [deck])

  const rows = useMemo(() => collectLamps(readings), [readings])
  const onGlass = useCallback((on: boolean) => {
    setGlass(on)
    setGlassOn(on)
  }, [])
  // one look (25 Nov): the older frame has no key here, so More holds only what the open view registers; the way back is the
  // fragment look=off, kept for tests and for the owner's own debugging
  const more = useMemo<MoreAction[]>(() => [...(chrome?.more ?? [])], [chrome?.more])
  const windowKeys = typeof window !== 'undefined' && !!window.pywebview
  // the ground is frosted only when the host says the window itself is translucent (window.jarvisHost.glass); in a plain browser
  // or a host that cannot make the window transparent there is nothing behind it to show, and a translucent ground over the page's
  // own black was a muddy grey (28 Nov pictures), so the ground is opaque there
  const translucent = glass && typeof window !== 'undefined' && window.jarvisHost?.glass === true
  return (
    <div className="s2 s3" data-shell="v2" data-product={product} data-project={hue} data-ground={ground} data-glass={glass ? 'on' : 'off'} data-deck={deck ? 'open' : 'closed'}
      data-spine={folded ? 'rail' : 'full'} data-spine-pin={pin ? 'pinned' : 'auto'} data-plate={slim ? 'slim' : 'full'} data-window={translucent ? 'translucent' : 'opaque'}>
      <div className="s3-ground" aria-hidden="true"
        style={glass ? { backdropFilter: 'var(--glass-filter, none)', WebkitBackdropFilter: 'var(--glass-filter, none)' } : undefined} />
      <SkipLink />
      <Slot name="boot" />
      <Spine place={place} rows={rows} now={now} onGoSection={goSection} onPlanned={openPlanned} onSetup={goSetup} folded={folded} pinned={!!pin} onFold={onFold} onChoose={() => setDeck(false)} />
      <div className="s3-main">
        <TopPlate place={place} rows={rows} more={more} glass={glass} onGlass={onGlass} accent={accent} onAccent={onAccent} palette={palette} onPalette={onPalette} ground={ground} slim={slim} onGoSection={goSection} onSetView={setView} onSetup={goSetup}
          onShortcuts={() => useShell.getState().openOverlay('shortcuts')} windowKeys={windowKeys} />
        <div className="s3-stage" ref={stageRef}>
          {isSetupPlace(place) ? (
            <main className="s2-canvas" id="s2-canvas" tabIndex={-1} aria-label="Setup">
              <div className="s2-page" id="s2-panel" data-product="ww" data-section="app" data-view="setup">
                <Suspense fallback={<div className="s2-loading" role="status">Loading…</div>}><SetupHost /></Suspense>
              </div>
            </main>
          ) : (
            <Canvas place={place} pages={pages} wwRoot={wwRoot} ww={ww} registries={registries} />
          )}
        </div>
        <Dock spec={chrome?.dock ?? null} onAsk={() => useShell.getState().openOverlay('palette')} />
      </div>
      <TabBar place={place} deckOpen={deck} onDeck={setDeck} onGoSection={goSection} />
      <div className="s3-deckscrim" aria-hidden="true" onClick={() => setDeck(false)} />
      <Toasts />
      <Slot name="notify" />
      <Slot name="cursor-root" />
      {overlay === 'palette' && <Palette product={product} verbs={verbs} registries={registries} onClose={closeOverlay} />}
      {overlay === 'shortcuts' && <ShortcutsSheet onClose={closeOverlay} />}
      {overlay === 'roadmap' && (
        <div className="s2-scrim" onMouseDown={(e) => e.target === e.currentTarget && closeOverlay()}>
          <WhatIsComing registries={registries} focusId={roadmapFocus ?? undefined} onClose={closeOverlay} />
        </div>
      )}
      {serverUp === false && (
        <div className="s2-scrim" role="alertdialog" aria-labelledby="s3-down-t">
          <div className="s2-sheet s2-down">
            <h2 id="s3-down-t">Server offline</h2>
            <p>The JARVIS server is not answering. Close this window and open JARVIS again.</p>
          </div>
        </div>
      )}
    </div>
  )
}
