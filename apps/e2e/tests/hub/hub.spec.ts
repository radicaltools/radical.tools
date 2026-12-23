import type { Page } from '@playwright/test'
import { HUB_DIR } from '@radical/common/hubFormat'
import { test, expect } from '../../support/fixtures'

// Hub (hub.radical.tools): the catalogue of concern packs and its read-only viewer.
// Expected counts come from the catalogue this build publishes, so adding a
// concept does not break the suite.

interface Concept { id: string; category: string; name: string; concern?: { group: string } }

const CONCEPT = 'concern-authentication'
const CONCEPT_NAME = 'Authentication'

async function catalogue(page: Page): Promise<Concept[]> {
  const res = await page.request.get(`${HUB_DIR}/index.json`)
  expect(res.ok()).toBe(true)
  return res.json()
}

test.beforeEach(async ({ page, baseURL, studio }) => {
  // The Hub reads the catalogue served beside it: this build's out/hub/v2/, as
  // JSON the way the CDN serves it.
  await page.route('**/hub/**', async (route) => {
    const local = new URL(new URL(route.request().url()).pathname.slice(1), baseURL)
    const response = await route.fetch({ url: local.href })
    await route.fulfill({ response, headers: { ...response.headers(), 'content-type': 'application/json' } })
  })
  await studio.freezeTime()
})

test('landing page', async ({ page, studio }) => {
  const all = await catalogue(page)
  await page.goto('/')
  await studio.until(page.getByRole('button', { name: 'Browse the catalogue' }))
  // One tile per group, with its number of packs.
  for (const [label, group] of [['Code & Delivery', 'delivery'], ['Security', 'security'], ['API & Interface', 'interface']]) {
    const count = all.filter((c) => c.concern?.group === group).length
    expect(count).toBeGreaterThan(0)
    await expect(page.getByRole('button', { name: new RegExp(`^${label}\\s*${count}\\b`) })).toBeVisible()
  }
  await studio.settle()
  await expect(page).toHaveScreenshot('landing.png')
})

