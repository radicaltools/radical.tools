// ─── Radical Assay: the Explore stage's browser ──────────────────────────────
// ADR Assay explores the running application. The server, not the agent,
// drives the browser: it opens a web application running on this machine
// with Playwright (the user's Chrome, else Playwright's Chromium), reads each
// screen (its address, title, headings and the controls it can act on, each
// with a reference, its role and its name), keeps its screenshot, and records
// each action of the agent as the next step of a named path. It stays on the
// application's host and leaves alone a control whose name says it pays or
// deletes an account: the user runs the application on a test database, so
// everything else may be clicked.

import { mkdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { Browser, BrowserContext, Locator, Page, Request } from 'playwright-core'
import { holdsGeneratedId } from '@radical/assay'
import type { Control, PathFact, RepositoryFacts, ScreenFact, Step } from '@radical/assay'

/** A host of this machine: the only ones explored. */
export function localHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase()
  return host === 'localhost' || host.endsWith('.localhost') || /^127\.\d+\.\d+\.\d+$/.test(host) || host === '::1' || host === '0.0.0.0'
}

/** A control whose name says it moves money or ends an account: never acted on. */
const DESTRUCTIVE = /\b(pay|payment|pay now|purchase|buy( now)?|transfer( money| funds)?|wire|send money|(delete|close|deactivate|remove|terminate) (my |your |the |this )?account)\b/i

/** At most this many controls of a screen are listed; at most this many screens a run keeps. */
const MAX_CONTROLS = 150
const MAX_SCREENS = 300
const ACTION_TIMEOUT = 10_000
/** A page is read once nothing on it has changed for QUIET ms and nothing is loading, or after SETTLE ms. */
const QUIET = 300
const SETTLE = 4_000

export type ExploreAction = Step['action']

/** What a call of the Explore stage gives back: the screen reached, or why nothing was done. */
export type Explored = { screen: ScreenFact; path: PathFact; note?: string } | { problem: string }

/** Reads the controls, headings and title of the page in the browser, and tags each control with
 *  its reference (data-assay-ref) so an action finds it. Plain JavaScript, sent to the page as it
 *  is: a function compiled here would carry the bundler's helpers, which the page does not have. */
