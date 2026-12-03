import { test, expect, fixture, DOC_ID } from '../../support/fixtures'
import { HUB_PORT } from '../../playwright.config'

// Import from the Hub into an existing model. Studio reads the catalogue
// from hub.radical.tools; served here from this build's Hub.

/** Models → Import from Hub…, the pack's Add to Model: its wizard. */
async function packWizard(page: import('@playwright/test').Page, name: string): Promise<import('@playwright/test').Locator> {
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.locator('[aria-label="Import from Hub"]')
  await dialog.getByPlaceholder('Search concern packs…').pressSequentially(name)
  await dialog.locator('li', { has: page.getByRole('heading', { name, exact: true }) })
    .getByRole('button', { name: 'Add to Model' }).click()
  return page.getByTestId('concern-wizard')
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/hub\.radical\.tools\/hub\//, async (route) => {
    const local = `http://localhost:${HUB_PORT}` + new URL(route.request().url()).pathname
    const response = await route.fetch({ url: local })
    await route.fulfill({ response, headers: { ...response.headers(), 'content-type': 'application/json' } })
  })
})

test('a concept added from a Hub link in Viewer reaches the model', async ({ page, studio }) => {
  // The Hub's link lands in Viewer, a perspective for looking: Add to Model
  // said "imported" and drew it, but it went into what Viewer shows, was
  // never saved and was gone on the way to Designer. The import switches to
  // Designer first, as a Forge run does.
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await page.goto(`/?hub=concern-authentication#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/viewer/v/canvas`)
  await studio.ready()
  const before = (await studio.storedDoc()).nodes.length
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  // The link's pack opens in its wizard by itself; at its default answers:
  // the decisions for an identity provider and for the second factor.
  await page.getByTestId('concern-wizard').getByRole('button', { name: 'Add to model' }).click()
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before + 20)
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Designer/)
  expect(await studio.storedJson()).toContain('Users sign in through an identity provider')
  await studio.settle()
  expect((await studio.storedDoc()).nodes.length).toBe(before + 20)
})

test('a concept added from a Hub link in Presenter reaches the model, as from Viewer', async ({ page, studio }) => {
  // Presenter is a perspective for looking too: the pack was drawn there,
  // never saved, and gone in Designer.
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await page.goto(`/?hub=concern-authentication#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/presenter/v/canvas`)
  await studio.ready()
  const before = (await studio.storedDoc()).nodes.length
  // The Presentations place, over Viewer.
  await expect(page.getByRole('button', { name: /^Presentations(,|$)/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  await page.getByTestId('concern-wizard').getByRole('button', { name: 'Add to model' }).click()
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before + 20)
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Designer/)
  await studio.settle()
  expect((await studio.storedDoc()).nodes.length).toBe(before + 20)
})

test('a Hub link with no model open waits on the Welcome screen, and its import opens over the model picked', async ({ page, studio }) => {
  // F-0124: the Hub's Open in Studio link (no route) opened the import under
  // the Welcome screen, where it could not be clicked, and Escape closed it
  // unseen.
  await studio.seed()
  await page.goto('/?hub=concern-authentication')
  const welcome = page.locator('.welcome-overlay')
  await expect(welcome).toBeVisible()
  await expect(welcome.getByRole('status')).toContainText('From Radical Hub: Authentication waits to be imported.')
  await page.waitForTimeout(500)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await welcome.locator('.welcome-start-recent .msteps-row').first().click()
  await expect(welcome).toHaveCount(0)
  const wizard = page.getByTestId('concern-wizard')
  await expect(wizard).toBeVisible()
  // On top: a click in it reaches it.
  const box = (await wizard.boundingBox())!
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="concern-wizard"]'), [box.x + box.width / 2, box.y + 20])).toBe(true)
})

