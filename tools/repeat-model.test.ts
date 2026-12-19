import { describe, expect, it } from 'vitest'
import { deserializeFromMdFolder, serializeToMdFolder } from '@radical/common/formats/mdFolder'
import { copiesFor, repeatModel } from '../apps/e2e/support/repeatModel'

// The model the night's benchmark drives Studio on (scale.spec.ts): as large
// as its limits are set for whatever our own model has grown to, its views
// laid out as ours are.

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const node = (id: string, x: number, parentId?: string) => ({ id, type: parentId ? 'container' : 'system', label: id.slice(-1), x, y: 0, width: 300, height: 200, collapsed: false, ...(parentId ? { parentId } : {}) })

describe("the benchmark's model", () => {
  it('has about as many elements as asked for, however large the model is', () => {
    expect(copiesFor(1500, 20000)).toBe(13)
    expect(copiesFor(2544, 20000)).toBe(8)
    expect(copiesFor(30000, 20000)).toBe(1)
    expect(copiesFor(0, 20000)).toBe(1)
  })

  it('places the copies in the views as the originals, an element inside another relative to it', () => {
    const view = { id: 'v', name: 'V', kind: 'static', nodeIds: [], positions: { [A]: { x: 10, y: 5, width: 300, height: 200 }, [B]: { x: 40, y: 60, width: 100, height: 80 } } }
    const files = serializeToMdFolder({ nodes: [node(A, 0), node(B, 40, A)], relations: [], views: [view], snapshots: [] } as never, 'M')
    const { data } = deserializeFromMdFolder(repeatModel(files, 3))
    expect(data.nodes).toHaveLength(6)
    const positions = data.views![0].positions!
    expect(Object.keys(positions)).toHaveLength(6)
    const places = data.nodes.map((n) => [n.label, positions[n.id].x, positions[n.id].y] as const).sort((a, b) => a[0].localeCompare(b[0]))
    expect(places).toEqual([['a', 10, 5], ['a 2', 510, 5], ['a 3', 1010, 5], ['b', 40, 60], ['b 2', 40, 60], ['b 3', 40, 60]])
  })
})
