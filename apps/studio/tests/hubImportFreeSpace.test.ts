/**
 * What a Hub import brings is placed in the free spot nearest the middle
 * of the window: on no element the view shows, and on nothing an earlier
 * import brought. Placed at the middle of the window itself, concepts lay
 * on each other and on the model's elements.
 */
import { it, expect, beforeEach, afterEach } from 'vitest'
import type { C4Node } from '@radical/common/c4'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import type { HubConcept } from '@radical/common/hubFormat'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { importConcernPackIntoDiagram } from '../src/renderer/src/hub/importConcept'

const s = useDiagramStore.getState
const node = (id: string, type: string, label: string, extra: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label, collapsed: false, x: 0, y: 0, width: 200, height: 100, ...extra } as C4Node)

const PACK: HubConcept = {
  id: 'concern-x', category: 'concern', name: 'Secrets', description: 'd', tags: [],
  concern: { id: 'secrets', trigger: 'LIST NODES WHERE type = "webapp"', why: 'w', group: 'security' },
  nodes: [
    { id: 'need', type: 'need', label: 'N', x: 0, y: 0 },
    { id: 'req', type: 'requirement', label: 'R', ears_type: 'ubiquitous', action: 'do', x: 300, y: 0 },
    { id: 'adr', type: 'adr', label: 'D', concern: 'secrets', x: 600, y: 0 },
  ],
  relations: [{ id: 'r', relationType: 'derives', sourceId: 'req', targetId: 'need' }],
}

// The window shows the canvas from (0, 0) at zoom 1: its middle is (600, 400).
const win = window as unknown as { innerWidth: number; innerHeight: number; __rfGetViewport?: () => { x: number; y: number; zoom: number } }
const was = { innerWidth: win.innerWidth, innerHeight: win.innerHeight, viewport: win.__rfGetViewport }

beforeEach(() => {
  win.innerWidth = 1200
  win.innerHeight = 800
  win.__rfGetViewport = () => ({ x: 0, y: 0, zoom: 1 })
  s().setAppMode('designer')
  // Shop, with its web app, lies over the middle of the window; Payments beside it.
  s().loadDiagram({
    metamodel: builtInGovernanceMetamodel(),
    nodes: [
      node('shop', 'system', 'Shop', { x: 300, y: 200, width: 600, height: 400 }),
      node('web', 'webapp', 'Web', { parentId: 'shop', x: 40, y: 60 }),
      node('pay', 'system', 'Payments', { x: 960, y: 200, width: 360, height: 260 }),
    ],
    relations: [],
    views: [{ id: 'v', name: 'Shop', kind: 'static', nodeIds: ['shop', 'web', 'pay'], positions: {
      shop: { x: 300, y: 200, width: 600, height: 400 }, web: { x: 40, y: 60, width: 200, height: 100 }, pay: { x: 960, y: 200, width: 360, height: 260 },
    } }],
  } as never)
  s().setActiveView('v')
})
afterEach(() => {
  s().stopLiveLayout()
  win.innerWidth = was.innerWidth
  win.innerHeight = was.innerHeight
  win.__rfGetViewport = was.viewport
})

interface Box { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const drawn = (id: string): Box => { const n = s().c4Nodes[id]; return { x: n.x, y: n.y, width: n.width, height: n.height } }
/** The pairs of `ids` × `others` whose boxes lie on each other, as the canvas has them. */
const lyingOn = (ids: string[], others: string[]): string[] =>
  ids.flatMap((a) => others.filter((b) => b !== a && overlap(drawn(a), drawn(b))).map((b) => `${s().c4Nodes[a].label} on ${s().c4Nodes[b].label}`))

it('places what a pack brings where it lies on no element the view shows', () => {
  const { nodeIds } = importConcernPackIntoDiagram(PACK, {}, ['web'])
  expect(nodeIds).toHaveLength(3)
  for (const id of nodeIds) {
    expect(Number.isFinite(s().c4Nodes[id].x) && Number.isFinite(s().c4Nodes[id].y), s().c4Nodes[id].label).toBe(true)
    expect(s().c4Nodes[id].parentId).toBeUndefined()
  }
  // The view open lists them, beside what it showed.
  expect(s().views.v.nodeIds).toEqual(expect.arrayContaining(nodeIds))
  expect(lyingOn(nodeIds, ['shop', 'pay'])).toEqual([])
  expect(lyingOn(nodeIds, nodeIds)).toEqual([])
  // The elements already there stay where they were.
  expect(drawn('shop')).toEqual({ x: 300, y: 200, width: 600, height: 400 })
  expect(drawn('pay')).toEqual({ x: 960, y: 200, width: 360, height: 260 })
  // The middle of the window, where an import used to land, is Shop's.
  expect(overlap(drawn('shop'), { x: 600, y: 400, width: 1, height: 1 })).toBe(true)
})

it('places a second import clear of the first and of the model\'s elements', () => {
  const first = importConcernPackIntoDiagram(PACK, {}, ['web']).nodeIds
  const second = importConcernPackIntoDiagram(PACK, {}, ['web']).nodeIds
  expect(new Set([...first, ...second]).size).toBe(6)
  expect(lyingOn(second, first)).toEqual([])
  expect(lyingOn(second, ['shop', 'pay'])).toEqual([])
  expect(lyingOn(second, second)).toEqual([])
})
