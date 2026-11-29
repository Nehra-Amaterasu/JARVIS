// The harvester's manifest and the drop-in (plan row R27; R-43, R-45), Setup > Harvester > Held, in a real browser with the harvest routes
// MOCKED to the shapes of routes_ww_harvest.py (invented files, hosts example.org). 1366x768 and 390x844, in the frame that hosts Setup.
//
//   export WW_SANDBOX_PORT=9061 WW_PREVIEW_PORT=5461 WW_SANDBOX_DIR="$TEMP/jarvis-ui-left-e2e"
//   node scripts/build-e2e.mjs && npx playwright test e2e/harvest-manifest.spec.ts --workers=1
//
// Pictures go to $TEMP/ui-left-shots (LEFT_SHOTS overrides).
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import type { Page, Route } from '@playwright/test'
import { expect as baseExpect, test } from './fixtures'

const expect = baseExpect.configure({ timeout: 15_000 })
const SHOTS = resolve(process.env.LEFT_SHOTS ?? resolve(tmpdir(), 'ui-left-shots'))
const SIZES = [{ w: 1366, h: 768 }, { w: 390, h: 844 }]
const B = '/api/mission/harvest'
const REFUSED = 'Only a PDF, a PowerPoint or a Word file can be read.'
const SRC = { id: 'board_papers', name: 'Invented board papers', kind: 'papers', rights: 'All rights reserved', terms_note: 'Links are allowed; copies are not.', hosts: ['papers.example.org'], needs_address: false, address: null, on: true, local_copy: false, reason: 'On: papers are links.' }
const POINTER = { source: 'board_papers', key: 'k1', title: 'Invented Signals end semester 2025', url: 'https://papers.example.org/sg-2025.pdf', fetched: '2026-11-27T09:05:00Z', bytes: null, sha256: null, local: 'pointer only', paper_id: null, terms_note: SRC.terms_note, rights: SRC.rights }

async function installMock(page: Page, calls: string[]) {
  const lines: Record<string, unknown>[] = [POINTER]
  await page.route(`**${B}/**`, async (route: Route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace(B, '')
    const method = req.method()
    const raw = req.postData() ?? ''
    calls.push(`${method} ${path} ${raw}`)
    const json = (data: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    if (path === '/queue') return json({ enabled: false, paused: false, state: 'off', queued: 0, fetching: 0, refused: 0, on_disk: 0, last_run: null, items: [] })
    if (path === '/sources') return json({ sources: [], not_used: [], pdf_reader: { available: true, note: 'PDF text is read with PyMuPDF.' }, paper_sources: [SRC] })
    if (path === '/manifest') {
      const files = lines.filter((l) => l.sha256).length
      return json({ state: 'live', reason: `${files} ${files === 1 ? 'file' : 'files'} and ${lines.length - files} ${lines.length - files === 1 ? 'pointer' : 'pointers'} on record.`, source: "the harvester's manifest", items: [...lines].reverse(), count: lines.length })
    }
    if (path === '/dropin') {
      const b = JSON.parse(raw) as { path: string }
      if (!/\.pdf$/i.test(b.path)) return json({ detail: REFUSED }, 400)
      const entry = { source: 'manual', key: 'f1', title: b.path.split(/[\\/]/).pop(), url: '', fetched: '2026-11-29T10:00:00Z', bytes: 40960, sha256: 'e'.repeat(64), local: b.path, paper_id: null, terms_note: 'A file you downloaded yourself.', rights: 'yours to judge' }
      lines.push(entry)
      return json({ state: 'live', reason: 'The file is on record and is being read at the paper desk.', source: "the harvester's manifest", entry, job: { id: 'j1' } })
    }
    return json({ detail: 'No such route in the mock.' }, 404)
  })
}

async function openHeld(page: Page, baseURL: string | undefined, narrow: boolean) {
  const res = await fetch(baseURL!).catch(() => null)
  test.skip(!res || !res.ok, 'dist-e2e is not built; run `node scripts/build-e2e.mjs` first')
  // Setup is reached through the Well Wisher frame's own Setup tab (as e2e/paper-sources.spec.ts does: no shell opens it yet)
  await page.goto('/#t=ww-e2e&shell=off')
  await page.getByText('Study', { exact: true }).first().click()
  await expect(page.locator('.ww-frame [role="tab"]').first()).toBeVisible({ timeout: 20_000 })
  await page.mouse.click(8, 8)
  await page.keyboard.press('Alt+6')
  await expect(page.locator('[data-page="setup"]')).toBeVisible({ timeout: 20_000 })
  // the older frame's side panels lie over the page at 390 px (not this screen's; paper-sources.spec.ts does the same)
  if (narrow) await page.addStyleTag({ content: '.ww-left, .ww-right { display: none !important; }' })
  await page.locator('[data-index="harvester"]').click()
  await page.locator('#su-harvester').getByRole('radio', { name: 'Held' }).click()
  await expect(page.locator('[data-component="harvest-manifest"]')).toBeVisible()
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    const root = document.querySelector('[data-component="harvest-manifest"]')!
    const rr = root.getBoundingClientRect()
    for (const el of root.querySelectorAll('button, input')) {
      const b = el.getBoundingClientRect()
      if (b.width > 1 && (b.height < 43.5 || b.width < 43.5)) out.push(`target ${el.tagName} ${Math.round(b.width)}x${Math.round(b.height)}`)
    }
    for (const el of root.querySelectorAll('*')) {
      const b = el.getBoundingClientRect()
      if (b.width <= 1 || el.closest('svg')) continue
      if (el.children.length === 0 && (el.textContent || '').trim() && parseFloat(getComputedStyle(el).fontSize) < 10.95) out.push(`small "${(el.textContent || '').trim().slice(0, 20)}"`)
      if (b.right > rr.right + 1) out.push(`wider than the pane: ${el.tagName}.${String(el.className).slice(0, 20)}`)
    }
    return out
  })
}

