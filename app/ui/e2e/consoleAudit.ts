// Page-side measurements for Console > Hardware and Crew (package C, plan row V5): what overflows a tray, what is cut, what
// overlaps, what is out of line, and whether the last row of a list can be reached. Used by e2e/console-rows.spec.ts both to
// write the "before" and "after" numbers and to assert the after state. Every number is read from the real layout.
import type { Page } from '@playwright/test'

export interface TrayAudit {
  step: number
  /** The tray's own body and the inner scroller the view puts in it. */
  body: { sh: number; ch: number; sw: number; cw: number; overflowY: string }
  scroller: { cls: string; sh: number; ch: number; sw: number; cw: number; overflowY: string } | null
  /** Boxes whose content is taller than they are while they hide it (overflow hidden or clip): "scrollHeight/clientHeight". */
  hiddenTall: string[]
  /** Elements drawn outside the tray's box (more than 1 px), and not inside a scroller that clips them. */
  outside: string[]
  /** Elements wider than their box that clip or overflow sideways (scrollWidth > clientWidth + 1). */
  sideways: string[]
  /** Text cut by an ellipsis or a line clamp (scrollWidth or scrollHeight beyond the box), with no title or accessible full text. */
  cut: string[]
  /** Buttons drawn in a mono face or with a bracket tag: the "terminal" look. */
  terminal: string[]
}

export async function auditTray(page: Page, step: number): Promise<TrayAudit | null> {
  return page.evaluate((n) => {
    const tray = document.querySelector<HTMLElement>(`.s3-tray[data-step="${n}"]`)
    if (!tray) return null
    const body = tray.querySelector<HTMLElement>('.s3-body')!
    const tr = tray.getBoundingClientRect()
    const name = (el: Element) => `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').split(' ')[0]}${el.textContent ? ` "${el.textContent.trim().slice(0, 28)}"` : ''}`
    const scrollers = [...tray.querySelectorAll<HTMLElement>('*')].filter((el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
    const sc = scrollers[0] ?? null
    // content taller than a box that hides it: a person cannot scroll to it
    const hiddenTall = [...tray.querySelectorAll<HTMLElement>('*'), body].filter((el) => /(hidden|clip)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 4)
      .map((el) => `${name(el).slice(0, 40)} ${el.scrollHeight}/${el.clientHeight}`)
    const outside: string[] = []
    const sideways: string[] = []
    const cut: string[] = []
    const terminal: string[] = []
    const clippedBy = (el: Element) => {
      for (let p = el.parentElement; p && p !== tray; p = p.parentElement) {
        const cs = getComputedStyle(p)
        if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') return p
      }
      return null
    }
    for (const el of tray.querySelectorAll<HTMLElement>('*')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) continue
      if (el.closest('.s3-vis, .k-vh, .jx-sr, .v3-sr, .g-sr, .s3-ruler')) continue
      // drawn outside the tray and not inside a scroller (a scroller's content below the fold is fine: it can be scrolled to)
      const clip = clippedBy(el)
      if (!clip && (r.right > tr.right + 1 || r.left < tr.left - 1 || r.bottom > tr.bottom + 1)) outside.push(name(el))
      if (clip && /(hidden|clip)/.test(getComputedStyle(clip).overflowX)) {
        const cr = clip.getBoundingClientRect()
        if (r.right > cr.right + 1 && clip.scrollWidth > clip.clientWidth + 1) sideways.push(`${name(el)} clipped by ${name(clip).slice(0, 30)}`)
      }
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && /(auto|scroll)/.test(cs.overflowX)) sideways.push(name(el))
      const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim())
      if (own && (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        const full = el.getAttribute('title') || el.closest('[aria-label]')?.getAttribute('aria-label') || ''
        if (!full.includes((el.textContent ?? '').trim().slice(0, 20))) cut.push(name(el))
      }
      if (el.tagName === 'BUTTON' && el.offsetParent !== null) {
        const mono = /mono|consolas|courier/i.test(cs.fontFamily) && !/inter/i.test(cs.fontFamily.split(',')[0])
        if (mono || /\[[A-Z]{2,5}\]/.test(el.textContent ?? '') || el.closest('.k-rocker')) terminal.push(name(el))
      }
    }
    return {
      step: n,
      body: { sh: body.scrollHeight, ch: body.clientHeight, sw: body.scrollWidth, cw: body.clientWidth, overflowY: getComputedStyle(body).overflowY },
      scroller: sc ? { cls: (sc.getAttribute('class') ?? '').split(' ')[0], sh: sc.scrollHeight, ch: sc.clientHeight, sw: sc.scrollWidth, cw: sc.clientWidth, overflowY: getComputedStyle(sc).overflowY } : null,
      hiddenTall,
      outside: [...new Set(outside)].slice(0, 40), sideways: [...new Set(sideways)].slice(0, 40), cut: [...new Set(cut)].slice(0, 40), terminal: [...new Set(terminal)].slice(0, 40),
    }
  }, step)
}

