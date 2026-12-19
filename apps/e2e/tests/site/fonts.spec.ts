// Text does not move as fonts load: the home page, the manual and the Hub on
// a network where the font files arrive a second after the page. The text is
// there at once, in a system font fitted to Inter's widths, and stays where
// it is when Inter arrives. Everything comes from the page's own address.
import { expect, test } from '@playwright/test'
import { HUB, SITE, webContext } from '../ux/journeys'

const PAGES = [
  { name: 'home', url: `${SITE}/`, text: 'h1' },
  { name: 'manual', url: `${SITE}/manual.html`, text: 'h1' },
  { name: 'hub', url: `${HUB}/`, text: '.hub-hero-sub' },
]

for (const { name, url, text } of PAGES) {
  test(`${name}: text at once, Inter when it arrives, nothing moved, nothing from another server`, async ({ browser }, info) => {
    const context = await webContext(browser, info)
    let arrive = (): void => {}
    const arrived = new Promise<void>((resolve) => { arrive = resolve })
    await context.route(/\.woff2$/, async (route) => {
      await arrived
      await route.fallback()
    })
    const page = await context.newPage()
    const elsewhere: string[] = []
    page.on('request', (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(url).origin) elsewhere.push(r.url()) })
    await page.addInitScript(() => {
      const w = window as unknown as { shifted: number }
      w.shifted = 0
      new PerformanceObserver((list) => { for (const e of list.getEntries()) w.shifted += (e as unknown as { value: number }).value }).observe({ type: 'layout-shift', buffered: true })
    })
    // Not waiting for load: the style sheets' fonts hold it back.
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    const line = page.locator(text).first()
    await expect(line).toBeVisible()
    const inter = (): Promise<boolean> => page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Inter' && f.status === 'loaded'))
    await page.waitForTimeout(1000)
    expect(await inter()).toBe(false)
    const before = await line.boundingBox()

    arrive()
    await expect.poll(inter).toBe(true)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)
    const after = await line.boundingBox()
    expect(Math.abs(after!.y - before!.y)).toBeLessThan(2)
    expect(Math.abs(after!.height - before!.height)).toBeLessThan(2)
    expect(await page.evaluate(() => (window as unknown as { shifted: number }).shifted)).toBeLessThan(0.02)
    expect(elsewhere).toEqual([])
    await context.close()
  })
}