test('a Hub link waits across a reload of the Welcome screen until its import opens, and after that a reload asks nothing', async ({ page, studio }) => {
  // F-0170: the link was taken out of the address at once, so a reload of
  // the Welcome screen that said the pack waits forgot it.
  await studio.seed()
  await page.goto('/?hub=concern-authentication')
  const welcome = page.locator('.welcome-overlay')
  await expect(welcome.getByRole('status')).toContainText('Authentication waits to be imported.')
  await page.reload()
  await expect(welcome.getByRole('status')).toContainText('From Radical Hub: Authentication waits to be imported.')

  await welcome.locator('.welcome-start-recent .msteps-row').first().click()
  const wizard = page.getByTestId('concern-wizard')
  await expect(wizard).toBeVisible()
  // Opened: the link is done with, and a reload does not ask again.
  await expect.poll(() => new URL(page.url()).searchParams.has('hub')).toBe(false)
  await page.reload()
  await studio.ready()
  await page.waitForTimeout(500)
  await expect(wizard).toHaveCount(0)
  await expect(welcome).toHaveCount(0)
})

test('Import from Hub in Viewer showing a milestone offers the elements of the model the pack goes into', async ({ page, studio }) => {
  // F-0167: the wizard offered (and ticked) an element only the milestone
  // has; the import, Designer's edit of the live model, then bound the
  // pack's decisions to nothing, without a word.
  const box = { x: 0, y: 0, width: 200, height: 100, collapsed: false }
  const user = { ...box, id: 'user', type: 'person', label: 'Customer' }
  const web = { ...box, id: 'web', type: 'webapp', label: 'Storefront', x: 300 }
  const shop = { ...box, id: 'shopweb', type: 'webapp', label: 'Shop Web', x: 600 }
  const reach = (id: string, targetId: string) => ({ id, relationType: 'interacts', sourceId: 'user', targetId })
  await studio.seedDocument(JSON.stringify({
    metamodel: { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} },
    nodes: [user, shop],
    relations: [reach('r2', 'shopweb')],
    views: [{ id: 'v-main', name: 'Main', nodeIds: ['user', 'shopweb'], positions: {} }],
    sequences: [], presentations: [],
    // Storefront was deleted since v1.
    snapshots: [{ id: 'm1', name: 'v1', timestamp: Date.now() - 86400e3, nodes: { user, web, shopweb: shop }, relations: { r1: reach('r1', 'web'), r2: reach('r2', 'shopweb') } }],
  }))
  await studio.open('v-main', 'designer')
  await page.locator('.toolbar-mode-btn', { hasText: 'Viewer' }).click()
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  const v1 = page.locator('.lp-snap-card', { hasText: 'v1' }).first()
  if (!(await v1.isVisible())) await page.getByRole('tab', { name: 'Milestones' }).click()
  await v1.click()
  await expect(page).toHaveURL(/\/s\/m1/)
  await studio.settle()

  const wizard = await packWizard(page, 'Authentication')
  await expect(wizard.getByRole('checkbox', { name: /^Shop Web/ })).toHaveAttribute('aria-checked', 'true')
  await expect(wizard.getByRole('checkbox', { name: /^Storefront/ })).toHaveCount(0)
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard).toHaveCount(0)
  await studio.settle()
  const doc = await studio.storedDoc() as unknown as { nodes: Array<{ id: string }>; relations: Array<{ relationType: string; targetId: string }> }
  expect(doc.nodes.some((n) => n.id === 'web')).toBe(false)
  const constrained = doc.relations.filter((r) => r.relationType === 'constrains').map((r) => r.targetId)
  expect(constrained).toContain('shopweb')
  expect(constrained).not.toContain('web')
})

