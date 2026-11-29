// The harvester's manifest and the drop-in (plan row R27; R-43 and R-45): read once when the Held pane opens, each line's state from its own
// fields, the engine's sentences as sent, the drop-in on a named key with the manifest read again once after a live answer. Invented files.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, resetHtml } from '../../../__tests__/ww/_stubs'
import { click, fakeFetch, settle, type } from '../../../__tests__/ww/_setupFixtures'
import { PrimaryOwner } from '../../kit'
import { HarvestManifest, lineState } from '../HarvestManifest'

let m: ReturnType<typeof mount> | null = null
afterEach(() => { m?.unmount(); m = null; vi.unstubAllGlobals(); resetHtml(); document.body.innerHTML = '' })
async function open() { m = mount(<PrimaryOwner><HarvestManifest /></PrimaryOwner>); await settle() }
const LINE = { source: 'board_papers', key: 'a', title: 'Invented Paper A', url: 'https://papers.example.org/a.pdf', fetched: '', bytes: null, sha256: null, local: 'pointer only', paper_id: null, terms_note: 'Links are allowed.', rights: 'All rights reserved' }

describe('the harvester manifest', () => {
  it('read once on opening, each line with its source and a state from its own fields, the sentence as sent', async () => {
    const LINES = [
      { ...LINE, fetched: new Date(2026, 10, 27, 9, 5).toISOString() },
      { source: 'manual', key: 'b', title: 'invented-notes.pdf', url: '', fetched: new Date(2026, 10, 28, 10, 0).toISOString(), bytes: 20480, sha256: 'f'.repeat(64), local: 'C:/x.pdf', paper_id: 'p-1', terms_note: 'A file you downloaded yourself.', rights: 'yours to judge' },
    ]
    const f = fakeFetch({ 'GET /api/mission/harvest/manifest': [200, { state: 'live', reason: '1 file and 1 pointer on record.', items: LINES, count: 2 }] })
    await open()
    await settle()
    expect(f.calls.filter((c) => c.path.endsWith('/manifest'))).toHaveLength(1)
    expect(document.querySelector('[data-manifest-said]')!.textContent).toContain('1 file and 1 pointer on record.')
    const a = document.querySelector('[data-manifest-key="a"]')!
    expect(a.querySelector('[data-line-source]')!.textContent).toBe('From board_papers, 27 Nov 2026, 09:05')
    expect(a.querySelector('[data-line-what]')!.textContent).toBe('Pointer: a link on record; the site was not asked and no file is kept.')
    const b = document.querySelector('[data-manifest-key="b"]')!
    expect(b.querySelector('[data-line-source]')!.textContent).toContain('From a file you added yourself')
    expect(b.querySelector('[data-line-what]')!.textContent).toBe('On the paper desk: kept on this PC and read at the paper desk (20 KB).')
    expect(b.querySelector('[data-line-terms]')!.textContent).toBe('Rights: yours to judge. A file you downloaded yourself.')
  })

  it('an empty manifest is WAITING with its sentence and no line', async () => {
    fakeFetch({ 'GET /api/mission/harvest/manifest': [200, { state: 'waiting', reason: 'Nothing fetched or dropped yet.', items: [], count: 0 }] })
    await open()
    expect(document.querySelector('[data-manifest-said]')!.getAttribute('data-state')).toBe('waiting')
    expect(document.querySelector('[data-manifest-said]')!.textContent).toContain('Nothing fetched or dropped yet.')
    expect(document.querySelector('[data-manifest-key]')).toBeNull()
  })

  it('the drop-in: a named key, the path sent as typed, the manifest read again once after a live answer; a refusal as sent', async () => {
    let lines: unknown[] = []
    const f = fakeFetch({
      'GET /api/mission/harvest/manifest': () => [200, { state: lines.length ? 'live' : 'waiting', reason: lines.length ? '1 file and 0 pointers on record.' : 'Nothing fetched or dropped yet.', items: lines, count: lines.length }],
      'POST /api/mission/harvest/dropin': (b) => {
        if ((b as { path: string }).path.endsWith('.exe')) return [400, { detail: 'Only a PDF, a PowerPoint or a Word file can be read.' }]
        lines = [{ source: 'manual', key: 'c', title: 'invented.pdf', url: '', fetched: '', bytes: 1024, sha256: 'e'.repeat(64), local: 'C:/invented.pdf', paper_id: null, terms_note: 'A file you downloaded yourself.', rights: 'yours to judge' }]
        return [200, { state: 'live', reason: 'The file is on record and is being read at the paper desk.', entry: lines[0], job: { id: 'j-1' } }]
      },
    })
    await open()
    expect(document.querySelector('[data-key="dropin"]')!.getAttribute('aria-disabled')).toBe('true')
    const path = [...document.querySelectorAll<HTMLInputElement>('.su-hm-drop input')][0]
    type(path, 'C:/Downloads/invented.exe')
    await settle()
    click(document.querySelector('[data-key="dropin"]')!)
    await settle()
    expect(document.querySelector('[data-dropin-said]')!.textContent).toBe('Refused: Only a PDF, a PowerPoint or a Word file can be read.')
    expect(f.calls.filter((c) => c.path.endsWith('/manifest'))).toHaveLength(1)
    type(path, 'C:/Downloads/invented.pdf')
    await settle()
    click(document.querySelector('[data-key="dropin"]')!)
    await settle()
    expect(f.calls.filter((c) => c.method === 'POST').map((c) => c.body)).toEqual([{ path: 'C:/Downloads/invented.exe' }, { path: 'C:/Downloads/invented.pdf' }])
    expect(document.querySelector('[data-dropin-said]')!.textContent).toBe('The file is on record and is being read at the paper desk.')
    expect(f.calls.filter((c) => c.path.endsWith('/manifest'))).toHaveLength(2)
    expect(document.querySelector('[data-manifest-key="c"] [data-line-what]')!.textContent).toContain('On this PC')
  })

  it('a line with a hash and no paper is on this PC only; without a hash it is a pointer', () => {
    expect(lineState(LINE).word).toBe('Pointer')
    expect(lineState({ ...LINE, sha256: 'a'.repeat(64) }).word).toBe('On this PC')
    expect(lineState({ ...LINE, sha256: 'a'.repeat(64), paper_id: 'p-1', bytes: 2048 }).text).toBe('kept on this PC and read at the paper desk (2 KB)')
  })
})
