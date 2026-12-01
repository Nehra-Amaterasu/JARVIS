// Two sentences that said something untrue on his real store on 30 Nov (plan 08 row V25, board request 34 items 3 and 4):
// the Coverage grid said "Drop the first paper here. Nothing on file yet" beside "49 papers on file", and a draft his switch let
// stand said "Accepted by you". Invented data.
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '../../../../__tests__/ww/_stubs'
import type { DraftRow, PyqClient } from '../../adapters/types'
import { draftRow } from '../../adapters/pyqExtras'
import { DraftsPanel, POLICY_STANDS } from '../DraftsPanel'
import { PaperDesk, EMPTY_DATA } from '../PaperDesk'
import { COPY } from '../copy'
import { NOW, PAPERS } from '../fixtures'

let m: ReturnType<typeof mount> | null = null
afterEach(() => { m?.unmount(); m = null })

describe('the Coverage grid with papers on file and no dot', () => {
  it('counts the papers and says what a dot needs; it does not ask for a first paper', () => {
    const papers = PAPERS.slice(0, 3).map((p) => ({ ...p, year: null }))
    m = mount(<PaperDesk data={{ ...EMPTY_DATA, state: 'live', reason: '', papers }} classic={false} now={NOW} />)
    const box = m.container.querySelector('[data-component="strata-empty"]')!
    expect(box.textContent).toContain('3 papers are on file, and no dot is drawn yet')
    expect(box.textContent).toContain(COPY.noDotsNote)
    expect(box.textContent).not.toContain(COPY.empty)
    expect(box.textContent).not.toContain('Nothing on file yet')
  })
  it('one paper is counted in the singular', () => {
    expect(COPY.noDots(1)).toBe('1 paper is on file, and no dot is drawn yet')
  })
})

const RAW = { id: 'd-7', subject: 'signals', unit: 2, topic: 'Sampling', text: 'State the sampling theorem.', marks: 5, status: 'accepted', origin: 'model-draft', question_id: 'q-7' }

describe('a draft that stands by his switch', () => {
  it('the mapper keeps the engine\'s accepted_by, and leaves it out when the engine sent none', () => {
    expect(draftRow({ ...RAW, accepted_by: 'policy' })?.acceptedBy).toBe('policy')
    expect(draftRow(RAW)).not.toHaveProperty('acceptedBy')
  })
  it('says the switch let it stand and nobody checked it, never "Accepted by you"', async () => {
    const rows = [draftRow({ ...RAW, accepted_by: 'policy' }), draftRow({ ...RAW, id: 'd-8' })] as DraftRow[]
    const client = { draftsList: async () => ({ state: 'live', reason: '', since: 1, data: rows }) } as unknown as PyqClient
    m = mount(<DraftsPanel client={client} subject="signals" defaultOpen />)
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    const byPolicy = m.container.querySelector('[data-draft="d-7"]')!
    expect(byPolicy.textContent).toContain(POLICY_STANDS)
    expect(byPolicy.textContent).not.toContain('Accepted by you')
    // the one he pressed Accept on still says so
    expect(m.container.querySelector('[data-draft="d-8"]')!.textContent).toContain('Accepted by you')
  })
})
