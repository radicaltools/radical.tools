/**
 * One navigation bar on radical.tools, its manual and the Hub.
 *
 * The site's pages (apps/web/*.html) carry the bar as markup; the Hub draws
 * it with SiteNav.tsx. Both are read here as a list of entries (name, link,
 * new tab, class) and compared: the Hub's bar from the elements SiteNav
 * returns, a page's from its HTML.
 */
import { describe, it, expect, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ReactElement, ReactNode } from 'react'
import { SiteNav, type SiteNavProps } from '../src/SiteNav'

const WEB = fileURLToPath(new URL('../../web', import.meta.url))

interface Entry {
  /** What the entry is called: its text, or its label when it is an icon. */
  name: string
  /** `a` for a link, `button` for one that acts in the page, `sep` for a divider. */
  tag: string
  /** Its class, without `active` (the page one is on). */
  className: string
  href?: string
  newTab: boolean
  onClick?: () => void
}

const withoutActive = (className: string): string => className.split(/\s+/).filter((c) => c && c !== 'active').join(' ')

/** The bar of a page of the site, from its HTML. */
function pageNav(html: string): { logo: Entry; entries: Entry[] } {
  const header = html.match(/<header class="site-nav"[^>]*>([\s\S]*?)<\/header>/)?.[1]
  if (!header) throw new Error('The page has no site navigation.')
  const attr = (attrs: string, name: string): string | undefined => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]
  const read = (source: string): Entry[] => [...source.matchAll(/<(a|button|span)\b([^>]*)>([\s\S]*?)<\/\1>/g)].map(([, tag, attrs, body]) => {
    const className = attr(attrs, 'class') ?? ''
    if (tag === 'span') return { name: '|', tag: 'sep', className, newTab: false }
    const text = body.replace(/<[^>]+>/g, '').trim()
    const name = /\bdata-theme-toggle\b/.test(attrs) ? 'theme' : text || attr(attrs, 'aria-label') || ''
    return { name, tag, className: withoutActive(className), href: attr(attrs, 'href'), newTab: attr(attrs, 'target') === '_blank' }
  })
  const [nav] = header.match(/<nav class="site-nav-links">[\s\S]*<\/nav>/) ?? []
  if (!nav) throw new Error('The site navigation has no links.')
  const [logo] = read(header.slice(0, header.indexOf('<nav')))
  return { logo, entries: read(nav.replace(/^<nav[^>]*>/, '').replace(/<\/nav>$/, '')) }
}

/** The Hub's bar, from the elements SiteNav returns. */
function hubNav(props: SiteNavProps): { logo: Entry; entries: Entry[] } {
  const children = (el: ReactElement<{ children?: ReactNode }>): ReactElement<Record<string, unknown>>[] =>
    (Array.isArray(el.props.children) ? el.props.children : [el.props.children]).filter((c): c is ReactElement<Record<string, unknown>> => !!c && typeof c === 'object')
  const read = (el: ReactElement<Record<string, unknown>>): Entry => {
    const className = String(el.props.className ?? '')
    if (el.type === 'span') return { name: '|', tag: 'sep', className, newTab: false }
    const label = el.props['aria-label'] as string | undefined
    const text = typeof el.props.children === 'string' ? el.props.children : ''
    const name = label && /^Switch to (light|dark) theme$/.test(label) ? 'theme' : ['☀', '☾'].includes(text) ? 'theme' : text || label || ''
    return { name, tag: String(el.type), className: withoutActive(className), href: el.props.href as string | undefined, newTab: el.props.target === '_blank', onClick: el.props.onClick as (() => void) | undefined }
  }
  const header = SiteNav(props) as ReactElement<{ children?: ReactNode; className?: string }>
  expect(header.type).toBe('header')
  expect(header.props.className).toBe('site-nav')
  const [logo, nav] = children(header)
  expect(nav.type).toBe('nav')
  expect(nav.props.className).toBe('site-nav-links')
  return { logo: read(logo), entries: children(nav as ReactElement<{ children?: ReactNode }>).map(read) }
}

