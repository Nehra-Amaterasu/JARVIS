// The palettes of package K (src/shell/v3/palettes.ts, styles/design/v3/palettes.css) in a real Chromium, on the real app
// (dist-e2e built with VITE_LOOK_DEFAULT=off; the fragment look=v3 turns the look on; sandbox only, never the live app).
//
//   1. each palette by the fragment `palette=<name>`: the attribute lands on <html>, the tokens are the module's values;
//   2. the picker in More: pressing a palette applies it at once with NO reload, it survives a reload, and the per-project accent
//      switch shows only under amber;
//   3. on four real views (Core / Talk and Aankhen Senses / Presence dark, Day / Today and Study / Papers light), for every palette:
//      computed contrast of ink on the ground, the tray and a raised key, and of the label on the primary key; no gradient and no
//      tint on the ground and the trays (each tray is exactly the palette's tray colour); and a picture at 1366 x 768;
//   4. one contact sheet per view: the six palettes of that view in one labelled image.
//
//   node scripts/build-e2e.mjs
//   WW_SANDBOX_PORT=9041 WW_PREVIEW_PORT=5441 WW_SANDBOX_DIR="$TEMP/jarvis-ui-pal-e2e" npx playwright test e2e/palettes.spec.ts --workers=1
// Pictures go to $TEMP/ui-pal-shots (PAL_SHOTS overrides), never into the repository.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { build } from 'vite'
import { expect, test } from '@playwright/test'
import { DEFAULT_PALETTE, PALETTE_IDS, PALETTE_NAME, paletteById, type PaletteId } from '../src/shell/v3/palettes'

