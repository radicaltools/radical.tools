// ADR Fonts are served with the pages: the website, the manual and the Hub
// load their fonts, style sheets and scripts from their own address, and
// show their text in a system font fitted to Inter until Inter is there.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')
const PAGES = [...['apps/web', 'apps/web/blog'].flatMap((dir) => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.html')).map((f) => `${dir}/${f}`)), 'apps/hub/index.html']
const STYLES = ['apps/web/landing.css', 'apps/web/style.css', 'apps/hub/src/hub.css']

/** What a page loads as it opens: style sheets, scripts, fonts, connections
 *  opened ahead. Links a reader follows, icons and the canonical address
 *  are not. */
const loaded = (html) => [
  ...[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]),
  ...[...html.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]).filter((l) => /rel="(stylesheet|preload|modulepreload|preconnect|dns-prefetch)"/.test(l)).map((l) => l.match(/href="([^"]+)"/)?.[1]),
]
const urls = (css) => [...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]).filter((u) => !/^(data:|#)/.test(u))
const elsewhere = (url) => /^([a-z]+:)?\/\//i.test(url)

describe('fonts are served with the pages', () => {
  it('finds the pages', () => {
    expect(PAGES).toEqual(expect.arrayContaining(['apps/web/index.html', 'apps/web/manual.html', 'apps/web/blog/index.html', 'apps/hub/index.html']))
  })

  it.each(PAGES)('%s loads nothing from another server', (page) => {
    expect(loaded(read(page)).filter(elsewhere)).toEqual([])
  })

  it.each(STYLES)('%s names only files that are there, and none of another server', (sheet) => {
    const css = read(sheet)
    expect(urls(css).filter(elsewhere)).toEqual([])
    expect([...css.matchAll(/@import[^;]*/g)].map((m) => m[0])).toEqual([])
    expect(urls(css).filter((u) => !existsSync(join(ROOT, dirname(sheet), u)))).toEqual([])
  })

  it.each(['apps/web/landing.css', 'apps/hub/src/hub.css'])('%s shows the text at once, in a stand-in of the same widths', (sheet) => {
    const css = read(sheet)
    const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1])
    for (const face of faces.filter((f) => f.includes('woff2'))) expect(face).toContain('font-display: swap')
    // Regular and bold: Arial's bold is not its regular's width times the same.
    const standIns = faces.filter((f) => f.includes("'Inter fallback'"))
    expect(standIns.map((f) => f.match(/font-weight: ([\d ]+);/)?.[1])).toEqual(['100 500', '600 900'])
    for (const face of standIns) for (const fitted of ['size-adjust', 'ascent-override', 'descent-override', 'line-gap-override']) expect(face).toContain(fitted)
    expect(css).toMatch(/'Inter', 'Inter fallback',/)
  })

  it("has each font's licence beside it, and the same files for the Hub as for the site", () => {
    const site = 'apps/web/fonts', hub = 'apps/hub/src/fonts'
    for (const dir of [site, hub]) {
      for (const font of readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.woff2'))) {
        expect(read(`${dir}/${font.replace(/-latin(-ext)?\.woff2$/, '')}-LICENSE.txt`)).toContain('SIL Open Font License')
      }
    }
    for (const f of readdirSync(join(ROOT, hub))) expect(readFileSync(join(ROOT, hub, f)).equals(readFileSync(join(ROOT, site, f))), f).toBe(true)
  })
})
