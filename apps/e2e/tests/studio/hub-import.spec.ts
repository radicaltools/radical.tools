import { test, expect, fixture, DOC_ID } from '../../support/fixtures'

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
  // the decision and its three rules.
  await page.getByTestId('concern-wizard').getByRole('button', { name: 'Add to model' }).click()
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before + 4)
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Designer/)
  expect(await studio.storedJson()).toContain('People sign in with an identity provider, over OpenID Connect')
  await studio.settle()
  expect((await studio.storedDoc()).nodes.length).toBe(before + 4)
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
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before + 4)
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Designer/)
  await studio.settle()
  expect((await studio.storedDoc()).nodes.length).toBe(before + 4)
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

test('the Welcome screen says how many packs wait when a Hub link brings a whole project\'s (A Hub link waits for a model)', async ({ page, studio }) => {
  await studio.seed()
  await page.goto('/?hub=concern-authentication,concern-secrets,concern-tests,concern-ci-cd')
  const welcome = page.locator('.welcome-overlay')
  await expect(welcome.getByRole('status')).toContainText('From Radical Hub: 4 packs wait to be imported. Open or create the model they go into.')
  await welcome.locator('.welcome-start-recent .msteps-row').first().click()
  await expect(page.getByRole('dialog', { name: 'Add packs from the Hub' }).getByRole('checkbox')).toHaveCount(4)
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
  await wizard.getByRole('radio', { name: /^An identity provider/ }).click()
  await step('Review').click()
  await expect(brings).toContainText('People sign in with an identity provider')
  await step('Sign-in').click()
  await wizard.getByRole('radio', { name: /^Our own accounts/ }).click()
  // A question answered in words is among the details.
  await step('Details').click()
  await wizard.getByLabel('Which operations need a second factor?').fill('refunds')
  await step('Review').click()
  await expect(brings).toContainText('People sign in with our own accounts')
  await expect(brings).toContainText('Its 3 rules, a fitness function each')
  await expect(brings).toContainText('confirmed in the last 5 minutes: refunds.')
  await expect(wizard.locator('.nw-heading')).toHaveText('What comes into 2 elements')
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard).toBeHidden()
  await expect(dialog).toBeHidden()

  // The decision and its three rules, nothing else.
  await expect.poll(async () => (await studio.storedDoc()).nodes.length).toBe(before + 4)
  const doc = await studio.storedDoc() as unknown as {
    nodes: Array<{ id: string; type: string; status?: string; concern?: string }>
    relations: Array<{ sourceId: string; targetId: string; relationType?: string }>
  }
  const adr = doc.nodes.find((n) => n.type === 'adr')!
  expect(adr).toMatchObject({ status: 'accepted', concern: 'authentication' })
  const has = (type: string, from: string, to: string) => doc.relations.some((r) => r.relationType === type && r.sourceId === from && r.targetId === to)
  for (const app of ['web', 'admin']) expect(has('constrains', adr.id, app)).toBe(true)
  const rules = doc.nodes.filter((n) => n.type === 'fitness-fn')
  expect(rules).toHaveLength(3)
  for (const rule of rules) expect(has('implements', rule.id, adr.id)).toBe(true)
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
  await expect(groups.locator('.hi-group-label')).toHaveText(['All', 'Code & Delivery', 'Security', 'Data', 'Operations', 'API & Interface'])
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toBeVisible()
  const all = await dialog.locator('h4').count()
  // All counts every pack, and each group as many as it lists.
  await expect(groups.getByRole('button', { name: /^All/ }).locator('.hi-group-count')).toHaveText(String(all))
  // Measured once the dialog has risen into place.
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const size = await dialog.boundingBox()
  const data = groups.getByRole('button', { name: /^Data/ })
  await data.click()
  await expect(data).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByRole('heading', { name: 'Personal data', exact: true })).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toHaveCount(0)
  await expect(data.locator('.hi-group-count')).toHaveText(String(await dialog.locator('h4').count()))
  // A group with fewer packs keeps the dialog's size.
  expect(await dialog.boundingBox()).toEqual(size)
  // Every card names its group.
  const cards = dialog.locator('h4')
  for (const name of await cards.allInnerTexts()) {
    await expect(dialog.locator('li', { has: page.getByRole('heading', { name, exact: true }) })).toContainText('Data')
  }
  // The counts follow the search.
  await dialog.getByPlaceholder('Search concern packs…').fill('Authentication')
  await groups.getByRole('button', { name: /^All/ }).click()
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toBeVisible()
  const shown = String(await dialog.locator('h4').count())
  expect(Number(shown)).toBeLessThan(all)
  await expect(groups.getByRole('button', { name: /^All/ }).locator('.hi-group-count')).toHaveText(shown)
})

