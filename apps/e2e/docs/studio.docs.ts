import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { fixture } from '../support/fixtures'
import { ModelFolder } from '../support/folder'
import { SHOTS_DIR, calm, expect, test } from './shots'

// Every Studio screenshot of the manual, on the Fintech sample unless it says
// otherwise. One test per figure; its name is the file name. README's demo GIF
// and the social preview are at the end.

const SAMPLE = readFileSync(fileURLToPath(new URL('../../studio/src/renderer/src/store/fintechSampleData.json', import.meta.url)), 'utf8')
const ARCHITECTURE = fileURLToPath(new URL('../../../.radical/model/', import.meta.url))

// Bookstore, kept in a browser folder through the real File System Access API.
test('discussions', async ({ page, studio, shot }) => {
  await new ModelFolder(page).install()
  await studio.open('v-context', 'designer', 'docs-bookstore')
  await studio.ready()
  await menu(page, /Manage models/)
  await page.getByRole('button', { name: 'Actions for Bookstore' }).click()
  await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await expect(models.locator('.docmgr-badge.md')).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()
  await studio.node('customer').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Discuss', exact: true }).click()
  const panel = page.getByRole('dialog', { name: 'Customer', exact: true })
  await panel.getByLabel('Comment (Markdown supported)').fill('Should the customer receive a confirmation after the payment completes?')
  await panel.getByRole('button', { name: 'Post comment' }).click()
  await expect(panel.locator('.discussion-comment')).toHaveCount(1)
  await panel.getByRole('button', { name: 'Reply', exact: true }).click()
  await panel.getByLabel('Comment (Markdown supported)').fill('Yes — send it after the transaction commits, using an **idempotent event**.')
  await panel.getByLabel('Email (optional)').fill('reviewer@example.com')
  await panel.getByRole('button', { name: 'Post comment' }).click()
  await expect(panel.locator('.discussion-comment')).toHaveCount(2)
  await expect(page.locator('button[data-discussion-node="customer"]')).toBeVisible()
  await panel.locator('.discussion-content').evaluate((element) => { element.scrollTop = 0 })
  await panel.getByRole('heading', { level: 2 }).click()
  await shot('discussions')
})

/** A table row offers the same node discussion as the graph and wiki. */
test('discussions-table', async ({ page, studio, shot }) => {
  await new ModelFolder(page).install()
  await studio.open('v-table', 'designer', 'docs-bookstore')
  await studio.ready()
  await menu(page, /Manage models/)
  await page.getByRole('button', { name: 'Actions for Bookstore' }).click()
  await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await expect(models.locator('.docmgr-badge.md')).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()
  await studio.row('customer').click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Discuss', exact: true })).toBeVisible()
  await shot('discussions-table')
})

/** A few models kept in this browser, so Recent and the Models dialog have rows. */
async function seedModels(page: Page): Promise<void> {
  await page.addInitScript(([sample, bookstore, order]) => {
    if (localStorage.getItem('radical-docs-index')) return
    const docs = [
      { id: 'docs-sample', name: 'Fintech Banking Platform', source: 'ls', lastModified: Date.now() - 60_000, data: sample },
      { id: 'docs-bookstore', name: 'Bookstore', source: 'ls', lastModified: Date.now() - 3_600_000, data: bookstore },
      { id: 'docs-order', name: 'Order lifecycle', source: 'ls', lastModified: Date.now() - 86_400_000, data: order },
    ]
    localStorage.setItem('radical-docs-index', JSON.stringify({
      docs: docs.map(({ data: _data, ...meta }) => meta),
      activeId: 'docs-sample',
    }))
    for (const d of docs) localStorage.setItem(`radical-doc:${d.id}`, d.data)
  }, [SAMPLE, fixture('bookstore'), fixture('order-machine')] as const)
}

/** Open a view of the seeded sample (`docs-sample`). */
async function open(page: Page, view: string, mode = 'designer', extra = ''): Promise<void> {
  await page.goto(`/#/d/${encodeURIComponent('ls:docs-sample')}/m/${mode}/v/${view}${extra}`)
  await expect(page.locator('.app-layout')).toBeVisible()
  await settle(page)
}

