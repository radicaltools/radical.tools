// ─── A Radical Forge run in Studio, live or replayed ────────────────────────
// The live Forge tests (apps/bench/forge-live, ADR Live Forge tests by hand,
// recordings in every PR) run Forge in Studio with a real model and, with
// --record, keep what the model answered; tests/studio/forge-replay.spec.ts
// answers Studio with the recording, with no network and no key. Element
// ids come from a fixed sequence in both, so the recorded tool calls name
// the elements the replay makes.

import type { Locator, Page, Route } from '@playwright/test'
import { HUB_PORT } from '../playwright.config'

/** The seed of the element ids of a live run and of its replay. */
export const FORGE_SEED = 20261129

/** The id of the model a Forge run is made in (a browser model). */
export const FORGE_DOC_ID = 'forge-live'

/** One exchange with the model: what Studio asked, by its signature, and what came back. */
export interface RecordedExchange {
  /** The first line of the conversation's first message and the number of messages: which call it is. */
  signature: string
  response: unknown
}

export interface ForgeRecording {
  format: 'radical-forge-recording'
  version: 1
  /** The brief's id, and its text as given to Forge. */
  brief: string
  text: string
  model: string
  recordedAt: string
  seed: number
  /** The stages that stopped at their round limit in the recorded run: a
   *  replay stops the same ones, no more (the live run's report judges them). */
  stopped?: string[]
  exchanges: RecordedExchange[]
}

/** What a driven run reports besides its model. */
export interface ForgeRunReport {
  stopped: string[]
  errors: string[]
  tokens: string | null
  minutes: number
}

/** Element ids from a fixed sequence: crypto.randomUUID returns the same ids in every run. */
export async function fixedIds(page: Page, seed: number): Promise<void> {
  await page.addInitScript((s) => {
    let state = s >>> 0
    const next = (): number => {
      // mulberry32
      state = (state + 0x6d2b79f5) >>> 0
      let t = state
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0)
    }
    const hex = (n: number, len: number): string => n.toString(16).padStart(8, '0').slice(0, len)
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: () => `${hex(next(), 8)}-${hex(next(), 4)}-4${hex(next(), 3)}-${(8 + (next() % 4)).toString(16)}${hex(next(), 3)}-${hex(next(), 8)}${hex(next(), 4)}`,
    })
  }, seed)
}

/** Studio set up for a run: the AI provider, an empty model of the governance metamodel, and the Hub of this build. */
export async function prepareStudio(page: Page, opts: { key: string; model: string }): Promise<void> {
  await page.addInitScript(([key, model, id]) => {
    if (localStorage.getItem('radical-docs-index')) return
    localStorage.setItem('radical-studio-settings', JSON.stringify({ setupDone: true }))
    localStorage.setItem('radical-ai-settings', JSON.stringify({ enabled: true, active: 'anthropic', providers: { anthropic: { apiKey: key, baseUrl: '', model } } }))
    localStorage.setItem('radical-docs-index', JSON.stringify({ docs: [{ id, name: 'Forge live', source: 'ls', lastModified: 0 }], activeId: id }))
    localStorage.setItem(`radical-doc:${id}`, JSON.stringify({ nodes: [], relations: [], metamodel: { id: 'c4-ddd-governance-builtin', name: 'Radical', nodeTypes: {}, relationTypes: {} } }))
  }, [opts.key, opts.model, FORGE_DOC_ID] as const)
  // The Hub's concern packs of this build, not hub.radical.tools': a
  // recording holds the packs it was made with.
  await page.route(/^https:\/\/hub\.radical\.tools\/hub\//, async (route) => {
    const response = await route.fetch({ url: `http://localhost:${HUB_PORT}` + new URL(route.request().url()).pathname })
    await route.fulfill({ response, headers: { ...response.headers(), 'content-type': 'application/json' } })
  })
}

const signatureOf = (body: { messages?: Array<{ content?: unknown }> }): string => {
  const first = body.messages?.[0]?.content
  const text = typeof first === 'string' ? first : Array.isArray(first) ? String((first[0] as { text?: unknown })?.text ?? '') : ''
  return `${text.split('\n')[0].slice(0, 160)} · ${body.messages?.length ?? 0}`
}

/** Passes each call to the model through, keeping what came back in `into` when given. */
export async function passThrough(page: Page, into?: RecordedExchange[]): Promise<void> {
  await page.route('https://api.anthropic.com/v1/messages', async (route: Route) => {
    // route.fetch gives up after 30 s by default, and a handler that throws
    // leaves the page's request unanswered for good: Studio, whose call to
    // the model has no time limit, would then wait for ever. A long answer is
    // waited for; a call that fails reaches Studio as the failed request it
    // is, its Try again to follow.
    const response = await route.fetch({ timeout: 10 * 60_000 }).catch(() => null)
    if (!response) return route.abort('timedout')
    const text = await response.text()
    if (into && response.ok()) {
      try { into.push({ signature: signatureOf(route.request().postDataJSON() as never), response: JSON.parse(text) }) } catch { /* not JSON: not kept */ }
    }
    await route.fulfill({ response, body: text })
  })
}

/** Answers each call to the model from the recording, in order. A call the
 *  recording does not expect is answered with an error and listed in `mismatches`. */