test('several packs of a Hub link are chosen on one list and come in as one step, each with its view (Packs from a Hub link added at once)', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  doc.nodes.push({ id: 'vault', type: 'adr', label: 'Secrets live in the vault', status: 'accepted', concern: 'secrets', x: 0, y: 900, width: 200, height: 100 })
  await studio.seedDocument(JSON.stringify(doc))
  await page.goto(`/?hub=concern-authentication,concern-ci-cd,concern-dependencies,concern-secrets#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/designer/v/v-containers`)
  await studio.ready()
  const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
  const pick = (name: string) => list.getByRole('checkbox', { name, exact: true })
  const row = (name: string) => list.locator('li', { has: page.getByRole('checkbox', { name, exact: true }) })
  await expect(list.getByRole('checkbox')).toHaveCount(4)
  await expect(row('Authentication')).toContainText('People sign in with an identity provider, over OpenID Connect')
  await expect(row('Authentication')).toContainText('For Web App')
  await expect(pick('Secrets')).not.toBeChecked()
  await expect(row('Secrets')).toContainText('Decided in the model already: Secrets live in the vault')
  await pick('Dependencies').uncheck()

  // Another answer, in the pack's own wizard, which hands it back to the list.
  await list.getByRole('button', { name: 'Change CI/CD' }).click()
  const wizard = page.getByTestId('concern-wizard')
  await expect(wizard.getByRole('button', { name: 'Add to model' })).toHaveCount(0)
  await wizard.getByRole('button', { name: 'Next' }).click()
  await wizard.getByRole('radio', { name: /a second person has approved it/ }).click()
  await wizard.getByRole('button', { name: 'Use these answers' }).click()
  await expect(wizard).toHaveCount(0)
  await expect(list.getByRole('button', { name: 'Change CI/CD' })).toBeFocused()
  await expect(row('CI/CD')).toContainText('a second person has approved it')
  // Escape leaves the wizard alone, not the list and what is chosen on it.
  await list.getByRole('button', { name: 'Change CI/CD' }).click()
  await page.keyboard.press('Escape')
  await expect(wizard).toHaveCount(0)
  await expect(pick('Dependencies')).not.toBeChecked()

  await list.getByRole('button', { name: 'Add 2 packs' }).click()
  await expect(list).toBeHidden()
  await expect(page.getByText('2 packs are in the model, each with its view in the folder Concerns.')).toBeVisible()
  type Stored = { nodes: Array<{ id: string; type: string; concern?: string; decision?: string }>; views: Array<{ id: string; name: string; folder?: string; nodeIds: string[] }> }
  const stored = async (): Promise<Stored> => await studio.storedDoc() as unknown as Stored
  const concerns = async (): Promise<unknown> => {
    const d = await stored()
    return [d.nodes.filter((n) => n.type === 'adr').map((n) => n.concern).sort(), d.views.filter((v) => v.folder === 'Concerns').map((v) => v.name).sort()]
  }
  await expect.poll(concerns).toEqual([['authentication', 'ci-cd', 'secrets'], ['Authentication', 'CI/CD']])
  const after = await stored()
  expect(after.nodes.find((n) => n.concern === 'ci-cd')!.decision).toContain('a second person has approved it')
  // The view that was open lists nothing new.
  expect([...after.views.find((v) => v.id === 'v-containers')!.nodeIds].sort()).toEqual([...doc.views.find((v: { id: string }) => v.id === 'v-containers').nodeIds].sort())
  // One step, one Undo.
  await page.getByRole('button', { name: /^Undo/ }).click()
  await expect.poll(concerns).toEqual([['secrets'], []])
})

