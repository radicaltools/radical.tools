import type { Page } from '@playwright/test'
import { test, expect } from '../../support/fixtures'

// The AI assistant in Quick Search and the AI providers dialog. The
// providers are scripted: no network, no real key.

interface ProviderKeys { [provider: string]: { apiKey: string; baseUrl: string; model: string } }

/** AI switched on in this browser before the app loads (kept when the page is loaded again). */
async function aiSetUp(page: Page, active: string, providers: ProviderKeys): Promise<void> {
  await page.addInitScript((json) => {
    if (!localStorage.getItem('radical-ai-settings')) localStorage.setItem('radical-ai-settings', json)
  }, JSON.stringify({ enabled: true, active, providers }))
}

const ANTHROPIC: ProviderKeys = { anthropic: { apiKey: 'e2e', baseUrl: '', model: '' } }

const anthropicAnswer = (content: unknown[], stop: string): { contentType: string; body: string } => ({
  contentType: 'application/json',
  body: JSON.stringify({ model: 'claude-haiku-4-5', content, stop_reason: stop, usage: { input_tokens: 10, output_tokens: 10 } }),
})

async function openProviders(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  // By its whole name: with no provider set up the disabled Radical Forge…
  // item names "AI → AI providers…" in its hint, and matches a part of it.
  await page.getByRole('menuitem', { name: 'AI providers…', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'AI provider settings' })
  await expect(dialog).toBeVisible()
  return dialog
}

test('Tab in the empty search box and the ✨ button switch Quick Search to AI mode, and ⌘/Ctrl+Enter sends the typed text straight to the assistant', async ({ page, studio }) => {
  await aiSetUp(page, 'anthropic', ANTHROPIC)
  const asked: string[] = []
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    asked.push(JSON.stringify((route.request().postDataJSON() as { messages: unknown }).messages))
    await route.fulfill(anthropicAnswer([{ type: 'text', text: 'Three systems and a customer.' }], 'end_turn'))
  })
  await studio.seed()
  await studio.open('v-context')
  const bar = page.locator('.quick-search-bar')
  const input = bar.locator('input')
  const toggle = bar.getByRole('button', { name: 'Toggle AI mode' })
  await expect(toggle).toBeVisible()
  await expect(input).toHaveAttribute('aria-label', 'Search')

  // Tab in the empty box: AI mode, the box still in hand.
  await input.click()
  await input.press('Tab')
  await expect(bar).toHaveClass(/ai-mode/)
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(input).toHaveAttribute('aria-label', 'Ask Anthropic (Claude)')
  await expect(input).toBeFocused()
  // Tab again: back to search.
  await input.press('Tab')
  await expect(bar).not.toHaveClass(/ai-mode/)
  await expect(input).toHaveAttribute('aria-label', 'Search')

  // The ✨ button does the same.
  await toggle.click()
  await expect(bar).toHaveClass(/ai-mode/)
  await expect(input).toBeFocused()
  await toggle.click()
  await expect(bar).not.toHaveClass(/ai-mode/)
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  // With words typed Tab does not switch.
  await input.fill('zzzz')
  await input.press('Tab')
  await expect(bar).not.toHaveClass(/ai-mode/)
  expect(asked).toEqual([])

  // ⌘/Ctrl+Enter in search mode: the words go to the assistant as they are.
  await input.fill('How many systems are there?')
  await input.press('ControlOrMeta+Enter')
  await expect(page.locator('.qs-ai-markdown')).toHaveText('Three systems and a customer.')
  expect(asked).toHaveLength(1)
  expect(asked[0]).toContain('How many systems are there?')
  await expect(input).toHaveValue('')
  await expect(bar).not.toHaveClass(/ai-mode/)
})

test('without an AI provider set up Quick Search offers no AI mode', async ({ page, studio }) => {
  let asked = 0
  await page.route('https://api.anthropic.com/v1/messages', async (route) => { asked++; await route.abort() })
  await studio.seed()
  await studio.open('v-context')
  const bar = page.locator('.quick-search-bar')
  const input = bar.locator('input')
  await expect(bar.locator('.qs-mode-toggle')).toBeHidden()
  await input.click()
  await input.press('Tab')
  await expect(bar).not.toHaveClass(/ai-mode/)
  await input.fill('How many systems are there?')
  await input.press('ControlOrMeta+Enter')
  await expect(page.locator('.qs-ai-banner')).toHaveCount(0)
  expect(asked).toBe(0)
})

