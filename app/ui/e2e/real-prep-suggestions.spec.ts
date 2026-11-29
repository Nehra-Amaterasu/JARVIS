// Papers without a subject on the Prepare face (L1, 28 Nov) against the engine's REAL routes in the seeded sandbox, NO mock: the rows
// are compared with R-01 (papers without a subject, solutions apart) and R-66 asked with apply false, and one press is checked through
// R-03 afterwards. 1366x768, v3. Only with WW_SANDBOX_SEED=study.
//
//   export WW_SANDBOX_PORT=9061 WW_PREVIEW_PORT=5461 WW_SANDBOX_DIR="$TEMP/jarvis-ui-left-e2e" WW_SANDBOX_SEED=study
//   node scripts/build-e2e.mjs && npx playwright test e2e/real-prep-suggestions.spec.ts --workers=1
//
// What the seed cannot show (28 Nov): no paper carries a model's `subject_suggestion` (the seed has no fixture model for R-66), so the
// model's row is covered only by the mocked e2e/prep-suggestions.spec.ts. The paper this spec sets is put back without a subject at the
// end, so real-prep.spec.ts (which runs after it in the same sandbox) still finds its three papers without one.
import { expect as baseExpect, test } from './fixtures'
import { NEEDS_SEED, SEEDED, engine, openApp, shot, watch } from './real-helpers'

const expect = baseExpect.configure({ timeout: 20_000 })
const P = '/api/mission/pyq'
test.skip(!SEEDED, NEEDS_SEED)

test('real routes: papers without a subject, each with its rule suggestion, one press through R-04', async ({ page, baseURL }) => {
  test.setTimeout(180_000)
  const w = watch(page)
  const papers = (await engine(`${P}/papers`)).body.items as any[]
  const loose = papers.filter((p) => !p.subject && p.role !== 'solution')
  const r66 = (await engine(`${P}/prep/subjects`, { body: { apply: false, use_model: false } })).body
  const c0 = (await engine(`${P}/prep`)).body
  const nameOf = (sid: string) => (c0.counts.by_subject as any[]).find((s) => s.subject === sid)?.name ?? sid
  console.log('R-01 loose:', JSON.stringify(loose.map((p) => [p.id, p.title, p.subject_suggestion ?? null])), 'R-66 items:', JSON.stringify(r66.items))
  expect(loose.length, 'the seed leaves papers without a subject').toBeGreaterThan(0)

  await openApp(page, baseURL, '#study/papers')
  await expect(page.locator('[data-component="paper-desk"]')).toBeVisible({ timeout: 25_000 })
  await page.getByRole('radio', { name: 'Prepare' }).click()
  const list = page.locator('[data-loose-list]')
  await expect(list.locator('[data-loose]')).toHaveCount(loose.length)
  await expect.soft(list.locator('[data-loose-count]'), 'R-01 count').toContainText(`${loose.length} ${loose.length === 1 ? 'paper has' : 'papers have'} no subject`)
  for (const p of loose) {
    const row = list.locator(`[data-loose="${p.id}"]`)
    await expect.soft(row.locator('[data-title]'), `R-01 title of ${p.id}`).toHaveText(p.title || p.filename || p.id)
    const it = (r66.items as any[]).find((x) => x.paper === p.id)
    if (it?.subject && ['course', 'code', 'name'].includes(it.rule)) {
      await expect.soft(row.locator('[data-suggestion]'), `R-66 suggestion of ${p.id}`).toContainText(`Suggested: ${nameOf(it.subject)}, by the rule`)
      await expect.soft(row.locator('[data-reason]'), `R-66 reason of ${p.id}`).toHaveText(`The rules' look: ${it.reason}`)
    }
  }
  expect(await list.getByRole('button', { name: /\ball\b/i }).count(), 'no accept-all').toBe(0)
  await list.scrollIntoViewIfNeeded()
  await shot(page, 'left-prep-suggestions-real')

  // one press on the first row with a one-press key: R-03 then carries that subject, and the counts on screen equal R-65 again
  const first = list.locator('[data-loose]').filter({ has: page.locator('[data-key="accept-suggestion"]') }).first()
  const pid = await first.getAttribute('data-loose')
  const sid = (r66.items as any[]).find((x) => x.paper === pid)?.subject
  expect(pid && sid, 'a row with a rule suggestion').toBeTruthy()
  await first.locator('[data-key="accept-suggestion"]').click()
  await expect(list.locator(`[data-loose="${pid}"]`)).toHaveCount(0)
  await expect.soft(list.locator('[data-loose-done]')).toContainText('Paper updated.')
  const after = (await engine(`${P}/papers/${pid}`)).body
  expect(after.paper.subject, 'R-03 carries the subject pressed').toBe(sid)
  const c1 = (await engine(`${P}/prep`)).body
  await expect.soft(page.locator('[data-said="counts"]'), 'R-65 read again after the press').toContainText(c1.reason)
  await expect.soft(page.locator('[aria-label="Totals"] [data-count="without_subject"] .prp-num')).toHaveText(String(c1.counts.without_subject))
  await shot(page, 'left-prep-suggestions-real-after')
  w.report('real-prep-suggestions')
  expect(w.seen.filter((s) => !s.startsWith('404')), 'no refusal or page error').toEqual([])

  // put the seed back as it was for the specs that follow
  const back = await engine(`${P}/papers/${pid}`, { method: 'PATCH', body: { subject: '' } })
  expect(back.status).toBe(200)
})