test('the packs that are on for the project are added from the import dialog together, those the model has decided on left out', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  doc.nodes.push({ id: 'vault', type: 'adr', label: 'Secrets live in the vault', status: 'accepted', concern: 'secrets', x: 0, y: 900, width: 200, height: 100 })
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.getByRole('dialog', { name: 'Import from Hub' })
  await dialog.getByRole('radio', { name: 'a prototype', exact: true }).check({ force: true })
  await dialog.getByRole('radio', { name: 'customers or anyone', exact: true }).check({ force: true })
  await expect(dialog.locator('li', { has: page.getByRole('heading', { name: 'Secrets', exact: true }) })).toContainText('In the model already: Secrets live in the vault')
  const on = await dialog.getByRole('region', { name: 'On for this project' }).locator('h4').allInnerTexts()
  expect(on).toContain('Secrets')
  await dialog.getByRole('button', { name: `Add all ${on.length - 1}…` }).click()
  const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
  await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(on.length - 1)
  // Closed, it is the dialog again.
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(dialog).toBeVisible()
})

for (const [model, own] of [['none', undefined], ['one of its own', { SIZE: 'small', USERS: 'makers', DATA: 'none', API: 'no', DOWNTIME: 'day' }]] as const) {
  test(`a Hub link brings the project profile with its packs to a model with ${model} (Profile handed from the Hub to Studio)`, async ({ page, studio }) => {
    const doc = JSON.parse(fixture('bookstore'))
    doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
    await studio.seedDocument(JSON.stringify(doc))
    if (own) {
      await page.addInitScript((profile) => {
        const key = 'radical-docs-index'
        const index = JSON.parse(localStorage.getItem(key)!) as { docs: Array<Record<string, unknown>> }
        localStorage.setItem(key, JSON.stringify({ ...index, docs: index.docs.map((d) => ({ profile, ...d })) }))
      }, own)
    }
    const profile = 'SIZE:team,USERS:public,DATA:none,API:no,DOWNTIME:day'
    await page.goto(`/?hub=concern-ci-cd,concern-tests&profile=${encodeURIComponent(profile)}#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/designer/v/canvas`)
    await studio.ready()
    const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
    await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(2)
    const said = page.getByText("The Hub's answers about the project are kept with this model")
    if (own) await expect(said).toHaveCount(0)
    else await expect(said).toBeVisible()
    // A pack comes with the answers the model's profile proposes.
    const second = list.locator('li', { hasText: 'a second person has approved it' })
    await expect(second).toHaveCount(own ? 0 : 1)
    // Kept with the model, and out of the address.
    expect(new URL(page.url()).search).toBe('')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Models', exact: true }).click()
    await page.getByText(/Import from Hub/).first().click()
    await expect(page.getByRole('region', { name: 'Project profile' })).toContainText(own ? 'Users: only the people who build it' : 'Size: one team · Users: customers or anyone')
  })
}