test('a concern pack is imported with its answers and bound to the element in one undo step', async ({ page, studio }) => {
  const box = { x: 0, y: 0, width: 200, height: 100, collapsed: false }
  await studio.seedDocument(JSON.stringify({
    metamodel: { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} },
    nodes: [
      { id: 'user', type: 'person', label: 'Customer', ...box, x: 40, y: 40 },
      { id: 'shop', type: 'system', label: 'Shop', ...box, x: 40, y: 260, width: 360, height: 220 },
      { id: 'web', type: 'webapp', label: 'Storefront', ...box, parentId: 'shop', x: 40, y: 60 },
      { id: 'admin', type: 'webapp', label: 'Back office', ...box, parentId: 'shop', x: 280, y: 60 },
    ],
    relations: [
      { id: 'u', sourceId: 'user', targetId: 'web', relationType: 'interacts', label: 'shops' },
      { id: 'a', sourceId: 'user', targetId: 'admin', relationType: 'interacts', label: 'manages' },
    ],
    views: [{ id: 'v-shop', name: 'Shop', kind: 'static', nodeIds: [], positions: {} }],
  }))
  await studio.open('v-shop')
  await studio.node('web').click()
  const before = (await studio.storedDoc()).nodes.length

  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.locator('[aria-label="Import from Hub"]')
  await dialog.getByPlaceholder('Search concern packs…').pressSequentially('Authentication')
  const card = dialog.locator('li', { has: page.getByRole('heading', { name: 'Authentication', exact: true }) })
  await card.getByRole('button', { name: 'Add to Model' }).click()

  // A wizard: where it applies first, the shop suggested since it covers
  // both web apps; any other element can be added from the list.
  const wizard = page.getByTestId('concern-wizard')
  const scope = wizard.getByRole('group', { name: 'Bind to' })
  await expect(scope.getByRole('checkbox')).toHaveCount(3)
  await expect(scope.getByRole('checkbox', { name: /^Shop.*Suggested/ })).toHaveAttribute('aria-checked', 'true')
  await expect(scope).toContainText('Covers 2: Back office, Storefront.')
  await expect(wizard).toContainText('2 of 2 covered')
  await expect(wizard.getByRole('checkbox', { name: 'Customer' })).not.toBeChecked()
  // Bound to the two web apps instead.
  await scope.getByRole('checkbox', { name: /^Shop/ }).click()
  await expect(wizard).toContainText('0 of 2 covered')
  // Bound to nothing it may still come in; the wizard says the check will list it.
  await expect(wizard.locator('.nw-missing')).toHaveText('Not bound: the check will list it until it is')
  await expect(wizard.getByRole('button', { name: 'Add to model' })).toBeEnabled()
  await scope.getByRole('checkbox', { name: /^Storefront/ }).click()
  await scope.getByRole('checkbox', { name: /^Back office/ }).click()
  await expect(wizard).toContainText('2 of 2 covered')
  const step = (title: string) => wizard.locator('.nw-step', { hasText: title })
  const brings = wizard.getByTestId('concern-brings')

  // One question a step, the answers as cards; the review says what they bring.
  await wizard.getByRole('button', { name: 'Next' }).click()
  await expect(wizard.locator('.nw-heading')).toHaveText('How do people sign in?')
  await wizard.getByRole('radio', { name: /^Our own user store/ }).click()
  await step('Review').click()
  await expect(brings).toContainText('8 requirements')
  await expect(brings).toContainText('Passwords stored as hashes')
  await step('Sign-in').click()
  await wizard.getByRole('radio', { name: /^An external identity provider/ }).click()
  await step('Second factor').click()
  await wizard.getByRole('radio', { name: /^The session alone/ }).click()
  // Which operations need it is no longer asked.
  await step('Details').click()
  await expect(wizard.getByLabel('How long may a session stay idle (minutes)?')).toBeVisible()
  await expect(wizard.getByLabel('Which operations need a second factor?')).toHaveCount(0)
  await step('Review').click()
  await expect(brings).toContainText('5 requirements')
  await expect(wizard.locator('.nw-heading')).toHaveText('What comes into 2 elements')
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard).toBeHidden()
  await expect(dialog).toBeHidden()

  // need + 5 requirements + 5 scenarios + 2 ADRs (sign-in, no step-up) + 4 fitness functions.
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before + 17)
  const doc = await studio.storedDoc() as unknown as {
    nodes: Array<{ id: string; type: string; status?: string; concern?: string }>
    relations: Array<{ sourceId: string; targetId: string; relationType?: string }>
  }
  const adr = doc.nodes.find((n) => n.type === 'adr')!
  expect(adr).toMatchObject({ status: 'accepted', concern: 'authentication' })
  const has = (type: string, from: string, to: string) => doc.relations.some((r) => r.relationType === type && r.sourceId === from && r.targetId === to)
  for (const app of ['web', 'admin']) {
    expect(has('constrains', adr.id, app)).toBe(true)
    for (const req of doc.nodes.filter((n) => n.type === 'requirement')) expect(has('satisfies', app, req.id)).toBe(true)
  }
  expect(has('constrains', adr.id, 'shop')).toBe(false)

  await studio.pane.click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before)
})

