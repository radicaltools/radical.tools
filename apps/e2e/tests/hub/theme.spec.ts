import { test, expect } from '../../support/fixtures'

// The Hub's theme switch, in the navigation bar it shares with radical.tools:
// the choice is kept in the browser storage of the Hub's own site (the key
// radical-theme) and the next visit opens in it.

test.beforeEach(async ({ page, baseURL }) => {
  // The catalogue of this build, as hub.spec.ts serves it.
  await page.route('https://hub.radical.tools/hub/**', async (route) => {
    const local = new URL(new URL(route.request().url()).pathname.slice(1), baseURL)
    const response = await route.fetch({ url: local.href })
    await route.fulfill({ response, headers: { ...response.headers(), 'content-type': 'application/json' } })
  })
})

test('the theme switch of the Hub changes the theme, and the next visit opens in the theme chosen', async ({ page }) => {
  await page.goto('/')
  const root = page.locator('html')
  // No theme chosen yet: the Hub opens dark.
  await expect(root).toHaveAttribute('data-theme', 'dark')

  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(root).toHaveAttribute('data-theme', 'light')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('radical-theme'))).toBe('light')

  // The next visit.
  await page.reload()
  await expect(root).toHaveAttribute('data-theme', 'light')

  // And back.
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('radical-theme'))).toBe('dark')
  await page.reload()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible()
})