test('browse a category and search', async ({ page, studio }) => {
  const all = await catalogue(page)
  const packs = all.filter((c) => c.concern?.group === 'data')
  await page.goto('/')
  await studio.until(page.getByRole('button', { name: /^Data\s*\d/ }))
  await page.getByRole('button', { name: /^Data\s*\d/ }).click()
  await studio.until(page.getByText(`${packs.length} of ${all.length}`))
  await expect(page).toHaveURL(/#\/cat\/data/)
  for (const c of packs) await expect(page.getByText(c.name, { exact: true })).toBeVisible()
  await expect(page.getByText('Authentication', { exact: true })).toHaveCount(0)
  await studio.settle()
  await expect(page).toHaveScreenshot('category-data.png')

  await page.getByPlaceholder('Search packs…').fill('backup')
  await studio.advance(500)
  await expect(page.getByText('Backup and recovery', { exact: true })).toBeVisible()
  await expect(page.getByText('Personal data', { exact: true })).toHaveCount(0)
  // Each group counts what the search finds in it.
  const chips = page.locator('.hub-filters')
  await expect(chips.getByRole('button', { name: /^Data 1$/ })).toBeVisible()
  await expect(chips.getByRole('button', { name: /^API & Interface 0$/ })).toBeVisible()
  // A word its texts do not use.
  await page.getByPlaceholder('Search packs…').fill('GDPR')
  await studio.advance(500)
  await expect(page.locator('.hub-card-name')).toHaveText(['Personal data'])
})

test('open a concept from the catalogue', async ({ page, studio }) => {
  await page.goto('/#/browse')
  await studio.until(page.getByText(CONCEPT_NAME, { exact: true }))
  await page.getByText(CONCEPT_NAME, { exact: true }).click()
  // A concern pack opens as one page, no diagram in the way.
  await expect(page).toHaveURL(new RegExp(`#/c/${CONCEPT}/v/read`))
  await expect(page.locator('.hub-page').getByRole('heading', { name: 'Closed by default' })).toBeVisible()
  await expect(studio.nodes).toHaveCount(0)
})

for (const view of ['read', 'canvas', 'wiki', 'table'] as const) {
  test(`concept ${view} view`, async ({ page, studio }) => {
    const concept = await (await page.request.get(`${HUB_DIR}/concern/${CONCEPT}.radical`)).json()
    await page.goto(`/#/c/${CONCEPT}/v/${view}`)
    await studio.until(page.getByText(concept.hub.name, { exact: true }).first())
    // A concern pack opens on its default answers: as many elements as the
    // Answers panel counts.
    const count = page.locator('.hub-answers-count')
    await expect(count).toHaveText(new RegExp(`^\\d+ of ${concept.nodes.length} elements$`))
    const shown = Number((await count.innerText()).split(' ')[0])
    expect(shown).toBeLessThanOrEqual(concept.nodes.length)
    if (view === 'canvas') {
      await studio.until(studio.nodes)
      await expect(studio.nodes).toHaveCount(shown)
    }
    if (view === 'table') await expect(page.locator('tbody tr')).toHaveCount(shown)
    await studio.settle()
    await expect(page).toHaveScreenshot(`concept-${view}.png`)
  })
}

test('a concern pack shows its group', async ({ page, studio }) => {
  const pack = await (await page.request.get(`${HUB_DIR}/concern/${CONCEPT}.radical`)).json()
  await page.goto(`/#/c/${CONCEPT}/v/wiki`)
  await studio.until(page.getByText(pack.hub.name, { exact: true }).first())
  await expect(page.locator('.hub-toolbar-cat')).toHaveText(/Security/)
})

test('the answers panel previews what an answer brings in', async ({ page, studio }) => {
  // Kept apart: a third rule only where several customers share the system.
  const id = 'concern-authorization'
  const pack = await (await page.request.get(`${HUB_DIR}/concern/${id}.radical`)).json()
  await page.goto(`/#/c/${id}/v/canvas`)
  const panel = page.getByRole('complementary', { name: 'Answers' })
  await studio.until(panel)
  await studio.until(studio.nodes)
  // Opens on the defaults: one organisation, no rule that keeps several apart.
  const node = (label: string) => studio.nodes.filter({ hasText: label })
  await expect(node('No rule, no access')).toHaveCount(1)
  await expect(node('Customers are kept apart')).toHaveCount(0)
  const count = panel.locator('.hub-answers-count')
  await expect(count).toHaveText(new RegExp(`^\\d+ of ${pack.nodes.length} elements$`))
  const before = await count.innerText()
  // Each other option says what it would change.
  const option = panel.locator('label', { hasText: 'their own organisation' })
  await expect(option.locator('.hub-answers-delta')).toHaveText(/\+\d+/)

  await option.getByRole('radio').check()
  await expect(node('Customers are kept apart')).toHaveCount(1)
  await expect(count).not.toHaveText(before)
  await expect(panel.locator('.hub-answers-last')).toHaveText(/^Last answer: \+\d+/)
  // The elements the answer added are lit, for a moment.
  await expect(node('Customers are kept apart').getByText('NEW', { exact: true })).toBeVisible()
  await studio.advance(5000)
  await expect(studio.nodes.getByText('NEW', { exact: true })).toHaveCount(0)

  // All shows every variant again.
  await panel.getByRole('button', { name: 'All', exact: true }).click()
  await expect(count).toHaveText(`All ${pack.nodes.length} elements, every variant`)
  await expect(studio.nodes).toHaveCount(pack.nodes.length)
})

test('a question that asks for a number is answered by typing it, and an empty field is the default again (Answer changes the preview)', async ({ page, studio }) => {
  await page.goto('/#/c/concern-dependencies/v/wiki')
  const field = page.getByRole('complementary', { name: 'Answers' }).getByRole('spinbutton', { name: 'Within how many days is a fixed vulnerability patched?' })
  await studio.until(field)
  await expect(field).toHaveValue('14')
  const wiki = page.locator('.wiki-page')
  await expect(wiki).toContainText('is replaced within 14 days of the fix')
  await field.fill('30')
  await field.press('Enter')
  await expect(wiki).toContainText('is replaced within 30 days of the fix')
  // Enter takes the answer and leaves the reader in the field.
  await expect(field).toBeFocused()
  await field.fill('')
  await field.blur()
  await expect(field).toHaveValue('14')
  await expect(wiki).toContainText('is replaced within 14 days of the fix')
})

test('the technology stack is an empty place: proposed until it is typed, accepted then (Stack typed on the Hub)', async ({ page, studio }) => {
  await page.goto('/#/c/concern-technology-stack/v/wiki')
  const answers = page.getByRole('complementary', { name: 'Answers' })
  const fields = answers.getByRole('textbox')
  await studio.until(fields.first())
  await expect(fields).toHaveCount(7)
  for (const field of await fields.all()) await expect(field).toHaveValue('')
  const wiki = page.locator('.wiki-page')
  await expect(wiki).toContainText('Frontend: not chosen yet')
  await expect(wiki.getByText('proposed').first()).toBeVisible()
  const type = async (name: RegExp, text: string) => {
    await answers.getByRole('textbox', { name }).fill(text)
    await answers.getByRole('textbox', { name }).press('Enter')
  }
  await type(/^What is the frontend built with\?/, 'none')
  await type(/^What is the backend built with\?/, 'Our runtime 1.0')
  await type(/^Where is the data kept\?/, 'our database')
  await type(/^How do the parts talk to each other\?/, 'our API')
  await type(/^What does it run on\?/, 'our host')
  await expect(wiki).toContainText('Backend: Our runtime 1.0')
  // Every part, but no reason yet.
  await expect(wiki.getByText('proposed').first()).toBeVisible()
  await type(/^Why this stack\?/, 'the team knows it')
  await expect(wiki).toContainText('The reason: the team knows it.')
  await expect(wiki.getByText('accepted').first()).toBeVisible()
})

test('a pack lists what it rests on beside it, as links that open in a new tab (Pack names its sources)', async ({ page, studio }) => {
  await page.goto('/#/c/concern-accessibility/v/wiki')
  const sources = page.getByRole('region', { name: 'Sources' })
  await studio.until(sources)
  for (const [name, href] of [['WCAG 2.2', 'https://www.w3.org/TR/WCAG22/'], [/^European Accessibility Act/, 'https://eur-lex.europa.eu/eli/dir/2019/882/oj']] as const) {
    const link = sources.getByRole('link', { name })
    await expect(link).toHaveAttribute('href', href)
    await expect(link).toHaveAttribute('target', '_blank')
  }
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('an open pack fits the screen in every view and can be closed (Pack opened on a phone)', async ({ page, studio }) => {
    const dialog = page.getByRole('dialog', { name: 'Usability' })
    for (const view of ['read', 'canvas', 'table', 'wiki'] as const) {
      await page.goto('/#/browse')
      await page.goto(`/#/c/concern-usability/v/${view}`)
      await studio.until(dialog.getByRole('button', { name: 'Close' }))
      for (const name of ['Read', 'Canvas', 'Wiki', 'Table', 'Close', 'Add to Studio']) {
        const box = (await dialog.getByRole('button', { name, exact: true }).boundingBox())!
        expect(box.x, `${view}: ${name}`).toBeGreaterThanOrEqual(0)
        expect(box.x + box.width, `${view}: ${name}`).toBeLessThanOrEqual(390)
      }
    }
    // The text has the screen's width, not a strip beside the page list.
    const text = (await page.locator('.wiki-page').getByText(/^People reach their goal without training/).boundingBox())!
    expect(text.width).toBeGreaterThan(300)
    expect(text.x + text.width).toBeLessThanOrEqual(390)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByPlaceholder('Search packs…')).toBeVisible()
  })
})