test('a Hub link with older packs offers those that took their place, each once, and names what the Hub no longer has (Old pack link followed)', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  for (const concern of ['secrets', 'personal-data']) doc.nodes.push({ id: concern, type: 'adr', label: `Our ${concern}`, status: 'accepted', concern, x: 0, y: 900, width: 200, height: 100 })
  await studio.seedDocument(JSON.stringify(doc))
  const at = `#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/designer/v/v-containers`
  await page.goto(`/?hub=concern-retention,concern-secrets,concern-data-classification,concern-eu-dora${at}`)
  await studio.ready()
  const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
  await expect(list.locator('.hi-pack-name')).toHaveText(['Personal data', 'Secrets'])
  await expect(list.getByRole('status')).toHaveText('The Hub no longer has “eu dora”.')
  // The model has decided on both: there is nothing to tick all of.
  await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(list.getByRole('button', { name: 'Tick all' })).toBeDisabled()

  // Nothing of the link is left: the catalogue, and why.
  await page.goto(`/?hub=concern-eu-dora${at}`)
  await studio.ready()
  const dialog = page.getByRole('dialog', { name: 'Import from Hub' })
  await expect(dialog.getByRole('status')).toHaveText('The Hub no longer has “eu dora”. These are the packs it has.')
  await expect(dialog.getByRole('heading', { name: 'Authentication', exact: true })).toBeVisible()
})