const READ_PAGE = String.raw`(max) => {
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
  }
  const text = (t) => (t || '').replace(/\s+/g, ' ').trim()
  const roleOf = (el) => {
    const given = el.getAttribute('role')
    if (given) return given
    const tag = el.tagName
    if (tag === 'A') return el.hasAttribute('href') ? 'link' : null
    if (tag === 'BUTTON') return 'button'
    if (tag === 'SELECT') return 'combobox'
    if (tag === 'TEXTAREA') return 'textbox'
    if (tag === 'INPUT') {
      const roles = { checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button', reset: 'button', image: 'button', search: 'searchbox', range: 'slider', number: 'spinbutton' }
      return roles[el.type] || 'textbox'
    }
    return null
  }
  const nameOf = (el) => {
    const label = el.getAttribute('aria-label')
    if (label) return text(label)
    const by = el.getAttribute('aria-labelledby')
    if (by) return text(by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent).join(' '))
    if (el.labels && el.labels.length) return text(Array.from(el.labels).map((l) => l.textContent).join(' '))
    if (el.tagName === 'INPUT' && ['submit', 'button', 'reset'].includes(el.type)) return text(el.value)
    const inner = text(el.innerText)
    if (inner) return inner.slice(0, 80)
    const img = el.querySelector('img')
    return text(el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt') || (img && img.alt))
  }
  for (const old of document.querySelectorAll('[data-assay-ref]')) old.removeAttribute('data-assay-ref')
  const selector = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=switch], [role=combobox], [role=textbox], [role=option]'
  const controls = []
  for (const el of document.querySelectorAll(selector)) {
    if (controls.length >= max) break
    if (!visible(el) || el.disabled) continue
    const role = roleOf(el)
    if (!role) continue
    const ref = 'e' + (controls.length + 1)
    el.setAttribute('data-assay-ref', ref)
    controls.push({ ref, role, name: nameOf(el) })
  }
  const headingElements = Array.from(document.querySelectorAll('h1, h2, h3, [role=heading]')).filter(visible)
  // The dialog on top: its name, else its heading, else its first line.
  const dialogElement = Array.from(document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]')).filter((d) => visible(d) && text(d.innerText)).pop()
  let dialog = ''
  if (dialogElement) {
    const by = dialogElement.getAttribute('aria-labelledby')
    const inner = dialogElement.querySelector('h1, h2, h3, h4, h5, h6, [role=heading]')
    dialog = (text(dialogElement.getAttribute('aria-label')) || (by && text(by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent).join(' ')))
      || (inner && text(inner.textContent)) || text(dialogElement.innerText.trim().split('\n')[0])).slice(0, 60)
  }
  // Where the elements stand, for the mockup's wireframe: only what is on top (a dialog hides the page behind it).
  const W = window.innerWidth
  const H = window.innerHeight
  const boxes = []
  const place = (r) => {
    const left = Math.max(0, r.left), top = Math.max(0, r.top)
    return { left: Math.round(left), top: Math.round(top), width: Math.round(Math.min(W, r.right) - left), height: Math.round(Math.min(H, r.bottom) - top) }
  }
  const onTop = (el, b) => {
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
    return !hit || hit === el || el.contains(hit) || hit.contains(el)
  }
  const add = (kind, el, rect, label, least) => {
    const b = place(rect)
    if (b.width < least || b.height < least || !onTop(el, b)) return
    boxes.push(Object.assign({ kind }, label ? { label: label.slice(0, 80) } : {}, b))
  }
  const acts = Array.from(document.querySelectorAll('[data-assay-ref]'))
  const kinds = { link: 'link', tab: 'tab', combobox: 'combobox', checkbox: 'checkbox', switch: 'checkbox', radio: 'radio', textbox: 'textbox', searchbox: 'textbox', spinbutton: 'textbox' }
  for (const el of acts) add(kinds[roleOf(el)] || 'button', el, el.getBoundingClientRect(), nameOf(el), 3)
  for (const el of headingElements) if (!el.closest('[data-assay-ref]')) add('heading', el, el.getBoundingClientRect(), text(el.textContent), 3)
  const inControl = (el) => el.closest('[data-assay-ref]')
  let panels = 0
  let images = 0
  for (const el of Array.from(document.body ? document.body.querySelectorAll('*') : []).slice(0, 5000)) {
    if (inControl(el)) continue
    const tag = el.tagName.toLowerCase()
    const picture = ['img', 'svg', 'canvas', 'video', 'picture'].includes(tag)
    if (!picture && el.ownerSVGElement && tag !== 'foreignobject') continue
    const rect = el.getBoundingClientRect()
    const area = rect.width * rect.height
    if (area < 400 || area > W * H * 0.9 || !visible(el)) continue
    // A drawing surface as large as the window's half is where things are drawn, not a picture.
    if (picture) { if (area < W * H * 0.4 && images < 40) { images++; add('image', el, rect, '', 12) } continue }
    if (area < 2500 || panels >= 60) continue
    const s = getComputedStyle(el)
    const lined = ['Top', 'Right', 'Bottom', 'Left'].filter((side) => parseFloat(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none' && !/, 0\)$|transparent/.test(s['border' + side + 'Color'])).length
    const parent = el.parentElement && getComputedStyle(el.parentElement).backgroundColor
    const filled = !/, 0\)$|transparent/.test(s.backgroundColor) && s.backgroundColor !== parent
    if (el === dialogElement || lined === 4 || s.boxShadow !== 'none' || filled) { panels++; add('panel', el, rect, '', 20) }
  }
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(), n = 0; node && n < 150; node = walker.nextNode()) {
    const el = node.parentElement
    if (!el || !node.data.trim() || inControl(el) || el.closest('h1, h2, h3, [role=heading], script, style, noscript, template') || !visible(el)) continue
    range.selectNodeContents(node)
    n++
    add('text', el, range.getBoundingClientRect(), '', 3)
  }
  const headings = headingElements.map((h) => text(h.textContent)).filter(Boolean).slice(0, 20)
  const words = text(document.body ? document.body.innerText : '').slice(0, 600)
  return { title: document.title, headings, controls, text: words, dialog, layout: { width: W, height: H, boxes } }
}`

