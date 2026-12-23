import type { Locator, Page } from '@playwright/test'
import { expect, test as plain, fixture } from '../../support/fixtures'
import { ModelFolder, test } from '../../support/folder'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { serializeTestResults } from '@radical/common/check'
import { summarize, type HubRadicalDoc } from '@radical/common/hubFormat'
import type { C4Node, DiagramData } from '@radical/common/c4'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// One Hub address, read live (ADR): Studio takes the concern packs from the
// Hub the repository's .radical/radical.json names, for a model without a
// repository from the address in its settings, and says when it could not.

const COMPANY = 'https://hub.acme.example'
const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const SHOP: DiagramData = {
  metamodel: builtInGovernanceMetamodel(),
  nodes: [node('shop', 'system', 'Shop', { x: 40, y: 40, width: 360, height: 220 }), node('db', 'database', 'Orders', { parentId: 'shop', x: 40, y: 60 })],
  relations: [],
  views: [{ id: 'v', name: 'Shop', nodeIds: [], positions: {} }],
}

/** A pack of the company's own, made from one of ours. */
const PACK = JSON.parse(readFileSync(join(import.meta.dirname, '../../../../packages/hub-catalogue/catalogue/concern/concern-backup-recovery.radical'), 'utf8')) as HubRadicalDoc
PACK.hub = { ...PACK.hub, id: 'acme-backup', name: 'Backup at Acme' }

