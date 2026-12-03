// A host opens Studio on a file (the VS Code editor on the .radical file
// being edited, the desktop app on its --file). When that file is empty (a
// new file made in VS Code's explorer, `touch model.radical`), Studio starts
// an empty model with the Radical metamodel, kept in that file: no error,
// and nothing left of the model that was on screen.
//
// Studio asks its host for the file once, when its persistence loads, so
// each test loads the modules anew, with the host already there.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { DiagramData } from '@radical/common/c4'

class MemLS {
  private map = new Map<string, string>()
  getItem(k: string): string | null { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string): void { this.map.set(k, String(v)) }
  removeItem(k: string): void { this.map.delete(k) }
  clear(): void { this.map.clear() }
  key(i: number): string | null { return [...this.map.keys()][i] ?? null }
  get length(): number { return this.map.size }
}

const g = globalThis as Record<string, any>

const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0))
}
/** Past the autosave debounce. */
const saved = (): Promise<void> => new Promise((r) => setTimeout(r, 600))

/** A model of another document, on screen before the host's file is opened. */
const ON_SCREEN: DiagramData = {
  nodes: [{ id: 'sys1', type: 'system', label: 'Payments', collapsed: false, x: 0, y: 0, width: 400, height: 300 }],
  relations: [],
}

/** Loads Studio's stores and its persistence, as a start of the app does,
 *  and waits for the host's file to be opened. */
async function startStudio() {
  vi.resetModules()
  const { useDiagramStore } = await import('@radical/ui/store/diagramStore')
  useDiagramStore.getState().loadDiagram(ON_SCREEN)
  useDiagramStore.getState().setAppMode('designer')
  expect(Object.keys(useDiagramStore.getState().c4Nodes)).toEqual(['sys1'])
  const { documents } = await import('../src/renderer/src/store/documentStore')
  await import('../src/renderer/src/persistence/autosave')
  await settle()
  return { store: useDiagramStore, documents }
}

/** What the empty file is opened as, and where the next edit is saved. */
async function expectEmptyRadicalModelIn(filePath: string, written: () => { path: string; content: string }[]) {
  const { store, documents } = await startStudio()
  const { builtInGovernanceMetamodel } = await import('@radical/common/metamodel')

  // An empty model, with the Radical metamodel.
  const state = store.getState()
  expect(Object.keys(state.c4Nodes)).toEqual([])
  expect(Object.keys(state.c4Relations)).toEqual([])
  expect(state.metamodel.name).toBe('Radical')
  expect(builtInGovernanceMetamodel().name).toBe('Radical')
  expect(Object.keys(state.metamodel.nodeTypes).sort()).toEqual(Object.keys(builtInGovernanceMetamodel().nodeTypes).sort())
  for (const type of ['system', 'adr', 'requirement', 'fitness-fn']) expect(state.metamodel.nodeTypes[type], type).toBeDefined()
  // No word of a file that could not be read.
  expect(state.notifications.map((n) => n.message)).toEqual([])

  // Bound to the file: it is the document open, and nothing was written to it yet.
  const active = documents.listDocuments().find((d) => d.id === documents.getActiveId())
  expect(active).toMatchObject({ source: 'fs', filePath })
  expect(documents.isUnreadable(active!.id)).toBe(false)
  expect(written()).toEqual([])

  // The first element is saved to it.
  store.getState().addNode({ type: 'system', label: 'Orders', collapsed: false, x: 0, y: 0, width: 400, height: 300 } as any)
  await saved()
  const writes = written()
  expect(writes.length).toBeGreaterThan(0)
  const last = writes[writes.length - 1]
  expect(last.path).toBe(filePath)
  const onDisk = JSON.parse(last.content) as DiagramData
  expect(onDisk.nodes.map((n) => n.label)).toEqual(['Orders'])
}

describe('Studio opened by its host on an empty file', () => {
  beforeEach(() => { g.localStorage = new MemLS() })
  afterEach(() => {
    delete g.electronAPI
    delete g.acquireVsCodeApi
    delete g.__RADICAL_VSCODE__
  })

  it('the desktop app\'s --file: starts an empty model with the Radical metamodel, saved to that file', async () => {
    const writes: { path: string; content: string }[] = []
    g.electronAPI = {
      getWatchedPath: async () => '/work/new.radical',
      readFile: async () => ({ success: true, content: writes.length ? writes[writes.length - 1].content : '' }),
      writeFile: async (path: string, content: string) => { writes.push({ path, content }); return { success: true } },
      onFileChanged: () => {},
    }
    await expectEmptyRadicalModelIn('/work/new.radical', () => writes)
  })

  it('the VS Code editor: starts an empty model with the Radical metamodel, saved to that file', async () => {
    // The extension's side of the webview bridge: it answers a read with the
    // text of the document, which is empty, and takes the writes.
    const writes: { path: string; content: string }[] = []
    const fromExtension = (data: unknown): void => { window.dispatchEvent(Object.assign(new Event('message'), { data })) }
    g.__RADICAL_VSCODE__ = { filePath: '/work/new.radical' }
    g.acquireVsCodeApi = () => ({
      postMessage: (msg: { type: string; id?: string; filePath: string; content?: string }) => {
        if (msg.type === 'readFile') setTimeout(() => fromExtension({ type: 'readFile:response', id: msg.id, success: true, content: writes.length ? writes[writes.length - 1].content : '' }), 0)
        else if (msg.type === 'writeFile') writes.push({ path: msg.filePath, content: msg.content! })
      },
    })
    await expectEmptyRadicalModelIn('/work/new.radical', () => writes)
  })
})