/** Camera still, toasts gone. */
async function settle(page: Page): Promise<void> {
  const viewport = page.locator('.react-flow__viewport').first()
  let prev = ''
  for (let i = 0, stable = 0; i < 60 && stable < 3; i++) {
    const cur = (await viewport.count()) ? (await viewport.getAttribute('style')) ?? '' : ''
    stable = cur === prev ? stable + 1 : 0
    prev = cur
    await page.waitForTimeout(100)
  }
  await dismissToasts(page)
}

async function dismissToasts(page: Page): Promise<void> {
  const close = page.getByRole('button', { name: 'Dismiss notification' })
  // A toast still sliding in is not "stable": a click without a timeout
  // waited for it until the test ran out of time.
  while (await close.count()) await close.first().click({ timeout: 2000 }).catch(() => {})
  await expect(page.locator('.toast')).toHaveCount(0)
}

/** Picks `item` in Models (on the toolbar) or in the activity rail's
 *  Settings, which holds the metamodel editor, AI and Export too. */
async function menu(page: Page, item: RegExp | string): Promise<void> {
  const text = String(item)
  const rail = /Manage models|Import from Hub/.test(text) ? 'Models' : 'Settings'
  await page.getByRole('button', { name: rail, exact: true }).click()
  await page.getByRole('menu').getByRole('menuitem').or(page.getByRole('menu').getByRole('menuitemcheckbox')).filter({ hasText: item }).click()
}

test.beforeEach(async ({ page }) => {
  await seedModels(page)
})

test('welcome', async ({ page, shot }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'New model' })).toBeVisible()
  await shot('welcome')
})

// The Setup wizard at its Special key step, as Settings → Setup… opens it.
test('setup', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await menu(page, /^Setup…/)
  const wizard = page.getByRole('dialog', { name: 'Set up Radical Studio' })
  await wizard.getByRole('button', { name: 'Special key' }).click()
  await expect(wizard.getByRole('radiogroup', { name: 'Special key' })).toBeVisible()
  await shot('setup')
})

test('documents', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await menu(page, /Manage models/)
  await expect(page.getByRole('dialog', { name: 'Models' }).locator('.docmgr-item')).toHaveCount(3)
  await shot('documents')
})

test('designer', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await shot('designer')
})

test('properties', async ({ page, studio, shot }) => {
  await open(page, 'view-core')
  await studio.node('ctn-payments').locator('.c4-node-label').first().dblclick()
  await settle(page)
  await shot('properties')
})

test('mockups', async ({ page, studio, shot }) => {
  await open(page, 'view-screens')
  await studio.nodeByLabel('Review & FX Quote').first().dblclick()
  await settle(page)
  await shot('mockups')
})

test('views', async ({ page, shot }) => {
  await open(page, 'view-payments')
  await shot('views')
})

test('flow', async ({ page, shot }) => {
  await open(page, 'view-payflow')
  await shot('flow')
})

/** Explore from here on the bookstore's API, grown by API's + and saved as
 *  the view of type Explore "API context"; Web App's + menu open. */
test('explore', async ({ page, studio, shot }) => {
  await page.goto(`/#/d/${encodeURIComponent('ls:docs-bookstore')}/m/designer/v/v-containers`)
  await expect(page.locator('.app-layout')).toBeVisible()
  await settle(page)
  await studio.node('api').dblclick()
  await studio.properties.getByRole('button', { name: 'Explore', exact: true }).click()
  const api = page.getByRole('menu', { name: 'Add to API' })
  for (const text of ['reads/writes', 'charges card', 'calls']) await api.locator('.explore-menu-row', { hasText: text }).getByRole('checkbox').check()
  await api.getByRole('menuitem', { name: 'Show checked' }).click()
  await settle(page)
  await page.getByRole('button', { name: 'Save as view…' }).click()
  const form = page.getByRole('form', { name: 'Save as view' })
  await form.getByLabel('Name').fill('API context')
  await form.getByLabel('Folder').fill('Explorations')
  await form.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Explore: API context')).toBeVisible()
  await page.getByRole('button', { name: 'Fit All' }).click()
  await settle(page)
  await page.getByRole('button', { name: /^Show \d+ more related to Web App$/ }).click()
  await expect(page.getByRole('menu', { name: 'Add to Web App' })).toBeVisible()
  await page.mouse.move(1300, 860)
  await shot('explore')
})

