// The theme of radical.tools (apps/web): theme.js, loaded by every page of
// the site and the manual, run here as a browser runs it, against a page
// that has a root element, a theme button, a storage and an operating
// system preference. The pages and the manual's stylesheet are read as the
// deploy publishes them.
import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import vm from 'node:vm'

const WEB = resolve(import.meta.dirname, '../apps/web')
const THEME_JS = readFileSync(join(WEB, 'theme.js'), 'utf8')

/** The browser's storage of one site: it outlives a page. */
function browserStorage() {
  const map = new Map()
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
  }
}

/** Opens a page that loads theme.js in its head: the script runs before the
 *  page is parsed, DOMContentLoaded comes when `parsed()` is called. */
function openPage({ storage, os }) {
  const attributes = new Map()
  const root = {
    getAttribute: (name) => (attributes.has(name) ? attributes.get(name) : null),
    setAttribute: (name, value) => { attributes.set(name, String(value)) },
  }
  const labels = new Map()
  const clicks = []
  const button = {
    textContent: '',
    title: '',
    getAttribute: (name) => (labels.has(name) ? labels.get(name) : null),
    setAttribute: (name, value) => { labels.set(name, String(value)) },
    addEventListener: (type, listener) => { if (type === 'click') clicks.push(listener) },
  }
  const loaded = []
  const document = {
    documentElement: root,
    addEventListener: (type, listener) => { if (type === 'DOMContentLoaded') loaded.push(listener) },
    querySelectorAll: (selector) => (selector === '[data-theme-toggle]' ? [button] : []),
  }
  const window = { matchMedia: (query) => ({ matches: query === `(prefers-color-scheme: ${os})` }) }
  vm.runInNewContext(THEME_JS, { document, window, localStorage: storage })
  return {
    theme: () => root.getAttribute('data-theme'),
    parsed: () => { for (const listener of loaded) listener() },
    button,
    switchTheme: () => { for (const listener of clicks) listener() },
  }
}

/** Every page of the site, the manual among them. */
function pages(dir = WEB) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : pages(join(dir, entry.name))
    return entry.name.endsWith('.html') ? [join(dir, entry.name)] : []
  })
}

/** Whether the manual's stylesheet shows a screenshot of `shot` under `theme`:
 *  the rules for .doc-shot outside media queries, the later and the more
 *  specific one winning, as in the cascade. */
function screenshotShown(css, theme, shot) {
  const plain = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
  let shown = true
  let specific = false
  for (const [, ruleTheme, ruleShot, display] of plain.matchAll(/(?:\[data-theme="(dark|light)"\]\s+)?\.doc-shot\s+\.shot-(dark|light)\s*\{\s*display:\s*([a-z-]+)/g)) {
    if (ruleShot !== shot || (ruleTheme && ruleTheme !== theme)) continue
    if (specific && !ruleTheme) continue
    shown = display !== 'none'
    specific = !!ruleTheme
  }
  return shown
}

describe('the theme of the website and the manual', () => {
  it('opens in the operating system\'s light or dark preference when the visitor has chosen none, set before the page is parsed', () => {
    const light = openPage({ storage: browserStorage(), os: 'light' })
    expect(light.theme()).toBe('light')
    const dark = openPage({ storage: browserStorage(), os: 'dark' })
    expect(dark.theme()).toBe('dark')

    // A theme the visitor chose stands over the system's.
    const storage = browserStorage()
    storage.setItem('radical-theme', 'dark')
    expect(openPage({ storage, os: 'light' }).theme()).toBe('dark')
  })

  it('every page runs theme.js in its head before any stylesheet, so the first paint has the theme', () => {
    const all = pages()
    expect(all.map((file) => relative(WEB, file))).toEqual(expect.arrayContaining(['index.html', 'manual.html']))
    for (const file of all) {
      const html = readFileSync(file, 'utf8')
      const name = relative(WEB, file)
      const head = html.slice(0, html.indexOf('</head>'))
      const script = head.match(/<script\b[^>]*\bsrc="([^"?]*theme\.js)[^"]*"[^>]*>/)
      expect(script, `${name} loads theme.js in its head`).not.toBeNull()
      expect(resolve(dirname(file), script[1]), name).toBe(join(WEB, 'theme.js'))
      // Run where it stands: not deferred, not a module.
      expect(script[0], name).not.toMatch(/\b(defer|async|type="module")/)
      const firstStyle = head.search(/<link\b[^>]*rel="stylesheet"|<style\b/)
      expect(firstStyle, `${name} has a stylesheet`).toBeGreaterThan(-1)
      expect(head.indexOf(script[0]), `${name} runs theme.js before its first stylesheet`).toBeLessThan(firstStyle)
    }
  })

  it('switches between light and dark from the navigation bar, and opens in the chosen theme on the next visit', () => {
    const storage = browserStorage()
    const page = openPage({ storage, os: 'dark' })
    page.parsed()
    expect(page.theme()).toBe('dark')
    expect(page.button.getAttribute('aria-label')).toBe('Switch to light theme')

    page.switchTheme()
    expect(page.theme()).toBe('light')
    expect(storage.getItem('radical-theme')).toBe('light')
    expect(page.button.getAttribute('aria-label')).toBe('Switch to dark theme')

    // The next visit, the system still dark.
    const next = openPage({ storage, os: 'dark' })
    expect(next.theme()).toBe('light')
    next.parsed()
    next.switchTheme()
    expect(next.theme()).toBe('dark')
    expect(storage.getItem('radical-theme')).toBe('dark')
    expect(openPage({ storage, os: 'light' }).theme()).toBe('dark')
  })

  it('every page has the theme switch in its navigation bar', () => {
    for (const file of pages()) {
      const html = readFileSync(file, 'utf8')
      const nav = html.slice(html.indexOf('<header class="site-nav"'), html.indexOf('</header>'))
      expect(nav, relative(WEB, file)).toMatch(/<button\b[^>]*\bdata-theme-toggle\b/)
    }
  })

  it('the manual shows each screenshot in the theme of the page', () => {
    const css = readFileSync(join(WEB, 'style.css'), 'utf8')
    expect(screenshotShown(css, 'light', 'light')).toBe(true)
    expect(screenshotShown(css, 'light', 'dark')).toBe(false)
    expect(screenshotShown(css, 'dark', 'dark')).toBe(true)
    expect(screenshotShown(css, 'dark', 'light')).toBe(false)

    // Each figure of the manual holds the same screenshot twice, once per theme.
    const manual = readFileSync(join(WEB, 'manual.html'), 'utf8')
    const figures = [...manual.matchAll(/<figure class="doc-shot">([\s\S]*?)<\/figure>/g)].map(([, body]) => body)
    expect(figures.length).toBeGreaterThan(0)
    for (const figure of figures) {
      const light = figure.match(/<img class="shot-light" src="([^"?]+)/)?.[1]
      const dark = figure.match(/<img class="shot-dark" src="([^"?]+)/)?.[1]
      expect(light, figure).toMatch(/-light\.png$/)
      expect(dark).toBe(light.replace(/-light\.png$/, '-dark.png'))
      expect(existsSync(join(WEB, light)), light).toBe(true)
      expect(existsSync(join(WEB, dark)), dark).toBe(true)
    }
  })
})
