// The manual (apps/web/manual.html) marks, in its contents sidebar, the
// section being read. The page's own script (apps/web/docs.js) runs here on
// a stand-in for the browser's page that has the manual's real contents
// links and the real ids they point to, in the order of the page, each at a
// place down the page; scrolling is what the test does.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'

const WEB = join(import.meta.dirname, '../apps/web')
const MANUAL = readFileSync(join(WEB, 'manual.html'), 'utf8')

/** The links of the contents sidebar, as written. */
function contentsLinks() {
  const nav = MANUAL.match(/<nav class="doc-toc"[^>]*>([\s\S]*?)<\/nav>/)
  if (!nav) throw new Error('manual.html has no <nav class="doc-toc">.')
  return [...nav[1].matchAll(/<a href="([^"]+)">/g)].map((m) => m[1])
}

/** Every id of the page, in the order of the page. */
const IDS = [...MANUAL.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
/** The sections of the manual. */
const SECTIONS = [...MANUAL.matchAll(/<section class="doc-section" id="([^"]+)">/g)].map((m) => m[1])

/** Where an element lies down the page, and the window's size. */
const TOP = 400, APART = 900, WINDOW = 800
/** The sidebar's box in the window, and the height of one of its entries. */
const SIDEBAR = { top: 80, bottom: 780 }, ENTRY = 28

/** The manual open in a window, docs.js run. */
function openManual() {
  const listeners = { scroll: [], resize: [] }
  const frames = []
  const hrefs = contentsLinks()
  const toc = { scrollTop: 0, getBoundingClientRect: () => SIDEBAR }
  const links = hrefs.map((href, i) => {
    const classes = new Set()
    const top = () => SIDEBAR.top + i * ENTRY - toc.scrollTop
    return {
      href, classes,
      getAttribute: (name) => (name === 'href' ? href : null),
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      getBoundingClientRect: () => ({ top: top(), bottom: top() + ENTRY }),
    }
  })
  toc.querySelectorAll = (selector) => {
    expect(selector).toBe('a[href^="#"]')
    return links.filter((link) => link.href.startsWith('#'))
  }
  const page = { scrollY: 0 }
  const elements = new Map(IDS.map((id, order) => [id, {
    id, order, top: TOP + order * APART,
    compareDocumentPosition(other) { return other.order > order ? 4 : 2 },
    getBoundingClientRect() { return { top: this.top - page.scrollY } },
  }]))
  const height = TOP + (IDS.length - 1) * APART + WINDOW / 2
  const window = {
    innerHeight: WINDOW,
    get scrollY() { return page.scrollY },
    addEventListener: (type, listener) => { (listeners[type] ??= []).push(listener) },
  }
  const sandbox = {
    window,
    location: { hash: '' },
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    requestAnimationFrame: (frame) => { frames.push(frame) },
    document: {
      documentElement: { scrollHeight: height },
      querySelector: (selector) => (selector === '.doc-toc' ? toc : null),
      querySelectorAll: () => [],
      getElementById: (id) => elements.get(id) ?? null,
    },
  }
  vm.runInNewContext(readFileSync(join(WEB, 'docs.js'), 'utf8'), sandbox, { filename: 'docs.js' })

  const scrollTo = (y) => {
    page.scrollY = Math.max(0, Math.min(y, height - WINDOW))
    for (const listener of listeners.scroll) listener()
    for (const frame of frames.splice(0)) frame()
  }
  return {
    links, toc, elements,
    /** The contents entries highlighted. */
    highlighted: () => links.filter((link) => link.classes.has('active')).map((link) => link.href),
    /** Scrolls until the element's top is `under` px below the window's top. */
    read: (id, under = 90) => scrollTo(elements.get(id).top - under),
    scrollTo,
    toEnd: () => scrollTo(height),
  }
}

describe('the manual\'s contents sidebar', () => {
  it('lists every section of the manual, and the page loads the script that follows the reading', () => {
    const inPage = contentsLinks().filter((href) => href.startsWith('#')).map((href) => href.slice(1))
    expect(SECTIONS.length).toBeGreaterThan(30)
    expect(inPage.filter((id) => !IDS.includes(id)), 'contents links to nothing on the page').toEqual([])
    expect(SECTIONS.filter((id) => !inPage.includes(id)), 'sections not in the contents').toEqual([])
    expect(MANUAL).toMatch(/<script src="docs\.js(\?[^"]*)?"><\/script>/)
    // The highlight is drawn: the entry marked active has its own colours.
    const css = readFileSync(join(WEB, 'style.css'), 'utf8')
    const active = css.match(/\.doc-toc a\.active\s*\{([^}]*)\}/)
    expect(active?.[1]).toMatch(/\bcolor:/)
    expect(active?.[1]).toMatch(/\bbackground:/)
  })

  it('highlights the entry of the section in view, and only it, as the reader scrolls', () => {
    const manual = openManual()
    // At the top of the page: the first section.
    expect(manual.highlighted()).toEqual(['#getting-started'])

    // Down the page, section by section, then back up.
    for (const id of [...SECTIONS, ...[...SECTIONS].reverse()]) {
      manual.read(id)
      expect(manual.highlighted(), `reading #${id}`).toEqual([`#${id}`])
    }

    // Deep in a section, its entry stays until the next section reaches the top.
    manual.read('views', -300)
    expect(manual.highlighted()).toEqual(['#views'])
    // Node discussions is listed under Modelling but written after Viewer & Presentations.
    manual.read('discussions')
    expect(manual.highlighted()).toEqual(['#discussions'])
  })

  it('highlights the last entry at the end of the page, and keeps the highlighted entry in view in the sidebar', () => {
    const manual = openManual()
    const entries = manual.links.filter((link) => link.href.startsWith('#'))
    const last = entries.reduce((a, b) => (manual.elements.get(a.href.slice(1)).order > manual.elements.get(b.href.slice(1)).order ? a : b))

    manual.toEnd()

    expect(manual.highlighted()).toEqual([last.href])
    // The sidebar is taller than the window: it scrolled to show the entry.
    expect(manual.toc.scrollTop).toBeGreaterThan(0)
    const box = last.getBoundingClientRect()
    expect(box.top).toBeGreaterThanOrEqual(SIDEBAR.top)
    expect(box.bottom).toBeLessThanOrEqual(SIDEBAR.bottom)

    manual.scrollTo(0)
    expect(manual.highlighted()).toEqual(['#getting-started'])
    expect(manual.links[0].getBoundingClientRect().top).toBeGreaterThanOrEqual(SIDEBAR.top)
  })
})
