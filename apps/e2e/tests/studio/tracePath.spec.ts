import { expect } from '../../support/fixtures'
import { ModelFolder, test } from '../../support/folder'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { serializeTestResults } from '@radical/common/check'
import type { C4Node, DiagramData } from '@radical/common/c4'
import type { Locator, Page } from '@playwright/test'

// The Inspector's verification path: from the properties card of a
// requirement, every path through it in columns, need → requirement →
// scenario → test, the failing branch first with why its test failed. The
// Inspector is a place of the activity rail: it shows the path in place of
// the view, and a link in it shows the element on its view with its card.

/** The Inspector's button on the activity rail. */
const inspectorButton = (page: Page): Locator => page.locator('.activity-rail').getByRole('button', { name: /^Inspector(,|$)/ })
/** A tab of the Inspector, a card in its list in the left panel. */
const inspectorTab = (page: Page, name: RegExp): Locator => page.getByRole('tablist', { name: 'Inspector' }).getByRole('tab', { name })

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node

const MODEL: DiagramData = {
  metamodel: builtInGovernanceMetamodel(),
  nodes: [
    node('need', 'need', 'Pay online', { x: 40, y: 40 }),
    node('req', 'requirement', 'Take card payments', { x: 40, y: 220, ears_type: 'ubiquitous', action: 'take card payments' }),
    node('s-green', 'scenario', 'Paying by card', { x: 40, y: 400, given: 'a cart', when: 'paying', then: 'paid', metrics: 'test(tests/pay.test.ts › pays by card) passed' }),
    node('s-red', 'scenario', 'Refunding a card', { x: 300, y: 400, given: 'a paid order', when: 'refunding', then: 'refunded', metrics: 'test(tests/pay.test.ts › refunds) passed' }),
  ],
  relations: [
    { id: 'r1', relationType: 'derives', sourceId: 'req', targetId: 'need' },
    { id: 'r2', relationType: 'verifies', sourceId: 's-green', targetId: 'req' },
    { id: 'r3', relationType: 'verifies', sourceId: 's-red', targetId: 'req' },
  ],
  views: [{ id: 'v-spec', name: 'Specification', nodeIds: ['need', 'req', 's-green', 's-red'], positions: {} }],
}