test('several packs added in a milestone say that their views wait for it to reach the model', async ({ page, studio }) => {
  await studio.openSample()
  await studio.open('view-core', 'designer', studio.activeDocId())
  const v3 = page.locator('.lp-snap-card', { hasText: 'v3' }).first()
  if (!(await v3.isVisible())) await page.getByRole('tab', { name: 'Milestones' }).click()
  await v3.click()
  await expect(page).toHaveURL(/\/s\//)
  await studio.settle()
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.getByRole('dialog', { name: 'Import from Hub' })
  await dialog.getByRole('button', { name: 'Keep these answers' }).click()
  await dialog.getByRole('button', { name: /^Add all \d+…$/ }).click()
  const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
  await list.getByRole('button', { name: 'Untick all' }).click()
  for (const box of [0, 1]) await list.locator('li', { hasNotText: 'in the model already' }).nth(box).getByRole('checkbox').check()
  await list.getByRole('button', { name: 'Add 2 packs' }).click()
  await expect(page.getByText('2 packs are in this milestone. Their views come into the folder Concerns when you propagate the milestone to the model.')).toBeVisible()
})

test('a pack bound to an element inside a container opens its view as saved, the container holding it on the left', async ({ page, studio }) => {
  // F-0008: the view listed Web App without a place and placed Bookstore
  // without listing it: opening it laid all the pack's elements out again,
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
  await expect.poll(async () => (await packView())?.nodeIds.length ?? 0).toBeGreaterThan(4)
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

test('the technology stack left empty comes in as proposed, and with what was typed as accepted (Stack left open, then written)', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  type Adr = { type: string; status?: string; decision?: string }
  const decisions = async () => ((await studio.storedDoc()) as unknown as { nodes: Adr[] }).nodes.filter((n) => n.type === 'adr' && n.decision?.startsWith('The system is built on'))
  const wizard = await packWizard(page, 'Technology stack')
  await expect(wizard.getByText('Not answered yet: it comes in as proposed')).toBeVisible()
  await wizard.getByRole('button', { name: 'Add to model' }).click()
  await expect(wizard).toBeHidden()
  await expect.poll(async () => (await decisions()).map((n) => n.status)).toEqual(['proposed'])

  const again = await packWizard(page, 'Technology stack')
  await again.getByRole('button', { name: 'Next' }).click()
  for (const name of [/^What is the frontend/, /^What is the backend/, /^Where is the data kept/, /^How do the parts talk/, /^What does it run on/]) await again.getByRole('textbox', { name }).fill('Our stack 1.0')
  await expect(again.getByText('Not answered yet: it comes in as proposed')).toBeVisible()
  await again.getByRole('textbox', { name: /^Why this stack\?/ }).fill('the team knows it')
  await expect(again.getByText('Not answered yet: it comes in as proposed')).toBeHidden()
  await again.getByRole('button', { name: 'Add to model' }).click()
  await expect.poll(async () => (await decisions()).map((n) => n.status).sort()).toEqual(['accepted', 'proposed'])
  expect((await decisions()).find((n) => n.status === 'accepted')!.decision).toContain('- **Backend:** Our stack 1.0')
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
  await expect(wizard.getByRole('alert')).toHaveText(/^Cannot be added: the metamodel "C4[^"]*" has no type adr, .*such as Radical$/)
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
  expect(view.nodeIds.length).toBeGreaterThan(3)
  expect(view.nodeIds.filter((id) => !ids.has(id))).toEqual([])
})

test('the import dialog asks the project profile once, keeps it with the model and lists the packs it switches on apart from the others (Profile answered once)', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  const open = async () => {
    await page.getByRole('button', { name: 'Models', exact: true }).click()
    await page.getByText(/Import from Hub/).first().click()
    return page.locator('[aria-label="Import from Hub"]')
  }
  let dialog = await open()
  const profile = () => dialog.getByRole('region', { name: 'Project profile' })
  const section = (title: string) => dialog.locator('.hi-section', { hasText: title })
  const pack = (name: string) => dialog.locator('li.hi-pack', { has: page.getByRole('heading', { name, exact: true }) })
  // Not answered yet: five questions, and one list of every pack.
  await expect(profile().locator('fieldset')).toHaveCount(5)
  await expect(section('Off for this project')).toHaveCount(0)
  await expect(pack('Accessibility')).not.toHaveClass(/\boff\b/)

  // The usual answers are there to be kept as they are; kept, they fold to one line.
  await profile().getByRole('button', { name: 'Keep these answers' }).click()
  await expect(profile()).toContainText('Size: one or two people · Users: only people in the organisation')
  await expect(profile().locator('fieldset')).toHaveCount(0)
  // The packs that are off stay in the list, below, with what would switch them on.
  await expect(section('On for this project')).toBeVisible()
  await expect(section('Off for this project')).toBeVisible()
  await expect(pack('Authentication')).not.toHaveClass(/\boff\b/)
  await expect(pack('Accessibility')).toHaveClass(/\boff\b/)
  await expect(pack('Accessibility')).toContainText('On when customers use it')
  await expect(pack('Accessibility').getByRole('button', { name: 'Add to Model' })).toBeEnabled()
  // One answer changes: its pack comes on.
  await profile().getByRole('button', { name: 'Change' }).click()
  await profile().getByRole('radio', { name: 'customers or anyone', exact: true }).check()
  await expect(pack('Accessibility')).not.toHaveClass(/\boff\b/)

  // Kept with the model: after a reload it is not asked again.
  await page.waitForTimeout(500)
  await page.reload()
  await studio.ready()
  dialog = await open()
  await expect(profile()).toContainText('Users: customers or anyone')
  await expect(profile().locator('fieldset')).toHaveCount(0)
  await expect(pack('Accessibility')).not.toHaveClass(/\boff\b/)
  await profile().getByRole('button', { name: 'Change' }).click()
  await expect(profile().getByRole('radio', { name: 'customers or anyone', exact: true })).toBeChecked()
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

test('the import dialog marks no pack made for the model\'s own metamodel', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await studio.open('v-containers')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  const dialog = page.locator('[aria-label="Import from Hub"]')
  await expect(dialog.locator('li.hi-pack').first()).toBeVisible()
  await expect(dialog.locator('li.hi-pack .hi-warn')).toHaveCount(0)
})

test('several packs for a model whose metamodel holds no decisions: said once, nothing to add', async ({ page, studio }) => {
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-builtin', name: 'C4 (built-in)', nodeTypes: {}, relationTypes: {} }
  await studio.seedDocument(JSON.stringify(doc))
  await page.goto(`/?hub=concern-authentication,concern-secrets#/d/${encodeURIComponent(`ls:${DOC_ID}`)}/m/designer/v/v-containers`)
  await studio.ready()
  const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
  await expect(list.getByRole('alert')).toContainText('This model cannot take the packs')
  await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(list.getByRole('button', { name: 'Add 0 packs' })).toBeDisabled()
})