test('the page of a pack reads with the answers: the decision, each rule, its condition and who checks it (Pack read on its page)', async ({ page, studio }) => {
  await page.goto('/#/c/concern-backup-recovery')
  const text = page.getByRole('region', { name: 'Backup and recovery, the page' })
  await studio.until(text)
  await expect(text).toContainText('lose at most the last 24 hours of it')
  await expect(text.locator('code')).toHaveText(['backup.age <= 24 h', 'backup.deletable-copies == 0'])
  const field = page.getByRole('spinbutton', { name: 'How many hours of data may be lost?' })
  await field.fill('6')
  await field.press('Enter')
  await expect(text).toContainText('lose at most the last 6 hours of it')
  await expect(text.locator('code').first()).toHaveText('backup.age <= 6 h')
  await expect(text.locator('.hub-page-rule', { hasText: 'It has been restored' })).toContainText('a person has confirmed it in the last 90 days')
  await expect(studio.nodes).toHaveCount(0)
})

test('the page of a pack shows one set of answers, never every variant at once (Every variant kept off the page)', async ({ page, studio }) => {
  await page.goto('/#/c/concern-ci-cd/v/canvas')
  const answers = page.getByRole('complementary', { name: 'Answers' })
  await studio.until(answers.getByRole('button', { name: 'All', exact: true }))
  await answers.getByRole('button', { name: 'All', exact: true }).click()
  await expect(answers).toContainText('every variant')
  await page.getByRole('button', { name: 'Read', exact: true }).click()
  await expect(answers.getByRole('button', { name: 'All', exact: true })).toHaveCount(0)
  await expect(answers).not.toContainText('every variant')
  const text = page.getByRole('region', { name: 'CI/CD, the page' })
  const picked = await answers.locator('.hub-answers-opt.picked .hub-answers-label').first().innerText()
  await expect(text.locator('.hub-page-decision')).toContainText(picked)
})

