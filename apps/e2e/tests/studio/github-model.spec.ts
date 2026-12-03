import { expect, test } from '../../support/fixtures'
import type { Page } from '@playwright/test'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { C4Node, C4Relation, DiagramData } from '@radical/common/c4'

// A model read from GitHub (ADR Studio reads a model from GitHub in the browser): Open → GitHub
// repository… reads the repository's .radical/model in the browser and opens it read-only, in Viewer,
// with the Inspector. GitHub is played here: the page's requests to it are answered from a table, and
// every one of them is written down.

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const rel = (id: string, relationType: string, sourceId: string, targetId: string, props: Record<string, unknown> = {}): C4Relation =>
  ({ id, relationType, sourceId, targetId, ...props }) as C4Relation

/** The system Shop, with a requirement a scenario verifies and one that none does. */
const SHOP: DiagramData = {
  metamodel: builtInGovernanceMetamodel(),
  nodes: [
    node('sys', 'system', 'Shop'),
    node('need', 'need', 'Brief', { description: 'Shoppers pay by card and may get a refund.' }),
    node('pay', 'requirement', 'Take card payments', { ears_type: 'event-driven', trigger: 'the shopper pays', action: 'take the payment' }),
    node('refund', 'requirement', 'Refund a payment', { ears_type: 'event-driven', trigger: 'the shopper asks for a refund', action: 'refund the payment' }),
    node('sc', 'scenario', 'Paying by card', { given: 'a cart', when: 'paying', then: 'paid' }),
  ],
  relations: [
    rel('r1', 'derives', 'pay', 'need', { quote: 'pay by card' }), rel('r2', 'derives', 'refund', 'need', { quote: 'may get a refund' }),
    rel('r3', 'satisfies', 'sys', 'pay'), rel('r4', 'satisfies', 'sys', 'refund'), rel('r5', 'verifies', 'sc', 'pay'),
  ],
}
const CHECK = JSON.stringify({ rules: { 'requirement-without-scenario': 'error' } })
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*', 'access-control-allow-methods': 'GET, POST' }

/** GitHub with the public repository acme/shop, whose .radical/model holds SHOP. Gives every request made of it. */
async function github(page: Page): Promise<string[]> {
  const files = Object.fromEntries(Object.entries({ ...serializeToMdFolder(SHOP, 'Shop'), 'check.json': CHECK }).map(([path, text]) => [`.radical/model/${path}`, text]))
  const tree = [{ path: '.radical/model', type: 'tree', sha: 'f'.repeat(40) }, ...Object.keys(files).map((path, n) => ({ path, type: 'blob', sha: n.toString(16).padStart(40, '0'), size: files[path].length }))]
  const asked: string[] = []
  await page.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    asked.push(`${request.method()} ${url.host}${url.pathname}`)
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (url.host === 'api.github.com') {
      if (url.pathname === '/repos/acme/shop') return json({ default_branch: 'main', private: false })
      if (url.pathname === '/repos/acme/shop/git/trees/main') return json({ tree })
      return json({ message: 'Not Found' }, 404)
    }
    const path = decodeURIComponent(url.pathname.replace('/acme/shop/main/', ''))
    return path in files ? route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8' }, body: files[path] }) : route.fulfill({ status: 404, headers: CORS, body: 'Not Found' })
  })
  return asked
}

/** Open → GitHub repository… → acme/shop. */
async function openShop(page: Page, studio: { ready(): Promise<void> }): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: /GitHub repository/ }).click()
  await page.getByPlaceholder('owner/name').fill('https://github.com/acme/shop')
  await page.getByRole('button', { name: 'Open read-only' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
}

const report = (page: Page) => page.getByRole('region', { name: 'Inspector' })

test('a GitHub repository opens in Viewer, as a model read from GitHub', async ({ page, studio }) => {
  await github(page)
  await openShop(page, studio)
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  // The address names the repository, so the link opens it again.
  await expect(page).toHaveURL(/#\/d\/gh%3Aacme%2Fshop\/m\/viewer\//)
  // The Models menu says where it is kept.
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  const open = page.locator('.app-menu-model-open')
  await expect(open.locator('.app-menu-model-name')).toHaveText('Shop')
  await expect(open.locator('.toolbar-doc-badge')).toHaveText('GITHUB')
  await expect(open.locator('.app-menu-model-where')).toHaveText('read from GitHub, read-only')
})

test('a link that names a repository opens its model', async ({ page, studio }) => {
  await github(page)
  await page.goto('/#/d/gh%3Aacme%2Fshop/m/designer/v/all')
  await studio.ready()
  // Asked for in Designer, it is in Viewer all the same: it is read-only.
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await expect(page.locator('.app-menu-model-open .app-menu-model-name')).toHaveText('Shop')
  await page.keyboard.press('Escape')
  // A link to its Inspector opens the Inspector, though no test results are beside the model.
  await page.goto('/#/d/gh%3Aacme%2Fshop/m/viewer/v/all/i/overview')
  await page.reload()
  await studio.ready()
  await expect(report(page)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✖ 1 to fix')
  await expect(page).toHaveURL(/\/i\/overview/)
})

test('a model read from GitHub cannot be changed, and nothing is sent to GitHub', async ({ page, studio }) => {
  const asked = await github(page)
  await openShop(page, studio)
  // No Designer, by its button or by a link.
  const designer = page.locator('.toolbar-mode-btn', { hasText: 'Designer' })
  await expect(designer).toBeDisabled()
  await expect(designer).toHaveAttribute('title', /read from GitHub and cannot be changed here/)
  await page.evaluate(() => { window.location.hash = window.location.hash.replace('/m/viewer/', '/m/designer/') })
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  // The Models dialog offers no move of it to another place.
  await page.getByRole('button', { name: 'Models', exact: true }).click()
  await page.getByRole('menuitem', { name: /Manage models/ }).click()
  const models = page.getByRole('dialog', { name: 'Models' })
  await expect(models.locator('.docmgr-badge.gh')).toBeVisible()
  await models.getByRole('button', { name: 'Actions for Shop' }).click()
  await expect(page.getByRole('menuitem', { name: /Move to/ })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Remove from list…' })).toBeVisible()
  // GitHub was only read.
  expect(asked.length).toBeGreaterThan(2)
  expect(asked.filter((request) => !/^(GET|OPTIONS) /.test(request))).toEqual([])
})

test('the Inspector checks a model read from GitHub', async ({ page, studio }) => {
  await github(page)
  await openShop(page, studio)
  // Opened from GitHub for its Inspector: it is there, with no test results beside the model.
  await expect(report(page)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✖ 1 to fix')
  // The repository's check.json makes a requirement without a scenario an error.
  const toFix = page.getByRole('region', { name: 'To fix' })
  await expect(toFix.locator('.insp-group-name')).toHaveText('Requirement without scenario')
  await expect(toFix).toContainText('Refund a payment')
  await expect(page.locator('[data-dimension="traceability"]').first()).toContainText('50%')
})