test('the verification path goes from a requirement to its need and to the test that fails it', async ({ page, studio }) => {
  const folder = new ModelFolder(page)
  await folder.install()
  await page.goto('/')
  for (const [path, content] of Object.entries(serializeToMdFolder(MODEL, 'Shop'))) await folder.write(path, content)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  await folder.write('.state/test-results.json', serializeTestResults([
    { file: '/repo/tests/pay.test.ts', title: ['pays by card'], status: 'passed', durationMs: 40, line: 5 },
    { file: '/repo/tests/pay.test.ts', title: ['refunds'], status: 'failed', durationMs: 1200, line: 12, message: 'AssertionError: expected "pending" to be "refunded"' },
  ], ['reports/unit.json']))
  const inspector = inspectorButton(page)
  await expect(inspector).toBeEnabled({ timeout: 10_000 })
  await inspector.click()
  await page.getByRole('region', { name: 'To fix' }).locator('.insp-chain').getByRole('button', { name: /Take card payments/ }).click()

  // The link shows the element on its view, in the perspective open, with
  // its card, as in every perspective, and a way to the whole path.
  const report = page.getByRole('region', { name: 'Inspector' })
  await expect(report).toHaveCount(0)
  await expect(studio.node('req')).toHaveClass(/selected/)
  const peek = studio.properties
  const verification = peek.getByRole('region', { name: 'Verification' })
  await expect(verification.getByRole('group', { name: 'Checked by' })).toContainText('Refunding a card')
  await verification.getByRole('button', { name: 'Path', exact: true }).click()

  const panel = page.getByTestId('trace-panel')
  await expect(panel).toBeVisible()
  // The path is a place of its own: a link opens it, Back leaves it. It
  // stands in place of the view, the Inspector's tabs in the left panel.
  await expect(page).toHaveURL(/\/m\/viewer\/.*\/i\/paths\/tr\/req/)
  await expect(report).toBeVisible()
  await expect(page.locator('.insp-main')).toBeHidden()
  await expect(panel.locator('.trace-col-head')).toHaveText(['Need', 'Requirement', 'Scenario', 'Test'])
  // The failing scenario first; the requirement asked for marked.
  await expect(panel.getByTestId('trace-node')).toHaveText([/Pay online/, /Take card payments/, /Refunding a card/, /Paying by card/])
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'req')
  const failed = panel.getByTestId('trace-result').first()
  await expect(failed).toContainText('tests/pay.test.ts')
  await expect(failed).toContainText('refunds')
  await expect(failed).toContainText('failed')
  await expect(failed.locator('.trace-message')).toHaveText('AssertionError: expected "pending" to be "refunded"')
  await expect(failed).toContainText('1.2 s')
  // A folder picked in the browser has no path for VS Code to open.
  await expect(panel.getByRole('link', { name: /Open in VS Code/ })).toHaveCount(0)
  // A line from each element to what is under it, red where it fails.
  await expect(panel.locator('.trace-line')).toHaveCount(5)
  await expect(panel.locator('.trace-line.bad')).toHaveCount(3)

  // Only what does not pass.
  await panel.getByLabel('Only what does not pass').check()
  await expect(panel.getByTestId('trace-node')).toHaveText([/Pay online/, /Take card payments/, /Refunding a card/])
  await panel.getByLabel('Only what does not pass').uncheck()
  // On the path of a scenario that passes, what passes is left out and the
  // scenario kept as asked for, with no gap where the whole path has none
  // (it said the scenario names no check).
  await panel.getByTestId('trace-node').filter({ hasText: 'Paying by card' }).locator('.trace-label').click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 's-green')
  // Each path is a place of its own once its address is written (moves
  // within 150 ms are one step), as a person's clicks always are.
  await expect(page).toHaveURL(/\/tr\/s-green/)
  await panel.getByLabel('Only what does not pass').check()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 's-green')
  await expect(panel.getByTestId('trace-result')).toHaveCount(0)
  await expect(panel.locator('.trace-gap')).toHaveCount(0)
  await panel.getByLabel('Only what does not pass').uncheck()
  await panel.getByRole('button', { name: '← Back' }).click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'req')
  await expect(page).toHaveURL(/\/tr\/req/)

  // A click on the need makes the path the need's; Back returns.
  await panel.getByTestId('trace-node').filter({ hasText: 'Pay online' }).locator('.trace-label').click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'need')
  await expect(panel.locator('.insp-meta')).toContainText('Pay online')
  await expect(page).toHaveURL(/\/tr\/need/)
  await panel.getByRole('button', { name: '← Back' }).click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'req')
  await expect(page).toHaveURL(/\/tr\/req/)

  // All paths leaves the path for every path of the model, in the Paths tab.
  const allPaths = panel.getByRole('heading', { name: 'All verification paths' })
  await panel.getByRole('button', { name: '← All paths' }).click()
  await expect(allPaths).toBeVisible()
  await expect(inspectorTab(page, /^Paths/)).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByTestId('trace-node')).toHaveCount(3)
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveCount(0)
  await expect(page).not.toHaveURL(/\/tr\//)
  // Studio's Back returns to the path, Forward leaves it again.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'req')
  await page.getByRole('button', { name: 'Forward', exact: true }).click()
  await expect(allPaths).toBeVisible()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'req')

  // Details opens the element's properties card over the path; the path stays.
  await panel.getByTestId('trace-node').filter({ hasText: 'Refunding a card' }).getByRole('button', { name: 'Details' }).click()
  const card = page.getByRole('complementary', { name: 'Properties' })
  await expect(card).toContainText('Refunding a card')
  await expect(panel).toBeVisible()
  // Its card closes, and opens again.
  await card.getByRole('button', { name: /Close/ }).first().click()
  await expect(card).toBeHidden()
  await panel.getByTestId('trace-node').filter({ hasText: 'Refunding a card' }).getByRole('button', { name: 'Details' }).click()
  // Show on a view shows it on its view, with its card.
  await card.getByRole('button', { name: 'Show on a view' }).click()
  await expect(report).toHaveCount(0)
  await expect(studio.node('s-red')).toHaveClass(/selected/)
  await expect(peek).toContainText('Refunding a card')
})

