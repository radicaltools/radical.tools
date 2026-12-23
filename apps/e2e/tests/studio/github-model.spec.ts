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

/** The model's files as the repository holds them, by their paths in it. */
const filesOf = (model: DiagramData): Record<string, string> =>
  Object.fromEntries(Object.entries({ ...serializeToMdFolder(model, 'Shop'), 'check.json': CHECK }).map(([path, text]) => [`.radical/model/${path}`, text]))
/** A version for a file's content, as git gives one: another content, another version. */
function shaOf(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return (h.toString(16).padStart(8, '0') + text.length.toString(16).padStart(8, '0')).repeat(3).slice(0, 40)
}

/** SHOP after a push that settles its finding: a scenario verifies the refund too. */
const SHOP_FIXED: DiagramData = {
  ...SHOP,
  nodes: [...SHOP.nodes, node('sc2', 'scenario', 'Refunding a payment', { given: 'a paid order', when: 'asking for a refund', then: 'refunded' })],
  relations: [...SHOP.relations, rel('r6', 'verifies', 'sc2', 'refund')],
}

/** GitHub with the public repository acme/shop, whose .radical/model holds SHOP. Gives every request made
 *  of it, and `push`, which makes the repository hold another model from then on. */
async function github(page: Page): Promise<{ asked: string[]; push(model: DiagramData): number }> {
  let files = filesOf(SHOP)
  const asked: string[] = []
  await page.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    asked.push(`${request.method()} ${url.host}${url.pathname}`)
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const json = (body: unknown, status = 200) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (url.host === 'api.github.com') {
      if (url.pathname === '/repos/acme/shop') return json({ default_branch: 'main', private: false })
      if (url.pathname === '/repos/acme/shop/git/trees/main') {
        return json({ tree: [{ path: '.radical/model', type: 'tree', sha: shaOf(JSON.stringify(files)) }, ...Object.keys(files).map((path) => ({ path, type: 'blob', sha: shaOf(files[path]), size: files[path].length }))] })
      }
      // With a token: many files in one question, by their versions; and the runs of CI, which kept nothing.
      if (url.pathname === '/graphql') {
        const bySha = new Map(Object.values(files).map((text) => [shaOf(text), text]))
        const wanted = [...String(request.postData()).matchAll(/(f\d+):object\(oid:\\"([0-9a-f]+)\\"\)/g)]
        return json({ data: { repository: Object.fromEntries(wanted.map(([, key, oid]) => [key, { text: bySha.get(oid) ?? null, isTruncated: false }])) } })
      }
      if (url.pathname === '/repos/acme/shop/commits') return json([{ sha: 'c'.repeat(40) }])
      if (url.pathname === '/repos/acme/shop/actions/artifacts') return json({ artifacts: [] })
      return json({ message: 'Not Found' }, 404)
    }
    const path = decodeURIComponent(url.pathname.replace('/acme/shop/main/', ''))
    return path in files ? route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'text/plain; charset=utf-8' }, body: files[path] }) : route.fulfill({ status: 404, headers: CORS, body: 'Not Found' })
  })
  return {
    asked,
    // How many files the push changed, added or removed.
    push(model) {
      const before = files
      files = filesOf(model)
      return new Set([...Object.keys(before), ...Object.keys(files)]).size - Object.keys(files).filter((path) => before[path] === files[path]).length
    },
  }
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
  // Loaded anew by its query: a reload of the open page may come after Studio
  // has written its own address over the link.
  await page.goto('/?anew#/d/gh%3Aacme%2Fshop/m/viewer/v/all/i/overview')
  await studio.ready()
  await expect(report(page)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✖ 1 to fix')
  await expect(page).toHaveURL(/\/i\/overview/)
})

test('packs and a profile from a Hub link are refused by a model read from GitHub, which says why (Hub packs refused by a GitHub model)', async ({ page, studio }) => {
  await github(page)
  await page.goto(`/?hub=concern-secrets,concern-tests&profile=${encodeURIComponent('SIZE:team,USERS:public')}#/d/gh%3Aacme%2Fshop/m/viewer/v/all`)
  await studio.ready()
  const list = page.getByRole('dialog', { name: 'Add packs from the Hub' })
  await list.getByRole('button', { name: 'Add 2 packs' }).click()
  await expect(page.getByText('This model is read from GitHub and cannot be changed here.', { exact: false }).last()).toBeVisible()
  await expect(page.getByText(/packs are in the model|kept with this model/)).toHaveCount(0)
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('radical-docs-index')!) as { docs: Array<{ profile?: unknown }> }).docs.filter((d) => d.profile))).toEqual([])
  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('a model read from GitHub cannot be changed, and nothing is sent to GitHub', async ({ page, studio }) => {
  const { asked } = await github(page)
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

test('Read again from GitHub takes the files that changed and shows the model as it is', async ({ page, studio }) => {
  const repository = await github(page)
  await openShop(page, studio)
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✖ 1 to fix')
  const readAgain = async (): Promise<void> => {
    await page.getByRole('button', { name: 'Models', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Read again from GitHub' }).click()
  }
  // A push settles the finding: a scenario for the refund.
  const changed = repository.push(SHOP_FIXED)
  expect(changed).toBeGreaterThan(1)
  const from = repository.asked.length
  await readAgain()
  await expect(page.locator('.toast-message', { hasText: `Read again from GitHub: ${changed} files changed.` })).toBeVisible()
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✓ Nothing to fix')
  // Only the files that changed were asked for, and the Inspector stayed where it was.
  expect(repository.asked.slice(from).filter((request) => request.includes('raw.githubusercontent.com'))).toHaveLength(changed)
  await expect(page).toHaveURL(/\/i\/overview/)
  // Asked again with no push since: it says so, and asks for no file.
  const again = repository.asked.length
  await readAgain()
  await expect(page.locator('.toast-message', { hasText: 'acme/shop has not changed on GitHub since it was read.' })).toBeVisible()
  expect(repository.asked.slice(again).filter((request) => request.includes('raw.githubusercontent.com'))).toEqual([])
})

test('with a token, a push shows by itself within a minute', async ({ page, studio }) => {
  await page.addInitScript(() => { window.localStorage.setItem('radical-github-token', 'example-token') })
  const repository = await github(page)
  await page.clock.install()
  const packs = page.waitForResponse(/\/hub\/v2\/index\.json/)
  await openShop(page, studio)
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✖ 1 to fix')
  // With the token the files came many in one question, not one by one.
  expect(repository.asked.some((request) => request.startsWith('POST api.github.com/graphql'))).toBe(true)
  expect(repository.asked.some((request) => request.includes('raw.githubusercontent.com'))).toBe(false)
  const changed = repository.push(SHOP_FIXED)
  // The Hub's list is in: a minute that passes at once would end a request under way.
  await (await packs).finished()
  await page.clock.fastForward(61_000)
  await expect(page.locator('.toast-message', { hasText: `Read again from GitHub: ${changed} files changed.` })).toBeVisible()
  await expect(page.locator('.insp-topbar .insp-verdict')).toHaveText('✓ Nothing to fix')
})