/** Every page of the site: the landing page, the manual, the rest. */
function pages(dir = WEB): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : pages(join(dir, entry.name))
    return entry.name.endsWith('.html') ? [join(dir, entry.name)] : []
  })
}

const BAR = ['Home', 'Learn', 'Use cases', 'Blog', 'Docs', '|', 'Hub', 'Studio', '|', 'GitHub', 'YouTube', 'theme']

describe('the navigation bar of the website, the manual and the Hub', () => {
  const hub = (over: Partial<SiteNavProps> = {}) => hubNav({ studioUrl: 'https://studio.radical.tools', theme: 'dark', onToggleTheme: () => {}, onHub: () => {}, ...over })
  const all = pages().map((file) => ({ name: relative(WEB, file), nav: pageNav(readFileSync(file, 'utf8')) }))

  it('has the same entries in the same order on every page of the site and on the Hub', () => {
    expect(all.map((p) => p.name)).toEqual(expect.arrayContaining(['index.html', 'manual.html', 'learn.html', 'usecases.html']))
    for (const { name, nav } of all) expect(nav.entries.map((e) => e.name), name).toEqual(BAR)
    expect(hub().entries.map((e) => e.name)).toEqual(BAR)
  })

  it('links every entry to the same place, drawn with the same classes', () => {
    const home = all.find((p) => p.name === 'index.html')!.nav
    for (const { name, nav } of all) {
      expect(nav.logo, name).toEqual(home.logo)
      expect(nav.entries, name).toEqual(home.entries)
    }
    // On the Hub the Hub entry and the theme switch are its own buttons; the
    // rest is the site's.
    const own = new Set(['Hub', 'theme'])
    const strip = ({ onClick: _onClick, ...entry }: Entry): Entry => entry
    const hubBar = hub()
    expect(strip(hubBar.logo)).toEqual(home.logo)
    expect(hubBar.entries.filter((e) => !own.has(e.name)).map(strip)).toEqual(home.entries.filter((e) => !own.has(e.name)))
    for (const name of own) {
      const [onHub, onSite] = [hubBar.entries, home.entries].map((entries) => entries.find((e) => e.name === name)!)
      expect(onHub.className, name).toBe(onSite.className)
    }
    expect(home.entries.find((e) => e.name === 'Docs')!.href).toBe('https://radical.tools/manual.html')
    expect(home.entries.find((e) => e.name === 'Hub')!.href).toBe('https://hub.radical.tools')
  })

  it('opens Studio and GitHub in a new tab', () => {
    for (const { name, nav } of [...all, { name: 'Hub', nav: hub() }]) {
      for (const entry of ['Studio', 'GitHub']) expect(nav.entries.find((e) => e.name === entry)!.newTab, `${entry} on ${name}`).toBe(true)
      for (const entry of ['Home', 'Learn', 'Use cases', 'Blog', 'Docs']) expect(nav.entries.find((e) => e.name === entry)!.newTab, `${entry} on ${name}`).toBe(false)
    }
  })

  it('on the Hub, Hub navigates in the app and the theme switch is the Hub\'s', () => {
    const onHub = vi.fn()
    const onToggleTheme = vi.fn()
    const bar = hub({ onHub, onToggleTheme })
    const entry = bar.entries.find((e) => e.name === 'Hub')!
    expect(entry.tag).toBe('button')
    expect(entry.href).toBeUndefined()
    entry.onClick!()
    expect(onHub).toHaveBeenCalledTimes(1)
    bar.entries.find((e) => e.name === 'theme')!.onClick!()
    expect(onToggleTheme).toHaveBeenCalledTimes(1)
    // Studio is the one the Hub was built for.
    expect(hub({ studioUrl: 'http://localhost:5173' }).entries.find((e) => e.name === 'Studio')!.href).toBe('http://localhost:5173')
  })
})
