// The desktop app launched on one model file (--file <path>, or RADICAL_FILE):
// the file is the active model, a change made to it outside the app is read
// again, and the app's own save of it is not (the watcher would report the
// app's write back to it).
//
// The main process (src/main/index.ts) runs here with Electron's own modules
// replaced: its IPC handlers are kept by channel and what it sends to the
// window is recorded. The page's persistence (autosave, the document store)
// runs against those handlers, as the preload script wires them. The file is
// a real one, watched by the real poll.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DiagramData } from '@radical/common/c4'

const electron = vi.hoisted(() => ({
  /** ipcMain.handle: channel → handler. */
  handlers: new Map<string, (...args: any[]) => any>(),
  /** webContents.send, in order. */
  sent: [] as { channel: string; data: any }[],
  /** What listens in the page (ipcRenderer.on), by channel. */
  listeners: new Map<string, ((data: any) => void)[]>(),
  /** app.on('will-quit'). */
  quit: [] as (() => void)[],
  windows: [] as unknown[],
}))

vi.mock('electron', () => {
  class BrowserWindow {
    static getAllWindows(): unknown[] { return electron.windows }
    static getFocusedWindow(): unknown { return electron.windows[0] ?? null }
    webContents = {
      send: (channel: string, data: any) => {
        electron.sent.push({ channel, data })
        for (const listener of electron.listeners.get(channel) ?? []) listener(data)
      },
      setWindowOpenHandler: () => {},
      openDevTools: () => {},
      session: { webRequest: { onHeadersReceived: () => {} } },
    }
    constructor() { electron.windows.push(this) }
    on(): void {}
    show(): void {}
    loadURL(): void {}
    loadFile(): void {}
  }
  return {
    app: {
      whenReady: () => Promise.resolve(),
      on: (event: string, listener: () => void) => { if (event === 'will-quit') electron.quit.push(listener) },
      quit: () => {},
    },
    shell: { openExternal: () => {} },
    BrowserWindow,
    ipcMain: { handle: (channel: string, handler: (...args: any[]) => any) => { electron.handlers.set(channel, handler) }, on: () => {} },
    dialog: {},
    net: { fetch: () => Promise.reject(new Error('no network in this test')) },
  }
})
vi.mock('@electron-toolkit/utils', () => ({
  electronApp: { setAppUserModelId: () => {} },
  optimizer: { watchWindowShortcuts: () => {} },
  is: { dev: false },
}))