/** Waits in the page until nothing on it has changed for `quiet` ms and no finite animation runs, at most `max` ms. */
const SETTLED = String.raw`(quiet, max) => new Promise((done) => {
  let timer
  const end = () => { clearTimeout(timer); clearTimeout(limit); observer.disconnect(); done() }
  const moving = () => (document.getAnimations ? document.getAnimations() : []).some((a) => a.playState === 'running' && a.effect && Number.isFinite(a.effect.getComputedTiming().endTime))
  const again = () => { clearTimeout(timer); timer = setTimeout(() => (moving() ? again() : end()), quiet) }
  const observer = new MutationObserver(again)
  const limit = setTimeout(end, max)
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
  again()
})`

/** The role and name the browser's accessibility tree gives an element, as Playwright's getByRole matches them. */
async function accessible(element: Locator): Promise<{ role: string; name: string } | undefined> {
  const first = (await element.ariaSnapshot({ timeout: 2_000 }).catch(() => '')).split('\n')[0].replace(/^- /, '')
  const line = first.startsWith("'") ? first.replace(/^'|'(:.*)?$/g, '').replace(/''/g, "'") : first
  const got = /^([a-z]+) ("(?:[^"\\]|\\.)*")/.exec(line)
  if (!got) return undefined
  try { return { role: got[1], name: JSON.parse(got[2]) as string } } catch { return undefined }
}

export class Explorer {
  private browser?: Browser
  private context?: BrowserContext
  private page?: Page
  /** The current screen's controls, by reference. */
  private controls = new Map<string, Control>()
  private screen?: ScreenFact
  private path?: PathFact
  /** What was typed into password fields: never kept, and cut out of the addresses recorded. */
  private readonly secrets = new Set<string>()
  /** The page's requests not answered yet (a stream it keeps open aside). */
  private loading = new Set<Request>()

  /** `facts`: the run's Explore session, whose screens and paths it records; `dir`: where it keeps the screenshots;
   *  `root`: the central repository, the screenshots' paths are from. */
  constructor(private readonly facts: RepositoryFacts, private readonly dir: string, private readonly root: string, private readonly options: { browser?: string } = {}) {}

  /** The browser, launched once: the user's Chrome, else Playwright's Chromium. */
  private async launch(): Promise<Page | string> {
    if (this.browser?.isConnected()) return this.fresh()
    const { chromium } = await import('playwright-core')
    const tried: string[] = []
    for (const channel of this.options.browser ? [this.options.browser] : ['chrome', 'chromium']) {
      try {
        this.browser = await chromium.launch({ headless: true, ...(channel === 'chromium' ? {} : { channel }) })
        break
      } catch (error) {
        tried.push(`${channel}: ${(error as Error).message.split('\n')[0]}`)
      }
    }
    if (!this.browser) return `no browser to explore with (${tried.join('; ')}): install Google Chrome, or run npx playwright install chromium`
    return this.fresh()
  }

  /** A fresh session for a new path, signed out, as the path's test will start. */
  private async fresh(): Promise<Page> {
    await this.context?.close().catch(() => {})
    this.context = await this.browser!.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await this.context.newPage()
    this.page = page
    const loading = this.loading = new Set<Request>()
    page.on('request', (request) => { if (!['eventsource', 'websocket', 'ping'].includes(request.resourceType())) loading.add(request) })
    page.on('requestfinished', (request) => { loading.delete(request) })
    page.on('requestfailed', (request) => { loading.delete(request) })
    // A page the application opens beside it is not followed.
    this.context.on('page', (opened) => { if (opened !== page) void opened.close() })
    return page
  }

  /** The address as recorded: a value typed into a password field, or a parameter named like a secret, cut out. */
  private recorded(url: URL): URL {
    const out = new URL(url.href)
    for (const [key, value] of url.searchParams) {
      if (this.secrets.has(value) || /pass|pwd|secret|token|api[-_]?key/i.test(key)) out.searchParams.set(key, '***')
    }
    return out
  }

  async close(): Promise<void> {
    await this.browser?.close().catch(() => {})
    this.browser = undefined
    this.page = undefined
  }