test('the import dialog filters concern packs by group, counts them and keeps its size', async ({ page, studio }) => {
  await studio.seed('bookstore')
  await studio.open('v-containers')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.locator('[aria-label="Import from Hub"]')
  const groups = dialog.getByRole('group', { name: 'Concern groups' })
  await expect(groups.locator('.hi-group-label')).toHaveText(['All', 'Secure by Design', 'API Guidelines', 'Architecture', 'Coding Standards', 'SDLC Standard', 'Tech Radar', 'Compliance', 'Operability & Reliability', 'UX & Accessibility'])
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toBeVisible()
  const all = await dialog.locator('h4').count()
  // All counts every pack, and each group as many as it lists.
  await expect(groups.getByRole('button', { name: /^All/ }).locator('.hi-group-count')).toHaveText(String(all))
  // Measured once the dialog has risen into place.
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const size = await dialog.boundingBox()
  const compliance = groups.getByRole('button', { name: /^Compliance/ })
  await compliance.click()
  await expect(compliance).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('heading', { name: 'Personal data', exact: true })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toHaveCount(0)
  await expect(compliance.locator('.hi-group-count')).toHaveText(String(await dialog.locator('h4').count()))
  // A group with fewer packs keeps the dialog's size.
  expect(await dialog.boundingBox()).toEqual(size)
  // Every card names its group.
  const cards = dialog.locator('h4')
  for (const name of await cards.allInnerTexts()) {
    await expect(dialog.locator('li', { has: page.getByRole('heading', { name, exact: true }) })).toContainText('Compliance')
  }
  // The counts follow the search.
  await dialog.getByPlaceholder('Search concern packs…').fill('Authentication')
  await groups.getByRole('button', { name: /^All/ }).click()
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toBeVisible()
  const shown = String(await dialog.locator('h4').count())
  expect(Number(shown)).toBeLessThan(all)
  await expect(groups.getByRole('button', { name: /^All/ }).locator('.hi-group-count')).toHaveText(shown)
})

test('several concern packs from a Hub link open their wizards one after another, each with its view', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await page.goto(`/?hub=concern-authentication,concern-secrets#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/designer/v/v-containers`)
  await studio.ready()
  const wizard = page.getByTestId('concern-wizard')
  await expect(wizard.locator('.nw-title')).toHaveText('Authentication')
  await expect(wizard.getByTestId('concern-position')).toHaveText('Pack 1 of 2')
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard.locator('.nw-title')).toHaveText('Secrets')
  await expect(wizard.getByTestId('concern-position')).toHaveText('Pack 2 of 2')
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(page.locator('[aria-label="Import from Hub"]')).toBeHidden()
  await expect.poll(async () => {
    const stored = await studio.storedDoc() as unknown as { nodes: Array<{ type: string; concern?: string }>; views: Array<{ name: string; folder?: string }> }
    return [[...new Set(stored.nodes.filter((n) => n.type === 'adr').map((n) => n.concern))].sort(), stored.views.filter((v) => v.folder === 'Concerns').map((v) => v.name).sort()]
  }).toEqual([['authentication', 'secrets'], ['Authentication', 'Secrets']])
})

