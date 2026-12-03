import { test, expect } from '../../support/fixtures'

// "Why this layout?" after the Ensemble (a view's auto-layout set to it):
// the report of the engines Smart Layout tried, which the toolbar offers
// once a layout was applied. Tidy's report (the moves it made) is checked
// in layout.spec.ts.

/** Six systems far apart on a view set to the Ensemble, related so that the lines cross as they stand. */
function tangled(): string {
  const at = (i: number) => ({ x: (i % 3) * 2400, y: Math.floor(i / 3) * 2400, width: 320, height: 200 })
  const nodes = Array.from({ length: 6 }, (_, i) =>
    ({ id: `n${i}`, type: 'system', label: `System ${i}`, description: '', technology: '', ...at(i), collapsed: false, external: false }))
  const pairs = [[0, 4], [1, 3], [1, 5], [2, 4], [0, 5], [2, 3]]
  const relations = pairs.map(([a, b], i) => ({ id: `r${i}`, sourceId: `n${a}`, targetId: `n${b}`, label: 'calls' }))
  const positions = Object.fromEntries(nodes.map((n, i) => [n.id, at(i)]))
  return JSON.stringify({ nodes, relations, views: [{ id: 'v-all', name: 'Systems', kind: 'static', nodeIds: nodes.map((n) => n.id), positions, layoutMode: 'ensemble', continuousLayout: false }] })
}

test('Why this layout? lists every candidate with its score, marks the winner, and tells crossings, planarity and annealing', async ({ page, studio }) => {
  test.slow()
  await studio.seedDocument(tangled())
  await studio.open('v-all')
  await expect(studio.nodes).toHaveCount(6)

  await studio.smartLayout()
  const button = page.getByTitle('Why this layout? — full ranking of every algorithm Smart Layout tried')
  await expect(button).toBeVisible()
  await button.click()
  const report = page.getByRole('dialog', { name: 'Smart Layout report' })
  await expect(report.locator('.smart-layout-report-title')).toHaveText('Why this layout?')

  // Every candidate: its name, composite score, rendered crossings and overdraws.
  const table = report.locator('.smart-layout-report-table')
  await expect(table.locator('thead th')).toHaveText(['Algorithm', 'Score', 'Cross', 'Draw'])
  const rows = table.locator('tbody tr')
  expect(await rows.count()).toBeGreaterThan(1)
  for (const cells of await rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')))) {
    expect(cells).toHaveLength(4)
    expect(cells[0].replace(/^★ /, '')).not.toBe('')
    for (const number of cells.slice(1)) expect(number).toMatch(/^\d+$/)
  }

  // The winner is marked, and named in the summary.
  const winner = table.locator('tbody tr.winner')
  await expect(winner).toHaveCount(1)
  const winnerName = (await winner.locator('td').first().textContent())!
  expect(winnerName).toMatch(/^★ \S/)
  const summary = report.locator('.smart-layout-report-sub')
  await expect(summary.first().locator('strong')).toHaveText(winnerName.replace(/^★ /, ''))
  // Crossings and overdraws before and after, and the planarity verdict.
  await expect(summary.first()).toHaveText(/crossings \d+ → \d+,\s*overdraws \d+ → \d+ · (planar|(near-planar|tangled) \(\d+\/\d+ edges cross\))$/)
  // What annealing did to the cost.
  await expect(summary.nth(1)).toHaveText(/^Simulated annealing: \d+ → \d+ cost\s+over \d+ iterations$/)
})