const SHOTS = resolve(process.env.PAL_SHOTS ?? join(tmpdir(), 'ui-pal-shots'))
const ONLY = (process.env.PAL_ONLY ?? '').split(',').filter(Boolean) as PaletteId[]
const RUN: readonly PaletteId[] = ONLY.length ? ONLY : PALETTE_IDS
const VIEWS = [
  { id: 'core-talk', hash: '#core/talk', ground: 'dark', title: 'JARVIS, Core / Talk' },
  { id: 'senses-presence', hash: '#senses/presence', ground: 'dark', title: 'Aankhen, Senses / Presence' },
  { id: 'day-today', hash: '#day/today', ground: 'light', title: 'Well Wisher, Day / Today' },
  { id: 'study-papers', hash: '#study/papers', ground: 'light', title: 'Well Wisher, Study / Papers' },
] as const
const viewOf = (hash: string) => hash.replace(/^#/, '').split('/').pop()!

async function openApp(page: Page, baseURL: string | undefined, hash: string, extra = '') {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
  // from a blank page, so a new fragment is a new load (a goto that changes only the fragment is not one)
  await page.goto('about:blank')
  await page.goto(`/#t=ww-e2e&shell=v2&look=v3${extra}`)
  await expect(page.locator('.s3')).toBeVisible({ timeout: 15_000 })
  await page.evaluate((h) => { location.hash = h }, hash)
  await expect(page.locator('.s2-page')).toHaveAttribute('data-view', viewOf(hash))
}

/** Read in the page: the root's palette tokens, the ground, every tray and key, and the contrast pairs, from computed colours. */
async function readView(page: Page) {
  return page.evaluate(() => {
    const lin = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    const L = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
    const ratio = (a: number[], b: number[]) => (Math.max(L(a), L(b)) + 0.05) / (Math.min(L(a), L(b)) + 0.05)
    const parse = (s: string) => {
      const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(s)
      return m ? { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) } : null
    }
    const over = (fg: number[], a: number, bg: number[]) => fg.map((c, i) => c * a + bg[i] * (1 - a))
    const root = document.documentElement
    const probe = (value: string, host: Element = document.body) => {
      const s = document.createElement('span')
      s.style.color = value
      host.appendChild(s)
      const c = parse(getComputedStyle(s).color)
      s.remove()
      return c
    }
    const tok = (k: string) => getComputedStyle(root).getPropertyValue(k).trim()
    const groundEl = document.querySelector<HTMLElement>('.s3-ground')!
    const ground = parse(getComputedStyle(groundEl).backgroundColor)!
    const shell = document.querySelector<HTMLElement>('.s3')!
    const ink = probe('var(--ink)', shell)!.rgb
    const ink2 = probe('var(--ink2)', shell)!.rgb
    const want = { tray: probe('rgb(var(--tray-rgb))', shell)!.rgb, ground: probe('rgb(var(--ground-rgb))', shell)!.rgb }
    const bad: string[] = []
    for (const e of [groundEl, ...document.querySelectorAll<HTMLElement>('.s3-tray, .s3-body, .s3-spine, .s3-top, .s3-dock')]) {
      const cs = getComputedStyle(e)
      if (cs.backgroundImage !== 'none' && !e.matches('.s3-body')) bad.push(`${e.className}: background-image ${cs.backgroundImage.slice(0, 50)}`)
      const c = parse(cs.backgroundColor)
      if (!c || c.a === 0) continue
      const target = e.matches('.s3-tray') ? want.tray : want.ground
      // a tray is the palette's tray colour exactly, a ground the palette's ground: anything else is a tint laid on top
      if (c.rgb.some((v, i) => Math.abs(v - target[i]) > 1)) bad.push(`${e.className}: ${cs.backgroundColor} is not the palette's ${e.matches('.s3-tray') ? 'tray' : 'ground'} ${target.join(',')}`)
    }
    const g = over(ground.rgb, ground.a, [0, 0, 0])
    const tray = document.querySelector<HTMLElement>('.s3-tray')
    const tc = tray ? parse(getComputedStyle(tray).backgroundColor) : null
    const trayRgb = tc ? over(tc.rgb, tc.a, g) : want.tray
    const key = [...document.querySelectorAll<HTMLElement>('.s3-key, .v3-key:not([data-accent="true"])')].map((k) => parse(getComputedStyle(k).backgroundColor)).find((c) => c && c.a > 0.5)
    const primary = document.querySelector<HTMLElement>('.v3-key[data-accent="true"]')
    const pc = primary ? parse(getComputedStyle(primary).backgroundColor) : null
    const pl = primary ? parse(getComputedStyle(primary).color) : null
    return {
      palette: root.getAttribute('data-palette'),
      accent: tok('--accent'),
      bad,
      pairs: {
        'ink on ground': ratio(ink, g),
        'ink2 on ground': ratio(ink2, g),
        'ink on tray': ratio(ink, trayRgb),
        'ink2 on tray': ratio(ink2, trayRgb),
        ...(key ? { 'ink on raised': ratio(ink, key.rgb) } : {}),
        ...(pc && pl && pc.a > 0.5 ? { 'label on primary key': ratio(pl.rgb, pc.rgb) } : {}),
      } as Record<string, number>,
    }
  })
}

// one worker, file order: the contact sheets come last and read the pictures the tests before them wrote

test('the default palette applies when nothing is stored, and the fragment chooses and stores one', async ({ page, baseURL }) => {
  await openApp(page, baseURL, '#core/talk')
  await page.evaluate(() => localStorage.removeItem('app.palette'))
  await page.reload()
  await expect(page.locator('.s3')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('html')).toHaveAttribute('data-palette', DEFAULT_PALETTE)
  for (const id of RUN) {
    await openApp(page, baseURL, '#core/talk', `&palette=${id}`)
    await expect(page.locator('html')).toHaveAttribute('data-palette', id)
    const want = id === 'amber' ? '#edaa3a' : paletteById(id)!.dark.accent
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())).toBe(want)
    expect(await page.evaluate(() => localStorage.getItem('app.palette'))).toBe(id)
  }
  await page.evaluate(() => localStorage.removeItem('app.palette'))
})