test('an answer with focus_node pans and zooms the canvas to that node once the run has finished', async ({ page, studio }) => {
  await aiSetUp(page, 'anthropic', ANTHROPIC)
  let rounds = 0
  await page.route('https://api.anthropic.com/v1/messages', async (route) => {
    rounds++
    const afterTheCall = JSON.stringify((route.request().postDataJSON() as { messages: unknown }).messages).includes('tool_result')
    await route.fulfill(afterTheCall
      ? anthropicAnswer([{ type: 'text', text: 'Here is the Orders DB.' }], 'end_turn')
      : anthropicAnswer([{ type: 'tool_use', id: 'f1', name: 'focus_node', input: { id: 'db' } }], 'tool_use'))
  })
  await studio.seed()
  await studio.open('v-containers')
  const viewport = page.locator('.react-flow__viewport')
  const camera = async (): Promise<string> => await viewport.getAttribute('style') ?? ''
  const zoom = async (): Promise<number> => Number(/scale\(([\d.]+)\)/.exec(await camera())?.[1])
  /** How far the node's middle is from the canvas's, in screen px. */
  const offCentre = async (): Promise<{ dx: number; dy: number }> => {
    const node = (await studio.node('db').boundingBox())!
    const canvas = (await page.locator('.react-flow').boundingBox())!
    return {
      dx: Math.abs(node.x + node.width / 2 - (canvas.x + canvas.width / 2)),
      dy: Math.abs(node.y + node.height / 2 - (canvas.y + canvas.height / 2)),
    }
  }
  const before = await camera()
  // The whole view is fitted: the database is not in the middle.
  expect((await offCentre()).dx + (await offCentre()).dy).toBeGreaterThan(60)

  const input = page.locator('.quick-search-bar input')
  await input.fill('Show me the Orders DB node')
  await input.press('ControlOrMeta+Enter')
  await expect(page.locator('.qs-ai-markdown')).toHaveText('Here is the Orders DB.')
  expect(rounds).toBe(2)

  // The camera flies to the node: zoom 1.2, the node in the middle of the canvas.
  await expect.poll(zoom, { timeout: 10_000 }).toBeCloseTo(1.2, 2)
  await expect.poll(async () => (await offCentre()).dy, { timeout: 10_000 }).toBeLessThan(40)
  expect(await camera()).not.toBe(before)
  // Sideways the palette at the canvas's edge is allowed for.
  expect((await offCentre()).dx).toBeLessThan(200)
  await expect(studio.node('db')).toBeInViewport()
})

test('the AI settings, API keys included, are kept in this browser\'s localStorage alone, and the AI providers dialog warns against shared machines', async ({ page, studio }) => {
  const KEY = 'sk-e2e-secret-42'
  const carried: string[] = []
  page.on('request', (r) => {
    if (`${r.url()} ${r.postData() ?? ''} ${JSON.stringify(r.headers())}`.includes(KEY)) carried.push(r.url())
  })
  await studio.seed()
  await studio.open('v-context')
  let dialog = await openProviders(page)
  // The warning.
  await expect(dialog).toContainText('Settings are stored in this browser\'s localStorage — do not use shared machines for sensitive keys.')

  await dialog.getByRole('tab', { name: /OpenAI/ }).click()
  await dialog.locator('#ai-key').fill(KEY)
  await dialog.locator('#ai-model').fill('gpt-4o')

  /** Where this browser holds the key. */
  const holding = (): Promise<{ local: string[]; session: string[]; cookie: boolean }> => page.evaluate((key) => ({
    local: Object.keys(localStorage).filter((k) => (localStorage.getItem(k) ?? '').includes(key)),
    session: Object.keys(sessionStorage).filter((k) => (sessionStorage.getItem(k) ?? '').includes(key)),
    cookie: document.cookie.includes(key),
  }), KEY)
  await expect.poll(holding).toEqual({ local: ['radical-ai-settings'], session: [], cookie: false })
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('radical-ai-settings')!) as { providers: { openai: { apiKey: string; model: string } } })
  expect(stored.providers.openai).toMatchObject({ apiKey: KEY, model: 'gpt-4o' })
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)

  // The page loaded again reads them from there: nothing else held them.
  await page.reload()
  await studio.ready()
  dialog = await openProviders(page)
  await dialog.getByRole('tab', { name: /OpenAI/ }).click()
  await expect(dialog.locator('#ai-key')).toHaveValue(KEY)
  await expect(dialog.locator('#ai-model')).toHaveValue('gpt-4o')
  // Not in the model's document either, and no request carried the key.
  expect(await holding()).toEqual({ local: ['radical-ai-settings'], session: [], cookie: false })
  expect(carried).toEqual([])
})

