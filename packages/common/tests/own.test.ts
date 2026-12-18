import { afterEach, describe, expect, it } from 'vitest'
import { own } from '../src/own'
import { patchNode, patchRelation, setViewFolder, setViewKind, setViewNodeIds, type ModelState } from '../src/model'

const state = (): ModelState => ({
  c4Nodes: { a: { id: 'a', type: 'system', label: 'A', x: 0, y: 0, width: 1, height: 1 } },
  c4Relations: {},
  views: { v: { id: 'v', name: 'V', nodeIds: [], positions: {} } },
  sequences: {},
}) as unknown as ModelState

describe('an id every object inherits', () => {
  const polluted = Object.prototype as Record<string, unknown>
  afterEach(() => { for (const key of ['label', 'folder', 'kind', 'nodeIds']) delete polluted[key] })

  it('names no element of a map', () => {
    expect(own({ a: 1 }, 'a')).toBe(1)
    expect(own({ a: 1 }, '__proto__')).toBeUndefined()
    expect(own({ a: 1 }, 'constructor')).toBeUndefined()
    expect(own(undefined, 'a')).toBeUndefined()
  })

  it('changes nothing when it is given as an element, a relation or a view', () => {
    const s = state()
    patchNode(s, '__proto__', { label: 'changed' })
    patchRelation(s, '__proto__', { label: 'changed' })
    setViewFolder(s, '__proto__', 'changed')
    setViewKind(s, '__proto__', 'structure' as Parameters<typeof setViewKind>[2])
    expect(setViewNodeIds(s, '__proto__', ['a'])).toBe(false)
    const other: Record<string, unknown> = {}
    expect(other.label).toBeUndefined()
    expect(other.folder).toBeUndefined()
    expect(other.kind).toBeUndefined()
    expect(other.nodeIds).toBeUndefined()
  })

  it('is listed by no view', () => {
    const s = state()
    setViewNodeIds(s, 'v', ['a', 'toString', '__proto__'])
    expect(s.views.v.nodeIds).toEqual(['a'])
  })
})