test('the picker in More applies a palette at once, with no reload, and keeps it for the next start', async ({ page, baseURL }) => {
  await openApp(page, baseURL, '#core/talk', '&palette=amber')
  await page.evaluate(() => { (window as unknown as { __noReload: number }).__noReload = 42 })
  const more = page.locator('.s3-morewrap > button')
  await more.click()
  const group = page.getByRole('radiogroup', { name: 'PALETTE' })
  await expect(group.getByRole('radio')).toHaveCount(PALETTE_IDS.length)
  // the per-project accent is amber's scheme only
  await expect(page.locator('[data-switch="accent"]')).toBeVisible()
  for (const id of PALETTE_IDS) {
    const radio = group.getByRole('radio', { name: PALETTE_NAME[id] })
    // each option names itself and shows its four swatches
    await expect(radio.locator('.s3-pal-strip i')).toHaveCount(4)
    await radio.click()
    await expect(page.locator('html')).toHaveAttribute('data-palette', id)
    await expect(radio).toHaveAttribute('aria-checked', 'true')
    const want = id === 'amber' ? '#edaa3a' : paletteById(id)!.dark.accent
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())).toBe(want)
    await expect(page.locator('[data-switch="accent"]')).toHaveCount(id === 'amber' ? 1 : 0)
  }
  // no reload happened: the marker set before the first press is still there
  expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(42)
  // the arrow keys walk the group and choose, as a radio set does
  const last = PALETTE_IDS[PALETTE_IDS.length - 1]
  await group.getByRole('radio', { name: PALETTE_NAME[last] }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('html')).toHaveAttribute('data-palette', PALETTE_IDS[0])
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('html')).toHaveAttribute('data-palette', last)
  expect(await page.evaluate(() => localStorage.getItem('app.palette'))).toBe(last)
  // kept for the next start: a new load with no palette in the fragment opens on the chosen palette
  await page.goto('about:blank')
  await page.goto('/#t=ww-e2e&shell=v2&look=v3')
  await expect(page.locator('.s3')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('html')).toHaveAttribute('data-palette', last)
  await page.evaluate(() => localStorage.removeItem('app.palette'))
})

for (const id of RUN) {
  test(`${id}: four real views, pictured, readable, with no gradient or tint on the ground and trays`, async ({ page, baseURL }) => {
    test.setTimeout(150_000)
    mkdirSync(SHOTS, { recursive: true })
    const errs: string[] = []
    page.on('pageerror', (e) => errs.push(e.message))
    await openApp(page, baseURL, VIEWS[0].hash, `&palette=${id}`)
    const report: Record<string, unknown> = {}
    for (const v of VIEWS) {
      await page.evaluate((h) => { location.hash = h }, v.hash)
      await expect(page.locator('.s2-page')).toHaveAttribute('data-view', viewOf(v.hash))
      await expect(page.locator('.s3')).toHaveAttribute('data-ground', v.ground)
      await page.mouse.move(1362, 4)
      await page.waitForTimeout(1300)
      await page.screenshot({ path: join(SHOTS, `${id}-${v.id}.png`) })
      const r = await readView(page)
      report[v.id] = r
      expect(r.palette).toBe(id)
      expect(r.bad, `${id} ${v.id}: gradient or tint`).toEqual([])
      for (const [name, x] of Object.entries(r.pairs)) expect(x, `${id} ${v.id}: ${name}`).toBeGreaterThanOrEqual(4.5)
    }
    writeFileSync(join(SHOTS, `${id}-report.json`), JSON.stringify(report, null, 1))
    expect(errs).toEqual([])
  })
}

// ------------------------------------------------------------------------------------------------ the specimen (gallery v3/Palettes)

let bundle: Promise<{ js: string; css: string }> | null = null
/** The gallery, built in memory by Vite from e2e/bench/entry.tsx (as e2e/design-reset.spec.ts does): nothing is written near dist. */
function buildGallery() {
  bundle ??= (async () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
    const out = await build({
      root,
      configFile: false,
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': '"production"' },
      esbuild: { jsx: 'automatic' } as Record<string, unknown>,
      build: { write: false, minify: false, target: 'es2022', cssCodeSplit: false, lib: { entry: resolve(root, 'e2e/bench/entry.tsx'), formats: ['iife'], name: 'GalleryPage', fileName: 'gallery' } },
    })
    const outputs = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : []))
    let js = ''
    let css = ''
    for (const o of outputs) {
      if (o.type === 'chunk') js += o.code
      else if (o.fileName.endsWith('.css')) css += typeof o.source === 'string' ? o.source : Buffer.from(o.source).toString('utf8')
    }
    return { js, css: css.replace(/html\[data-theme='(paper|indigo)'\]/g, "[data-ww-theme='$1']") }
  })()
  return bundle
}