/** The company's Hub: what it was asked, and whether it answers. */
async function companyHub(page: Page) {
  const hub = { asked: [] as string[], down: false }
  await page.route(`${COMPANY}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname
    hub.asked.push(path)
    const body = path === '/hub/v2/index.json' ? [summarize(PACK, 'concern/acme-backup.radical')] : path === '/hub/v2/concern/acme-backup.radical' ? PACK : null
    // A web server that lost its Hub answers with a page of its own.
    if (hub.down || !body) return route.fulfill({ contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html>Maintenance</html>' })
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
  })
  return hub
}

/** Opens a repository whose radical.json names `hub`. */
async function openRepository(page: Page, hub: string | undefined): Promise<ModelFolder> {
  const folder = new ModelFolder(page)
  await folder.install()
  await page.goto('/')
  for (const [path, content] of Object.entries(serializeToMdFolder(SHOP, 'shop'))) await folder.write(`.radical/model/${path}`, content)
  await folder.write('.radical/model/check.json', '{"rules":{"metamodel":"error"}}')
  // The Inspector opens on a model with test results beside it.
  await folder.write('.radical/model/.state/test-results.json', serializeTestResults([{ file: '/repo/tests/shop.test.ts', title: ['sells'], status: 'passed' }], ['reports/unit.json']))
  await folder.write('.radical/radical.json', JSON.stringify({ ...(hub ? { hub } : {}), implements: [] }))
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  return folder
}

const report = (page: Page) => page.getByRole('region', { name: 'Inspector' })
async function openInspector(page: Page): Promise<void> {
  const button = page.locator('.activity-rail').getByRole('button', { name: /^Inspector(,|$)/ })
  await expect(button).toBeEnabled({ timeout: 10_000 })
  await button.click()
}
/** A main button stands out: its white text is on a colour. */
async function expectFilled(button: Locator): Promise<void> {
  await expect(button).toBeVisible()
  expect(await button.evaluate((b) => getComputedStyle(b).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
}
/** The open decisions listed in Debt, their group unfolded. */
async function openDecisions(page: Page) {
  await page.getByRole('tablist', { name: 'Inspector' }).getByRole('tab', { name: /^Debt/ }).click()
  const group = report(page).locator('details.insp-group[data-rule="concern-unaddressed"]')
  await expect(group).toBeVisible({ timeout: 10_000 })
  if ((await group.getAttribute('open')) === null) await group.locator('summary').click()
  return group.getByTestId('concern-finding')
}
/** Reloads once the address holds the Inspector's tab, as it does a moment after the click. */
async function reloadInspector(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/i\/debt/)
  await page.reload()
  await expect(report(page)).toBeVisible({ timeout: 15_000 })
}
async function openHubImport(page: Page) {
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByText(/Import from Hub/).first().click()
  return page.getByRole('dialog', { name: 'Import from Hub' })
}
async function openHubSettings(page: Page) {
  await page.locator('.activity-rail').getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Radical Hub…' }).click()
  return page.getByRole('dialog', { name: 'Radical Hub' })
}

test('a company\'s Hub named by the repository is read once accepted, and gives the Inspector and the import its pack alone', async ({ page, studio }) => {
  const hub = await companyHub(page)
  await openRepository(page, COMPANY)
  await studio.ready()
  await openInspector(page)
  const status = report(page).locator('.hub-status')
  await expect(status).toContainText('takes its packs from the Hub hub.acme.example, which you have not accepted in this Studio')
  await expect(report(page).locator('.insp-verdict')).toContainText('Open decisions not checked')
  await expect(report(page).getByRole('region', { name: 'To fix' })).toContainText('Nothing to fix so far, but open decisions were not checked: the Hub was not read.')
  expect(hub.asked).toEqual([])

  const accept = status.getByRole('button', { name: 'Accept this Hub' })
  await expectFilled(accept)
  await accept.click()
  await expect(status).toHaveCount(0)
  await expect(await openDecisions(page)).toContainText('Backup at Acme')

  const dialog = await openHubImport(page)
  await expect(dialog.getByRole('button', { name: 'hub.acme.example' })).toBeVisible()
  await expect(dialog.locator('.hi-list li')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Add to Model' }).click()
  await expect(page.getByTestId('concern-wizard')).toContainText('Backup at Acme')
  // Accepted for good, in this Studio.
  await page.keyboard.press('Escape')
  await reloadInspector(page)
  await expect(report(page).locator('.insp-verdict')).not.toContainText('not checked')
  await expect(await openDecisions(page)).toContainText('Backup at Acme')
  await expect(report(page).locator('.hub-status')).toHaveCount(0)
})

test('a Hub that is away: said with nothing kept, and its kept packs used, with their time, once it was read', async ({ page, studio }) => {
  const hub = await companyHub(page)
  hub.down = true
  await page.addInitScript((address) => localStorage.setItem('radical-hubs-accepted', JSON.stringify([address])), COMPANY)
  await openRepository(page, COMPANY)
  await studio.ready()
  await openInspector(page)
  const status = report(page).locator('.hub-status')
  await expect(status).toContainText('Open decisions were not checked: the Hub hub.acme.example was not read: it answered with a web page, not a catalogue.')
  await expect(report(page).locator('.insp-verdict')).not.toContainText('Nothing to fix')

  hub.down = false
  await status.getByRole('button', { name: 'Try again' }).click()
  await expect(status).toHaveCount(0)
  await expect(await openDecisions(page)).toContainText('Backup at Acme')

  hub.down = true
  await reloadInspector(page)
  await expect(status).toContainText(/was not read: .*Its packs are used as they were on 20\d\d-\d\d-\d\d/, { timeout: 15_000 })
  await expect(await openDecisions(page)).toContainText('Backup at Acme')
})

test('an address that is no Hub\'s is refused, naming the file, and corrected in Studio', async ({ page, studio }) => {
  const asked: string[] = []
  page.on('request', (r) => { if (/\/hub\/v\d/.test(r.url())) asked.push(r.url()) })
  const hub = await companyHub(page)
  const folder = await openRepository(page, 'http://hub.acme.example')
  await studio.ready()
  const dialog = await openHubImport(page)
  await expect(dialog.locator('.hub-status')).toContainText('.radical/radical.json: "hub" is the address of a Hub: an https address')
  expect(asked).toEqual([])

  await dialog.getByRole('button', { name: 'Another Hub…' }).click()
  const settings = page.getByRole('dialog', { name: 'Radical Hub' })
  await expect(settings).toContainText('Kept in the repository\'s .radical/radical.json')
  await expectFilled(settings.getByRole('button', { name: 'Use this Hub' }))
  await expect(settings.locator('.hub-status').getByRole('button')).toHaveText(['Try again'])
  await settings.getByLabel('Address').fill('hub.acme.example')
  await settings.getByRole('button', { name: 'Use this Hub' }).click()
  await expect(settings.getByRole('alert')).toContainText('A Hub\'s address is an https address')
  await settings.getByLabel('Address').fill(`${COMPANY}/`)
  await settings.getByRole('button', { name: 'Use this Hub' }).click()
  await expect(settings).toContainText('It has 1 pack.')
  expect(JSON.parse((await folder.files())['.radical/radical.json'])).toEqual({ hub: COMPANY, implements: [] })
  expect(hub.asked).toContain('/hub/v2/index.json')
  // Esc closes this dialog alone.
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
  await expect(dialog.locator('.hi-list li')).toHaveCount(1)
})

plain('a model kept in the browser takes the Hub of Studio\'s settings', async ({ page, studio }) => {
  await companyHub(page)
  const doc = JSON.parse(fixture('bookstore'))
  doc.metamodel = { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} }
  await studio.open(JSON.stringify(doc))
  const settings = await openHubSettings(page)
  await expect(settings.getByLabel('Address')).toHaveValue('https://hub.radical.tools')
  await expect(settings).toContainText('the address is kept in this Studio')
  await settings.getByLabel('Address').fill(COMPANY)
  await settings.getByRole('button', { name: 'Use this Hub' }).click()
  await expect(settings).toContainText('It has 1 pack.')
  await page.keyboard.press('Escape')
  const dialog = await openHubImport(page)
  await expect(dialog.locator('.hi-list li')).toHaveCount(1)
  await expect(dialog).toContainText('Backup at Acme')
  await dialog.getByRole('button', { name: 'hub.acme.example' }).click()
  await settings.getByRole('button', { name: 'Use hub.radical.tools' }).click()
  await expect(settings).toContainText(/It has \d\d packs\./)
  expect(await page.evaluate(() => localStorage.getItem('radical-hub'))).toBeNull()
})
