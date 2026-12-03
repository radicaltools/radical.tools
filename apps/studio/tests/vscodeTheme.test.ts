// Inside a VS Code webview Studio draws the editor's theme, light or dark,
// and follows it when the user changes the editor's theme: VS Code marks the
// webview's body with the class vscode-light, vscode-dark or
// vscode-high-contrast and changes it with the theme.
//
// The real hook (useApplyTheme, as App mounts it) runs under React here; the
// page is a stand-in with what the hook touches: the body's classes, the
// MutationObserver that watches them, and html[data-theme].
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { useApplyTheme } from '../src/renderer/src/theme'

const g = globalThis as Record<string, unknown>

/** A webview page: its body's classes, and what watches them. */
function webviewPage(bodyClass: string) {
  const observers: { callback: () => void; target: unknown; options: MutationObserverInit; connected: boolean }[] = []
  const classes = new Set([bodyClass])
  const attributes = new Map<string, string>()
  const body = {
    nodeType: 1,
    nodeName: 'BODY',
    classList: { contains: (name: string) => classes.has(name) },
  }
  const document = {
    nodeType: 9,
    body,
    activeElement: body,
    documentElement: {
      setAttribute: (name: string, value: string) => { attributes.set(name, value) },
      getAttribute: (name: string) => attributes.get(name) ?? null,
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  class Observer {
    private entry = { callback: () => {}, target: undefined as unknown, options: {} as MutationObserverInit, connected: false }
    constructor(callback: () => void) { this.entry.callback = callback; observers.push(this.entry) }
    observe(target: unknown, options: MutationObserverInit): void { Object.assign(this.entry, { target, options, connected: true }) }
    disconnect(): void { this.entry.connected = false }
  }
  /** React's root: an element of the page that nothing is drawn in. */
  const container = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: document, addEventListener: () => {}, removeEventListener: () => {} }
  return {
    document, Observer, container,
    theme: () => attributes.get('data-theme'),
    /** VS Code changes its theme: the body's class, then the observers hear of it. */
    setBodyClass(next: string): void {
      classes.clear()
      classes.add(next)
      for (const o of observers) if (o.connected && o.target === body && o.options.attributes && o.options.attributeFilter?.includes('class')) o.callback()
    },
  }
}

function Probe(): null {
  useApplyTheme()
  return null
}

describe('Studio inside a VS Code webview', () => {
  let root: Root | null = null

  beforeEach(() => {
    g.IS_REACT_ACT_ENVIRONMENT = true
    // The webview: acquireVsCodeApi() is what host() knows VS Code by.
    g.acquireVsCodeApi = () => ({ postMessage: () => {} })
    g.__RADICAL_VSCODE__ = { filePath: null }
    // React asks, before it commits, whether the focus is in an iframe.
    g.HTMLIFrameElement = class {}
  })
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    for (const key of ['document', 'MutationObserver', 'HTMLIFrameElement', 'acquireVsCodeApi', '__RADICAL_VSCODE__', 'IS_REACT_ACT_ENVIRONMENT']) delete g[key]
  })

  function mount(bodyClass: string) {
    const page = webviewPage(bodyClass)
    g.document = page.document
    g.MutationObserver = page.Observer
    root = createRoot(page.container as unknown as Element)
    act(() => root!.render(createElement(Probe)))
    return page
  }

  it('draws the theme of the editor, and the other one when the editor changes its theme', () => {
    const page = mount('vscode-light')
    expect(page.theme()).toBe('light')

    act(() => page.setBodyClass('vscode-dark'))
    expect(page.theme()).toBe('dark')

    act(() => page.setBodyClass('vscode-light'))
    expect(page.theme()).toBe('light')
  })

  it('takes the editor\'s theme over the one chosen in the browser', () => {
    g.localStorage = { getItem: (key: string) => (key === 'radical-theme' ? 'light' : null), setItem: () => {}, removeItem: () => {} }
    const page = mount('vscode-dark')
    expect(page.theme()).toBe('dark')
  })
})