  /** Waits until the page has stopped changing: an application that changes the address itself draws the new
   *  screen, or loads it, after the action is over. */
  private async settle(page: Page): Promise<void> {
    await page.waitForLoadState('domcontentloaded').catch(() => {})
    const until = Date.now() + SETTLE
    while (Date.now() < until) {
      // A page left while waiting (a form sent) is waited for again on the next one.
      const stayed = await page.evaluate(`(${SETTLED})(${QUIET}, ${Math.max(QUIET, until - Date.now())})`).then(() => true, () => false)
      if (!stayed) await page.waitForLoadState('domcontentloaded').catch(() => {})
      else if (!this.loading.size) return
    }
  }

  /** Reads the screen the page shows now, keeps its screenshot, and makes it a fact. */
  private async read(page: Page): Promise<ScreenFact> {
    await this.settle(page)
    const seen = await page.evaluate(`(${READ_PAGE})(${MAX_CONTROLS})`) as { title: string; headings: string[]; controls: Array<{ ref: string; role: string; name: string }>; text: string; dialog: string; layout: NonNullable<ScreenFact['layout']> }
    const url = this.recorded(new URL(page.url()))
    this.controls = new Map(seen.controls.map((c) => [c.ref, c]))
    // An action that changed nothing a user sees (a field filled) leaves the screen as it was.
    const same = (a: ScreenFact) => a.url === url.href && a.title === seen.title && (a.dialog ?? '') === seen.dialog && JSON.stringify(a.headings) === JSON.stringify(seen.headings)
      && JSON.stringify(a.controls.map((c) => [c.role, c.name])) === JSON.stringify(seen.controls.map((c) => [c.role, c.name]))
    if (this.screen && same(this.screen)) {
      this.screen = { ...this.screen, controls: seen.controls }
      const at = this.facts.screens.findIndex((x) => x.id === this.screen!.id)
      if (at >= 0) this.facts.screens[at] = this.screen
      return this.screen
    }
    const n = this.facts.screens.length + 1
    const file = join(this.dir, 'screens', `${String(n).padStart(3, '0')}.png`)
    mkdirSync(join(this.dir, 'screens'), { recursive: true })
    await page.screenshot({ path: file }).catch(() => {})
    const screen: ScreenFact = {
      id: `${this.facts.repository}:screen:${n}`,
      url: url.href,
      route: `${url.pathname}${url.search}${url.hash}`,
      title: seen.title,
      ...(seen.dialog ? { dialog: seen.dialog } : {}),
      headings: seen.headings,
      ...(seen.text ? { text: seen.text } : {}),
      controls: seen.controls,
      layout: seen.layout,
      evidence: { file: relative(this.dir, file).split('\\').join('/'), line: 1 },
    }
    this.facts.screens.push(screen)
    this.screen = screen
    return screen
  }

  /** How Playwright finds the control `ref` again, in another session too: by its role and name when that names it
   *  alone, else by its test id or an id the application did not generate, else the nth of its role and name, of its
   *  role or of its element; checked against the element itself. Never by the mark this run put on it. */
  private async locate(page: Page, control: Control): Promise<string> {
    const element = page.locator(`[data-assay-ref="${control.ref}"]`)
    const same = async (candidate: Locator): Promise<boolean> =>
      (await candidate.count().catch(() => 0)) === 1 && await candidate.getAttribute('data-assay-ref').catch(() => null) === control.ref
    const indexIn = (all: Locator): Promise<number> => all.evaluateAll((found, ref) => found.findIndex((x) => (x as unknown as { getAttribute(name: string): string | null }).getAttribute('data-assay-ref') === ref), control.ref).catch(() => -1)
    // The name the page's text gives, and the one the browser computes for it: they may part where elements meet.
    const names = [{ role: control.role, name: control.name }, await accessible(element)]
      .filter((x, i, all): x is { role: string; name: string } => !!x?.name && !holdsGeneratedId(x.name) && all.findIndex((y) => y?.role === x.role && y.name === x.name) === i)
    const byRole = names.map((x) => ({
      code: `getByRole(${JSON.stringify(x.role)}, { name: ${JSON.stringify(x.name)}, exact: true })`,
      found: page.getByRole(x.role as never, { name: x.name, exact: true }),
    }))
    for (const x of byRole) if (await same(x.found)) return x.code
    const ids = { testid: await element.getAttribute('data-testid').catch(() => null), id: await element.getAttribute('id').catch(() => null) }
    if (ids.testid && !holdsGeneratedId(ids.testid) && await same(page.getByTestId(ids.testid))) return `getByTestId(${JSON.stringify(ids.testid)})`
    // An id with a digit in it is often counted out or made up when the page is drawn (mui-12, a table's id).
    if (ids.id && /^[A-Za-z][A-Za-z_-]*$/.test(ids.id) && await same(page.locator(`#${ids.id}`))) return `locator(${JSON.stringify(`#${ids.id}`)})`
    for (const x of byRole) {
      const at = await indexIn(x.found)
      if (at >= 0) return `${x.code}.nth(${at})`
    }
    const ofRole = await indexIn(page.getByRole(control.role as never))
    if (ofRole >= 0) return `getByRole(${JSON.stringify(control.role)}).nth(${ofRole})`
    const tag = await element.evaluate((x) => (x as unknown as { tagName: string }).tagName.toLowerCase()).catch(() => '*')
    return `locator(${JSON.stringify(tag)}).nth(${Math.max(0, await indexIn(page.locator(tag)))})`
  }