test('the properties card in Viewer opens the verification path in the Inspector', async ({ page, studio }) => {
  const folder = new ModelFolder(page)
  await folder.install()
  await page.goto('/')
  const model: DiagramData = {
    ...MODEL,
    nodes: [...MODEL.nodes, node('api', 'container', 'Checkout API', { x: 600, y: 40 })],
    views: [{ id: 'v-spec', name: 'Specification', nodeIds: ['need', 'req', 's-green', 's-red', 'api'], positions: {} }],
  }
  for (const [path, content] of Object.entries(serializeToMdFolder(model, 'Shop'))) await folder.write(path, content)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  // A model opened without a link starts in Viewer.
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  // Each element opened from Quick Search, with its card.
  const open = async (name: string): Promise<void> => {
    await page.locator('.quick-search-bar').getByPlaceholder(/^Search/).click()
    await page.keyboard.type(name)
    await page.locator('.quick-search-item', { hasText: name }).first().click()
    await expect(studio.properties).toContainText(name)
  }

  // Only on what a path is made of: not on a container.
  await open('Checkout API')
  await expect(studio.properties.getByRole('button', { name: 'Explore', exact: true })).toBeVisible()
  await expect(studio.properties.getByRole('button', { name: 'Path', exact: true })).toHaveCount(0)

  // No test results beside the model yet: Path says why it waits.
  await open('Take card payments')
  const path = studio.properties.getByRole('button', { name: 'Path', exact: true })
  await expect(path).toBeDisabled()
  await expect(path).toHaveAttribute('title', /no check report or measurements beside this model/)

  await folder.write('.state/test-results.json', serializeTestResults([
    { file: '/repo/tests/pay.test.ts', title: ['pays by card'], status: 'passed' },
    { file: '/repo/tests/pay.test.ts', title: ['refunds'], status: 'failed', message: 'AssertionError: expected "pending" to be "refunded"' },
  ], ['reports/unit.json']))
  await expect(path).toBeEnabled({ timeout: 10_000 })

  await studio.properties.getByRole('button', { name: 'Path', exact: true }).click()
  // In place of the view, in Viewer still.
  await expect(page.getByRole('region', { name: 'Inspector' })).toBeVisible()
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  const panel = page.getByTestId('trace-panel')
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'req')
  await expect(panel.locator('.trace-message')).toHaveText('AssertionError: expected "pending" to be "refunded"')
  await expect(page).toHaveURL(/\/tr\/req/)

  // Back leaves the path for the view it was opened from, in Viewer still,
  // with the requirement's card.
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Viewer/)
  await expect(page).not.toHaveURL(/\/tr\//)
  await expect(page).not.toHaveURL(/\/i\//)
  await expect(panel).toBeHidden()
  await expect(page.getByRole('region', { name: 'Inspector' })).toHaveCount(0)
  await expect(studio.properties).toContainText('Take card payments')
})

