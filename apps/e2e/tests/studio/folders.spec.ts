import { expect, fixture } from '../../support/fixtures'
import { ModelFolder, test } from '../../support/folder'
import type { Page } from '@playwright/test'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { deserializeFromMdFolder, serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { MdFolderSession } from '@radical/common/formats/mdFolderSync'
import { serializeAgentActivity } from '@radical/common/formats/agentActivity'
import { diskFolderStorage } from '@radical/node-files/diskFolderStorage'

// Models persisted as a folder of Markdown files (web build: File System
// Access API over an OPFS directory, see support/folder.ts). Systems,
// containers and web apps get a directory with an _index.md, other elements a
// file: the bookstore fixture becomes nodes/customer.md,
// nodes/payment-provider/_index.md and nodes/bookstore/_index.md with
// api/_index.md, web-app/_index.md, orders-db.md.

let folder: ModelFolder

test.beforeEach(async ({ page, studio }) => {
  folder = new ModelFolder(page)
  await folder.install()
  await studio.seed()
  await studio.open('v-context')
  await expect(studio.nodes).toHaveCount(3)
})

async function openModels(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('menuitem', { name: /Manage models/ }).click()
  await expect(page.getByRole('dialog', { name: 'Models' })).toBeVisible()
}

/** Convert the seeded document to a folder through the Models dialog. */
async function saveAsFolder(page: Page): Promise<void> {
  await openModels(page)
  await page.getByRole('button', { name: 'Actions for E2E' }).click()
  await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await expect(models.locator('.docmgr-badge.md')).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()
}

/** The properties card's name field of the selected element. */
function labelField(page: Page) {
  return page.locator('.right-panel.open').getByLabel('Name', { exact: true })
}

async function rename(page: Page, from: string, to: string): Promise<void> {
  await expect(labelField(page)).toHaveValue(from)
  await labelField(page).fill(to)
  await labelField(page).press('Tab')
}

test('save as folder writes one Markdown file per element', async ({ page }) => {
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toEqual(expect.arrayContaining([
    'radical.md',
    'nodes/customer.md',
    'nodes/bookstore/_index.md',
    'nodes/bookstore/api/_index.md',
    'nodes/bookstore/web-app/_index.md',
    'nodes/bookstore/orders-db.md',
    'nodes/payment-provider/_index.md',
    'relations.json',
    '_layout.json',
  ]))
  const files = await folder.files()
  expect(files['radical.md']).toContain('radicalFormat: "md-folder"')
  expect(files['nodes/customer.md']).toContain('label: "Customer"')
  expect(files['nodes/customer.md']).toContain('Buys books online')
})

test('a folder-backed model survives a reload', async ({ page, studio }) => {
  await saveAsFolder(page)
  await studio.node('payments').dblclick()
  await rename(page, 'Payment Provider', 'Card Gateway')
  await expect.poll(() => folder.paths()).toContain('nodes/card-gateway/_index.md')

  await page.reload()
  await studio.ready()
  await expect(studio.node('payments')).toContainText('Card Gateway')
  await openModels(page)
  await expect(page.getByRole('dialog', { name: 'Models' }).locator('.docmgr-badge.md')).toBeVisible()
})

test('a deep link into a folder-backed model survives a reload', async ({ page, studio }) => {
  await saveAsFolder(page)
  // The folder loads after the first paint; the link must wait for it.
  await page.reload()
  await studio.ready()
  await expect(page).toHaveURL(/\/v\/v-context$/)
  await expect(studio.nodes).toHaveCount(3)

  await page.goto('/#/d/ls%3Ae2e-doc/m/presenter/v/v-containers/p/pres-main/play/1/sl/1')
  await page.reload()
  await studio.ready()
  await expect(page.getByText('2 / 2')).toBeVisible()
  await expect(page).toHaveURL(/\/p\/pres-main\/play\/1\/sl\/1$/)
})

test('the table sums up elements by their descriptions at once, and after an outside edit', async ({ page, studio }) => {
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/customer.md')
  // Read from the files, as a model opened from disk is.
  await studio.open('v-table')
  await page.reload()
  await studio.ready()
  const summary = (id: string) => studio.row(id).locator('.tv-cell-summary')
  await expect(summary('customer')).toHaveText('Buys books online')
  await expect(summary('payments')).toHaveText('Card payments')

  // A tool rewrites one file: the reload brings every description along.
  const file = (await folder.files())['nodes/customer.md']
  await folder.write('nodes/customer.md', file.replace('Buys books online', 'Reads books on the go'))
  await expect(summary('customer')).toHaveText('Reads books on the go', { timeout: 10_000 })
  await expect(summary('payments')).toHaveText('Card payments')

  // Quick Search finds an element by a word of its description.
  await page.locator('.quick-search-bar').getByPlaceholder(/^Search/).click()
  await page.keyboard.type('checkout UI')
  await expect(page.locator('.quick-search-item', { hasText: 'Web App' })).toBeVisible()
})

test('moving files keeps the elements\' descriptions', async ({ page, studio }) => {
  await saveAsFolder(page)
  // Read back from the files.
  await page.reload()
  await studio.ready()

  // Renaming the system moves its children's files; a second save must not
  // lose their descriptions. (Click Bookstore by its header.)
  await studio.node('bookstore').dblclick({ position: { x: 24, y: 12 } })
  await rename(page, 'Bookstore', 'Online Shop')
  await expect.poll(() => folder.paths()).toContain('nodes/online-shop/api/_index.md')
  await studio.node('customer').click()
  await rename(page, 'Customer', 'Reader')
  await expect.poll(() => folder.paths()).toContain('nodes/reader.md')

  const files = await folder.files()
  expect(files['nodes/online-shop/api/_index.md']).toContain('Orders and catalogue API')
  expect(files['nodes/online-shop/web-app/_index.md']).toContain('Catalogue and checkout UI')
  expect(files['nodes/online-shop/orders-db.md']).toContain('Orders and stock')
  expect(Object.keys(files).some((p) => p.startsWith('nodes/bookstore/'))).toBe(false)
})

test('an edit made outside the app shows up on the canvas', async ({ page, studio }) => {
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/customer.md')

  const file = (await folder.files())['nodes/customer.md']
  await folder.write('nodes/customer.md', file.replace('label: "Customer"', 'label: "Book Lover"'))

  // The folder is polled every couple of seconds.
  await expect(studio.node('customer')).toContainText('Book Lover', { timeout: 10_000 })
  // Reloading an outside edit must not immediately queue an autosave.
  await page.waitForTimeout(3000)
  const files = await folder.files()
  expect(files['nodes/customer.md']).toContain('label: "Book Lover"')
  expect(Object.values(files).some((c) => c.includes('label: "Customer"'))).toBe(false)
})

test('an MCP model edit appears in the open browser canvas', async ({ page, studio }) => {
  await saveAsFolder(page)
  const disk = await mkdtemp(join(tmpdir(), 'radical-mcp-browser-'))
  try {
    // The native directory picker cannot be driven by Playwright. Mirror the
    // real model bytes from its OPFS handle into a temporary OS directory,
    // mutate them through the MCP model service, then deliver those bytes to
    // the handle that Studio polls.
    const before = await folder.files()
    for (const [path, content] of Object.entries(before)) {
      await mkdir(dirname(join(disk, path)), { recursive: true })
      await writeFile(join(disk, path), content)
    }
    const client = new Client({ name: 'radical-browser-test', version: '1.0.0' })
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../../../mcp/dist/index.js', import.meta.url)), '--folder', disk],
    })
    try {
      await client.connect(transport)
      const change = await client.callTool({ name: 'update_node', arguments: { id: 'customer', label: 'MCP Customer' } })
      expect(change.isError, JSON.stringify(change.content)).not.toBe(true)
    } finally {
      await client.close()
    }
    const after = await new MdFolderSession(diskFolderStorage(disk)).readAll()
    for (const [path, content] of Object.entries(after)) {
      if (content !== before[path]) await folder.write(path, content)
    }
    for (const path of Object.keys(before)) if (!(path in after)) await folder.remove(path)
    await expect(studio.node('customer')).toContainText('MCP Customer', { timeout: 10_000 })
    // What changed is highlighted for a few seconds, then the badge goes.
    await expect(studio.node('customer')).toContainText('CHANGED')
    await expect(studio.node('bookstore')).not.toContainText('CHANGED')
    await expect(studio.node('customer')).not.toContainText('CHANGED', { timeout: 8_000 })
    await page.waitForTimeout(3000)
    expect((await folder.files())['nodes/mcp-customer.md']).toContain('label: "MCP Customer"')
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
})