test('a pack opened from the first page closes back to it, where the reader was (Pack closed where it was opened)', async ({ page, studio }) => {
  await page.setViewportSize({ width: 1200, height: 600 })
  await page.goto('/')
  const mine = page.getByRole('region', { name: 'Your project' })
  await studio.until(mine.getByRole('button', { name: 'Secrets', exact: true }))
  await mine.getByRole('radio', { name: 'several teams', exact: true }).check()
  const pack = mine.getByRole('button', { name: 'Secrets', exact: true })
  await pack.scrollIntoViewIfNeeded()
  const at = await page.locator('.hub-landing').evaluate((el) => el.scrollTop)
  expect(at).toBeGreaterThan(0)
  const dialog = page.getByRole('dialog', { name: 'Secrets' })
  await pack.click()
  await studio.until(dialog.getByRole('region', { name: 'Secrets, the page' }))
  await expect(dialog).toContainText('On for every project')
  await expect(page).toHaveURL(/#\/c\/concern-secrets\/v\/read\/for\//)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(pack).toBeFocused()
  expect(await page.locator('.hub-landing').evaluate((el) => el.scrollTop)).toBe(at)
  await expect(mine.getByRole('radio', { name: 'several teams', exact: true })).toBeChecked()
  await expect(page).toHaveURL(/\/#\/for\/SIZE%3Ateams/)
  // Closed, it left no step behind: Back leaves the Hub, not into the pack again.
  const steps = await page.evaluate(() => history.length)
  await pack.click()
  await studio.until(dialog.getByRole('region', { name: 'Secrets, the page' }))
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  expect(await page.evaluate(() => history.length)).toBe(steps)
  // The browser's Back closes it as well.
  await pack.click()
  await studio.until(dialog.getByRole('region', { name: 'Secrets, the page' }))
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  await expect(mine).toBeVisible()
})

for (const [device, size] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`the first page has its questions from the start and moves nothing when the catalogue arrives, on a ${device} (Hub first page holds still)`, async ({ page, studio }) => {
    await page.setViewportSize(size)
    await page.addInitScript(() => {
      const w = window as unknown as { shifted: number; moved: string[] }
      w.shifted = 0
      w.moved = []
      type Shift = { value: number; sources: Array<{ node: Node | null; previousRect: DOMRect; currentRect: DOMRect }> }
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as Shift[]) {
          w.shifted += e.value
          for (const s of e.sources) w.moved.push(`${s.node?.textContent?.slice(0, 30)}: ${Math.round(s.previousRect.y)}+${Math.round(s.previousRect.height)} to ${Math.round(s.currentRect.y)}+${Math.round(s.currentRect.height)}`)
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    let arrive = (): void => {}
    const arrived = new Promise<void>((resolve) => { arrive = resolve })
    await page.route(`**/${HUB_DIR}/index.json`, async (route) => { await arrived; await route.fallback() })
    await page.goto('/')
    const mine = page.getByRole('region', { name: 'Your project' })
    await studio.until(mine)
    await expect(mine.locator('fieldset')).toHaveCount(5)
    await expect(mine.getByRole('heading', { name: 'Loading the packs…' })).toBeVisible()
    const tiles = page.locator('.hub-cats')
    // On the page, however far it is scrolled.
    const place = async (): Promise<number> => (await tiles.boundingBox())!.y + await page.locator('.hub-landing').evaluate((el) => el.scrollTop)
    const before = await place()
    arrive()
    await studio.until(mine.getByRole('heading', { name: /packs are on/ }))
    expect(await place()).toBeCloseTo(before, 0)
    const { shifted, moved } = await page.evaluate(() => { const w = window as unknown as { shifted: number; moved: string[] }; return { shifted: w.shifted, moved: w.moved } })
    expect(shifted, `what moved:\n${moved.join('\n')}`).toBeLessThan(0.02)
    // Nor when an answer brings every pack there is.
    for (const name of ['several teams', 'customers or anyone', 'sensitive data', 'within an hour']) await mine.getByRole('radio', { name: new RegExp(name) }).check()
    expect(await place()).toBeCloseTo(before, 0)
  })
}

test('five answers on the first page say which packs a project needs, and the list and its link keep to them (Packs of a project found on the Hub)', async ({ page, studio, context }) => {
  const all = await catalogue(page)
  await page.goto('/')
  const mine = page.getByRole('region', { name: 'Your project' })
  await studio.until(mine)
  await expect(mine.locator('fieldset')).toHaveCount(5)
  for (const name of ['one team', 'customers or anyone', 'ordinary personal data']) await mine.getByRole('radio', { name, exact: true }).check()
  const names = await mine.locator('.hub-profile-packs li').allInnerTexts()
  expect(names).toContain('Accessibility')
  expect(names).toContain('Tests')
  expect(names).not.toContain('Audit trail')
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  await expect(mine.getByRole('heading', { name: `${names.length} of ${all.length} packs are on` })).toBeVisible()
  await expect(page).toHaveURL(/#\/for\/SIZE%3Ateam%2CUSERS%3Apublic%2CDATA%3Apersonal/)
  await studio.settle()
  await mine.scrollIntoViewIfNeeded()
  await expect(mine).toHaveScreenshot('your-project.png')

  // Added to Studio together, with the answers.
  await context.route(/\?hub=/, (route) => route.fulfill({ contentType: 'text/html', body: 'Studio' }))
  const opened = context.waitForEvent('page')
  await mine.getByRole('button', { name: 'Add all to Studio' }).click()
  const link = new URL((await opened).url())
  expect(link.searchParams.get('hub')!.split(',')).toHaveLength(names.length)
  expect(link.searchParams.get('profile')).toBe('SIZE:team,USERS:public,DATA:personal,API:no,DOWNTIME:day')

  // The list: those that are on, then the others with what would switch them on.
  const listIsMine = async (): Promise<void> => {
    const off = page.locator('.hub-group', { hasText: 'Off for your project' })
    await expect(off.locator('.hub-card')).toHaveCount(all.length - names.length)
    await expect(page.locator('.hub-group').last().locator('.hub-group-head')).toContainText('Off for your project')
    await expect(off.locator('.hub-card', { hasText: 'Audit trail' })).toContainText('On when it keeps sensitive data')
    await expect(page.locator('.hub-card', { hasText: 'Accessibility' })).toContainText('On because customers use it')
  }
  await mine.getByRole('button', { name: 'See them in the catalogue' }).click()
  await listIsMine()
  await page.reload()
  await listIsMine()
  // In a new tab a pack has the answers too.
  await expect(page.locator('.hub-card-name', { hasText: /^CI\/CD$/ })).toHaveAttribute('href', /#\/c\/concern-ci-cd\/for\/SIZE%3Ateam%2CUSERS%3Apublic/)
  // A pack opens on what the answers propose: a team, so a second person approves.
  await page.locator('.hub-card-name', { hasText: /^CI\/CD$/ }).click()
  await expect(page.getByRole('radio', { name: /a second person has approved it/ })).toBeChecked()
  await page.keyboard.press('Escape')
  // Changed on the first page, or forgotten: one list of every pack.
  await page.getByRole('button', { name: 'Change the answers' }).click()
  await expect(mine.getByRole('radio', { name: 'one team', exact: true })).toBeChecked()
  await mine.getByRole('button', { name: 'See them in the catalogue' }).click()
  await page.getByRole('button', { name: 'Forget them' }).click()
  await expect(page.locator('.hub-group', { hasText: 'Off for your project' })).toHaveCount(0)
  await expect(page).toHaveURL(/#\/browse$/)
})

test('the published catalogue offers no filter by status and no sort by connections, which its packs do not have, and a card repeats no numbers', async ({ page, studio }) => {
  await page.goto('/#/browse')
  await studio.until(page.locator('.hub-card').first())
  await expect(page.locator('.hub-facet')).toHaveCount(0)
  await expect(page.locator('.hub-sort option')).toHaveText(['Name', 'Category'])
  await expect(page.locator('.hub-card .hub-badge')).toHaveCount(0)
})

test('a concept link followed inside the Hub opens that concept', async ({ page, studio }) => {
  // The address was written back to the catalogue's while the concept was
  // still loading, and the link opened nothing.
  await page.goto('/#/browse')
  await studio.until(page.getByPlaceholder('Search packs…'))
  await page.goto(`/#/c/${CONCEPT}/v/canvas`)
  await studio.until(studio.nodes)
  await expect(page).toHaveURL(new RegExp(`#/c/${CONCEPT}`))
})

test('a link to an older pack opens the one that took its place, and one nothing took the place of is named over the catalogue (Old pack link followed)', async ({ page, studio }) => {
  const all = await catalogue(page)
  await page.goto('/#/c/concern-retention')
  await studio.until(page.getByRole('dialog', { name: 'Personal data' }))
  await expect(page).toHaveURL(/#\/c\/concern-personal-data/)
  for (const [link, name] of [['c/concern-eu-dora', 'eu dora'], ['cat/operability', 'operability']]) {
    await page.goto(`/?${name.length}#/${link}`)
    await studio.until(page.getByText(`The Hub no longer has “${name}”.`))
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.hub-card')).toHaveCount(all.length)
    await expect(page).toHaveURL(/#\/browse$/)
  }
  // Said until the reader goes on.
  await page.locator('.hub-card-name', { hasText: /^Secrets$/ }).click()
  await studio.until(page.getByRole('dialog', { name: 'Secrets' }))
  await expect(page.getByText('The Hub no longer has')).toHaveCount(0)
})

test('the same address reported again leaves an open pack in its mode, with its answers (Back leaves an open pack as it is)', async ({ page, studio }) => {
  await page.goto('/#/c/concern-dependencies/v/wiki/for/SIZE%3Ateam')
  const field = page.getByRole('complementary', { name: 'Answers' }).getByRole('spinbutton').first()
  await studio.until(field)
  await field.fill('30')
  await field.press('Enter')
  await expect(page.locator('.wiki-page')).toContainText('within 30 days')
  await page.evaluate(() => { window.dispatchEvent(new PopStateEvent('popstate')); window.dispatchEvent(new HashChangeEvent('hashchange')) })
  await studio.advance(500)
  await expect(page.locator('.wiki-page')).toContainText('within 30 days')
  await expect(field).toHaveValue('30')
})

test('an unknown concept link falls back to the catalogue', async ({ page, studio }) => {
  await page.goto('/#/c/no-such-concept')
  await studio.until(page.getByPlaceholder('Search packs…'))
  await expect(studio.nodes).toHaveCount(0)
})
