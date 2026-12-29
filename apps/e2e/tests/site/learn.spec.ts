// The Learn page (apps/web/learn.html): a map of the films on the YouTube
// channel, read from the top. The site is apps/web served from disk as the
// deploy publishes it, and every request beyond it is blocked
// (tests/ux/journeys.ts), so a film's player never loads here: what is
// checked is that the page asks for it only when a film is opened.
import { expect, test, type Page } from '@playwright/test'
import { SITE, webContext } from '../ux/journeys'

/** Opens the Learn page and records every request it makes to YouTube. */
async function openLearn(page: Page): Promise<string[]> {
  const youtube: string[] = []
  page.on('request', (request) => { if (/(^|\.)(youtube(-nocookie)?\.com|ytimg\.com)$/.test(new URL(request.url()).hostname)) youtube.push(request.url()) })
  await page.goto(`${SITE}/learn.html`)
  await expect(page.locator('.metro a.stop-card[data-video]')).toHaveCount(14)
  return youtube
}

test.describe('Learn page', () => {
  test('maps the films as a tree: the introduction, the building blocks, then In Depth beside In Action and the use cases below', async ({ browser }, info) => {
    const context = await webContext(browser, info)
    const page = await context.newPage()
    const youtube = await openLearn(page)

    const deep = page.locator('.group-deep'), action = page.locator('.group-action'), useCases = page.locator('.group-uc')
    await expect(deep.getByRole('heading', { name: 'In Depth' })).toBeVisible()
    await expect(deep.locator('a.stop-card[data-video]')).toHaveCount(3)
    await expect(action.getByRole('heading', { name: 'In Action' })).toBeVisible()
    await expect(action.locator('a.stop-card[data-video]')).toHaveCount(2)
    await expect(useCases.getByRole('heading', { name: 'Ways to use it' })).toBeVisible()
    await expect(useCases.locator('a.stop-card[data-video]')).toHaveCount(7)

    const [intro, blocks, d, a, u] = await Promise.all(
      [page.locator('.n-intro .stop-card'), page.locator('.n-bb .stop-card'), deep, action, useCases].map((l) => l.boundingBox()))
    expect(blocks!.y).toBeGreaterThan(intro!.y + intro!.height)
    expect(d!.y).toBeGreaterThan(blocks!.y + blocks!.height)
    expect(Math.abs(d!.y - a!.y)).toBeLessThan(2)
    expect(d!.x + d!.width).toBeLessThan(a!.x)
    expect(u!.y).toBeGreaterThan(Math.max(d!.y + d!.height, a!.y + a!.height))
    // the branches, each a shared elbow and a drop: the introduction to the
    // building blocks, the building blocks to the three groups, In Depth's
    // films one to the next, In Action's episodes one to the next and to those
    // still to come
    await expect(page.locator('.metro-branches path')).toHaveCount(16)

    expect(youtube).toEqual([])
    await context.close()
  })

  test('on a phone each group is a line of films down the page, without branches', async ({ browser }, info) => {
    const context = await webContext(browser, info)
    const page = await context.newPage()
    await page.setViewportSize({ width: 390, height: 844 })
    await openLearn(page)

    await expect(page.locator('.metro-branches')).toBeHidden()
    await expect(page.locator('.group-uc .stop-dot')).toHaveCount(7)
    await expect(page.locator('.group-uc .stop-dot').first()).toBeVisible()
    const [d, a, u] = await Promise.all([page.locator('.group-deep'), page.locator('.group-action'), page.locator('.group-uc')].map((l) => l.boundingBox()))
    expect(a!.y).toBeGreaterThan(d!.y + d!.height)
    expect(u!.y).toBeGreaterThan(a!.y + a!.height)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await context.close()
  })

  test('a film opened plays on the page, from youtube-nocookie.com only then, and stops when closed', async ({ browser }, info) => {
    const context = await webContext(browser, info)
    const page = await context.newPage()
    const youtube = await openLearn(page)
    expect(youtube).toEqual([])

    await page.locator('.n-bb .stop-card').click()
    const dialog = page.locator('dialog.video-dialog')
    await expect(dialog).toBeVisible()
    await expect(dialog.locator('iframe')).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/p2GMsmzKMkM\?/)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(dialog.locator('iframe')).toHaveCount(0)

    // Play all seven: the channel's playlist from the first use case on
    await page.getByRole('link', { name: 'Play all seven' }).click()
    const src = new URL((await dialog.locator('iframe').getAttribute('src'))!)
    expect(src.pathname).toBe('/embed/2XAFWIh6LEU')
    expect(src.searchParams.get('list')).toBe('PLfzY3dCHcDJ4')
    expect(src.searchParams.get('index')).toBe('2')
    await context.close()
  })

  test('the home page leads to it beside the introduction', async ({ browser }, info) => {
    const context = await webContext(browser, info)
    const page = await context.newPage()
    await page.goto(`${SITE}/`)
    await page.getByRole('link', { name: 'All the films: where to start' }).click()
    await expect(page).toHaveURL(`${SITE}/learn.html`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Where to start.')
    await context.close()
  })
})