for (const { w, h } of SIZES) {
  test(`the Held pane at ${w}x${h}: the manifest as the engine sends it, a drop-in refused then taken`, async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    const calls: string[] = []
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.setViewportSize({ width: w, height: h })
    await installMock(page, calls)
    await openHeld(page, baseURL, w < 700)
    const pane = page.locator('[data-component="harvest-manifest"]')
    await expect(pane.locator('[data-manifest-said]')).toContainText('0 files and 1 pointer on record.')
    await expect(pane.locator('[data-manifest-key="k1"] [data-line-what]')).toHaveText('Pointer: a link on record; the site was not asked and no file is kept.')
    await expect(pane.locator('[data-manifest-key="k1"] [data-line-terms]')).toHaveText(`Rights: ${SRC.rights}. ${SRC.terms_note}`)
    expect(calls.filter((c) => c.startsWith('GET /manifest')).length, 'one read on opening').toBe(1)
    expect(await measure(page)).toEqual([])
    mkdirSync(SHOTS, { recursive: true })
    await pane.scrollIntoViewIfNeeded()
    await page.screenshot({ path: resolve(SHOTS, `harvest-held-${w}.png`) })

    const path = pane.getByLabel('Path of the file on this PC')
    await path.fill('C:/Invented/notes.exe')
    await pane.locator('[data-key="dropin"]').click()
    await expect(pane.locator('[data-dropin-said]')).toHaveText(`Refused: ${REFUSED}`)
    expect(calls.filter((c) => c.startsWith('GET /manifest')).length, 'a refusal reads nothing again').toBe(1)
    await path.fill('C:/Invented/signals-2024.pdf')
    await pane.locator('[data-key="dropin"]').click()
    await expect(pane.locator('[data-dropin-said]')).toHaveText('The file is on record and is being read at the paper desk.')
    await expect(pane.locator('[data-manifest-key="f1"] [data-line-what]')).toContainText('On this PC')
    await expect(pane.locator('[data-manifest-said]')).toContainText('1 file and 1 pointer on record.')
    expect(calls.filter((c) => c.startsWith('GET /manifest')).length, 'read again once after the drop-in').toBe(2)
    const n = calls.length
    await page.waitForTimeout(3000)
    expect(calls.length, 'nothing is asked on a timer').toBe(n)
    expect(await measure(page)).toEqual([])
    await page.screenshot({ path: resolve(SHOTS, `harvest-held-after-${w}.png`) })
    expect(errors).toEqual([])
  })
}
