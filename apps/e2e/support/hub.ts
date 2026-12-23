import type { Page } from '@playwright/test'

/** hub.radical.tools answered by the Hub this repository builds, served on
 *  `port`: Studio has no packs of its own and reads them there (ADR One Hub
 *  address, read live), and a test reads no network. Playwright asks the
 *  route added last first: this one comes after the guard that stops the
 *  network, and a test's own comes before both. */
export async function serveHub(page: Page, port: number): Promise<void> {
  await page.route(/^https:\/\/hub\.radical\.tools\/hub\//, async (route) => {
    try {
      const response = await route.fetch({ url: `http://localhost:${port}` + new URL(route.request().url()).pathname })
      await route.fulfill({ response, headers: { ...response.headers(), 'content-type': 'application/json' } })
    } catch { /* the test ended while a pack was on its way */ }
  })
}
