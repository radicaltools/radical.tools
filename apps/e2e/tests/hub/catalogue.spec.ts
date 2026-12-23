import type { Locator, Page } from '@playwright/test'
import { HUB_DIR, summarize, type HubRadicalDoc } from '@radical/common/hubFormat'
import { test, expect } from '../../support/fixtures'

// The Hub's catalogue and viewer on a small catalogue of its own: concepts
// with tags, statuses and references to each other, which the published
// packs do not all have. Served in place of the Hub's own.

interface Spec { id: string; name: string; group: string; tags: string[]; status?: string; hubRefs?: string[] }

const SPECS: Spec[] = [
  { id: 'concern-sign-in', name: 'Sign-in', group: 'security', tags: ['identity', 'login'], status: 'accepted', hubRefs: ['concern-key-storage', 'concern-audit-trail'] },
  { id: 'concern-key-storage', name: 'Key storage', group: 'security', tags: ['keys'], status: 'proposed', hubRefs: ['concern-audit-trail'] },
  { id: 'concern-audit-trail', name: 'Audit trail', group: 'data', tags: ['identity', 'logging'], status: 'accepted' },
  { id: 'concern-backups', name: 'Backups', group: 'operations', tags: ['logging'], status: 'draft' },
  { id: 'concern-api-versions', name: 'API versions', group: 'interface', tags: ['identity'], hubRefs: ['concern-sign-in'] },
]

const doc = (s: Spec): HubRadicalDoc => ({
  hub: {
    id: s.id,
    category: 'concern',
    name: s.name,
    description: `How ${s.name.toLowerCase()} is settled.`,
    tags: s.tags,
    concern: { id: s.id.replace(/^concern-/, ''), trigger: 'LIST NODES WHERE type = "system"', why: 'Every system has it.', group: s.group },
    ...(s.hubRefs ? { hubRefs: s.hubRefs } : {}),
  },
  nodes: [
    { id: `${s.id}-adr`, type: 'adr', label: `${s.name} decision`, ...(s.status ? { status: s.status } : {}), x: 0, y: 0 },
    { id: `${s.id}-req-1`, type: 'requirement', label: `${s.name} rule`, ears_type: 'ubiquitous', action: 'keep to the decision', x: 420, y: 0 },
    { id: `${s.id}-req-2`, type: 'requirement', label: `${s.name} check`, ears_type: 'ubiquitous', action: 'report what breaks the rule', x: 420, y: 260 },
  ],
  relations: [{ id: `${s.id}-derives`, sourceId: `${s.id}-req-2`, targetId: `${s.id}-req-1`, relationType: 'derives' }],
})

const DOCS = SPECS.map(doc)

test.beforeEach(async ({ page }) => {
  await page.route('**/hub/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(`/${HUB_DIR}/`, '')
    if (path === 'index.json') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(DOCS.map((d) => summarize(d))) })
    const found = DOCS.find((d) => `${d.hub.category}/${d.hub.id}.radical` === path)
    if (!found) return route.abort()
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(found) })
  })
})

/** The names of the concepts listed, top to bottom. */
const listed = (page: Page): Locator => page.locator('.hub-catalog .hub-card-name')
/** A facet of the catalogue (Tags, Status) and its chips. */
const facet = (page: Page, label: string): Locator => page.locator('.hub-catalog .hub-facet', { has: page.locator('.hub-facet-head > span', { hasText: new RegExp(`^${label}$`) }) })
const chips = (page: Page, label: string): Locator => facet(page, label).locator('.hub-facet-chips > button.hub-tag')
const chip = (page: Page, label: string, value: string): Locator => chips(page, label).filter({ hasText: new RegExp(`^${value}\\s*\\d+$`) })