test('an edit made while an agent writes the folder survives a reload', async ({ page, studio }) => {
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/payment-provider/_index.md')
  // The agent's mark: Studio holds its saves for 15 s.
  await folder.write('.state/agent-activity.json', serializeAgentActivity('claude-code'))
  await studio.node('payments').dblclick()
  await rename(page, 'Payment Provider', 'Card Gateway')
  await expect(page.getByText(/An agent is editing this model/)).toBeVisible()
  expect(await folder.paths()).not.toContain('nodes/card-gateway/_index.md')

  await page.reload()
  await studio.ready()
  await expect(studio.node('payments')).toContainText('Card Gateway')
  await expect.poll(() => folder.paths(), { timeout: 20_000 }).toContain('nodes/card-gateway/_index.md')
})

test('an agent mark far ahead of Studio\'s clock holds the saves for one period, not as long as it says', async ({ page, studio }) => {
  // A server whose clock ran an hour ahead held Studio's saves for the hour:
  // each check cut the mark to 15 s from then, so the hold renewed itself
  // (item 237).
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/payment-provider/_index.md')
  await folder.write('.state/agent-activity.json', serializeAgentActivity('claude-code', Date.now() + 3_600_000))
  await studio.node('payments').dblclick()
  await rename(page, 'Payment Provider', 'Card Gateway')
  await expect(page.getByText(/An agent is editing this model/)).toBeVisible()
  await expect.poll(() => folder.paths(), { timeout: 25_000 }).toContain('nodes/card-gateway/_index.md')
})

test('Undo after an outside edit takes back the user\'s edit and keeps the outside one', async ({ page, studio }) => {
  await saveAsFolder(page)
  await studio.node('payments').dblclick()
  await rename(page, 'Payment Provider', 'Card Gateway')
  await expect.poll(() => folder.paths()).toContain('nodes/card-gateway/_index.md')

  const file = (await folder.files())['nodes/customer.md']
  await folder.write('nodes/customer.md', file.replace('label: "Customer"', 'label: "Book Lover"'))
  await expect(studio.node('customer')).toContainText('Book Lover', { timeout: 10_000 })

  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(studio.node('payments')).toContainText('Payment Provider')
  await expect(studio.node('customer')).toContainText('Book Lover')
  await expect.poll(() => folder.paths()).toContain('nodes/payment-provider/_index.md')
  expect(Object.values(await folder.files()).some((c) => c.includes('label: "Book Lover"'))).toBe(true)
})

test('an agent\'s write leaves the sequence card open', async ({ page, studio }) => {
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/customer.md')
  await page.getByRole('tab', { name: 'Sequences' }).click()
  const card = page.locator('.lp-view-card', { hasText: 'Place Order' }).last()
  await card.click()
  await card.getByTitle('Sequence properties').click()
  await expect(page.locator('.left-panel .seq-step')).toHaveCount(4)
  const file = (await folder.files())['nodes/customer.md']
  await folder.write('nodes/customer.md', file.replace('label: "Customer"', 'label: "Book Lover"'))
  await expect(studio.node('customer')).toContainText('Book Lover', { timeout: 10_000 })
  await expect(page.locator('.left-panel .seq-step')).toHaveCount(4)
})