export interface ListAudit {
  rows: number
  /** Distinct left edges of each named column across the rows (one value = aligned). */
  columns: Record<string, number[]>
  /** Pairs of siblings inside one row whose boxes overlap by more than 1 px. */
  overlaps: string[]
  /** After scrolling every scroller that holds the list to its end: is the last row fully inside the visible part? */
  lastReachable: boolean
  lastBottom: number
  viewBottom: number
}

/** Rows are `rowSel`; `cols` maps a column name to a selector inside a row. */
export async function auditList(page: Page, rowSel: string, cols: Record<string, string>): Promise<ListAudit> {
  return page.evaluate(({ rowSel, cols }) => {
    const rows = [...document.querySelectorAll<HTMLElement>(rowSel)].filter((r) => r.getClientRects().length > 0)
    const columns: Record<string, number[]> = {}
    for (const [k, sel] of Object.entries(cols)) {
      const lefts = rows.map((r) => r.querySelector<HTMLElement>(sel)).filter((x): x is HTMLElement => !!x && x.getClientRects().length > 0).map((x) => Math.round(x.getBoundingClientRect().left - x.closest<HTMLElement>(rowSel)!.getBoundingClientRect().left))
      columns[k] = [...new Set(lefts)]
    }
    const overlaps: string[] = []
    for (const [i, r] of rows.entries()) {
      const kids = [...r.querySelectorAll<HTMLElement>(':scope > *')].filter((k) => k.getClientRects().length > 0 && getComputedStyle(k).position !== 'absolute')
      for (let a = 0; a < kids.length; a++) for (let b = a + 1; b < kids.length; b++) {
        const x = kids[a].getBoundingClientRect(), y = kids[b].getBoundingClientRect()
        const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top)
        if (w > 1 && h > 1) overlaps.push(`row ${i + 1}: ${(kids[a].className || kids[a].tagName).toString().split(' ')[0]} x ${(kids[b].className || kids[b].tagName).toString().split(' ')[0]}`)
      }
    }
    const last = rows.at(-1)
    let viewBottom = innerHeight
    if (last) {
      for (let p = last.parentElement; p; p = p.parentElement) {
        const cs = getComputedStyle(p)
        // a person can scroll only an auto or scroll box; a hidden or clipping one cuts what is under its edge
        if (/(auto|scroll)/.test(cs.overflowY)) p.scrollTop = p.scrollHeight
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowY)) viewBottom = Math.min(viewBottom, p.getBoundingClientRect().bottom)
      }
    }
    const lastBottom = last ? last.getBoundingClientRect().bottom : 0
    return { rows: rows.length, columns, overlaps: overlaps.slice(0, 30), lastReachable: !!last && lastBottom <= viewBottom + 1, lastBottom: Math.round(lastBottom), viewBottom: Math.round(viewBottom) }
  }, { rowSel, cols })
}