test('tag and status chips filter the catalogue with the category and the search, show their counts, and are kept in the page link', async ({ page }) => {
  await page.goto('/#/browse')
  await expect(listed(page)).toHaveCount(5)
  await expect(page.locator('.hub-list-count')).toHaveText('5 packs')
  // Each chip with the number of concepts that carry it, the most used first.
  await expect(chips(page, 'Tags')).toHaveText(['identity 3', 'logging 2', 'login 1', 'keys 1'])
  await expect(chips(page, 'Status')).toHaveText(['accepted 2', 'proposed 1', 'draft 1'])

  // One tag: the concepts that carry it.
  await chip(page, 'Tags', 'logging').click()
  await expect(chip(page, 'Tags', 'logging')).toHaveClass(/\bon\b/)
  await expect(listed(page)).toHaveText(['Audit trail', 'Backups'])
  await expect(page.locator('.hub-list-count')).toContainText('2 of 5')
  await expect(page).toHaveURL(/#\/tag\/logging$/)
  // A second tag adds the concepts that carry that one.
  await chip(page, 'Tags', 'keys').click()
  await expect(listed(page)).toHaveText(['Key storage', 'Audit trail', 'Backups'])
  await expect(page).toHaveURL(/#\/tag\/logging%2Ckeys$/)
  // A status narrows them, a second status widens the statuses.
  await chip(page, 'Status', 'accepted').click()
  await expect(listed(page)).toHaveText(['Audit trail'])
  await expect(page).toHaveURL(/#\/tag\/logging%2Ckeys\/status\/accepted$/)
  await chip(page, 'Status', 'draft').click()
  await expect(listed(page)).toHaveText(['Audit trail', 'Backups'])
  await expect(page).toHaveURL(/#\/tag\/logging%2Ckeys\/status\/accepted%2Cdraft$/)
  // The counts on the chips stay the catalogue's.
  await expect(chips(page, 'Tags')).toHaveText(['identity 3', 'logging 2', 'login 1', 'keys 1'])

  // With the category, and with the search.
  const data = page.locator('.hub-filters .hub-chip', { hasText: 'Data' })
  await data.click()
  await expect(listed(page)).toHaveText(['Audit trail'])
  await expect(page).toHaveURL(/#\/cat\/data\/tag\/logging%2Ckeys\/status\/accepted%2Cdraft$/)
  await data.click()
  await expect(listed(page)).toHaveText(['Audit trail', 'Backups'])
  await page.getByPlaceholder('Search packs…').fill('backup')
  await expect(listed(page)).toHaveText(['Backups'])

  // The link opens the catalogue with the chips chosen.
  await page.reload()
  await expect(listed(page)).toHaveText(['Audit trail', 'Backups'])
  for (const [label, value] of [['Tags', 'logging'], ['Tags', 'keys'], ['Status', 'accepted'], ['Status', 'draft']]) {
    await expect(chip(page, label, value)).toHaveClass(/\bon\b/)
  }
  await expect(chip(page, 'Tags', 'identity')).not.toHaveClass(/\bon\b/)
  // A chip clicked again is off, and leaves the link.
  await chip(page, 'Tags', 'logging').click()
  await chip(page, 'Tags', 'keys').click()
  await chip(page, 'Status', 'draft').click()
  await expect(listed(page)).toHaveText(['Sign-in', 'Audit trail'])
  await expect(page).toHaveURL(/#\/status\/accepted$/)
})

test('the Sort list orders the catalogue by Name, Category or Connections, Connections as one ranked list, and a sort other than Name is kept in the page link', async ({ page }) => {
  await page.goto('/#/browse')
  const sort = page.locator('.hub-sort select')
  await expect(sort.locator('option')).toHaveText(['Name', 'Category', 'Connections'])
  // Name: by name within the groups, the groups in their order.
  await expect(sort).toHaveValue('name')
  await expect(listed(page)).toHaveText(['Key storage', 'Sign-in', 'Audit trail', 'Backups', 'API versions'])
  await expect(page.locator('.hub-group-head')).toHaveCount(4)
  await expect(page).toHaveURL(/#\/browse$/)

  await sort.selectOption({ label: 'Category' })
  await expect(page).toHaveURL(/#\/sort\/category$/)
  await expect(listed(page)).toHaveText(['Key storage', 'Sign-in', 'Audit trail', 'Backups', 'API versions'])
  await expect(page.locator('.hub-group-head')).toHaveCount(4)

  // Connections: one list, no groups. Sign-in links to 2 and is linked from 1;
  // Audit trail is linked from 2; Key storage links to 1 and is linked from 1
  // (a tie: by name); API versions links to 1; Backups to none.
  await sort.selectOption({ label: 'Connections' })
  await expect(page).toHaveURL(/#\/sort\/connections$/)
  await expect(listed(page)).toHaveText(['Sign-in', 'Audit trail', 'Key storage', 'API versions', 'Backups'])
  await expect(page.locator('.hub-group')).toHaveCount(1)
  await expect(page.locator('.hub-group-head')).toHaveCount(0)
  const card = (name: string): Locator => page.locator('.hub-card', { has: page.locator('.hub-card-name', { hasText: new RegExp(`^${name}$`) }) })
  await expect(card('Sign-in').locator('.hub-badge[title="3 related packs"]')).toBeVisible()
  await expect(card('Audit trail').locator('.hub-badge[title="2 related packs"]')).toBeVisible()
  await expect(card('Backups').locator('.hub-badge[title$="related packs"]')).toHaveCount(0)

  // The link opens the catalogue ranked.
  await page.reload()
  await expect(sort).toHaveValue('connections')
  await expect(listed(page)).toHaveText(['Sign-in', 'Audit trail', 'Key storage', 'API versions', 'Backups'])
  await expect(page.locator('.hub-group-head')).toHaveCount(0)
  // Name again: the groups are back, and the link names no sort.
  await sort.selectOption({ label: 'Name' })
  await expect(page.locator('.hub-group-head')).toHaveCount(4)
  await expect(page).toHaveURL(/#\/browse$/)
})

test('a concept that refers to other concepts shows a Related bar with a chip for each, and a chip opens its concept', async ({ page }) => {
  await page.goto('/#/c/concern-sign-in')
  await expect(page.locator('.hub-toolbar-title')).toHaveText('Sign-in')
  const related = page.getByRole('navigation', { name: 'Related packs' })
  await expect(related.locator('.hub-related-label')).toHaveText('Related')
  // One chip for each concept it refers to.
  await expect(related.locator('.hub-related-chip')).toHaveText(['Key storage', 'Audit trail'])
  // On every view of the concept.
  await page.locator('.toolbar-mode-btn', { hasText: 'Table' }).click()
  await expect(related.locator('.hub-related-chip')).toHaveText(['Key storage', 'Audit trail'])

  await related.getByRole('button', { name: 'Key storage' }).click()
  await expect(page).toHaveURL(/#\/c\/concern-key-storage(\/|$)/)
  await expect(page.locator('.hub-toolbar-title')).toHaveText('Key storage')
  await expect(related.locator('.hub-related-chip')).toHaveText(['Audit trail'])
  // A concept that refers to none has no bar.
  await related.getByRole('button', { name: 'Audit trail' }).click()
  await expect(page.locator('.hub-toolbar-title')).toHaveText('Audit trail')
  await expect(related).toHaveCount(0)
})

test('a concept open in the viewer can be moved, laid out and switched between views with nothing stored, and its properties are read-only', async ({ page, studio }) => {
  const written: string[] = []
  page.on('request', (r) => { if (r.method() !== 'GET') written.push(`${r.method()} ${r.url()}`) })
  await page.goto('/#/c/concern-sign-in/v/canvas')
  await expect(studio.nodes).toHaveCount(3)
  await studio.settle()
  /** What this browser holds that names the concept or anything in it. */
  const kept = (): Promise<string[]> => page.evaluate(() => {
    const holds = (value: string | null): boolean => /concern-sign-in|Sign-in (decision|rule|check)/.test(value ?? '')
    return [
      ...Object.keys(localStorage).filter((k) => holds(k) || holds(localStorage.getItem(k))).map((k) => `localStorage ${k}`),
      ...Object.keys(sessionStorage).filter((k) => holds(k) || holds(sessionStorage.getItem(k))).map((k) => `sessionStorage ${k}`),
    ]
  })
  expect(await kept()).toEqual([])

  // An element dragged: it moves on the canvas.
  const adr = studio.node('concern-sign-in-adr')
  const placed = async (): Promise<string> => (await studio.positions())['concern-sign-in-adr']
  const before = await placed()
  const box = (await adr.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(box.x + box.width / 2 - 8 * i, box.y + box.height / 2 + 6 * i)
    await page.waitForTimeout(30)
  }
  await page.mouse.up()
  expect(await placed()).not.toBe(before)

  // Smart Layout runs, and says it is for looking only.
  await expect(page.getByRole('button', { name: 'Smart Layout', exact: true })).toHaveAttribute('title', /Exploration only — nothing is saved\.$/)
  await studio.smartLayout()

  // The views switch.
  await page.locator('.toolbar-mode-btn', { hasText: 'Wiki' }).click()
  await expect(page).toHaveURL(/#\/c\/concern-sign-in\/v\/wiki$/)
  await page.locator('.toolbar-mode-btn', { hasText: 'Table' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await page.locator('.toolbar-mode-btn', { hasText: 'Canvas' }).click()
  await expect(studio.nodes).toHaveCount(3)
  await studio.settle()

  // An element's properties: shown, with nothing to edit them with.
  await studio.node('concern-sign-in-adr').dblclick()
  const card = studio.properties
  await expect(card.locator('.pp-title')).toHaveText('Sign-in decision')
  await expect(card.locator('input.pp-title')).toHaveCount(0)
  await expect(card.getByRole('button', { name: /^Edit / })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Delete element' })).toHaveCount(0)
  await expect(card.locator('input.pp-input:not([readonly]):not([disabled]), select.pp-input:not([disabled]), textarea')).toHaveCount(0)

  // Nothing of it was stored or sent.
  await page.waitForTimeout(800)
  expect(await kept()).toEqual([])
  expect(written).toEqual([])
})

test('a pack says on its card for which project profiles it is on (Packs browsed by group)', async ({ page }) => {
  const profiled = DOCS.map((d) => d.hub.id !== 'concern-backups' ? d : {
    ...d,
    hub: { ...d.hub, concern: { ...d.hub.concern!, scope: {
      group: 'project',
      questions: [{ key: 'SIZE', title: 'Size', label: 'How large is the project?', default: 'small', options: [
        { value: 'prototype', label: 'a prototype', description: 'p' }, { value: 'small', label: 'one or two people', description: 's', orMore: 'it is more than a prototype' }, { value: 'team', label: 'one team', description: 't' },
      ] }],
      when: [{ SIZE: ['small', 'team'] }],
    } } },
  })
  await page.route(`**/${HUB_DIR}/index.json`, (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(profiled.map((d) => summarize(d))) }))
  await page.goto('/#/browse')
  const card = page.locator('.hub-card', { has: page.locator('.hub-card-name', { hasText: /^Backups$/ }) })
  await expect(card.locator('.hub-card-when')).toHaveText('On when it is more than a prototype')
})
