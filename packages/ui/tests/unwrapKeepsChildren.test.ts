/**
 * Unwrap (the Actions of a container's properties card, SelectionActions →
 * unwrapNode) removes a boundary, not what was inside it: the direct
 * children go to its parent and stay where they were on screen, and their
 * relations stay.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { C4Node, DiagramData } from '@radical/common/c4'
import { NODE_SIZES } from '@radical/common/c4'
import { useDiagramStore } from '../src/store/diagramStore'

const s = useDiagramStore.getState

/** A shop whose group "Storefront" holds the web app and the API (which
 *  holds a component); a customer uses the web app, and the group itself.
 *  Beside the shop, a group at the top of the model holds the bank. */
function model(): DiagramData {
  return {
    nodes: [
      { id: 'customer', type: 'person', label: 'Customer', collapsed: false, x: -400, y: 0, ...NODE_SIZES.person } as C4Node,
      { id: 'shop', type: 'system', label: 'Shop', collapsed: false, x: 100, y: 50, width: 1400, height: 900 } as C4Node,
      { id: 'front', type: 'group', label: 'Storefront', parentId: 'shop', collapsed: false, x: 60, y: 120, width: 1000, height: 600 } as C4Node,
      { id: 'web', type: 'container', label: 'Web', parentId: 'front', collapsed: false, x: 40, y: 80, ...NODE_SIZES.container } as C4Node,
      { id: 'api', type: 'container', label: 'API', parentId: 'front', collapsed: false, x: 480, y: 80, width: 440, height: 400 } as C4Node,
      { id: 'orders', type: 'component', label: 'Orders', parentId: 'api', collapsed: false, x: 40, y: 80, ...NODE_SIZES.component } as C4Node,
      { id: 'partners', type: 'group', label: 'Partners', collapsed: false, x: 3000, y: 50, width: 600, height: 400 } as C4Node,
      { id: 'bank', type: 'system', label: 'Bank', parentId: 'partners', collapsed: false, x: 40, y: 80, ...NODE_SIZES.system } as C4Node,
    ],
    relations: [
      { id: 'uses', sourceId: 'customer', targetId: 'web', label: 'orders with' },
      { id: 'calls', sourceId: 'web', targetId: 'api', label: 'calls' },
      { id: 'places', sourceId: 'web', targetId: 'orders', label: 'places orders' },
      { id: 'visits', sourceId: 'customer', targetId: 'front', label: 'visits' },
      { id: 'pays', sourceId: 'api', targetId: 'bank', label: 'pays through' },
    ],
  }
}

/** Where an element is drawn: its own place within every frame above it. */
function onScreen(id: string): { x: number; y: number } {
  let x = 0
  let y = 0
  for (let cur: C4Node | undefined = s().c4Nodes[id]; cur; cur = cur.parentId ? s().c4Nodes[cur.parentId] : undefined) {
    x += cur.x
    y += cur.y
  }
  return { x, y }
}

beforeEach(() => { s().setAppMode('designer'); s().loadDiagram(model()) })
afterEach(() => s().stopLiveLayout())

describe('Unwrap of a container that holds elements', () => {
  it('removes the container, moves its direct children to its parent where they are, and keeps their relations', () => {
    const before = { web: onScreen('web'), api: onScreen('api'), orders: onScreen('orders') }
    expect(before.web).toEqual({ x: 200, y: 250 })

    s().unwrapNode('front')

    // The container is gone, and so is the relation that ended at it.
    expect(s().c4Nodes.front).toBeUndefined()
    expect(s().c4Relations.visits).toBeUndefined()
    // Its direct children lie in its parent; what they hold stays in them.
    expect(s().c4Nodes.web.parentId).toBe('shop')
    expect(s().c4Nodes.api.parentId).toBe('shop')
    expect(s().c4Nodes.orders.parentId).toBe('api')
    // Nothing moved on screen.
    expect(onScreen('web')).toEqual(before.web)
    expect(onScreen('api')).toEqual(before.api)
    expect(onScreen('orders')).toEqual(before.orders)
    // The children's relations are all there, between the same ends.
    expect(Object.keys(s().c4Relations).sort()).toEqual(['calls', 'pays', 'places', 'uses'])
    expect(s().c4Relations.calls).toMatchObject({ sourceId: 'web', targetId: 'api' })
    expect(s().c4Relations.uses).toMatchObject({ sourceId: 'customer', targetId: 'web' })
    expect(s().c4Relations.places).toMatchObject({ sourceId: 'web', targetId: 'orders' })
    // What survived is selected, for the user to see.
    expect([...s().selectedNodeIds].sort()).toEqual(['api', 'web'])
  })

  it('moves the children of a container at the top of the model to the top', () => {
    s().unwrapNode('partners')
    expect(s().c4Nodes.partners).toBeUndefined()
    expect(s().c4Nodes.bank.parentId).toBeUndefined()
    expect({ x: s().c4Nodes.bank.x, y: s().c4Nodes.bank.y }).toEqual({ x: 3040, y: 130 })
    expect(s().c4Relations.pays).toMatchObject({ sourceId: 'api', targetId: 'bank' })
  })
})