/** The Processes view with a step selected: its actions in its type line and its properties card. */
test('warnier', async ({ page, shot }) => {
  await open(page, 'view-processes')
  await page.getByLabel('Warnier diagram').getByLabel('step Quote FX').dblclick()
  await settle(page)
  await shot('warnier')
})

/** The same process on a canvas, with the arrows from each step to the next. */
test('processes-canvas', async ({ page, shot }) => {
  await open(page, 'view-payment-process')
  await page.getByTitle(/^Zoom in/).click()
  await settle(page)
  await shot('processes-canvas')
})

test('hierarchy', async ({ page, shot }) => {
  await open(page, 'view-treemap')
  await page.getByLabel('Levels:').selectOption('all')
  await page.waitForTimeout(500)
  await shot('hierarchy')
})

test('table', async ({ page, shot }) => {
  await open(page, 'view-register')
  await expect(page.locator('.tv-chain-row.depth-0')).toHaveCount(3)
  await shot('table')
})

/** The Requirements Register's chain, open in its properties beside the table it gives. */
test('view-filter', async ({ page, shot }) => {
  await open(page, 'view-register')
  const card = page.locator('.lp-view-card', { hasText: 'Requirements Register' })
  await card.hover()
  await card.getByTitle('View properties').click()
  await expect(page.locator('.rp-pipeline .rp-level')).toHaveCount(3)
  await page.locator('.rp-pipeline').scrollIntoViewIfNeeded()
  await page.mouse.move(1300, 860)
  await shot('view-filter')
})

/** A view per element: New view → Components of a container makes one group in
 *  the list, open on a view of each container; Payments Service on the canvas. */
test('viewpoint-group', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await page.getByRole('button', { name: 'New view' }).click()
  await page.getByRole('menu', { name: 'New view' }).getByRole('menuitem', { name: /^Components of a container\s*Structure/ }).click()
  const back = page.locator('.left-panel .rp-slider.show-props .rp-back-btn')
  await back.click()
  const group = page.locator('.lp-view-group', { hasText: 'Components of a container' })
  await expect(group).toContainText('view per element')
  // Payments Service holds components; the group at the top of the list, its views under it.
  await page.getByRole('group', { name: 'Components of a container' }).locator('.lp-view-card', { hasText: 'Payments Service' }).click()
  await group.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await settle(page)
  await page.mouse.move(1300, 860)
  await shot('viewpoint-group')
})

test('matrix', async ({ page, shot }) => {
  await open(page, 'view-matrix')
  await shot('matrix')
})

test('wiki', async ({ page, shot }) => {
  await open(page, 'view-wiki', 'designer', '/f/ctn-payments')
  await shot('wiki')
})

test('search', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await page.keyboard.press('ControlOrMeta+p')
  await page.keyboard.type('Payment')
  await page.waitForTimeout(500)
  await shot('search')
})

test('find', async ({ page, shot }) => {
  await open(page, 'view-core')
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('service')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(900)
  await shot('find')
})

test('milestones', async ({ page, shot }) => {
  await open(page, 'view-payments', 'designer', '/s/snap-v2')
  await page.getByRole('tab', { name: 'Milestones' }).click()
  await settle(page)
  await shot('milestones')
})

test('viewer', async ({ page, shot }) => {
  await open(page, 'view-core', 'viewer')
  await shot('viewer')
})

test('presenter', async ({ page, shot }) => {
  // Presentations opened over Designer, where they are made.
  await open(page, 'view-ctx')
  await page.getByRole('button', { name: /^Presentations(,|$)/ }).click()
  await settle(page)
  await shot('presenter')
})

test('metamodel', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await menu(page, 'Metamodel editor')
  await expect(page.getByRole('dialog', { name: 'Metamodel editor' })).toBeVisible()
  await shot('metamodel')
})

test('metamodel-diagram', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await menu(page, 'Metamodel editor')
  const editor = page.getByRole('dialog', { name: 'Metamodel editor' })
  await editor.getByRole('tab', { name: 'Diagram' }).click()
  await editor.locator('.mmd-canvas').getByTestId('rf__node-requirement').click()
  await settle(page)
  await shot('metamodel-diagram')
})

