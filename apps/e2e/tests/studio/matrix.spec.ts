import { test, expect, fixture } from '../../support/fixtures'

// The relationship matrix: a cell per pair, filled where a relation is.

test.describe('the bookstore matrix', () => {
  test.beforeEach(async ({ studio }) => {
    const doc = JSON.parse(fixture('bookstore'))
    doc.views.push({ id: 'v-matrix', name: 'Matrix', kind: 'matrix', nodeIds: [], positions: {} })
    await studio.seedDocument(JSON.stringify(doc))
  })

  test('one click on a cell selects its relation, even when it was selected on another view', async ({ page, studio }) => {
    // The matrix removed a relation on a click when it was the one selected,
    // also when it had been selected on a canvas before the matrix opened.
    await studio.open('v-containers')
    await page.getByTestId('rf__edge-r2').locator('path').first().dblclick({ force: true })
    await expect(studio.properties.locator('.pp-type')).toHaveText(/relation/i)
    await page.locator('.lp-view-card', { hasText: 'Matrix' }).click()
    const cell = page.locator('.mx-cell.mx-has-rel[title*="calls"]')
    await cell.click()
    await page.waitForTimeout(800)
    expect((await studio.storedDoc()).relations.map((r) => r.id)).toContain('r2')
    // A second click on the same cell removes it, as the hint says.
    await cell.click()
    await expect.poll(async () => (await studio.storedDoc()).relations.map((r) => r.id)).not.toContain('r2')
  })

  // A dependency is recorded where it is analysed: a click on an empty cell
  // adds the relation, from the row's element to the column's. Only in
  // Designer: in Viewer the click adds nothing.
  test('a click on an empty cell adds a relation from the row element to the column element, in Designer only', async ({ page, studio }) => {
    await studio.open('v-matrix')
    const added = async () => (await studio.storedDoc()).relations
      .filter((r) => !['r1', 'r2', 'r3', 'r4'].includes(r.id)).map((r) => [r.sourceId, r.targetId])
    await page.getByRole('button', { name: 'Viewer', exact: true }).click()
    await page.locator('.mx-cell[title="Customer → Payment Provider"]').click()
    await page.waitForTimeout(800)
    expect(await added()).toEqual([])
    await page.getByRole('button', { name: 'Designer', exact: true }).click()
    await page.locator('.mx-cell[title="Create relation: Customer → Payment Provider"]').click()
    await expect.poll(added).toEqual([['customer', 'payments']])
    // The cell is filled, and the opposite one (Payment Provider's row, Customer's column) is still empty.
    await expect(page.locator('.mx-cell.mx-has-rel[title^="Customer → Payment Provider"]')).toHaveCount(1)
    await expect(page.locator('.mx-cell[title="Create relation: Payment Provider → Customer"]')).toHaveCount(1)
  })

  // Open point of runs 45 to 64: the popup of a cell with several relations
  // stayed under the cell, off the window near its bottom edge, and stayed
  // where it was while the matrix scrolled.
  test('the popup of a cell with several relations stays in the window, and goes when the matrix scrolls', async ({ page, studio }) => {
    await page.addInitScript(() => {
      const key = 'radical-doc:e2e-doc'
      const doc = JSON.parse(localStorage.getItem(key)!)
      if (doc.relations.some((r: { id: string }) => r.id === 'r3b')) return
      doc.relations.push({ id: 'r3b', sourceId: 'api', targetId: 'db', label: 'archives' })
      localStorage.setItem(key, JSON.stringify(doc))
    })
    await page.setViewportSize({ width: 1000, height: 420 })
    await studio.open('v-matrix')
    // API → Orders DB, two relations, near the bottom edge of the window.
    const cell = page.locator('.mx-cell.mx-has-rel', { hasText: '2' })
    const scroller = page.locator('.mx-scroll')
    await cell.click()
    const popup = page.locator('.mx-popup')
    await expect(popup).toBeVisible()
    await expect.poll(async () => {
      const box = (await popup.boundingBox())!
      return box.y >= 0 && box.y + box.height <= 420 && box.x >= 0 && box.x + box.width <= 1000
    }).toBe(true)
    await scroller.evaluate((el) => { el.scrollTop += 40; el.scrollLeft += 40; el.dispatchEvent(new Event('scroll')) })
    await expect(popup).toHaveCount(0)
  })
})

// Item 241's sweep: an empty cell where several relation types fit the pair
// added a relation with no type, which Validation flags. It asks which, as
// a relation drawn on the canvas does.
test('an empty cell where several relation types fit asks which', async ({ page, studio }) => {
  const n = (id: string, type: string, label: string, x: number) =>
    ({ id, type, label, description: '', technology: '', x, y: 0, width: 320, height: 200, collapsed: false, external: false })
  await studio.seedDocument(JSON.stringify({
    metamodel: { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} },
    nodes: [n('d1', 'domain', 'Ordering', 0), n('d2', 'domain', 'Billing', 400)],
    relations: [],
    views: [{ id: 'v-matrix', name: 'Matrix', kind: 'matrix', nodeIds: [], positions: {} }],
  }))
  await studio.open('v-matrix')
  await page.locator('.mx-cell[title="Create relation: Ordering → Billing"]').click()
  const popup = page.locator('.mx-popup')
  await expect(popup.getByRole('button')).toHaveText(['Depends on', 'Partners with'])
  await page.waitForTimeout(300)
  expect((await studio.storedDoc()).relations).toEqual([])
  await popup.getByRole('button', { name: 'Partners with' }).click()
  await expect.poll(async () => ((await studio.storedDoc()).relations as Array<{ sourceId: string; targetId: string; relationType?: string }>).map((r) => [r.sourceId, r.targetId, r.relationType]))
    .toEqual([['d1', 'd2', 'partnership']])
})

// A pair the metamodel has no relation type for (C4: a database starts no
// interaction with a person): the empty cell adds nothing, and says why.
test('an empty cell of a pair the metamodel allows no relation for adds nothing and says so', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.views.push({ id: 'v-matrix', name: 'Matrix', kind: 'matrix', nodeIds: [], positions: {} })
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-matrix')
  const before = (await studio.storedDoc()).relations.map((r) => r.id)
  expect(before).toEqual(['r1', 'r2', 'r3', 'r4'])
  // The row of Orders DB (a database), the column of Customer (a person).
  await page.locator('.mx-cell[title="Create relation: Orders DB → Customer"]').click()
  await expect(page.getByText('Relation not allowed: Database → Person.')).toBeVisible()
  // No type to pick, no relation drawn in the cell, none saved.
  await expect(page.locator('.mx-popup')).toHaveCount(0)
  await expect(page.locator('.mx-cell[title="Create relation: Orders DB → Customer"]')).toHaveCount(1)
  await page.waitForTimeout(800)
  expect((await studio.storedDoc()).relations.map((r) => r.id)).toEqual(before)
})