class MemLS {
  private map = new Map<string, string>()
  getItem(k: string): string | null { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string): void { this.map.set(k, String(v)) }
  removeItem(k: string): void { this.map.delete(k) }
  clear(): void { this.map.clear() }
  key(i: number): string | null { return [...this.map.keys()][i] ?? null }
  get length(): number { return this.map.size }
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** Waits until `check` holds, at most `ms`. */
async function until(check: () => boolean, ms = 6000): Promise<void> {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await wait(50)
}

const sys = (id: string, label: string) => ({ id, type: 'system' as const, label, collapsed: false, x: 0, y: 0, width: 400, height: 300 })
const model = (...labels: string[]): DiagramData => ({ nodes: labels.map((label, i) => sys(`sys${i + 1}`, label)), relations: [] })

const dirs: string[] = []
const argv = [...process.argv]

/** Starts the desktop app's main process, launched as the test set argv and
 *  the environment, and the page's persistence over its IPC. */
async function launch() {
  electron.handlers.clear()
  electron.sent.length = 0
  electron.listeners.clear()
  electron.windows.length = 0
  ;(globalThis as any).localStorage = new MemLS()
  if (!(globalThis as any).crypto?.randomUUID) {
    ;(globalThis as any).crypto = { randomUUID: () => 'id-' + Math.random().toString(36).slice(2) }
  }
  vi.resetModules()
  await import('../src/main/index')
  await wait(0) // app.whenReady().then(…)
  const invoke = (channel: string, ...args: unknown[]) => Promise.resolve(electron.handlers.get(channel)!({}, ...args))
  let lastSave = 0
  /** Changes the file as another program does, once the app's last save of
   *  it is old enough not to be taken for it (the main process leaves out
   *  what the watcher reports within 2 s of a save). */
  const changeOutside = async (file: string, content: DiagramData): Promise<void> => {
    while (Date.now() - lastSave < 2200) await wait(100)
    writeFileSync(file, JSON.stringify(content, null, 2))
  }
  // As src/preload/index.ts exposes them.
  ;(globalThis as any).window.electronAPI = {
    readFile: (filePath: string) => invoke('file:read', filePath),
    writeFile: (filePath: string, json: string) => { lastSave = Date.now(); return invoke('file:write', filePath, json) },
    getWatchedPath: () => invoke('file:getWatchedPath'),
    onFileChanged: (listener: (data: any) => void) => {
      electron.listeners.set('file:external-change', [...(electron.listeners.get('file:external-change') ?? []), listener])
    },
  }
  const { documents } = await import('../src/renderer/src/store/documentStore')
  await import('../src/renderer/src/persistence/autosave')
  const { useDiagramStore } = await import('@radical/ui/store/diagramStore')
  useDiagramStore.getState().setAppMode('designer')
  const labels = (): string[] => Object.values(useDiagramStore.getState().c4Nodes).map((n) => n.label).sort()
  const changes = (): { channel: string; data: any }[] => electron.sent.filter((m) => m.channel === 'file:external-change')
  return { documents, useDiagramStore, invoke, labels, changes, changeOutside }
}

function modelFile(content: DiagramData): string {
  const dir = mkdtempSync(join(tmpdir(), 'radical-launch-file-'))
  dirs.push(dir)
  const file = join(dir, 'model.radical')
  writeFileSync(file, JSON.stringify(content, null, 2))
  return file
}

describe('the desktop app launched on a model file', () => {
  afterEach(() => {
    for (const stop of electron.quit.splice(0)) stop()
    delete (globalThis as any).window.electronAPI
    delete process.env['RADICAL_FILE']
    process.argv.splice(0, process.argv.length, ...argv)
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  it('opens the file of RADICAL_FILE as the active model, reads a change made outside the app, and not its own save', async () => {
    const file = modelFile(model('Payments'))
    process.env['RADICAL_FILE'] = file
    const app = await launch()

    // The file is the active model.
    await until(() => app.labels().length === 1)
    const active = app.documents.listDocuments().find((d) => d.id === app.documents.getActiveId())
    expect(active).toMatchObject({ source: 'fs', filePath: file })
    expect(app.labels()).toEqual(['Payments'])

    // Changed outside the app (a text editor, a git checkout).
    await wait(600)
    await app.changeOutside(file, model('Payments', 'Ledger'))
    await until(() => app.changes().length === 1)
    expect(app.changes()).toHaveLength(1)
    expect(app.changes()[0].data.filePath).toBe(file)
    await until(() => app.labels().length === 2)
    expect(app.labels()).toEqual(['Ledger', 'Payments'])

    // Edited in the app: saved to the file, and the watcher's report of
    // that write is not sent back.
    await wait(400) // saves are held for a moment after an outside change
    app.useDiagramStore.getState().addNode(sys('sys3', 'Billing') as any)
    await until(() => readFileSync(file, 'utf8').includes('Billing'))
    expect(readFileSync(file, 'utf8')).toContain('Billing')
    await wait(1500) // three polls of the file
    expect(app.changes()).toHaveLength(1)
    expect(app.labels()).toEqual(['Billing', 'Ledger', 'Payments'])

    // A later change outside is read again.
    await app.changeOutside(file, model('Payments'))
    await until(() => app.changes().length === 2)
    expect(app.changes()).toHaveLength(2)
    await until(() => app.labels().length === 1)
    expect(app.labels()).toEqual(['Payments'])
  }, 30_000)

  it('takes the file from --file <path>, over RADICAL_FILE', async () => {
    const file = modelFile(model('Orders'))
    process.env['RADICAL_FILE'] = modelFile(model('Other'))
    process.argv.push('--file', file)
    const app = await launch()
    expect(await app.invoke('file:getWatchedPath')).toBe(file)
    await until(() => app.labels().length === 1)
    expect(app.labels()).toEqual(['Orders'])
    expect(app.documents.listDocuments().find((d) => d.id === app.documents.getActiveId())).toMatchObject({ source: 'fs', filePath: file })
  }, 30_000)

  it('launched without a file, watches none and opens none', async () => {
    const app = await launch()
    expect(await app.invoke('file:getWatchedPath')).toBeNull()
    await wait(50)
    expect(app.documents.listDocuments().filter((d) => d.source === 'fs')).toEqual([])
  })
})
