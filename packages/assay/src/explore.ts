// ─── Radical Assay: the running application ──────────────────────────────────
//
// What the Explore stage saw (ADR Assay explores the running application):
// screens of a web application running on this machine, as the server read
// them, and the paths an agent took through them, step by step. The MCP
// server drives the browser and records them; this module holds what they
// are and turns a path into a Playwright test for the application's
// repository, each control found as the recording found it.

import type { Evidence } from './facts'

/** A control of a screen: what the agent can act on. */
export interface Control {
  /** The reference the agent names it by, for this screen only (e1, e2, …). */
  ref: string
  role: string
  name: string
  /** How Playwright finds it, checked when it was acted on: a locator expression on `page`. */
  locator?: string
}

/** An element of a screen at its place: a control or heading with its name, running text and pictures without what they say. */
export interface ScreenBox {
  kind: 'panel' | 'image' | 'text' | 'heading' | 'button' | 'link' | 'tab' | 'textbox' | 'combobox' | 'checkbox' | 'radio'
  label?: string
  left: number
  top: number
  width: number
  height: number
}

/** A screen of the application as the server read it. */
export interface ScreenFact {
  id: string
  url: string
  /** The address without the origin: the mockup's route. */
  route: string
  title: string
  /** The dialog open over the page, by its name, its heading or its first words: the page's address stays, the screen is another. */
  dialog?: string
  headings: string[]
  /** The page's visible text, its first few hundred characters: what a mockup's description can say. */
  text?: string
  controls: Control[]
  /** Where its elements stood, in the pixels of the window: what a mockup's wireframe is drawn from. */
  layout?: { width: number; height: number; boxes: ScreenBox[] }
  /** form: read from a desktop application's form file, not seen running (its route is the form's name). */
  source?: 'form'
  /** A form's size and its controls at their positions, in twips: what its wireframe is drawn from. */
  form?: { width: number; height: number; controls: Array<{ kind: string; name: string; caption?: string; left: number; top: number; width: number; height: number }> }
  /** The forms its code opens, by their names, each from the handler of a control or menu item (via) or on loading. */
  opens?: Array<{ form: string; via?: string; key?: boolean; line: number }>
  /** Its screenshot, from the explore folder of the central repository; a form's file. */
  evidence: Evidence
}

/** One action of a path. */
export interface Step {
  /** expect: a text the screen shows, which the path's test asserts (the outcome a scenario names). */
  action: 'goto' | 'click' | 'fill' | 'select' | 'check' | 'press' | 'expect'
  /** The control acted on (none for goto). */
  control?: { role: string; name: string; locator: string }
  /** What was typed or chosen; a password is not kept. */
  value?: string
  secret?: boolean
  /** The screen before and after it. */
  from?: string
  to: string
}

/** A path an agent took: its name, and its steps from the screen it opened. */
export interface PathFact {
  id: string
  name: string
  /** The origin the application was served from. */
  origin: string
  /** The code repository that builds the application: its e2e/assay/ gets the path's test. */
  repository: string
  steps: Step[]
  evidence: Evidence
}

/** Whether an application generated this word: a UUID, a long hexadecimal number, or a random id (nanoid and
 *  the like: 16 characters or more, digits and cases mixed as no name mixes them). It is another next time. */
export function generatedId(word: string): boolean {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(word) || /^[0-9a-f]{24,}$/i.test(word)) return true
  if (!/^[\w-]{16,}$/.test(word) || !/\d/.test(word)) return false
  const kindOf = (c: string): string => (/\d/.test(c) ? 'digit' : /[A-Z]/.test(c) ? 'upper' : /[a-z]/.test(c) ? 'lower' : 'other')
  let changes = 0
  for (let i = 1; i < word.length; i++) if (kindOf(word[i]) !== kindOf(word[i - 1])) changes++
  return changes >= 7
}

/** Whether a text holds a word the application generated. */
export const holdsGeneratedId = (text: string): boolean => text.split(/[^\w-]+/).some(generatedId)

/** Whether a segment of an address is data: a number or a generated id. */
const dataSegment = (segment: string): boolean => /^\d+$/.test(segment) || generatedId(segment)

/** The page a route is, whatever its data: the query left out, a segment of digits or an id as {id}.
 *  Screens of one page share it, so a mockup stands for all of them. */