test('Move to a folder keeps the model\'s name, and a rename reaches radical.md at once', async ({ page }) => {
  // The model was renamed after the folder, and a rename waited for the
  // next save to reach radical.md.
  await saveAsFolder(page)
  await expect.poll(async () => (await folder.files())['radical.md']).toContain('name: "E2E"')
  await openModels(page)
  const models = page.getByRole('dialog', { name: 'Models' })
  await expect(models.getByRole('button', { name: 'Actions for E2E' })).toBeVisible()
  await models.getByRole('button', { name: 'Actions for E2E' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Bookshop')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await folder.files())['radical.md']).toContain('name: "Bookshop"')
})

test('a folder opened is named as its radical.md says, and opening a view leaves radical.md alone', async ({ page, studio }) => {
  const files = serializeToMdFolder(JSON.parse(fixture('bookstore')), 'Bookstore')
  for (const [path, content] of Object.entries(files)) await folder.write(path, content)
  await page.goto('/')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  await openModels(page)
  await expect(page.getByRole('dialog', { name: 'Models' }).getByRole('button', { name: 'Actions for Bookstore' })).toBeVisible()
  await page.getByRole('dialog', { name: 'Models' }).getByRole('button', { name: 'Close' }).click()
  await page.locator('.lp-view-card', { hasText: 'System Context' }).click()
  await studio.settle()
  await page.waitForTimeout(2500)
  expect((await folder.files())['radical.md']).toBe(files['radical.md'])
})

test('files the model does not own are left alone', async ({ page, studio }) => {
  await folder.write('package.json', '{"name":"shop"}')
  await folder.write('nodes/README.md', '# Notes\n')

  // The folder holds files but no model, so the app asks first.
  const asked = page.waitForEvent('dialog').then(async (d) => {
    expect(d.message()).toContain('is not a Radical model folder')
    await d.accept()
  })
  await saveAsFolder(page)
  await asked
  await expect.poll(() => folder.paths()).toContain('nodes/payment-provider/_index.md')

  await studio.node('payments').dblclick()
  await studio.properties.getByRole('button', { name: /^Delete element/ }).click()
  await expect.poll(() => folder.paths()).not.toContain('nodes/payment-provider/_index.md')

  const files = await folder.files()
  expect(files['package.json']).toBe('{"name":"shop"}')
  expect(files['nodes/README.md']).toBe('# Notes\n')
})

test('declining the prompt leaves a non-model folder untouched', async ({ page }) => {
  await folder.write('nodes/README.md', '# Notes\n')
  page.once('dialog', (d) => d.dismiss())
  await openModels(page)
  await page.getByRole('button', { name: 'Actions for E2E' }).click()
  await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await expect(models.locator('.docmgr-badge.ls')).toBeVisible()
  await expect(models.locator('.docmgr-badge.md')).toHaveCount(0)
  expect(await folder.paths()).toEqual(['nodes/README.md'])
})

test('Move to a folder… into another model\'s folder asks before replacing it, and a yes leaves one entry for the folder', async ({ page, studio }) => {
  // Orders moved into the folder E2E was kept in replaced E2E without a
  // question, and both list entries opened Orders (item 235).
  await saveAsFolder(page)
  await expect.poll(async () => (await folder.files())['radical.md']).toContain('name: "E2E"')
  await page.evaluate((data) => {
    const idx = JSON.parse(localStorage.getItem('radical-docs-index')!)
    idx.docs.push({ id: 'e2e-orders', name: 'Orders', source: 'ls', lastModified: 1 })
    localStorage.setItem('radical-docs-index', JSON.stringify(idx))
    localStorage.setItem('radical-doc:e2e-orders', data)
  }, fixture('order-machine'))
  await studio.open('v-order', 'designer', 'e2e-orders')
  const moveOrders = async (): Promise<void> => {
    await openModels(page)
    await page.getByRole('button', { name: 'Actions for Orders' }).click()
    await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  }
  const models = page.getByRole('dialog', { name: 'Models' })
  const question = (answer: 'accept' | 'dismiss') => page.waitForEvent('dialog').then(async (d) => {
    expect(d.message()).toContain('holds the model "E2E"')
    await d[answer]()
  })

  // No: nothing is written, and Orders stays in the browser.
  let asked = question('dismiss')
  await moveOrders()
  await asked
  await expect(models.locator('.docmgr-badge.ls')).toHaveCount(1)
  await page.waitForTimeout(500)
  expect((await folder.files())['radical.md']).toContain('name: "E2E"')
  await models.getByRole('button', { name: 'Close' }).click()

  // Yes: Orders replaces it, and the entry of E2E, whose folder it was, goes.
  asked = question('accept')
  await moveOrders()
  await asked
  await expect(models.locator('.docmgr-badge.md')).toHaveCount(1)
  await expect(models.locator('.docmgr-badge.ls')).toHaveCount(0)
  await expect(models.getByRole('button', { name: 'Actions for E2E' })).toHaveCount(0)
  await expect.poll(async () => (await folder.files())['radical.md']).toContain('name: "Orders"')
})

test('Open → Folder… on the welcome screen opens a model folder', async ({ page, studio }) => {
  const files = serializeToMdFolder(JSON.parse(fixture('bookstore')), 'Bookstore')
  for (const [path, content] of Object.entries(files)) await folder.write(path, content)
  await page.goto('/')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  // It opens on its first view (decided 2026-10-21; it landed on All elements).
  await expect(page).toHaveURL(/\/v\/v-context$/)
  await expect(studio.node('customer')).toBeVisible()
  await openModels(page)
  await expect(page.getByRole('dialog', { name: 'Models' }).locator('.docmgr-badge.md')).toBeVisible()
})

test('Open → Folder… on a repository opens its model in architecture/, and refuses a folder that holds no model', async ({ page, studio }) => {
  // F-0120: an empty model opened, and Studio wrote .state/, radical.md and
  // nodes/ into the repository's root beside its code.
  await folder.write('package.json', '{"name":"shop"}')
  await folder.write('src/index.ts', 'export {}\n')
  await page.goto('/')
  const open = page.getByRole('button', { name: 'Open', exact: true })
  const pick = page.getByRole('button', { name: 'Folder…' })
  await open.click()
  const said = page.waitForEvent('dialog').then(async (d) => { const text = d.message(); await d.accept(); return text })
  await pick.click()
  expect(await said).toContain('"model" holds no model')
  await page.waitForTimeout(1000)
  expect(await folder.paths()).toEqual(['package.json', 'src/index.ts'])

  // Its model in architecture/, the old layout the CLI still reads: that one opens, and is written there.
  const files = serializeToMdFolder(JSON.parse(fixture('bookstore')), 'Bookstore')
  for (const [path, content] of Object.entries(files)) await folder.write(`architecture/${path}`, content)
  if (!(await pick.isVisible())) await open.click()
  await pick.click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  await expect(studio.node('customer')).toBeVisible()
  await studio.designer()
  await studio.node('customer').dblclick()
  await rename(page, 'Customer', 'Reader')
  await expect.poll(async () => Object.entries(await folder.files()).some(([path, text]) => path.startsWith('architecture/nodes/') && text.includes('label: "Reader"')), { timeout: 10_000 }).toBe(true)
  expect((await folder.paths()).filter((path) => !path.startsWith('architecture/'))).toEqual(['package.json', 'src/index.ts'])
})

test('New model and Move to a folder… write no model in front of a repository\'s, and ask before a folder of other files', async ({ page, studio }) => {
  // F-0164: New model in a folder on a repository's root, its model in
  // .radical/model, wrote a second model into the root without a question,
  // and Open → Folder… then opened that one in place of the repository's.
  const said = (answer: 'accept' | 'dismiss') => page.waitForEvent('dialog').then(async (d) => { const text = d.message(); await d[answer](); return text })
  const moveToFolder = async (answer: 'accept' | 'dismiss'): Promise<string> => {
    await studio.open('v-context')
    // A load of its own: a hash alone leaves the welcome screen up.
    await page.reload()
    await studio.ready()
    await openModels(page)
    const asked = said(answer)
    await page.getByRole('button', { name: 'Actions for E2E' }).click()
    await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
    const text = await asked
    await expect(page.getByRole('dialog', { name: 'Models' }).locator('.docmgr-badge.md')).toHaveCount(0)
    return text
  }
  const newModel = async (answer: 'accept' | 'dismiss'): Promise<string> => {
    await page.goto('/')
    await page.getByRole('button', { name: 'New model' }).click()
    await page.getByRole('radio', { name: /In a folder/ }).check()
    const asked = said(answer)
    await page.getByRole('button', { name: 'Choose folder and create' }).click()
    const text = await asked
    await expect(page.locator('.welcome-overlay')).toBeVisible()
    return text
  }
  // A folder of other files: both ask, and a no writes nothing.
  await folder.write('package.json', '{"name":"shop"}')
  await folder.write('src/index.ts', 'export {}\n')
  const before = await folder.paths()
  for (const write of [moveToFolder, newModel]) {
    expect(await write('dismiss')).toContain('"model" already contains files and is not a Radical model folder')
    await page.waitForTimeout(500)
    expect(await folder.paths()).toEqual(before)
  }
  // A repository with its model where Open finds it: both refuse, naming it, and write nothing.
  const bookstore = JSON.parse(fixture('bookstore'))
  for (const [where, name] of [['architecture', 'Bookstore'], ['.radical/model', 'Payments']]) {
    for (const [path, content] of Object.entries(serializeToMdFolder(bookstore, name))) await folder.write(`${where}/${path}`, content)
    const files = await folder.files()
    for (const write of [moveToFolder, newModel]) {
      expect(await write('accept')).toContain(`"model" holds the model "${name}" in ${where}: a new model written into "model" would be opened in its place.`)
      await page.waitForTimeout(500)
      expect(await folder.files()).toEqual(files)
    }
  }
})

test('New model on the welcome screen can keep the model in a folder', async ({ page, studio }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New model' }).click()
  await page.getByRole('radio', { name: /In a folder/ }).check()
  await page.getByRole('button', { name: 'Choose folder and create' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  await expect(studio.nodes).toHaveCount(0)
  await expect.poll(() => folder.paths()).toContain('metamodel.json')
  await openModels(page)
  await expect(page.getByRole('dialog', { name: 'Models' }).locator('.docmgr-badge.md')).toBeVisible()
  // A folder that holds a model already is not replaced without a question
  // (item 235); a no writes nothing.
  const files = serializeToMdFolder(JSON.parse(fixture('bookstore')), 'Bookstore')
  for (const [path, content] of Object.entries(files)) await folder.write(path, content)
  await page.goto('/')
  await page.getByRole('button', { name: 'New model' }).click()
  await page.getByRole('radio', { name: /In a folder/ }).check()
  const asked = page.waitForEvent('dialog').then(async (d) => {
    expect(d.message()).toContain('holds the model "Bookstore"')
    await d.dismiss()
  })
  await page.getByRole('button', { name: 'Choose folder and create' }).click()
  await asked
  await page.waitForTimeout(500)
  expect((await folder.files())['radical.md']).toBe(files['radical.md'])
  expect(Object.keys(await folder.files()).filter((p) => p.startsWith('nodes/')).sort()).toEqual(Object.keys(files).filter((p) => p.startsWith('nodes/')).sort())
  // The choice is remembered for the next new model.
  await page.goto('/')
  await page.getByRole('button', { name: 'New model' }).click()
  await expect(page.getByRole('radio', { name: /In a folder/ })).toBeChecked()
})

test('an agent\'s Forge run on the folder makes the Forge button pulse and opens read only', async ({ page }) => {
  await saveAsFolder(page)
  const stages = ['requirements', 'domain', 'fitness', 'scenarios', 'states', 'processes', 'mockups', 'c4', 'review']
  const write = (state: string, statuses: Record<string, string>, asking?: string): Promise<void> => folder.write('.state/forge-run.json', JSON.stringify({
    version: 1,
    client: 'claude-code',
    need: { id: 'n1', label: 'Click & collect' },
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    state,
    // The domain model refined two elements of the requirements.
    stages: stages.map((id) => ({
      id, status: statuses[id] ?? 'pending',
      ...(statuses[id] === 'done' ? { summary: `${id} summary`, added: { nodes: 2, relations: 1 }, ...(id === 'domain' ? { refined: 2 } : {}) } : {}),
      ...(id === asking ? { asking: true } : {}),
    })),
  }))
  const button = page.locator('.qs-forge-toggle')
  await expect(button).not.toHaveAttribute('data-agent-phase')

  // Requirements done: the agent asks how to arrange them and whether to go
  // on, so the run is still at stage 1 of 9.
  await write('active', { requirements: 'done' })
  await expect(button).toHaveAttribute('data-agent-phase', 'waiting', { timeout: 10_000 })
  await expect(button.locator('.qs-forge-badge')).toHaveText('1/9')

  // Working on the domain model: blue pulse, stage 2 of 9.
  await write('active', { requirements: 'done', domain: 'generating' })
  await expect(button).toHaveAttribute('data-agent-phase', 'working', { timeout: 10_000 })
  await expect(button.locator('.qs-forge-badge')).toHaveText('2/9')

  await button.click()
  const panel = page.getByRole('dialog', { name: 'Radical Forge — agent run' })
  await expect(panel).toContainText('Radical Forge — run by Claude Code')
  await expect(panel).toContainText('Click & collect')
  // The nine stages and nothing else, as the badge counts them.
  await expect(panel.locator('.forge-step')).toHaveCount(9)
  await expect(panel.locator('.forge-step[data-status="done"]')).toHaveAttribute('title', /requirements summary/)
  await expect(panel.locator('.forge-step.active')).toHaveText('Domain')
  await expect(panel.locator('.forge-agent-line')).toHaveText('Claude Code is generating the Domain model stage…')
  // Nothing acts on the run: Close, and following it on the canvas.
  await expect(panel.getByRole('button')).toHaveCount(2)
  const follow = panel.getByRole('button', { name: 'Follow on the canvas' })
  await expect(follow).toHaveAttribute('aria-pressed', 'false')
  // Following hands the screen to the canvas, and the Forge button says so.
  await follow.click()
  await expect(panel).toHaveCount(0)
  await expect(button).toHaveAttribute('data-following', 'true')
  await expect(button).toHaveAttribute('title', /Following it on the canvas\./)
  await button.click()
  await expect(panel.getByRole('button', { name: 'Stop following' })).toHaveAttribute('aria-pressed', 'true')

  // The domain model proposes a refinement of the requirements: amber, waiting for the answer.
  await write('active', { requirements: 'done', domain: 'generating' }, 'domain')
  await expect(button).toHaveAttribute('data-agent-phase', 'waiting', { timeout: 10_000 })
  await expect(panel.locator('.forge-agent-line')).toHaveText('Claude Code proposes a refinement of an earlier stage in the Domain model stage; answer there.')
  await expect(panel.locator('.forge-step', { hasText: 'Domain' }).getByTestId('forge-step-refined')).toHaveClass(/pending/)

  // Done and waiting for the user's choice: still at the Domain model.
  await write('active', { requirements: 'done', domain: 'done' })
  await expect(panel.locator('.forge-agent-line')).toHaveText('Waiting for you in Claude Code: how to arrange the Domain model stage, and whether to go on.', { timeout: 10_000 })
  await expect(panel.locator('.forge-step', { hasText: 'Domain' }).getByTestId('forge-step-refined')).toHaveText('✎2')
  await expect(panel.locator('.forge-step', { hasText: 'Domain' })).toHaveAttribute('title', /2 refinements of earlier stages/)
  await expect(button.locator('.qs-forge-badge')).toHaveText('2/9')

  // Asking the user: amber, and the view follows the file.
  await write('active', { requirements: 'done', domain: 'done', fitness: 'clarifying' })
  await expect(button).toHaveAttribute('data-agent-phase', 'waiting', { timeout: 10_000 })
  await expect(panel.locator('.forge-agent-line')).toHaveText('Claude Code is asking you about the Fitness functions stage; answer there.')

  // The client closed early: no pulse, shown as stopped.
  await write('closed', { requirements: 'done', domain: 'done' })
  await expect(button).toHaveAttribute('data-agent-phase', 'paused', { timeout: 10_000 })
  await expect(panel.locator('.forge-agent-line')).toHaveText('Stopped: Claude Code closed before the run finished.')
  // Nothing more to follow; Studio's own Forge can be started again.
  await expect(panel.getByRole('button')).toHaveCount(2)
  await expect(panel.getByRole('button', { name: 'Start a new run' })).toBeVisible()
  await expect(button).not.toHaveAttribute('data-following')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('an agent\'s Forge run shows the stages it left out, with why', async ({ page }) => {
  await saveAsFolder(page)
  const stages = ['requirements', 'domain', 'fitness', 'scenarios', 'states', 'processes', 'mockups', 'c4', 'review']
  const reason = 'a small back end without screens'
  const statuses: Record<string, string> = { requirements: 'done', domain: 'skipped', fitness: 'skipped', scenarios: 'done', states: 'skipped', processes: 'skipped', mockups: 'skipped', c4: 'generating' }
  await folder.write('.state/forge-run.json', JSON.stringify({
    version: 1,
    client: 'claude-code',
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    state: 'active',
    stages: stages.map((id) => ({
      id, status: statuses[id] ?? 'pending',
      ...(statuses[id] === 'done' ? { summary: `${id} summary`, added: { nodes: 2, relations: 1 } } : {}),
      ...(statuses[id] === 'skipped' ? { reason } : {}),
    })),
  }))
  const button = page.locator('.qs-forge-toggle')
  await expect(button).toHaveAttribute('data-agent-phase', 'working', { timeout: 10_000 })
  await expect(button.locator('.qs-forge-badge')).toHaveText('8/9')
  await button.click()
  const panel = page.getByRole('dialog', { name: 'Radical Forge — agent run' })
  const skipped = panel.locator('.forge-step[data-status="skipped"]')
  await expect(skipped).toHaveCount(5)
  await expect(skipped.first()).toHaveClass(/\bskipped\b/)
  await expect(skipped.first()).toHaveAttribute('title', `Domain model: skipped — ${reason}`)
  await expect(panel.locator('.forge-step.active')).toHaveText('C4')
})

test('an agent\'s Assay run on the folder shows an Assay button that pulses and opens read only', async ({ page }) => {
  await saveAsFolder(page)
  const stages = ['c4', 'explore', 'documents', 'domain', 'processes', 'states', 'scenarios']
  const write = (state: string, statuses: Record<string, string>, waiting = 0): Promise<void> => folder.write('.state/assay-run.json', JSON.stringify({
    version: 1,
    client: 'claude-code',
    repositories: [{ name: 'RS2', units: 3, facts: 1520 }, { name: 'UcsFiscalPrinters', units: 5, facts: 410 }],
    sources: 1,
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    state,
    stages: stages.map((id) => ({
      id, status: statuses[id] ?? 'pending',
      ...(id === 'c4' ? { plans: 2, refused: 1, added: { nodes: 14, relations: 9 } } : {}),
      ...(id === 'domain' && statuses[id] === 'done' ? { plans: 1, added: { nodes: 6, relations: 4 } } : {}),
    })),
    proposals: { waiting, accepted: 0, rejected: 0 },
  }))
  // No run: no Assay button (Studio cannot run Assay itself).
  await expect(page.locator('.qs-forge-toggle')).toHaveCount(1)
  const button = page.locator('.qs-assay-toggle')
  await expect(button).toHaveCount(0)

  // Working on the domain: blue pulse, stage 4 of 7.
  await write('active', { c4: 'done', explore: 'skipped', documents: 'skipped', domain: 'working' })
  await expect(button).toHaveAttribute('data-agent-phase', 'working', { timeout: 10_000 })
  await expect(button.locator('.qs-forge-badge')).toHaveText('4/7')
  await expect(button).toHaveAttribute('title', 'Claude Code is running Radical Assay on this model (Domain) — click to see where it stands')
  // The Forge button is Studio's own Forge still.
  await expect(page.locator('.qs-forge-toggle').first()).not.toHaveAttribute('data-agent-phase')

  await button.click()
  const panel = page.getByRole('dialog', { name: 'Radical Assay — agent run' })
  await expect(panel).toContainText('Radical Assay — run by Claude Code')
  await expect(panel.getByTestId('assay-run-repositories')).toHaveText('2 repositories: RS2 (3 units), UcsFiscalPrinters (5 units) · 1 source of documents')
  await expect(panel.locator('.forge-step')).toHaveCount(7)
  await expect(panel.locator('.forge-step.active')).toHaveText('Domain')
  await expect(panel.locator('.forge-step.skipped')).toHaveCount(2)
  await expect(panel.locator('.forge-step', { hasText: 'C4' })).toHaveAttribute('title', 'C4 model: done (2 plans written, 1 refused, +14 elements, +9 relations)')
  await expect(panel.locator('.forge-step', { hasText: 'C4' }).getByTestId('assay-step-refused')).toHaveText('↺1')
  await expect(panel.locator('.forge-agent-line')).toHaveText('Claude Code is working on the Domain stage…')
  await expect(panel.getByTestId('assay-run-counts')).toHaveText('2 plans written, 1 refused · +14 elements, +9 relations · Proposals: 0 waiting, 0 accepted, 0 left out')
  // Nothing acts on the run: Close, and following it on the canvas.
  await expect(panel.getByRole('button')).toHaveCount(2)
  await expect(panel.getByRole('button', { name: 'Follow on the canvas' })).toBeVisible()

  // Requirements handed to the user: amber, waiting for the answers.
  await write('active', { c4: 'done', explore: 'skipped', documents: 'skipped', domain: 'done', processes: 'skipped', states: 'skipped', scenarios: 'working' }, 3)
  await expect(button).toHaveAttribute('data-agent-phase', 'waiting', { timeout: 10_000 })
  await expect(button.locator('.qs-forge-badge')).toHaveText('7/7')
  await expect(panel.locator('.forge-agent-line')).toHaveText('Claude Code waits for your answer to 3 proposals of the Scenarios stage; answer there.')
  await expect(panel.locator('.forge-step.active.waiting')).toHaveText('Scenarios')

  // The client closed early: no pulse, shown as stopped, nothing to follow.
  await write('closed', { c4: 'done', domain: 'done', scenarios: 'working' }, 3)
  await expect(button).toHaveAttribute('data-agent-phase', 'paused', { timeout: 10_000 })
  await expect(button.locator('.qs-forge-badge')).toHaveText('‖')
  await expect(panel.locator('.forge-agent-line')).toHaveText('Stopped: Claude Code closed before the run finished.')
  await expect(panel.getByRole('button')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('the Forge and Assay buttons show their own run panel, one at a time, and closing it leaves none open', async ({ page }) => {
  // F-0130: under the agent's Forge panel the Assay button did nothing, and
  // the Assay panel opened by itself once the Forge panel closed.
  await saveAsFolder(page)
  const now = new Date().toISOString()
  await folder.write('.state/forge-run.json', JSON.stringify({
    version: 1, client: 'claude-code', startedAt: now, updatedAt: now, state: 'finished',
    stages: ['requirements', 'domain', 'fitness', 'scenarios', 'states', 'processes', 'mockups', 'c4', 'review']
      .map((id) => ({ id, status: 'done', summary: `${id} done`, added: { nodes: 1, relations: 0 } })),
  }))
  await folder.write('.state/assay-run.json', JSON.stringify({
    version: 1, client: 'claude-code', repositories: [{ name: 'orders', units: 1, facts: 12 }], sources: 0, startedAt: now, updatedAt: now, state: 'active',
    stages: ['c4', 'explore', 'documents', 'domain', 'processes', 'states', 'scenarios'].map((id, i) => ({ id, status: i === 0 ? 'working' : 'pending' })),
    proposals: { waiting: 0, accepted: 0, rejected: 0 },
  }))
  const forgeButton = page.locator('.qs-forge-toggle:not(.qs-assay-toggle)')
  const assayButton = page.locator('.qs-assay-toggle')
  await expect(forgeButton).toHaveAttribute('data-agent-phase', 'done', { timeout: 10_000 })
  await expect(assayButton).toHaveAttribute('data-agent-phase', 'working', { timeout: 10_000 })
  const forge = page.getByRole('dialog', { name: 'Radical Forge — agent run' })
  const assay = page.getByRole('dialog', { name: 'Radical Assay — agent run' })

  await forgeButton.click()
  await expect(forge).toBeVisible()
  await assayButton.click()
  await expect(assay).toBeVisible()
  await expect(forge).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(assay).toHaveCount(0)
  await expect(forge).toHaveCount(0)

  await assayButton.click()
  await forgeButton.click()
  await expect(forge).toBeVisible()
  await expect(assay).toHaveCount(0)
  await forge.getByRole('button', { name: 'Close' }).click()
  await expect(forge).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(assay).toHaveCount(0)
})

// Item 189: an agent's write closed the card of a selected relation while it
// was typed in (the focus went, the next keys were lost); an element's card
// stayed open. The reload took the document opened at boot for another, and
// dropped the selection.
test('an outside write keeps the selected relation\'s card open, and what is typed in it', async ({ page, studio }) => {
  await page.locator('.lp-view-card', { hasText: 'Containers' }).click()
  await expect(studio.node('api')).toBeVisible()
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/customer.md')
  await page.locator('[data-testid="rf__edge-r3"] .react-flow__edge-interaction').dispatchEvent('click')
  await page.locator('[data-testid="rf__edge-r3"] .react-flow__edge-interaction').dispatchEvent('dblclick')
  const technology = page.locator('.right-panel.open').getByLabel('Technology', { exact: true })
  await technology.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' v2')
  const file = (await folder.files())['nodes/customer.md']
  await folder.write('nodes/customer.md', file.replace('label: "Customer"', 'label: "Book Lover"'))
  await expect(studio.node('customer')).toContainText('Book Lover', { timeout: 10_000 })
  await expect(technology).toBeFocused()
  await page.keyboard.type('.1')
  await expect(technology).toHaveValue('SQL v2.1')
})

// F-0176: a part of a requirement's sentence being typed in its card closed
// when another program changed any element of the folder: the reload
// re-rendered the card, its slots were declared inside the render and came
// back new, and what was typed was lost.
test('an outside write keeps a requirement\'s sentence part open in its card, and what is typed in it', async ({ page, studio }) => {
  await studio.openSample('view-register')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('menuitem', { name: /Manage models/ }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await models.getByRole('button', { name: /^Actions for / }).first().click()
  await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  await expect(models.locator('.docmgr-badge.md').first()).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()
  await expect.poll(async () => Object.keys(await folder.files()).some((p) => p.startsWith('nodes/'))).toBe(true)

  await page.locator('tr[data-node-id="req-dual-approval"]').first().dblclick()
  const card = page.locator('.right-panel.open')
  const action = card.locator('.ears-slot-sm', { hasText: 'second authorised signatory' })
  const before = await action.innerText()
  await action.click()
  const input = card.locator('.ears-slot-input-sm')
  await expect(input).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.type(' abc')

  // Another program renames another element.
  const files = await folder.files()
  const [path, text] = Object.entries(files).find(([p, t]) => p.startsWith('nodes/') && /^id: "need-corporate-feedback"/m.test(t))!
  await folder.write(path, text.replace(/^label: "(.*)"$/m, 'label: "$1 (renamed)"'))
  await expect(page.locator('tr[data-node-id="need-corporate-feedback"]').first()).toContainText('(renamed)', { timeout: 15_000 })

  await expect(input).toBeFocused()
  await page.keyboard.type(' def')
  await expect(input).toHaveValue(`${before} abc def`)
  await page.keyboard.press('Enter')
  await expect.poll(async () => {
    const saved = Object.entries(await folder.files()).find(([p, t]) => p.startsWith('nodes/') && /^id: "req-dual-approval"/m.test(t))?.[1] ?? ''
    return /^action:\s*(.*)$/m.exec(saved)?.[1]
  }, { timeout: 10_000 }).toContain(`${before} abc def`)
})

// F-0026: an agent's write that arrived while an element was held in a drag
// reloaded the canvas under the held mouse: the element jumped back to where
// the drag began, and the drop landed short by what was dragged before the
// write (that place and a pin were saved). The write is taken in at the drop.
test('an outside write during a drag waits for the drop, and the drop lands under the pointer', async ({ page, studio }) => {
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/payment-provider/_index.md')
  const start = (await studio.boxes()).customer
  const [sx, sy] = [start.x + start.width / 2, start.y + 30]
  await page.mouse.move(sx, sy)
  await page.mouse.down()
  await page.mouse.move(sx - 60, sy + 20, { steps: 6 })
  await expect.poll(async () => Math.round((await studio.boxes()).customer.x - start.x)).toBe(-60)
  const held = (await studio.boxes()).customer
  const file = (await folder.files())['nodes/payment-provider/_index.md']
  await folder.write('nodes/payment-provider/_index.md', file.replace('label: "Payment Provider"', 'label: "Card Gateway"'))
  // The folder is polled every couple of seconds.
  await page.waitForTimeout(4500)
  const stillHeld = (await studio.boxes()).customer
  expect([stillHeld.x, stillHeld.y]).toEqual([held.x, held.y])
  await page.mouse.move(sx - 150, sy + 60, { steps: 6 })
  await page.mouse.up()
  await expect(studio.node('payments')).toContainText('Card Gateway', { timeout: 10_000 })
  await expect.poll(async () => {
    const { customer } = await studio.boxes()
    return [Math.round(customer.x - start.x), Math.round(customer.y - start.y)]
  }).toEqual([-150, 60])
  const boxes = await studio.boxes()
  // Saved so, with the outside write.
  // Where Customer lies from Bookstore, in Bookstore's widths (the camera may differ).
  const apart = (b: Record<string, { x: number; y: number; width: number }>) =>
    [(b.customer.x - b.bookstore.x) / b.bookstore.width, (b.customer.y - b.bookstore.y) / b.bookstore.width]
  await expect.poll(async () => (await folder.files())['nodes/payment-provider/_index.md']).toContain('Card Gateway')
  await page.waitForTimeout(1500)
  await page.reload()
  await studio.ready()
  await expect(studio.node('payments')).toContainText('Card Gateway')
  const [dx, dy] = apart(await studio.boxes())
  const [ex, ey] = apart(boxes)
  expect(dx).toBeCloseTo(ex, 2)
  expect(dy).toBeCloseTo(ey, 2)
})

// F-0045: Add or link kept listing a requirement an outside edit removed,
// and picking it wrote a relation to an element that no longer existed.
test('Add or link no longer offers an element an outside edit removed, and links nothing to it', async ({ page, studio }) => {
  await studio.openSample('view-register')
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('menuitem', { name: /Manage models/ }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await models.getByRole('button', { name: /^Actions for / }).first().click()
  await page.getByRole('menuitem', { name: 'Move to a folder…' }).click()
  await expect(models.locator('.docmgr-badge.md').first()).toBeVisible()
  await models.getByRole('button', { name: 'Close' }).click()
  await expect.poll(async () => Object.keys(await folder.files()).some((p) => p.startsWith('nodes/'))).toBe(true)

  await page.getByRole('button', { name: /^Add under Retail payments brief:/ }).click()
  const picker = page.getByRole('dialog', { name: 'Add under Retail payments brief' })
  await page.keyboard.type('Four-eyes')
  await expect(picker.getByRole('option', { name: 'Four-eyes approval' })).toBeVisible()

  // Another program removes the requirement: its file and its relations.
  const files = await folder.files()
  const [path] = Object.entries(files).find(([p, text]) => p.startsWith('nodes/') && /^id: "req-dual-approval"/m.test(text))!
  const relations = JSON.parse(files['relations.json']) as Array<{ sourceId: string; targetId: string }>
  await folder.write('relations.json', JSON.stringify(relations.filter((r) => r.sourceId !== 'req-dual-approval' && r.targetId !== 'req-dual-approval'), null, 2) + '\n')
  await folder.remove(path)

  await expect(picker.getByRole('option', { name: 'Four-eyes approval' })).toHaveCount(0, { timeout: 15_000 })
  await expect(picker.getByRole('option', { name: /^New requirement/ })).toBeVisible()
  const dangling = async () => (JSON.parse((await folder.files())['relations.json']) as Array<{ sourceId: string; targetId: string }>)
    .filter((r) => r.sourceId === 'req-dual-approval' || r.targetId === 'req-dual-approval').length
  expect(await dangling()).toBe(0)
})

// ADR Model cache beside the model: a folder opens as its cache has it and
// lists its files right after; what changed while Studio was closed (a pull,
// an agent) is then loaded afresh from them, places and all. The cache keeps
// up with Studio's saves (changes.json), so its own edits are not "changes".
test('a folder opened from its cache shows what changed while Studio was closed, places and all', async ({ page, studio }) => {
  await saveAsFolder(page)
  await page.reload()
  await studio.ready()
  await expect.poll(async () => (await folder.paths()).includes('.state/cache/model.json'), { timeout: 10_000 }).toBe(true)
  // A save of Studio's goes into the cache too.
  await studio.designer()
  await studio.node('payments').dblclick()
  await rename(page, 'Payment Provider', 'Card Gateway')
  await expect.poll(async () => (await folder.files())['nodes/card-gateway/_index.md'] ?? '').toContain('Card Gateway')
  await expect.poll(async () => (await folder.files())['.state/cache/changes.json'] ?? '').toContain('Card Gateway')
  const before = await studio.boxes()

  // Closed (a page of the same origin that is not Studio); meanwhile the
  // files change: a name, and where Customer stands.
  await page.goto('/favicon.svg')
  const files = await folder.files()
  await folder.write('nodes/card-gateway/_index.md', files['nodes/card-gateway/_index.md'].replace('label: "Card Gateway"', 'label: "Pay Gate"'))
  const views = JSON.parse(files['views.json']) as Array<{ id: string; positions: Record<string, { x: number; y: number }> }>
  const context = views.find((v) => v.id === 'v-context')!
  context.positions.customer.x += 400
  await folder.write('views.json', JSON.stringify(views, null, 2))

  await page.goto('/#/d/ls%3Ae2e-doc/m/designer/v/v-context')
  await studio.ready()
  await expect(studio.node('payments')).toContainText('Pay Gate', { timeout: 10_000 })
  // Customer stands where the file has it now (the camera may differ).
  const moved = (b: Record<string, { x: number; width: number }>) => (b.customer.x - b.bookstore.x) / b.bookstore.width
  await expect.poll(async () => moved(await studio.boxes()) - moved(before), { timeout: 10_000 }).toBeGreaterThan(0.5)
})

test('a folder that cannot be read for a while keeps the model on screen and on disk: nothing empty is written over it', async ({ page, studio }) => {
  // 2026-11-29: a reload of a folder model whose read failed opened an
  // empty model, and the next save wrote that over the folder: a Forge run
  // lost all but the mockups it was making.
  await saveAsFolder(page)
  await expect.poll(() => folder.paths()).toContain('nodes/customer.md')
  await page.reload()
  await studio.ready()
  await expect(studio.nodes).toHaveCount(3)
  const before = (await folder.paths()).filter((p) => p.startsWith('nodes/')).sort()
  // From now on the page cannot read a file of the folder, and the folder changes outside.
  await page.evaluate(() => {
    const proto = FileSystemFileHandle.prototype as unknown as { getFile: () => Promise<File>; __getFile?: () => Promise<File> }
    proto.__getFile = proto.getFile
    proto.getFile = function () { return (window as unknown as { __failReads?: boolean }).__failReads ? Promise.reject(new DOMException('A file could not be read.', 'NotReadableError')) : proto.__getFile!.call(this) }
    ;(window as unknown as { __failReads?: boolean }).__failReads = true
  })
  await page.waitForTimeout(4000)
  // The model stays on screen, and an edit made now writes nothing empty over the folder.
  await expect(studio.nodes).toHaveCount(3)
  await studio.node('payments').dblclick()
  await rename(page, 'Payment Provider', 'Card Gateway')
  await page.waitForTimeout(2000)
  await page.evaluate(() => { (window as unknown as { __failReads?: boolean }).__failReads = false })
  const after = (await folder.paths()).filter((p) => p.startsWith('nodes/'))
  for (const path of before.filter((p) => !p.startsWith('nodes/payment-provider'))) expect(after).toContain(path)
  // Readable again: the edit lands, and nothing was lost.
  await expect.poll(async () => Object.keys(deserializeFromMdFolder(await folder.files()).data.nodes).length, { timeout: 15_000 }).toBe(6)
  await expect(studio.nodes).toHaveCount(3)
})