test('Test connection sends a short ping to the provider with the pasted key and shows ✓ OK with the reply, or ✕ with the error', async ({ page, studio }) => {
  const pings: Array<{ authorization?: string; body: { model: string; max_tokens: number; messages: Array<{ role: string; content: string }> } }> = []
  let reachable = true
  await page.route('https://api.openai.com/v1/chat/completions', async (route) => {
    if (!reachable) { await route.abort(); return }
    pings.push({ authorization: route.request().headers().authorization, body: route.request().postDataJSON() })
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ model: 'gpt-4o-mini', choices: [{ message: { role: 'assistant', content: 'pong' }, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 1 } }),
    })
  })
  await studio.seed()
  await studio.open('v-context')
  const dialog = await openProviders(page)
  await dialog.getByRole('tab', { name: /OpenAI/ }).click()
  const ping = dialog.getByRole('button', { name: 'Test connection' })
  // No key, no test.
  await expect(ping).toBeDisabled()
  await dialog.locator('#ai-key').fill('sk-e2e')

  await ping.click()
  await expect(dialog.locator('.ai-test-result.ok')).toHaveText('✓ OK · pong')
  expect(pings).toHaveLength(1)
  expect(pings[0].authorization).toBe('Bearer sk-e2e')
  expect(pings[0].body.model).toBe('gpt-4o-mini')
  expect(pings[0].body.max_tokens).toBe(8)
  expect(pings[0].body.messages).toHaveLength(1)
  expect(pings[0].body.messages[0].content).toContain('ping')

  // The provider out of reach: the error, in its words.
  reachable = false
  await ping.click()
  await expect(dialog.locator('.ai-test-result.err')).toHaveText(/^✕ .*Failed to fetch/)
  await expect(dialog.locator('.ai-test-result.ok')).toHaveCount(0)
  expect(pings).toHaveLength(1)
})

test('making another provider the active one clears the conversation and the last answer, and the next prompt starts a new conversation', async ({ page, studio }) => {
  await aiSetUp(page, 'openai', {
    openai: { apiKey: 'sk-e2e', baseUrl: '', model: '' },
    gemini: { apiKey: 'g-e2e', baseUrl: '', model: '' },
  })
  const toOpenAI: string[] = []
  const toGemini: string[] = []
  const answers = ['Two systems.', 'The Bookstore has three containers.']
  await page.route('https://api.openai.com/v1/chat/completions', async (route) => {
    toOpenAI.push(JSON.stringify((route.request().postDataJSON() as { messages: unknown }).messages))
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ model: 'gpt-4o-mini', choices: [{ message: { role: 'assistant', content: answers[toOpenAI.length - 1] ?? 'No more.' }, finish_reason: 'stop' }] }),
    })
  })
  await page.route(/^https:\/\/generativelanguage\.googleapis\.com\//, async (route) => {
    toGemini.push(route.request().postData() ?? '')
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: 'A fresh start.' }] }, finishReason: 'STOP' }] }),
    })
  })
  await studio.seed()
  await studio.open('v-context')
  const input = page.locator('.quick-search-bar input')
  const answer = page.locator('.qs-ai-markdown')
  const context = page.locator('.qs-ai-meta')
  const ask = async (text: string): Promise<void> => {
    await input.fill(text)
    await input.press('ControlOrMeta+Enter')
  }

  // A conversation of two turns with OpenAI: the second carries the first.
  await ask('How many systems are there?')
  await expect(answer).toHaveText('Two systems.')
  await expect(page.locator('.qs-ai-name')).toHaveText('OpenAI (ChatGPT)')
  await ask('And how many containers in the Bookstore?')
  await expect(answer).toHaveText('The Bookstore has three containers.')
  expect(toOpenAI).toHaveLength(2)
  expect(toOpenAI[0]).not.toContain('Two systems.')
  expect(toOpenAI[1]).toContain('How many systems are there?')
  expect(toOpenAI[1]).toContain('Two systems.')
  await expect(context).toContainText('4 messages in context')

  // Gemini made the active provider.
  const dialog = await openProviders(page)
  await dialog.getByRole('tab', { name: /Gemini/ }).click()
  await dialog.getByRole('button', { name: 'Set as active' }).click()
  await expect(dialog.locator('.ai-active-badge')).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toHaveCount(0)

  // The last answer and the conversation are gone.
  await expect(answer).toHaveCount(0)
  await expect(context).toHaveCount(0)

  // The next prompt goes to Gemini with nothing of the earlier turns.
  await ask('What does the Customer use?')
  await expect(answer).toHaveText('A fresh start.')
  await expect(page.locator('.qs-ai-name')).toHaveText('Google Gemini')
  expect(toGemini).toHaveLength(1)
  expect(toGemini[0]).toContain('What does the Customer use?')
  expect(toGemini[0]).not.toContain('How many systems are there?')
  expect(toGemini[0]).not.toContain('Two systems.')
  expect(toGemini[0]).not.toContain('The Bookstore has three containers.')
  expect(toOpenAI).toHaveLength(2)
  await expect(context).toContainText('2 messages in context')
})
