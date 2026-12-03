/**
 * Where a relation meets its two elements: on the side of each that faces
 * the other, top or bottom when the offset is near the diagonal, and the
 * relations that meet one side spread evenly along it, in the order of
 * their other ends. Without it every relation met the middle of a side and
 * several from one side merged into one trunk.
 */
import { describe, it, expect } from 'vitest'
import { allocatePorts } from '../src/portAllocator'
import { Position } from '../src/side'

interface Box { id: string; positionAbsolute: { x: number; y: number }; width: number; height: number }
const box = (id: string, x: number, y: number, width = 200, height = 100): Box => ({ id, positionAbsolute: { x, y }, width, height })
const nodes = (...list: Box[]): Map<string, Box> => new Map(list.map((n) => [n.id, n]))
const edge = (id: string, source: string, target: string) => ({ id, source, target })

describe('the side a relation attaches to', () => {
  // The hub at (1000, 1000), 200 × 100: its centre is (1100, 1050).
  const hub = box('hub', 1000, 1000)
  const sides = (other: Box) => {
    const port = allocatePorts(nodes(hub, other), [edge('e', 'hub', other.id)]).get('e')!
    return [port.sourceSide, port.targetSide]
  }

  it('is the one that faces the other end', () => {
    expect(sides(box('right', 1600, 1000))).toEqual([Position.Right, Position.Left])
    expect(sides(box('left', 400, 1000))).toEqual([Position.Left, Position.Right])
    expect(sides(box('below', 1000, 1500))).toEqual([Position.Bottom, Position.Top])
    expect(sides(box('above', 1000, 500))).toEqual([Position.Top, Position.Bottom])
  })

  it('is the top or bottom on a near-diagonal offset, and left or right only when clearly sideways', () => {
    // 400 px across and 400 px down from the hub's centre to the nearest
    // corner of the other element: the diagonal.
    expect(sides(box('diagonal', 1500, 1450))).toEqual([Position.Bottom, Position.Top])
    expect(sides(box('diagonal-up', 500, 550))).toEqual([Position.Top, Position.Bottom])
    // A tenth more across than down (440 against 400) still goes down…
    expect(sides(box('nearly', 1540, 1450))).toEqual([Position.Bottom, Position.Top])
    // …and a fifth more across (480 against 400) goes sideways.
    expect(sides(box('sideways', 1580, 1450))).toEqual([Position.Right, Position.Left])
  })

  it('puts the end of a lone relation in the middle of the side', () => {
    const port = allocatePorts(nodes(hub, box('below', 1000, 1500)), [edge('e', 'hub', 'below')]).get('e')!
    expect(port.sourcePoint).toEqual({ x: 1100, y: 1100 })
    expect(port.targetPoint).toEqual({ x: 1100, y: 1500 })
  })
})

describe('relations that meet one side of an element', () => {
  // Three elements in a row above the hub, each related to it: all three
  // enter the hub's top side.
  const hub = box('hub', 1000, 1000, 300, 100)
  const above = [box('west', 400, 400), box('mid', 1050, 400), box('east', 1700, 400)]

  it('are spread evenly along it, in the order of their other ends, whatever order they come in', () => {
    for (const order of [['mid', 'east', 'west'], ['east', 'west', 'mid'], ['west', 'mid', 'east']]) {
      const ports = allocatePorts(nodes(hub, ...above), order.map((id) => edge(id, id, 'hub')))
      const at = (id: string) => ports.get(id)!
      for (const id of order) {
        expect(at(id).targetSide, id).toBe(Position.Top)
        expect(at(id).targetPoint.y, id).toBe(1000)
      }
      // Left to right as the elements above stand, 20 px clear of the
      // corners of a side 300 px long: 1020, 1150, 1280.
      expect(['west', 'mid', 'east'].map((id) => at(id).targetPoint.x)).toEqual([1020, 1150, 1280])
      // Each leaves its own element from the middle of its bottom side.
      expect(at('west').sourcePoint).toEqual({ x: 500, y: 500 })
    }
  })

  it('are spread on a left or right side from top to bottom', () => {
    const target = box('target', 1000, 1000, 200, 240)
    const left = [box('low', 200, 1400), box('high', 200, 700), box('level', 200, 1070)]
    const ports = allocatePorts(nodes(target, ...left), left.map((n) => edge(n.id, n.id, 'target')))
    for (const n of left) expect(ports.get(n.id)!.targetSide, n.id).toBe(Position.Left)
    expect(['high', 'level', 'low'].map((id) => ports.get(id)!.targetPoint)).toEqual([
      { x: 1000, y: 1020 }, { x: 1000, y: 1120 }, { x: 1000, y: 1220 },
    ])
  })

  it('share a side with the relations that leave by it', () => {
    // One relation in from above and one out to above: two ends on the top side, apart.
    const ports = allocatePorts(nodes(hub, above[0], above[2]), [edge('in', 'west', 'hub'), edge('out', 'hub', 'east')])
    expect(ports.get('in')!.targetSide).toBe(Position.Top)
    expect(ports.get('out')!.sourceSide).toBe(Position.Top)
    expect(ports.get('in')!.targetPoint.x).toBe(1020)
    expect(ports.get('out')!.sourcePoint.x).toBe(1280)
  })
})
