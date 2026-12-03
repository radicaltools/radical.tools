/**
 * The Hub's viewer saves nothing.
 *
 * The page declares the viewer runtime profile before any module runs
 * (index.html); under it the diagram store opens no document, starts in the
 * explore mode, and what the user does to a concept (a drag, Smart Layout, a
 * view switch) reaches no storage: the Hub configures no document backend
 * and writes nothing of the model to localStorage.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { HubConcept } from '@radical/common/hubFormat'

// What the browser has when the page's inline script has run and no module yet.
const writes = vi.hoisted(() => {
  const written: Array<{ key: string; value: string }> = []
  const data = new Map<string, string>()
  const g = globalThis as Record<string, unknown>
  g.localStorage = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => { data.set(k, String(v)); written.push({ key: k, value: String(v) }) },
    removeItem: (k: string) => { data.delete(k) },
    clear: () => { data.clear() },
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size },
  }
  g.__RADICAL_PROFILE = 'viewer'
  return written
})

const concept: HubConcept = {
  id: 'pattern-cqrs',
  category: 'pattern',
  name: 'CQRS',
  description: 'Split reads and writes',
  tags: [],
  nodes: [
    { id: 'shop', type: 'system', label: 'Bookshop', x: 0, y: 0, width: 760, height: 320 },
    { id: 'cmd', type: 'container', label: 'Command side', parentId: 'shop', x: 40, y: 80 },
    { id: 'qry', type: 'container', label: 'Query side', parentId: 'shop', x: 420, y: 80 },
    { id: 'reader', type: 'person', label: 'Reader', x: 900, y: 40 },
  ],
  relations: [
    { id: 'r1', sourceId: 'cmd', targetId: 'qry', label: 'publishes changes' },
    { id: 'r2', sourceId: 'reader', targetId: 'qry', label: 'browses' },
  ],
}

type Store = typeof import('@radical/ui/viewer')['useDiagramStore']
let useDiagramStore: Store
let conceptToDiagramData: typeof import('../src/conceptToDiagram')['conceptToDiagramData']
let viewIdForKind: typeof import('../src/conceptToDiagram')['viewIdForKind']
let documentBackend: typeof import('@radical/ui/store/documentBackend')['documentBackend']
let atBoot: { nodes: number; views: number; appMode: string }

beforeAll(async () => {
  // Everything the Hub page loads, in its order: the viewer's modules, then the app.
  ;({ useDiagramStore } = await import('@radical/ui/viewer'))
  const s = useDiagramStore.getState()
  atBoot = { nodes: Object.keys(s.c4Nodes).length, views: Object.keys(s.views).length, appMode: s.appMode }
  await import('../src/HubApp')
  ;({ conceptToDiagramData, viewIdForKind } = await import('../src/conceptToDiagram'))
  ;({ documentBackend } = await import('@radical/ui/store/documentBackend'))
})

describe('the Hub page', () => {
  it('declares the viewer profile in a plain script before its module', () => {
    const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')
    const profile = html.indexOf("<script>window.__RADICAL_PROFILE = 'viewer'</script>")
    const module = html.indexOf('<script type="module"')
    expect(profile).toBeGreaterThan(-1)
    expect(module).toBeGreaterThan(profile)
  })

  it('starts with no model, in the explore mode, and with no document to save into', () => {
    expect(atBoot).toEqual({ nodes: 0, views: 0, appMode: 'viewer' })
    expect(documentBackend()).toBeNull()
  })
})

describe('a concept open in the viewer', () => {
  it('lets the user move an element, run Smart Layout and switch views, and stores none of it', async () => {
    const store = (): ReturnType<Store['getState']> => useDiagramStore.getState()
    store().loadDiagram(conceptToDiagramData(concept))
    store().setActiveView(null)
    expect(Object.keys(store().c4Nodes).sort()).toEqual(['cmd', 'qry', 'reader', 'shop'])
    expect(store().appMode).toBe('viewer')

    // A drag of Reader, as the canvas does it: grab, move, release.
    const before = { x: store().c4Nodes.reader.x, y: store().c4Nodes.reader.y }
    const dropped = { x: before.x + 300, y: before.y + 120 }
    store().liveGrab('reader', before.x, before.y, 'calm', before)
    useDiagramStore.setState((st) => ({ c4Nodes: { ...st.c4Nodes, reader: { ...st.c4Nodes.reader, ...dropped } } }))
    store().liveRelease('reader', [], true)
    expect({ x: store().c4Nodes.reader.x, y: store().c4Nodes.reader.y }).toEqual(dropped)

    // Smart Layout arranges the canvas.
    const places = (): string => JSON.stringify(Object.values(store().c4Nodes).map((n) => [n.id, Math.round(n.x), Math.round(n.y)]))
    const afterDrop = places()
    await store().runSmartLayout()
    expect(places()).not.toBe(afterDrop)

    // Wiki, Table, and back to the canvas.
    store().setActiveView(viewIdForKind('wiki'))
    expect(store().activeViewId).toBe(viewIdForKind('wiki'))
    store().setActiveView(viewIdForKind('table'))
    store().setActiveView(null)
    await new Promise((r) => setTimeout(r, 700))

    // Still exploring, and nothing of the concept went to storage.
    expect(store().appMode).toBe('viewer')
    expect(documentBackend()).toBeNull()
    expect(writes).toEqual([])
  }, 60_000)
})