  /** Opens `url` (an application on this machine) and starts the path `name` there. */
  async open(url: string, name: string, repository: string): Promise<Explored> {
    let target: URL
    try { target = new URL(url) } catch { return { problem: `${url} is no address` } }
    if (!/^https?:$/.test(target.protocol)) return { problem: `${url} is no http(s) address` }
    if (!localHost(target.hostname)) return { problem: `${url} is not on this machine: Assay explores an application running locally (localhost, a loopback address or a .localhost name), on a test database` }
    if (this.facts.paths.some((p) => p.name === name)) return { problem: `a path is named "${name}" already: name this one apart` }
    if (this.facts.screens.length >= MAX_SCREENS) return { problem: `the run keeps at most ${MAX_SCREENS} screens` }
    const page = await this.launch()
    if (typeof page === 'string') return { problem: page }
    this.screen = undefined
    try {
      await page.goto(target.href, { timeout: 30_000 })
    } catch (error) {
      return { problem: `${url} does not open: ${(error as Error).message.split('\n')[0]}` }
    }
    const screen = await this.read(page)
    const path: PathFact = {
      id: `${this.facts.repository}:path:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || this.facts.paths.length + 1}`,
      name,
      origin: target.origin,
      repository,
      steps: [{ action: 'goto', to: screen.id }],
      evidence: screen.evidence,
    }
    if (this.facts.paths.some((p) => p.id === path.id)) path.id = `${path.id}-${this.facts.paths.length + 1}`
    this.facts.paths.push(path)
    this.path = path
    return { screen, path }
  }