export const pageOf = (route: string): string => {
  const segments = route.split(/[?#]/)[0].split('/')
  while (segments.length && !segments[segments.length - 1]) segments.pop()
  return segments.map((segment) => (dataSegment(segment) ? '{id}' : segment)).join('/') || '/'
}

/** The mockup that stands for a screen, of those made from `mockups`' screens: of its page, with the dialog the screen
 *  has open (else the page itself, without a dialog), and of several such the one with the most controls and headings in
 *  common. None when the plan made no mockup of what the screen shows. */
export function mockupFor<T extends { screen: ScreenFact }>(screen: ScreenFact, mockups: readonly T[]): T | undefined {
  const page = pageOf(screen.route)
  const ofPage = mockups.filter((m) => pageOf(m.screen.route) === page)
  const withDialog = screen.dialog ? ofPage.filter((m) => m.screen.dialog === screen.dialog) : []
  const candidates = withDialog.length ? withDialog : ofPage.filter((m) => !m.screen.dialog)
  // A count or an id in a name (Tables (2)) is data: the screen is the same without it.
  const partsOf = (s: ScreenFact) => new Set([...s.headings, ...s.controls.map((c) => `${c.role} ${c.name}`)].map((x) => x.split(/([^\w-]+)/).map((w) => (dataSegment(w) ? '#' : w)).join('')))
  const own = partsOf(screen)
  let best: { mockup: T; likeness: number } | undefined
  for (const mockup of candidates) {
    const parts = partsOf(mockup.screen)
    const shared = [...parts].filter((x) => own.has(x)).length
    const likeness = mockup.screen.id === screen.id ? 2 : shared / (new Set([...parts, ...own]).size || 1)
    if (!best || likeness > best.likeness) best = { mockup, likeness }
  }
  return best?.mockup
}

/** What a step does, as a person would say it: the label of a navigates-to. */
export function stepLabel(step: Step): string {
  if (step.action === 'goto') return 'opens it'
  if (step.action === 'expect') return `sees "${step.value ?? ''}"`
  const what = step.control ? `${step.control.role} "${step.control.name}"` : 'the page'
  if (step.action === 'click') return `clicks ${what}`
  if (step.action === 'fill') return `fills ${what}`
  if (step.action === 'select') return `chooses ${step.value ?? ''} in ${what}`
  if (step.action === 'check') return `checks ${what}`
  return `presses ${step.value ?? ''} on ${what}`
}

/** The file a path's test is written to, from the repository's root. */
export const pathTestFile = (path: PathFact): string =>
  `e2e/assay/${path.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'path'}.spec.ts`

/** The test id .radical/radical.json verifies binds to the path's test. */
export const pathTestId = (path: PathFact): string => `${pathTestFile(path)} › ${path.name}`

const quote = (text: string): string => JSON.stringify(text)

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The same for a regular expression written between slashes. */
const escapedLiteral = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** How the test checks that a screen is the one the recording reached: its first heading, else its address. What the
 *  run's data put in them (Order 3, /orders/3, a generated id) is other data when the test runs: any holds. */
function checkScreen(screen: ScreenFact | undefined): string[] {
  if (!screen) return []
  const heading = screen.headings[0]
  if (heading && (/\d/.test(heading) || holdsGeneratedId(heading))) {
    const any = heading.split(/([^\w-]+)/).map((word) => (generatedId(word) ? '[\\w-]+' : escapedLiteral(word).replace(/\d+/g, '\\d+'))).join('')
    return [`  await expect(page.getByRole('heading', { name: /^${any}$/ }).first()).toBeVisible()`]
  }
  if (heading) return [`  await expect(page.getByRole('heading', { name: ${quote(heading)}, exact: true }).first()).toBeVisible()`]
  const path = screen.route.split('?')[0].split('/').map((segment) => (dataSegment(segment) ? '[^/]+' : escaped(segment))).join('/')
  return [`  await expect(page).toHaveURL(new RegExp(${quote(`${path}(\\?|#|$)`)}))`]
}

/** The line of the test that does what a step did. */
function replayed(step: Step, to: ScreenFact | undefined): string[] {
  if (step.action === 'goto') return [`  await page.goto(\`\${BASE}${(to?.route ?? '/').replace(/[`$\\]/g, '\\$&')}\`)`]
  // The outcome the agent saw and named: the scenario's then.
  if (step.action === 'expect') return [`  await expect(page.getByText(${quote(step.value ?? '')}).first()).toBeVisible()`]
  if (!step.control) return []
  const value = step.secret ? 'PASSWORD' : quote(step.value ?? '')
  const call = { click: 'click()', check: 'check()', fill: `fill(${value})`, select: `selectOption(${value})`, press: `press(${value})` }[step.action]
  return [`  await page.${step.control.locator}.${call}`]
}

/** The path as a Playwright test: it opens the route the path started on, replays each step with the
 *  locator the recording checked, and checks each screen it reaches. The origin comes from E2E_BASE_URL,
 *  else the one recorded; a password typed while exploring is read from E2E_PASSWORD, not kept. */
export function pathTest(path: PathFact, screens: Map<string, ScreenFact>, recorded: string): string {
  const lines: string[] = [
    `// Written by Radical Assay from the path "${path.name}", explored on ${recorded} at ${path.origin}.`,
    '// It replays what was done then, on the data the application had: keep it, change it or delete it.',
    "import { expect, test } from '@playwright/test'",
    '',
    `const BASE = process.env.E2E_BASE_URL ?? ${quote(path.origin)}`,
    ...(path.steps.some((x) => x.secret) ? ["const PASSWORD = process.env.E2E_PASSWORD ?? ''"] : []),
    '',
    `test(${quote(path.name)}, async ({ page }) => {`,
    // An unset password would sign in with none and fail somewhere less clear.
    ...(path.steps.some((x) => x.secret) ? ["  expect(PASSWORD, 'Set E2E_PASSWORD to the password of the test account').not.toBe('')"] : []),
  ]
  let checked: string | undefined
  let check = ''
  for (const step of path.steps) {
    const to = screens.get(step.to)
    lines.push(...replayed(step, to))
    // A dialog or a changed count is another screen at the same address: what the last check said is not said again.
    if (step.to !== checked) {
      const now = checkScreen(to)
      if (now.join() !== check) lines.push(...now)
      check = now.join()
      checked = step.to
    }
  }
  lines.push('})', '')
  return lines.join('\n')
}

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const tenth = (v: number): number => Math.round(v * 10) / 10

/** A paragraph as bars, one a line, the last one shorter. */
function bars(box: ScreenBox, [x, y, w, h]: number[]): string {
  const rows = Math.max(1, Math.min(6, Math.round(box.height / 22)))
  return Array.from({ length: rows }, (_, i) => `<rect x="${x}" y="${tenth(y + (h / rows) * (i + 0.3))}" width="${rows > 1 && i === rows - 1 ? tenth(w * 0.6) : w}" height="${Math.max(1.5, tenth((h / rows) * 0.4))}" fill="#ccc"/>`).join('')
}

/** An element of a screen as low-fi SVG; `n` takes the window's pixels to the drawing's. */
function drawnBox(box: ScreenBox, n: (pixels: number) => number): string {
  const [x, y, w, h] = [n(box.left), n(box.top), n(box.width), n(box.height)]
  const middle = tenth(x + w / 2)
  const rect = (style: string): string => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style}/>`
  const text = (at: number, style: string): string => {
    const font = tenth(Math.min(Math.max(box.kind === 'heading' ? h * 0.7 : 6, 5), 14))
    const chars = Math.floor(w / (font * 0.52))
    if (!box.label || chars < 2) return ''
    const words = box.label.length > chars ? `${box.label.slice(0, chars - 1)}…` : box.label
    return `<text x="${at}" y="${tenth(y + h / 2 + font / 3)}" font-size="${font}" ${style}>${xml(words)}</text>`
  }
  switch (box.kind) {
    case 'panel': return rect('fill="#fff" stroke="#bbb"')
    case 'image': return `${rect('fill="#f4f4f4" stroke="#bbb"')}<path d="M${x} ${y}l${w} ${h}M${tenth(x + w)} ${y}l${-w} ${h}" stroke="#ccc"/>`
    case 'text': return bars(box, [x, y, w, h])
    case 'heading': return text(x, 'font-weight="bold"')
    case 'link': return text(x, 'text-decoration="underline"') || rect('fill="none" stroke="#999"')
    case 'button': return rect('rx="2" fill="#e6e6e6" stroke="#777"') + text(middle, 'text-anchor="middle"')
    case 'tab': return `${text(middle, 'text-anchor="middle"')}<path d="M${x} ${tenth(y + h)}h${w}" stroke="#777"/>`
    case 'combobox': return `${rect('fill="#fff" stroke="#777"')}<path d="M${tenth(x + w - 8)} ${tenth(y + h / 2 - 1.5)}l2.5 3 2.5-3z" fill="#555"/>`
    case 'radio': return `<circle cx="${middle}" cy="${tenth(y + h / 2)}" r="${Math.max(1.5, tenth(Math.min(w, h) / 2))}" fill="#fff" stroke="#333"/>`
    default: return rect('fill="#fff" stroke="#777"')
  }
}

/** The most a wireframe may hold: a model reads every mockup it has at once. */
const WIREFRAME_CHARS = 16_000

/** A low-fi SVG wireframe of an explored screen, at most 400 × 300, drawn from its elements at their places. Running text is
 *  bars: what the test database held is no part of the model. */
export function screenWireframe(screen: Pick<ScreenFact, 'layout' | 'dialog'>, size = { width: 400, height: 300 }): string | null {
  const layout = screen.layout
  if (!layout || !layout.width || !layout.height || !layout.boxes.length) return null
  const scale = Math.min(size.width / layout.width, size.height / layout.height)
  const n = (v: number): number => tenth(v * scale)
  const height = n(layout.height)
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size.width} ${Math.ceil(height)}" font-family="sans-serif" fill="#333"><rect x="0.5" y="0.5" width="${n(layout.width) - 1}" height="${height - 1}" fill="${screen.dialog ? '#d5d5d5' : '#fff'}" stroke="#333"/>`
  // What holds others first, so they are drawn over it; when there is too much to keep, running text goes before pictures and controls.
  const under: Record<string, number> = { panel: 0, image: 1, text: 2, heading: 3 }
  const drawn = layout.boxes.map((box) => ({ rank: under[box.kind] ?? 4, area: box.width * box.height, svg: drawnBox(box, n) })).sort((a, b) => a.rank - b.rank || b.area - a.area)
  let room = WIREFRAME_CHARS - head.length - '</svg>'.length
  const kept = new Set<number>()
  for (const rank of [0, 3, 4, 1, 2]) drawn.forEach((d, i) => { if (d.rank === rank && d.svg.length <= room) { room -= d.svg.length; kept.add(i) } })
  return `${head}${drawn.filter((_, i) => kept.has(i)).map((d) => d.svg).join('')}</svg>`
}