export async function replay(page: Page, recording: ForgeRecording, mismatches: string[]): Promise<void> {
  let next = 0
  await page.route('https://api.anthropic.com/v1/messages', async (route: Route) => {
    const signature = signatureOf(route.request().postDataJSON() as never)
    const exchange = recording.exchanges[next]
    if (!exchange || exchange.signature !== signature) {
      mismatches.push(`call ${next + 1}: Studio asked "${signature}", the recording has "${exchange?.signature ?? 'nothing more'}"`)
      // FORGE_REPLAY_DUMP=<file>: the first request the recording does not hold, to see where the run went another way.
      if (process.env.FORGE_REPLAY_DUMP && mismatches.length === 1) (await import('node:fs')).writeFileSync(process.env.FORGE_REPLAY_DUMP, JSON.stringify(route.request().postDataJSON()))
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'The recording expected another call: record it again (npm run forge:live -- --record).' } }) })
    }
    next++
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(exchange.response) })
  })
}

/** Runs Forge in Studio on `brief` to its end as a person who skips the
 *  questions, accepts every proposal and brings in what each Hub check
 *  starts with would. */
export async function driveForge(page: Page, brief: string, opts: { timeoutMs?: number; log?: (line: string) => void } = {}): Promise<ForgeRunReport> {
  const log = opts.log ?? (() => {})
  const started = Date.now()
  await page.goto(`/#/d/${encodeURIComponent(`ls:${FORGE_DOC_ID}`)}/m/designer`)
  await page.getByRole('button', { name: 'Open Radical Forge' }).click({ timeout: 60_000 })
  const forge = page.getByRole('dialog', { name: 'Radical Forge', exact: true })
  await forge.locator('.forge-textarea').fill(brief)
  await forge.getByRole('button', { name: 'Start with Requirements →' }).click()
  const errors = new Set<string>()
  // The Hub check before and after C4: through its pack pages to Bring in, with the answers it starts at and the packs its rules pick.
  // The bar's labels say what happens; the order is what a person who
  // skips the questions and accepts every proposal clicks first.
  const buttons: Array<string | RegExp> = ['Generate without answers', /^Generate (?!without)(?!.*again$)/, 'Review the model', /^(Add |Make this change$)/, 'Skip the wireframes', 'Try again', /^Next pack/, /^Bring in/, /^(Check the Hub|Go to .+|Finish the run) →$/]
  let lastStep = ''
  let settledSince = 0
  while (Date.now() - started < (opts.timeoutMs ?? 90 * 60_000)) {
    const step = (await forge.locator('.forge-step.active .forge-step-name').textContent({ timeout: 5_000 }).catch(() => '')) ?? ''
    if (step !== lastStep) { log(`step ${step}`); lastStep = step }
    for (const e of await forge.locator('.forge-progress-entry-error').allTextContents().catch(() => [])) errors.add(e.replace(/^⚠\s*/, '').trim())
    // The Finish step: done once its check, and the rounds it runs by itself, have settled.
    if (step === 'Finish' && await forge.getByTestId('forge-check').isVisible().catch(() => false)) {
      const busy = await forge.getByRole('button', { name: 'Fixing…' }).count()
      if (!busy) { settledSince ||= Date.now(); if (Date.now() - settledSince > 20_000) break } else settledSince = 0
    }
    let clicked = false
    // A stage stopped at its round limit: going on with what it made, from the ⋯ menu, as a person who accepts what comes.
    const keepGoing = forge.getByRole('button', { name: /^Keep (generating|reviewing)/ })
    if (await keepGoing.isVisible().catch(() => false)) {
      await forge.getByRole('button', { name: /^More/ }).click({ timeout: 10_000 }).catch(() => {})
      await forge.getByRole('menuitem', { name: 'Go on with what it made' }).click({ timeout: 10_000 }).catch(() => {})
      log(`went on with what it made on ${step}`)
      clicked = true
    }
    for (const name of clicked ? [] : buttons) {
      const candidates: Locator = forge.getByRole('button', { name, exact: typeof name === 'string' })
      for (const b of await candidates.all()) {
        if (!(await b.isVisible().catch(() => false)) || !(await b.isEnabled().catch(() => false))) continue
        // The label is read before the click: a Generate button is gone once
        // clicked, and reading it then waited for ever (live run 5 hung on Review).
        const label = typeof name === 'string' ? name : (await b.textContent({ timeout: 5_000 }).catch(() => null))?.trim() ?? String(name)
        await b.click({ timeout: 10_000 }).catch(() => {})
        log(`clicked ${label} on ${step}`)
        clicked = true
        break
      }
      if (clicked) break
    }
    await page.waitForTimeout(clicked ? 1500 : 3000)
  }
  const stopped = await forge.locator('.forge-step.stopped .forge-step-name').allTextContents()
  const tokens = (await forge.locator('.forge-session-usage').textContent().catch(() => null))?.trim() ?? null
  return { stopped, errors: [...errors], tokens, minutes: Math.round((Date.now() - started) / 60_000) }
}

/** The model the run left, as Studio saved it. */
export async function savedModel(page: Page): Promise<unknown> {
  const text = await page.evaluate((id) => localStorage.getItem(`radical-doc:${id}`), FORGE_DOC_ID)
  return text ? JSON.parse(text) : null
}