test('hub-import', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await menu(page, 'Import from Hub…')
  const dialog = page.locator('[aria-label="Import from Hub"]')
  await expect(dialog.getByRole('button', { name: 'Add to Model' }).first()).toBeVisible({ timeout: 15_000 })
  await shot('hub-import')
})

test('concern-wizard', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  await menu(page, 'Import from Hub…')
  const dialog = page.locator('[aria-label="Import from Hub"]')
  const card = dialog.locator('li', { has: page.getByRole('heading', { name: 'Authentication', exact: true }) })
  await card.getByRole('button', { name: 'Add to Model' }).click({ timeout: 15_000 })
  const wizard = page.getByTestId('concern-wizard')
  await wizard.locator('.nw-step', { hasText: 'Review' }).click()
  await expect(wizard.getByTestId('concern-brings')).toBeVisible()
  await page.waitForTimeout(500)
  await shot('concern-wizard')
})

test('ai-settings', async ({ page, shot }) => {
  await open(page, 'view-ctx')
  // Radical Forge's hint names it too ("Needs an AI provider: AI providers… above").
  await menu(page, /^AI providers…/)
  await page.waitForTimeout(300)
  await shot('ai-settings')
})

/**
 * Radical Forge on the Bookstore model: its Description step with the view
 * structures (forge-views), then after its Requirements stage on the layer
 * canvases, the stages above (forge), and during its Domain model stage, which
 * asks before it fills a gap in the requirements and sharpens one
 * (forge-refinements).
 * The AI provider is scripted, as in tests/studio/forge.spec.ts.
 */