test('with a milestone shown, the Inspector checks the live model, its links and fixes wait for it, and Path waits on what only the milestone has', async ({ page, studio }) => {
  const folder = new ModelFolder(page)
  await folder.install()
  await page.goto('/')
  // Since the milestone v1 Cards the refund scenario was deleted and a
  // requirement without a scenario added.
  const model: DiagramData = {
    ...MODEL,
    nodes: [...MODEL.nodes.filter((n) => n.id !== 's-red'), node('later', 'requirement', 'Pay in instalments', { x: 300, y: 220, ears_type: 'ubiquitous', action: 'pay in instalments' })],
    relations: [...MODEL.relations.filter((r) => r.id !== 'r3'), { id: 'r4', relationType: 'derives', sourceId: 'later', targetId: 'need' }],
    views: [{ id: 'v-spec', name: 'Specification', nodeIds: [], positions: {} }],
    snapshots: [{ id: 'm1', name: 'v1 Cards', timestamp: Date.now() - 86400e3, nodes: Object.fromEntries(MODEL.nodes.map((n) => [n.id, n])), relations: Object.fromEntries(MODEL.relations.map((r) => [r.id, r])) }],
  }
  for (const [path, content] of Object.entries(serializeToMdFolder(model, 'Shop'))) await folder.write(path, content)
  await folder.write('.state/test-results.json', serializeTestResults([
    { file: '/repo/tests/pay.test.ts', title: ['pays by card'], status: 'passed' },
    { file: '/repo/tests/pay.test.ts', title: ['refunds'], status: 'failed' },
  ], ['reports/unit.json']))
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  await expect(inspectorButton(page)).toBeEnabled({ timeout: 10_000 })
  await studio.designer()
  await page.getByRole('tab', { name: 'Milestones' }).click()
  await page.locator('.lp-snap-card', { hasText: 'v1 Cards' }).first().click()
  await expect(page).toHaveURL(/\/s\/m1/)

  // The refund scenario is the milestone's alone: its path, the live
  // model's, has no place for it.
  await studio.node('s-red').dblclick()
  await expect(studio.properties.locator('.pp-title')).toHaveValue('Refunding a card')
  const path = studio.properties.getByRole('button', { name: 'Path', exact: true })
  await expect(path).toBeDisabled()
  await expect(path).toHaveAttribute('title', /Only the milestone shown has this element/)

  // The Inspector checks the live model: it names the requirement added
  // since. Its fix waits for the live model, and its link says the
  // milestone shown lacks the element.
  await inspectorButton(page).click()
  await inspectorTab(page, /^Debt/).click()
  const missing = page.getByRole('region', { name: 'Inspector' }).locator('details.insp-group[data-rule="requirement-without-scenario"]')
  await missing.locator('summary').click()
  const fix = missing.getByRole('button', { name: /^Add scenario/ })
  await expect(fix).toBeDisabled()
  await expect(fix).toHaveAttribute('title', /The milestone "v1 Cards" is shown: this edits the live model/)
  await missing.getByRole('button', { name: 'Open Pay in instalments' }).click()
  await expect(page.getByText(/The milestone shown has no such element/)).toBeVisible()

  // Designer shows the milestone all along.
  await expect(page.locator('.toolbar-mode-btn.active')).toHaveText(/Designer/)
  await expect(page).toHaveURL(/\/s\/m1/)
  await expect(studio.node('s-red')).toBeVisible()
})