for (const ground of ['dark', 'light'] as const) {
  test(`the specimen, ${ground} ground: every palette side by side, each panel drawn in its own palette`, async ({ page }) => {
    test.setTimeout(240_000)
    mkdirSync(SHOTS, { recursive: true })
    const { js, css } = await buildGallery()
    const safe = js.replace(/<\/script/gi, '<' + String.fromCharCode(92) + '/script')
    const doc = `<!doctype html><html lang="en" data-theme="clay-${ground}"><head><meta charset="utf-8"><title>palettes</title><style>${css}</style></head><body><div id="root"></div><script>${safe}</script></body></html>`
    await page.route('http://palettes.test/**', (route) => route.fulfill({ contentType: 'text/html', body: doc }))
    await page.setViewportSize({ width: 1600, height: 1000 })
    await page.goto(`http://palettes.test/?view=gallery&theme=${ground}`)
    await page.locator('[data-gallery]').waitFor()
    await page.locator('.gl-item[data-entry-id="v3/Palettes"]').click()
    await page.getByRole('radiogroup', { name: 'State' }).getByRole('radio', { name: new RegExp(`^${ground} ground$`) }).click()
    const sheet = page.locator(`[data-palettes-sheet="${ground}"]`)
    await sheet.waitFor()
    // lift the sheet out of the gallery's pane, so the picture is of the whole of it
    await sheet.evaluate((n) => {
      document.body.appendChild(n)
      const r = document.getElementById('root')
      if (r) r.style.display = 'none'
      document.body.style.cssText += ';margin:0;padding:1rem;height:auto;overflow:visible;background:#202020'
      document.documentElement.style.cssText += ';height:auto;overflow:visible'
    })
    const h = await sheet.evaluate((n) => n.getBoundingClientRect().height)
    await page.setViewportSize({ width: 1600, height: Math.min(9000, Math.ceil(h) + 40) })
    await page.waitForTimeout(500)
    await sheet.screenshot({ path: join(SHOTS, `specimen-${ground}.png`), animations: 'disabled' })
    for (const id of PALETTE_IDS) {
      const panel = page.locator(`[data-palette-panel="${id}-${ground}"]`)
      const got = await panel.evaluate((n) => ({ accent: getComputedStyle(n).getPropertyValue('--accent').trim(), primary: !!n.querySelector('.v3-key[data-accent="true"]'), lamps: n.querySelectorAll('.lamp, [data-lamp]').length }))
      const p = paletteById(id)
      expect(got.accent, `${id} ${ground}`).toBe(id === 'amber' ? (ground === 'dark' ? '#edaa3a' : '#8a5806') : p![ground].accent)
      expect(got.primary, `${id}: the one primary key`).toBe(true)
    }
  })
}

test('one contact sheet per view: the six palettes side by side, labelled', async ({ page }) => {
  test.setTimeout(120_000)
  for (const v of VIEWS) {
    const cells = PALETTE_IDS.filter((id) => existsSync(join(SHOTS, `${id}-${v.id}.png`)))
    test.skip(cells.length < 2, 'the pictures of the palettes are not there yet')
    const img = (id: string) => `data:image/png;base64,${readFileSync(join(SHOTS, `${id}-${v.id}.png`)).toString('base64')}`
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
      body{margin:0;background:#111;color:#eee;font:600 22px/1.2 system-ui,sans-serif;padding:24px}
      h1{margin:0 0 18px;font-size:26px} .g{display:grid;grid-template-columns:repeat(3,1fr);gap:22px}
      figure{margin:0} img{width:100%;display:block;border-radius:6px} figcaption{margin:10px 0 0;font-weight:600}
      figcaption span{font-weight:400;color:#bbb;font-size:17px;display:block;margin-top:4px}
    </style></head><body><h1>${v.title}, 1366 x 768</h1><div class="g">${cells
      .map((id) => `<figure><img src="${img(id)}"><figcaption>${PALETTE_NAME[id]}${id === DEFAULT_PALETTE ? ' (default)' : ''}<span>${id === 'amber' ? 'the reset of 28 Nov' : paletteById(id)!.idea}</span></figcaption></figure>`)
      .join('')}</div></body></html>`
    await page.setViewportSize({ width: 2400, height: 1200 })
    await page.setContent(html)
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(SHOTS, `sheet-${v.id}.png`), fullPage: true })
  }
})