test('forge', async ({ page, shot }) => {
  await page.addInitScript(() => {
    localStorage.setItem('radical-ai-settings', JSON.stringify({
      enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: 'docs', baseUrl: '', model: '' } },
    }))
  })
  const requirements: Array<[string, Record<string, string>]> = [
    ['Reserve a book online', { ears_type: 'event-driven', trigger: 'a reader reserves an available book', action: 'hold one copy in the chosen shop for 48 hours' }],
    ['Tell the reader it is ready', { ears_type: 'event-driven', trigger: 'the shop puts the copy aside', action: 'send the reader a pick-up code' }],
    ['Release unclaimed copies', { ears_type: 'event-driven', trigger: 'a reservation is not collected within 48 hours', action: 'release the copy and tell the reader' }],
    ['One reservation per copy', { ears_type: 'ubiquitous', action: 'never hold one copy for two readers' }],
  ]
  // The id of a node the stage's model context lists, by its type and label.
  const idOf = (prompt: string, type: string, label: string): string =>
    new RegExp(`\\\\"id\\\\":\\\\"([^\\\\"]+)\\\\",\\\\"type\\\\":\\\\"${type}\\\\",\\\\"label\\\\":\\\\"${label}\\\\"`).exec(prompt)![1]
  // The domain model shows that a reservation can be cancelled, which no
  // requirement says, and gives the reservation a number to collect it by.
  const domain = (prompt: string): Array<{ name: string; input: Record<string, unknown> }> => [
    { name: 'add_node', input: { tempId: 'd', type: 'domain', label: 'Lending', properties: { kind: 'core' } } },
    { name: 'add_node', input: { tempId: 'e', type: 'entity', label: 'Reservation', parentId: 'd', properties: { kind: 'aggregate-root' } } },
    { name: 'propose_refinement', input: {
      reason: 'A reservation can be cancelled, which no requirement says, and it needs a number to be collected by.',
      changes: [
        { tool: 'add_node', input: { tempId: 'c', type: 'requirement', label: 'Cancel a reservation', properties: { ears_type: 'event-driven', trigger: 'a reader cancels a reservation', action: 'release the copy at once' } } },
        { tool: 'add_relation', input: { sourceId: 'c', targetId: idOf(prompt, 'need', 'Click & collect'), relationType: 'derives' } },
        { tool: 'update_node', input: { id: idOf(prompt, 'requirement', 'Reserve a book online'), properties: { action: 'hold one copy in the chosen shop for 48 hours under a reservation number' } } },
      ],
    } },
  ]
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    const body = route.request().postDataJSON() as { tools?: unknown[]; messages: unknown[] }
    const all = JSON.stringify(body.messages)
    const calls = !body.tools || all.includes('tool_result') ? []
      : /extract its functional requirements/.test(all)
        ? requirements.map(([label, properties], i) => ({ name: 'add_node', input: { tempId: `r${i}`, type: 'requirement', label, properties } }))
        : /ubiquitous language/.test(all) ? domain(all) : []
    const content = !body.tools ? [{ type: 'text', text: '[]' }]
      : calls.length ? calls.map((call, i) => ({ type: 'tool_use', id: `t${i}`, ...call }))
      : [{ type: 'text', text: 'Done.' }]
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ model: 'claude-haiku-4-5', content, stop_reason: content[0].type === 'tool_use' ? 'tool_use' : 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } }),
    })
  })
  // Forge writes into the Radical metamodel, which the fixture does not name.
  const bookstore = JSON.parse(fixture('bookstore'))
  bookstore.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await page.addInitScript((doc) => {
    if (sessionStorage.getItem('docs-forge')) return
    sessionStorage.setItem('docs-forge', '1')
    localStorage.setItem('radical-doc:docs-bookstore', doc)
  }, JSON.stringify(bookstore))
  await page.goto(`/#/d/${encodeURIComponent('ls:docs-bookstore')}/m/designer/v/v-context`)
  await expect(page.locator('.app-layout')).toBeVisible()
  await menu(page, 'Radical Forge…')
  await page.locator('.forge-textarea').fill('# Click & collect\n\nReaders reserve a book online and pick it up in the shop within two days.')
  // The view structure, with its viewpoints open, before the run starts.
  const views = page.getByRole('group', { name: 'Views' })
  await views.getByRole('button', { name: /^Customise…/ }).click()
  await page.mouse.move(1380, 860)
  await shot('forge-views')
  await views.getByLabel(/Layer canvases/).check()
  await page.getByRole('button', { name: 'Start with Requirements →' }).click()
  // The baseline concern packs are proposed first: no pack in this figure.
  const skip = page.getByRole('button', { name: 'Skip questions' })
  const generate = page.getByRole('button', { name: 'Generate requirements' })
  await expect(skip.or(generate).first()).toBeVisible()
  // Skipping the questions generates the stage; with none, Generate does.
  if (await skip.count()) await skip.click()
  else await generate.click()
  const arrange = page.locator('.forge-arrange')
  await expect(arrange).toContainText('Keep the 4 new elements')
  await arrange.getByRole('button', { name: 'Grid' }).click()
  await expect(arrange.getByRole('button', { name: '✓ Grid' })).toBeDisabled()
  // What the stage added, below the wizard rather than under it.
  await page.getByRole('button', { name: 'Fit All' }).click()
  await settle(page)
  await page.mouse.move(1380, 480)
  await page.mouse.down()
  await page.mouse.move(1380, 650, { steps: 10 })
  await page.mouse.up()
  await settle(page)
  await shot('forge')

  // The domain model would refine the requirements: it asks first, and the
  // step bar marks the stage while it waits.
  await page.getByRole('button', { name: 'Go to Domain model →' }).click()
  await page.getByRole('button', { name: 'Generate domain model' }).click()
  await expect(page.getByTestId('forge-proposal').locator('.forge-proposal-change')).toHaveCount(3)
  await page.mouse.move(1380, 860)
  await settle(page)
  await shot('forge-refinements')
  await page.getByTestId('forge-bar').getByRole('button', { name: 'Make this change' }).click()
  await expect(page.getByTestId('forge-refinements')).toContainText('Refined 2 elements of earlier stages')
})

