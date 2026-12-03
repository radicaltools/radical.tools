import { test, expect, fixture, DOC_ID } from '../../support/fixtures'

// The Hierarchy view (a treemap), drilled into an element: getting back out
// is as easy as getting in. Esc, Backspace and ↑ Up each go one level up,
// to the parent of what the view is drilled into.

test('Esc, Backspace and Up each take a drilled hierarchy view one level up, to the parent', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  // The API holds a component, so the view can be drilled into it: All › Bookstore › API.
  doc.nodes.push({ id: 'orders', type: 'component', label: 'Orders', description: '', technology: '', parentId: 'api', x: 40, y: 80, width: 200, height: 100, collapsed: false, external: false })
  doc.views.push({ id: 'v-tree', name: 'Tree', kind: 'treemap', nodeIds: [], positions: {}, treemapFocusId: 'api' })
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-tree')
  const crumbs = page.locator('.tm-bc-item')
  const drilledInto = () => page.evaluate((k) => (JSON.parse(localStorage.getItem(k)!).views as Array<{ id: string; treemapFocusId?: string | null }>)
    .find((v) => v.id === 'v-tree')!.treemapFocusId ?? null, `radical-doc:${DOC_ID}`)
  await expect(crumbs).toHaveText(['All', 'Bookstore', 'API'])

  // Esc: from the API to the system that holds it.
  await page.keyboard.press('Escape')
  await expect(crumbs).toHaveText(['All', 'Bookstore'])
  await expect.poll(drilledInto).toBe('bookstore')

  // Backspace: from the system to the top, where there is no way up left.
  await page.keyboard.press('Backspace')
  await expect(crumbs).toHaveText(['All'])
  await expect(page.locator('.tm-bc-back')).toHaveCount(0)
  await expect.poll(drilledInto).toBeNull()

  // ↑ Up: drilled into the system again, the button goes back to the top.
  // (A double-click on the system's own strip, above the tiles of what it holds.)
  await page.locator('rect[data-id="bookstore"]').dblclick({ position: { x: 60, y: 8 } })
  await expect(crumbs).toHaveText(['All', 'Bookstore'])
  await page.locator('.tm-bc-back').click()
  await expect(crumbs).toHaveText(['All'])
  await expect.poll(drilledInto).toBeNull()
})