// The Paths tab: every element a path goes through, found by its name and
// filtered by type, the failing ones first, and the path of the one picked
// beside the list.
test('the Paths tab draws every path that fails on one canvas, finds by name, moves by dragging, and draws the path of the one clicked', async ({ page, studio }) => {
  const folder = new ModelFolder(page)
  await folder.install()
  await page.goto('/')
  for (const [path, content] of Object.entries(serializeToMdFolder(MODEL, 'Shop'))) await folder.write(path, content)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  await folder.write('.state/test-results.json', serializeTestResults([
    { file: '/repo/tests/pay.test.ts', title: ['pays by card'], status: 'passed', durationMs: 40, line: 5 },
    { file: '/repo/tests/pay.test.ts', title: ['refunds'], status: 'failed', durationMs: 1200, line: 12, message: 'AssertionError: expected "pending" to be "refunded"' },
  ], ['reports/unit.json']))
  const inspector = inspectorButton(page)
  await expect(inspector).toBeEnabled({ timeout: 10_000 })
  await inspector.click()
  await inspectorTab(page, /^Paths/).click()
  await expect(page).toHaveURL(/\/i\/paths/)
  // Every path of the model on one canvas, drawn as one path is, and by
  // default only what does not pass: the need, its requirement, the
  // scenario whose test fails, and that test marked.
  const panel = page.getByTestId('trace-panel')
  const cards = panel.getByTestId('trace-node')
  const errors = page.getByRole('button', { name: /Not passing/ })
  await expect(panel.getByRole('heading', { name: 'All verification paths' })).toBeVisible()
  await expect(errors).toHaveAttribute('aria-pressed', 'true')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toHaveAttribute('data-id', 'need')
  await expect(cards.nth(1)).toHaveAttribute('data-id', 'req')
  await expect(cards.nth(2)).toHaveAttribute('data-id', 's-red')
  await expect(panel.locator('[data-cause]')).toHaveCount(1)
  await expect(panel.locator('[data-cause]')).toContainText('refunds')
  // Collapse all leaves one card for each root; Expand all opens every branch.
  await panel.getByRole('button', { name: 'Collapse all' }).click()
  await expect(cards).toHaveCount(1)
  await expect(panel.getByRole('button', { name: 'Expand: 1 under it' })).toBeVisible()
  await panel.getByRole('button', { name: 'Expand all' }).click()
  await expect(cards).toHaveCount(3)
  await expect(panel.getByRole('button', { name: 'Expand all' })).toBeDisabled()
  // With what passes too: the other scenario, folded.
  await errors.click()
  await expect(cards).toHaveCount(4)
  await expect(panel.locator('[data-testid="trace-node"][data-id="s-green"]')).toHaveCount(1)
  // Words of the name, in any order and case: the match, what leads to it, and all under it.
  const find = page.getByRole('searchbox', { name: 'Find by name' })
  await find.fill('CARD refund')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(2)).toHaveAttribute('data-id', 's-red')
  await find.fill('nothing like it')
  await expect(cards).toHaveCount(0)
  await expect(panel).toContainText('Nothing matches.')
  await find.fill('')
  await errors.click()
  await expect(cards).toHaveCount(3)
  // The canvas moves under a drag, as a map does.
  const canvas = panel.getByTestId('trace-canvas')
  await canvas.evaluate((el) => { (el.firstElementChild as HTMLElement).style.minWidth = '4000px' })
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 20)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 320, box.y + box.height - 20, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => canvas.evaluate((el) => el.scrollLeft)).toBeGreaterThan(200)
  // A click on an element draws its path alone, still only what fails; the route names it.
  await cards.filter({ hasText: 'Refunding a card' }).locator('.trace-label').click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 's-red')
  await expect(page).toHaveURL(/\/i\/paths\/tr\/s-red/)
  await expect(panel.getByLabel('Only what does not pass')).toBeChecked()
  await expect(panel.getByTestId('trace-cause')).toHaveCount(1)
  // All paths returns to every path, as it was left.
  await panel.getByRole('button', { name: '← All paths' }).click()
  await expect(page).not.toHaveURL(/\/tr\//)
  await expect(errors).toHaveAttribute('aria-pressed', 'true')
  await expect(cards).toHaveCount(3)
  // The need's path opened from the canvas, still only errors: the failing
  // branch, not the scenario that passes.
  await cards.filter({ hasText: 'Pay online' }).locator('.trace-label').click()
  await expect(panel.locator('[data-testid="trace-node"].target')).toHaveAttribute('data-id', 'need')
  await expect(panel.getByLabel('Only what does not pass')).toBeChecked()
  await expect(cards).toHaveCount(3)
  await expect(panel.locator('[data-testid="trace-node"][data-id="s-green"]')).toHaveCount(0)
})