/** The repository's own architecture model, with the test results `radical check` left beside it. */
test('inspector', async ({ page, shot }) => {
  const files: Record<string, string> = {}
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (name === '.DS_Store') continue
      if (statSync(path).isDirectory()) walk(path)
      else files[relative(ARCHITECTURE, path)] = readFileSync(path, 'utf8')
    }
  }
  walk(ARCHITECTURE)
  test.skip(!files['.state/test-results.json'] || !files['.state/measurements.json'], 'run npm run check:architecture and radical sense run first')
  delete files['.state/selection.json']
  // As in the repository: the model in .radical/model, beside it the
  // .radical/radical.json that binds the tests to its scenarios.
  for (const rel of Object.keys(files)) { files[`.radical/model/${rel}`] = files[rel]; delete files[rel] }
  files['.radical/radical.json'] = readFileSync(join(ARCHITECTURE, '../radical.json'), 'utf8')

  await page.addInitScript(() => {
    ;(window as unknown as { showDirectoryPicker: () => Promise<FileSystemDirectoryHandle> })
      .showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('architecture', { create: true })
  })
  await page.goto('/')
  await page.evaluate(async (all) => {
    const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('architecture', { create: true })
    for (const [rel, text] of Object.entries(all)) {
      let dir = root
      const parts = rel.split('/')
      for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true })
      const w = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable()
      await w.write(text)
      await w.close()
    }
  }, files)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  // The Inspector's button on the activity rail, above Settings.
  const inspector = page.locator('.activity-rail').getByRole('button', { name: /^Inspector(,|$)/ })
  await expect(inspector).toBeEnabled({ timeout: 20_000 })
  await inspector.click()
  await expect(page.locator('.insp-verdict')).toBeVisible()
  await settle(page)
  await shot('inspector')

  await page.getByRole('tab', { name: /^Implementation/ }).click()
  await expect(page.locator('.insp-funnel').first()).toBeVisible()
  await settle(page)
  await shot('inspector-implementation')

  // What the sensors measured, by metric, with the fitness functions that
  // read each value.
  await page.getByRole('tab', { name: /^Measurements/ }).click()
  await expect(page.getByTestId('insp-metric').first()).toBeVisible()
  await settle(page)
  await shot('inspector-measurements')

  // The verification path of the need it was built for: need, requirements,
  // scenarios and the tests with their results, in columns.
  await expect(page).toHaveURL(/\/i\/measurements/)
  await page.evaluate(() => { location.hash = `${location.hash}/tr/b77fe22f-9dc0-4e07-b355-65cb4647a412` })
  await expect(page.getByTestId('trace-panel')).toBeVisible()
  await expect(page.locator('.trace-line').first()).toBeAttached()
  await settle(page)
  await shot('inspector-path')
  await page.getByTestId('trace-panel').getByRole('button', { name: '← All paths' }).click()

  // Inspector settings (Settings → Inspector settings…) with one change that
  // loosens the gate, as the bar and the row show it.
  await page.locator('.activity-rail').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: /Inspector settings/ }).click()
  const baseline = page.getByRole('spinbutton', { name: 'Baseline of requirement-without-scenario' })
  await baseline.fill(String(Number(await baseline.inputValue()) + 9))
  await expect(page.locator('.insp-savebar')).toBeVisible()
  await settle(page)
  await shot('inspector-settings')
})

/** Opens the view whose card in the left panel says `name`, as a reader would. */
async function pickView(page: Page, name: string): Promise<void> {
  await page.locator('.lp-view-card', { hasText: name }).first().click()
  await settle(page)
}

function hasFfmpeg(): boolean {
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true } catch { return false }
}

/**
 * README's demo (screenshots/demo.gif): the sample's views one after another,
 * picked in the left panel, recorded and turned into a GIF by ffmpeg. Light only.
 */
test('demo', async ({ playwright, theme }, testInfo) => {
  test.skip(theme !== 'light', 'the README shows the light demo')
  test.skip(!hasFfmpeg(), 'needs ffmpeg on the PATH')
  test.setTimeout(180_000)
  const { viewport, deviceScaleFactor, locale, timezoneId, colorScheme, baseURL, userAgent } = testInfo.project.use
  const size = viewport ?? { width: 1440, height: 900 }
  const profile = await mkdtemp(join(tmpdir(), 'radical-demo-'))
  const videos = testInfo.outputPath('video')
  const context = await playwright.chromium.launchPersistentContext(profile, {
    headless: true, viewport, deviceScaleFactor, locale, timezoneId, colorScheme, baseURL, userAgent,
    recordVideo: { dir: videos, size },
  })
  const page = context.pages()[0] ?? await context.newPage()
  const started = Date.now()
  await page.addInitScript(() => { localStorage.setItem('radical-theme', 'light') })
  await seedModels(page)
  await open(page, 'view-ctx')
  await calm(page)
  const from = (Date.now() - started) / 1000

  await page.waitForTimeout(2500)
  await page.getByTestId('rf__node-sys-core').locator('.c4-node-label').first().click()
  await settle(page)
  await page.waitForTimeout(2500)
  for (const view of ['Core Banking', 'Payment Flow', 'Platform Hierarchy', 'Dependency Matrix', 'Requirements Register', 'Architecture Wiki']) {
    await pickView(page, view)
    await page.waitForTimeout(2800)
  }
  const video = page.video()
  await context.close()
  const webm = await video!.path()
  await rm(profile, { recursive: true, force: true })

  // 880 px wide like the README's <img>, 10 fps, one palette for the whole clip.
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y', '-ss', from.toFixed(2), '-i', webm,
    '-vf', 'fps=10,scale=880:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    `${SHOTS_DIR}demo.gif`,
  ])
})