test('a pack bound to an element inside a container opens its view as saved, the container holding it on the left', async ({ page, studio }) => {
  // F-0008: the view listed Web App without a place and placed Bookstore
  // without listing it: opening it laid all 16 pack elements out again,
  // Web App in the middle, and Bookstore was not drawn.
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  const wizard = await packWizard(page, 'Authentication')
  await expect(wizard.getByRole('group', { name: 'Bind to' }).getByRole('checkbox', { name: /^Web App/ })).toHaveAttribute('aria-checked', 'true')
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard).toBeHidden()

  type View = { id: string; name: string; folder?: string; nodeIds: string[]; positions: Record<string, { x: number; y: number }> }
  const packView = async () => ((await studio.storedDoc()) as unknown as { views: View[] }).views.find((v) => v.folder === 'Concerns')
  await expect.poll(async () => (await packView())?.nodeIds.length ?? 0).toBeGreaterThan(16)
  const saved = (await packView())!

  await studio.open(saved.id)
  await studio.settle()
  // Nothing it placed moves (the container may fit what it shows).
  const opened = (await packView())!
  for (const id of Object.keys(saved.positions).filter((id) => id !== 'bookstore')) {
    expect(opened.positions[id], id).toMatchObject({ x: saved.positions[id].x, y: saved.positions[id].y })
  }
  await expect(studio.node('bookstore')).toBeVisible()
  await expect(studio.node('web')).toBeVisible()
  expect(saved.nodeIds).toEqual(expect.arrayContaining(['bookstore', 'web']))
  for (const id of saved.nodeIds) expect(saved.positions[id], id).toBeDefined()
  // On the left of the pack's columns.
  const boxes = await studio.boxes()
  const packLeft = Math.min(...saved.nodeIds.filter((id) => !['bookstore', 'web'].includes(id)).map((id) => boxes[id].x))
  expect(boxes.bookstore.x + boxes.bookstore.width).toBeLessThan(packLeft)
})

test('a concern pack is not added to a model whose metamodel cannot hold it, and the wizard says why', async ({ page, studio }) => {
  // F-0009: on the C4 metamodel it came in all the same and validation
  // flagged its 16 elements of unknown type; the MCP server refuses it.
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-builtin', name: 'C4 (built-in)', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  const before = (await studio.storedDoc()).nodes.length
  const wizard = await packWizard(page, 'Authentication')
  await expect(wizard.getByRole('alert')).toHaveText(/^Cannot be added: the metamodel "C4[^"]*" has no type need, .*such as Radical$/)
  await expect(wizard.getByText(/^This model cannot take the pack: /)).toBeVisible()
  for (const button of await wizard.getByRole('button', { name: 'Add to model' }).all()) await expect(button).toBeDisabled()
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(wizard).toBeVisible()
  expect((await studio.storedDoc()).nodes.length).toBe(before)
})

