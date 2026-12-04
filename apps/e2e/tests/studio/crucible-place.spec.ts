import { expect } from '../../support/fixtures'
import { ModelFolder, test } from '../../support/folder'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { findingFromMarkdown, findingToMarkdown, type Finding } from '@radical/crucible/format'
import type { C4Node, DiagramData } from '@radical/common/c4'
import type { Page } from '@playwright/test'

// ADR "Crucible findings are a place of the rail": the findings of the
// repository a folder model is in show in a place of the activity rail,
// read and written in the format the CLI writes them; Studio sets only
// open, question and intended, and never over a file changed since it read it.

const node = (id: string, type: string, label: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node

const MODEL: DiagramData = {
  metamodel: builtInGovernanceMetamodel(),
  nodes: [node('shop', 'system', 'Shop', { x: 40, y: 40 })],
  relations: [],
  views: [{ id: 'v-arch', name: 'Architecture', nodeIds: ['shop'], positions: {} }],
}

const FINDINGS: Finding[] = [
  { id: 'F-0001', title: 'Counter goes past its limit after a step', source: 'fuzz', status: 'open', rule: 'bounded', signature: 'fuzz|bounded|step', file: 'tests/counter.fuzz.test.ts', world: 'empty', seed: 1, path: '0:1', length: 2, found: '2026-12-04', commit: 'abc1234', steps: ['add 5', 'step'], detail: 'Expected: count <= 5\nActual: 6' },
  { id: 'F-0002', title: 'A day is listed out of order across time zones', source: 'explore', status: 'question', rule: '2. Days are listed in order', signature: 'explore|2|day', round: 'round-1-2', run: 1, script: 'F-0002/day.mjs', found: '2026-12-04', steps: ['book 23:30 in UTC+2', 'list the day'], detail: 'Expected: in order\nActual: the late booking first' },
  { id: 'F-0003', title: 'An unknown room is booked', source: 'fuzz', status: 'fixed', rule: 'known rooms', signature: 'fuzz|rooms', found: '2026-12-03', test: 'tests/booking.fuzz.test.ts › F-0003 stays fixed: An unknown room is booked', steps: ['book room Z'], detail: 'Expected: refused\nActual: booked' },
]
const DIR = '.radical/crucible/findings'

async function openRepository(page: Page, studio: { ready(): Promise<void> }): Promise<ModelFolder> {
  const folder = new ModelFolder(page)
  await folder.install()
  await page.goto('/')
  for (const [path, content] of Object.entries(serializeToMdFolder(MODEL, 'Shop'))) await folder.write(`.radical/model/${path}`, content)
  await folder.write('.radical/crucible/crucible.json', JSON.stringify({ findings: DIR, fuzz: [] }, null, 2))
  for (const f of FINDINGS) await folder.write(`${DIR}/${f.id}.md`, findingToMarkdown(f))
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByRole('button', { name: 'Folder…' }).click()
  await expect(page.locator('.welcome-overlay')).toBeHidden()
  await studio.ready()
  return folder
}

test('Findings from the rail: counted, filtered by status, one picked whole with its replay; a section goes back to the view', async ({ page, studio }) => {
  await openRepository(page, studio)
  const rail = page.locator('.activity-rail')
  const button = rail.getByRole('button', { name: /^Crucible/ })
  await expect(button).toBeEnabled({ timeout: 25_000 })
  await expect(button.locator('.lp-rail-count')).toHaveText('2')

  await button.click()
  const place = page.getByRole('region', { name: 'Crucible' })
  await expect(place).toBeVisible()
  const left = page.locator('.left-panel')
  const status = left.getByRole('group', { name: 'Status' })
  await expect(status.getByRole('button', { name: /^Open/ })).toContainText('1')
  await expect(status.getByRole('button', { name: /^Question/ })).toContainText('1')
  await expect(status.getByRole('button', { name: /^Fixed/ })).toContainText('1')
  const rows = place.getByRole('table', { name: 'Findings' }).locator('tbody tr')
  await expect(rows).toHaveCount(3)

  await status.getByRole('button', { name: /^Fixed/ }).click()
  await expect(status.getByRole('button', { name: /^Fixed/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(rows).toHaveCount(2)
  await expect(rows.locator('.crucible-id')).toHaveText(['F-0002', 'F-0001'])

  await rows.filter({ hasText: 'F-0001' }).click()
  const detail = place.getByRole('article', { name: 'Finding F-0001' })
  await expect(detail).toContainText('bounded')
  await expect(detail.locator('.crucible-steps li')).toHaveText(['add 5', 'step'])
  await expect(detail.locator('.crucible-differs')).toHaveText('Expected: count <= 5\nActual: 6')
  await expect(detail.locator('.crucible-command code').first()).toHaveText('radical fuzz --replay F-0001')

  // A section's tab goes back to the view.
  await rail.getByRole('tab', { name: /^Views/ }).click()
  await expect(place).toBeHidden()
  await expect(page.locator('.react-flow')).toBeVisible()
})

test('Finding marked intended: only status and notes written, in Designer; hardened and fixed left to radical harden; a file changed elsewhere kept; Viewer only shows them', async ({ page, studio }) => {
  const folder = await openRepository(page, studio)
  const button = page.locator('.activity-rail').getByRole('button', { name: /^Crucible/ })
  await expect(button).toBeEnabled({ timeout: 25_000 })
  await button.click()
  const place = page.getByRole('region', { name: 'Crucible' })
  const rows = place.getByRole('table', { name: 'Findings' }).locator('tbody tr')

  // A folder model opens in Viewer: the status and notes are only shown, with Edit in Designer.
  await rows.filter({ hasText: 'F-0002' }).click()
  const f2 = place.getByRole('article', { name: 'Finding F-0002' })
  await expect(f2.getByRole('combobox', { name: 'Status' })).toHaveCount(0)
  await expect(f2.getByRole('textbox', { name: 'Notes' })).toHaveCount(0)
  await f2.getByRole('button', { name: 'Edit in Designer' }).click()
  await expect(place).toBeVisible()

  // F-0002 in question → intended, with a note naming the decision.
  await f2.getByRole('combobox', { name: 'Status' }).selectOption('intended')
  await f2.getByRole('textbox', { name: 'Notes' }).fill('Meant so: ADR "Days are listed by local time".')
  await f2.getByRole('button', { name: 'Save' }).click()
  await expect(f2.getByRole('status')).toHaveText('Saved F-0002.')
  const written = findingFromMarkdown((await folder.files())[`${DIR}/F-0002.md`])
  expect(written).toEqual({ ...FINDINGS[1], status: 'intended', notes: 'Meant so: ADR "Days are listed by local time".' })

  // F-0003 is fixed: no status to pick.
  await rows.filter({ hasText: 'F-0003' }).click()
  const f3 = place.getByRole('article', { name: 'Finding F-0003' })
  await expect(f3.getByRole('combobox', { name: 'Status' })).toHaveCount(0)
  await expect(f3).toContainText('set by radical harden')

  // F-0001: notes typed, then radical harden rewrites its file; the save writes nothing.
  await rows.filter({ hasText: 'F-0001' }).click()
  const f1 = place.getByRole('article', { name: 'Finding F-0001' })
  await f1.getByRole('textbox', { name: 'Notes' }).fill('Looks like an off-by-one.')
  const hardened = findingToMarkdown({ ...FINDINGS[0], status: 'hardened', test: 'tests/counter.fuzz.test.ts › F-0001 stays fixed: Counter goes past its limit after a step' })
  await folder.write(`${DIR}/F-0001.md`, hardened)
  await f1.getByRole('button', { name: 'Save' }).click()
  await expect(f1.getByRole('status')).toContainText('F-0001 changed elsewhere')
  expect((await folder.files())[`${DIR}/F-0001.md`]).toBe(hardened)
  await expect(f1.locator('.crucible-detail-id')).toContainText('Hardened')
  await expect(f1.getByRole('combobox', { name: 'Status' })).toHaveCount(0)

  // Back in Viewer: shown only, and Edit in Designer goes back on the same finding.
  await page.locator('.toolbar').getByRole('button', { name: /Viewer/ }).click()
  await expect(f1.getByRole('textbox', { name: 'Notes' })).toHaveCount(0)
  await expect(f1.locator('.crucible-view-only')).toContainText('Hardened')
  await f1.getByRole('button', { name: 'Edit in Designer' }).click()
  await expect(f1.getByRole('textbox', { name: 'Notes' })).toBeVisible()
})