/**
 * The GitHub repo's social preview and radical.tools' og:image
 * (apps/web/social-preview.png, 1280×640): the pitch beside Designer on the
 * sample in dark. Dark only.
 */
test('social-preview', async ({ page, theme }) => {
  test.skip(theme !== 'dark', 'the social preview is dark')
  await open(page, 'view-core')
  await calm(page)
  const studio = (await page.screenshot({ animations: 'disabled', caret: 'hide' })).toString('base64')

  // The site's own fonts (apps/web/fonts).
  const font = (name: string): string => readFileSync(new URL(`../../web/fonts/${name}.woff2`, import.meta.url)).toString('base64')
  await page.setViewportSize({ width: 1280, height: 640 })
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face { font-family: Inter; font-weight: 100 900; src: url(data:font/woff2;base64,${font('inter-latin')}) format('woff2') }
  @font-face { font-family: 'JetBrains Mono'; font-weight: 100 800; src: url(data:font/woff2;base64,${font('jetbrains-mono-latin')}) format('woff2') }
  * { box-sizing: border-box; margin: 0 }
  body { width: 1280px; height: 640px; overflow: hidden; font-family: Inter, sans-serif; color: #e8eaf6;
    background:
      radial-gradient(700px 420px at 100% 0%, rgba(110,168,255,.22), transparent 70%),
      linear-gradient(rgba(255,255,255,.035) 1px, transparent 1px) 0 0 / 32px 32px,
      linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px) 0 0 / 32px 32px,
      #0d0d1a; }
  .pitch { position: absolute; left: 80px; top: 88px; width: 540px }
  .logo { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 600; letter-spacing: -.01em }
  .logo em { font-style: normal; color: #6ea8ff }
  h1 { margin-top: 44px; font-size: 54px; line-height: 1.08; font-weight: 800; letter-spacing: -.035em }
  h1 span { color: #8ab8ff }
  p { margin-top: 24px; font-size: 21px; hyphens: none; line-height: 1.5; color: #b3b8d4 }
  .chips { display: flex; gap: 10px; margin-top: 28px }
  .chips span { padding: 7px 14px; border: 1px solid rgba(110,168,255,.35); border-radius: 999px; background: rgba(110,168,255,.1); font-size: 16px; font-weight: 600 }
  .foot { position: absolute; left: 80px; bottom: 56px; font: 500 18px 'JetBrains Mono', monospace; color: #e8eaf6 }
  .foot span { color: #8a90b0 }
  .shot { position: absolute; left: 650px; top: 86px; width: 900px; border-radius: 14px; overflow: hidden;
    border: 1px solid rgba(110,168,255,.35); box-shadow: 0 30px 80px rgba(0,0,0,.6), 0 0 0 6px rgba(110,168,255,.06) }
  .shot img { display: block; width: 100% }
</style></head><body>
  <div class="pitch">
    <div class="logo"><svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="#6ea8ff" stroke-width="3" stroke-dasharray="5 4"/><circle cx="20" cy="20" r="6" fill="#6ea8ff"/></svg><span>radical<em>.tools</em></span></div>
    <h1>Architecture as<br><span>one living model.</span></h1>
    <p>Open-source studio for C4 models, ADRs, fitness functions and requirements, with an AI co-architect.</p>
    <div class="chips"><span>C4</span><span>ADRs</span><span>Fitness functions</span><span>AI</span><span>MIT</span></div>
  </div>
  <div class="foot">studio.radical.tools <span>· free, in the browser</span></div>
  <div class="shot"><img src="data:image/png;base64,${studio}"></div>
</body></html>`)
  await calm(page)
  await page.screenshot({ path: join(SHOTS_DIR, '..', 'social-preview.png') })
})