test('a concern pack imported in a milestone brings its view with its elements: Discard takes it back, Propagate keeps it', async ({ page, studio }) => {
  // F-0010: the pack's view was saved into the live model before the
  // milestone question was answered, and stayed after Discard listing 22
  // elements that do not exist.
  type Doc = { nodes: Array<{ id: string }>; views: Array<{ id: string; name: string; folder?: string; nodeIds: string[] }> }
  await studio.openSample()
  const docId = studio.activeDocId()
  await studio.open('view-core', 'designer', docId)
  const stored = async () => await studio.storedDoc(docId) as unknown as Doc
  const lists = (doc: Doc) => doc.views.map((v) => [v.id, [...v.nodeIds].sort()])
  const before = await stored()
  const inV3 = async () => {
    const v3 = page.locator('.lp-snap-card', { hasText: 'v3' }).first()
    // The rail's tab closes its panel when it is open already.
    if (!(await v3.isVisible())) await page.getByRole('tab', { name: 'Milestones' }).click()
    await v3.click()
    await expect(page).toHaveURL(/\/s\//)
    await studio.settle()
    const wizard = await packWizard(page, 'Secrets')
    await wizard.getByRole('button', { name: 'Add to model' }).first().click()
    await page.locator('.milestone-modal').getByRole('button', { name: 'Continue editing (decide later)' }).click()
    await expect(wizard).toBeHidden()
  }
  // The canvas's milestone bar: Propagate, New milestone, Discard.
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first()

  await inV3()
  // Not decided yet: the live model's views are as they were.
  await page.waitForTimeout(1000)
  expect(lists(await stored())).toEqual(lists(before))
  await button('Discard').click()
  await expect(button('Discard')).toHaveCount(0)
  await page.waitForTimeout(1000)
  const discarded = await stored()
  expect(discarded.nodes.length).toBe(before.nodes.length)
  expect(lists(discarded)).toEqual(lists(before))

  await inV3()
  await button('Propagate').click()
  // The sample has concern packs of its own: Secrets comes after them.
  const concernViews = (doc: Doc) => doc.views.filter((v) => v.folder === 'Concerns').map((v) => v.name)
  await expect.poll(async () => concernViews(await stored())).toEqual([...concernViews(before), 'Secrets'])
  const propagated = await stored()
  const ids = new Set(propagated.nodes.map((n) => n.id))
  const view = propagated.views.find((v) => v.folder === 'Concerns' && v.name === 'Secrets')!
  expect(view.nodeIds.length).toBeGreaterThan(10)
  expect(view.nodeIds.filter((id) => !ids.has(id))).toEqual([])
})

test('the import dialog marks the packs made for another metamodel', async ({ page, studio }) => {
  // The packs are made for Radical's metamodel; this model has the plain C4 one.
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-builtin', name: 'C4 (built-in)', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.locator('[aria-label="Import from Hub"]')
  const card = dialog.locator('li.hi-pack', { has: page.getByRole('heading', { name: 'Authentication', exact: true }) })
  await expect(card.locator('.hi-warn')).toHaveText('Other metamodel')
  await expect(card.locator('.hi-warn')).toHaveAttribute('title', 'Made for the metamodel c4-ddd-governance-builtin')
  // Every pack listed is marked: all of them are made for that metamodel.
  const packs = await dialog.locator('li.hi-pack').count()
  expect(packs).toBeGreaterThan(1)
  await expect(dialog.locator('li.hi-pack .hi-warn')).toHaveCount(packs)
})

test('the import dialog marks a pack added in this session, and no pack made for the model\'s own metamodel', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  // Two packs from a Hub link: the dialog stays open under the second one's wizard.
  await page.goto(`/?hub=concern-authentication,concern-secrets#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/designer/v/v-containers`)
  await studio.ready()
  const dialog = page.locator('[aria-label="Import from Hub"]')
  const wizard = page.getByTestId('concern-wizard')
  // By its name, under the wizard too.
  const pack = (name: string) => dialog.locator('li.hi-pack', { has: page.locator('h4.hi-pack-name', { hasText: new RegExp(`^${name}$`) }) })
  await expect(wizard.locator('.nw-title')).toHaveText('Authentication')
  // Nothing added yet, and this model's metamodel is the packs' own.
  await expect(dialog.locator('li.hi-pack')).toHaveCount(2)
  await expect(dialog.locator('li.hi-pack.done')).toHaveCount(0)
  await expect(dialog.locator('li.hi-pack .hi-warn')).toHaveCount(0)

  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard.locator('.nw-title')).toHaveText('Secrets')
  // Authentication is marked as added; Secrets is still offered.
  await expect(dialog.locator('li.hi-pack.done')).toHaveCount(1)
  await expect(pack('Authentication')).toHaveClass(/\bdone\b/)
  await expect(pack('Authentication').locator('.hi-added')).toHaveText('Added')
  await expect(pack('Authentication').locator('button.hi-add')).toHaveCount(0)
  await expect(pack('Secrets')).not.toHaveClass(/\bdone\b/)
  await expect(pack('Secrets').locator('button.hi-add')).toHaveText('Add to Model')
})