  /** Performs `action` on the control `ref` of the current screen (or goes to `value`, an address of
   *  the application), and records it as the next step of the current path. */
  async act(action: ExploreAction, ref: string | undefined, value: string | undefined): Promise<Explored> {
    const page = this.page
    const path = this.path
    const from = this.screen
    if (!page || page.isClosed() || !path || !from) return { problem: 'no application is open: start a path with assay_explore' }
    if (this.facts.screens.length >= MAX_SCREENS) return { problem: `the run keeps at most ${MAX_SCREENS} screens` }
    const origin = new URL(path.origin)
    let step: Step
    if (action === 'expect') {
      // A text the current screen shows: the path's test asserts it. Nothing is done on the page.
      if (!value?.trim()) return { problem: 'expect needs the text the screen shows (value)' }
      if ([...this.secrets].some((secret) => value.includes(secret))) return { problem: 'expect names a password typed in this path: Assay keeps none' }
      const visible = await page.getByText(value).first().waitFor({ state: 'visible', timeout: ACTION_TIMEOUT }).then(() => true, () => false)
      if (!visible) return { problem: `"${value}" is not on the current screen (${from.id}): expect a text it shows` }
      step = { action, value, from: from.id, to: from.id }
      path.steps.push(step)
      // A text shown in several places (a heading and a link) proves little: the test checks its first.
      const count = await page.getByText(value).count().catch(() => 1)
      return { screen: from, path, ...(count > 1 ? { note: `"${value}" is on the screen ${count} times (a link or heading may hold it too); the test checks the first: expect a text only the outcome shows` } : {}) }
    }
    if (action === 'goto') {
      let target: URL
      try { target = new URL(value ?? '', origin) } catch { return { problem: `${value} is no address` } }
      if (target.host !== origin.host) return { problem: `${target.href} is not the application's (${origin.host}): Assay stays on it` }
      try {
        await page.goto(target.href, { timeout: 30_000 })
      } catch (error) {
        return { problem: `${target.href} does not open: ${(error as Error).message.split('\n')[0]}` }
      }
      const screen = await this.read(page)
      step = { action, from: from.id, to: screen.id }
      path.steps.push(step)
      return { screen, path }
    }
    const control = ref ? this.controls.get(ref) : undefined
    if (!control) return { problem: `${ref ?? 'no reference'} is no control of the current screen (${from.id}): name one of its references` }
    if (DESTRUCTIVE.test(control.name)) return { problem: `${control.role} "${control.name}" looks like it moves money or ends an account: Assay does not act on it, even on a test database. Tell the user.` }
    if (['fill', 'select', 'press'].includes(action) && value === undefined) return { problem: `${action} needs a value` }
    const element = page.locator(`[data-assay-ref="${control.ref}"]`)
    if (control.role === 'link') {
      const given = await element.getAttribute('href').catch(() => null)
      const href = given ? new URL(given, page.url()).href : ''
      if (href && /^https?:/.test(href) && new URL(href).host !== origin.host) return { problem: `link "${control.name}" leads to ${href}, not the application's (${origin.host}): Assay stays on it` }
    }
    const locator = await this.locate(page, control)
    const secret = action === 'fill' && (await element.getAttribute('type').catch(() => null))?.toLowerCase() === 'password'
    if (secret && value) this.secrets.add(value)
    try {
      if (action === 'click') await element.click({ timeout: ACTION_TIMEOUT })
      else if (action === 'fill') await element.fill(value!, { timeout: ACTION_TIMEOUT })
      else if (action === 'select') await element.selectOption(value!, { timeout: ACTION_TIMEOUT })
      else if (action === 'check') await element.check({ timeout: ACTION_TIMEOUT })
      else await element.press(value!, { timeout: ACTION_TIMEOUT })
    } catch (error) {
      return { problem: `${action} on ${control.role} "${control.name}" failed: ${(error as Error).message.split('\n')[0]}` }
    }
    await page.waitForLoadState('domcontentloaded').catch(() => {})
    const now = new URL(page.url())
    if (now.host !== origin.host) {
      await page.goBack().catch(() => {})
      await this.read(page)
      return { problem: `${action} on ${control.role} "${control.name}" led to ${now.href}, not the application's: went back, no step kept` }
    }
    const screen = await this.read(page)
    step = {
      action,
      control: { role: control.role, name: control.name, locator },
      ...(value !== undefined ? (secret ? { secret: true } : { value }) : {}),
      from: from.id,
      to: screen.id,
    }
    path.steps.push(step)
    return { screen, path }
  }

  /** The screen as the agent reads it: its address, headings and controls, and the path so far. */
  static describe(screen: ScreenFact, path: PathFact, root: string, dir: string): string {
    return [
      `Screen ${screen.id}: ${screen.url}${screen.title ? ` "${screen.title}"` : ''}`,
      ...(screen.dialog ? [`Dialog: ${screen.dialog} (open over the page: a screen of its own, though the address is the page's)`] : []),
      ...(screen.headings.length ? [`Headings: ${screen.headings.join(' · ')}`] : []),
      ...(screen.text ? [`Text: ${screen.text.length >= 600 ? `${screen.text}…` : screen.text}`] : []),
      `Controls (${screen.controls.length}${screen.controls.length >= MAX_CONTROLS ? ', the first' : ''}):`,
      ...screen.controls.map((c) => `  ${c.ref} ${c.role} "${c.name}"`),
      `Screenshot: ${relative(root, join(dir, screen.evidence.file)).split('\\').join('/')}`,
      `Path ${path.id} "${path.name}": ${path.steps.length} step${path.steps.length === 1 ? '' : 's'}.`,
    ].join('\n')
  }
}
