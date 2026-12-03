/**
 * The canvas draws each relation from the side of its source that faces
 * the target to the side of the target that faces the source, and the
 * relations that meet one side of an element at separate points along it,
 * ordered as their other ends stand. They used to meet in the middle of
 * the side and read as one trunk.
 */
import { describe, it, expect } from 'vitest'
import { edgeGeometry } from '../src/components/edges/edgeGeometry'

type Box = { x: number; y: number; w: number; h: number }
// React Flow's node internals as edgeGeometry reads them.
const internals = (boxes: Record<string, Box>) => new Map(Object.entries(boxes).map(([id, b]) => [id, {
  id, type: 'c4', data: {}, position: { x: b.x, y: b.y }, positionAbsolute: { x: b.x, y: b.y }, width: b.w, height: b.h,
}])) as any

describe('the ends of the relations the canvas draws', () => {
  // Three services in a row above a database 300 px wide, each writing to it.
  const boxes = {
    orders: { x: 400, y: 400, w: 200, h: 100 },
    billing: { x: 1050, y: 400, w: 200, h: 100 },
    search: { x: 1700, y: 400, w: 200, h: 100 },
    db: { x: 1000, y: 1000, w: 300, h: 100 },
  }
  const edges = [
    { id: 'from-search', source: 'search', target: 'db', data: {} },
    { id: 'from-orders', source: 'orders', target: 'db', data: {} },
    { id: 'from-billing', source: 'billing', target: 'db', data: {} },
  ] as any

  it.each(['curved', 'orthogonal'] as const)('are spread along the side they share, in the order of the other ends (%s lines)', (style) => {
    const drawn = edgeGeometry(internals(boxes), edges, false, true, style)
    const ends = ['from-orders', 'from-billing', 'from-search'].map((id) => drawn.get(id)!)
    // All three enter the database from above, on its top side.
    expect(ends.map((g) => [g.sourceSide, g.targetSide])).toEqual([['bottom', 'top'], ['bottom', 'top'], ['bottom', 'top']])
    expect(ends.map((g) => g.targetPoint.y)).toEqual([1000, 1000, 1000])
    // Left to right as the services stand, the same distance apart, clear of the corners.
    expect(ends.map((g) => g.targetPoint.x)).toEqual([1020, 1150, 1280])
    // Three lines, not one trunk.
    expect(new Set(ends.map((g) => g.path)).size).toBe(3)
  })

  it('face the other end: sideways for an element beside, down for one below', () => {
    const drawn = edgeGeometry(internals({
      api: { x: 0, y: 0, w: 200, h: 100 },
      queue: { x: 700, y: 0, w: 200, h: 100 },
      store: { x: 0, y: 600, w: 200, h: 100 },
    }), [
      { id: 'publishes', source: 'api', target: 'queue', data: {} },
      { id: 'saves', source: 'api', target: 'store', data: {} },
    ] as any, false)
    expect(drawn.get('publishes')).toMatchObject({ sourceSide: 'right', targetSide: 'left', sourcePoint: { x: 200, y: 50 }, targetPoint: { x: 700, y: 50 } })
    expect(drawn.get('saves')).toMatchObject({ sourceSide: 'bottom', targetSide: 'top', sourcePoint: { x: 100, y: 100 }, targetPoint: { x: 100, y: 600 } })
  })
})
