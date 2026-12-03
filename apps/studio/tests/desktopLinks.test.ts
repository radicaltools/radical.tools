// The desktop app keeps one kind of window: Studio's. A link a page opens in
// a new window (target="_blank": the manual, a commit on GitHub, What's new)
// goes to the system's default browser, and Electron is told not to open a
// window for it.
//
// The real main process module runs here, on a stand-in for Electron that
// keeps what the module hands it: the window it creates and the handler it
// gives the window for links.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const electron = vi.hoisted(() => {
  type Handler = (details: { url: string }) => { action: string }
  const state = {
    windows: [] as { options: unknown; openHandler: Handler | null }[],
    appHandlers: new Map<string, (() => void)[]>(),
    openExternal: [] as string[],
  }
  class BrowserWindow {
    private entry = { options: undefined as unknown, openHandler: null as Handler | null }
    webContents = {
      setWindowOpenHandler: (handler: Handler) => { this.entry.openHandler = handler },
      openDevTools: () => {},
      send: () => {},
      session: { webRequest: { onHeadersReceived: () => {} } },
    }
    constructor(options: unknown) {
      this.entry.options = options
      state.windows.push(this.entry)
    }
    on(): void {}
    show(): void {}
    loadURL(): void {}
    loadFile(): void {}
    static getAllWindows(): unknown[] { return state.windows }
    static getFocusedWindow(): null { return null }
  }
  const app = {
    whenReady: () => Promise.resolve(),
    on: (event: string, handler: () => void) => { state.appHandlers.set(event, [...(state.appHandlers.get(event) ?? []), handler]) },
    quit: () => {},
  }
  return { state, BrowserWindow, app }
})

vi.mock('electron', () => ({
  app: electron.app,
  BrowserWindow: electron.BrowserWindow,
  shell: { openExternal: (url: string) => { electron.state.openExternal.push(url); return Promise.resolve() } },
  ipcMain: { handle: () => {}, on: () => {} },
  dialog: {},
  net: {},
}))
vi.mock('@electron-toolkit/utils', () => ({
  electronApp: { setAppUserModelId: () => {} },
  optimizer: { watchWindowShortcuts: () => {} },
  is: { dev: false },
}))

describe('the desktop app', () => {
  beforeAll(async () => {
    await import('../src/main/index')
    // app.whenReady() has resolved: the window is made in its callback.
    await new Promise((r) => setTimeout(r, 0))
  })
  // The main process polls the open folder until the app quits.
  afterAll(() => { for (const quit of electron.state.appHandlers.get('will-quit') ?? []) quit() })

  it('opens a link meant for a new window in the system browser, and no window of its own', () => {
    expect(electron.state.windows).toHaveLength(1)
    const { openHandler } = electron.state.windows[0]
    expect(openHandler, 'the window has a handler for links that open a new window').toBeTypeOf('function')

    const answer = openHandler!({ url: 'https://radical.tools/manual.html#views' })

    expect(electron.state.openExternal).toEqual(['https://radical.tools/manual.html#views'])
    expect(answer).toEqual({ action: 'deny' })
    expect(electron.state.windows).toHaveLength(1)
  })
})
