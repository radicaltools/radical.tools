/**
 * The label of a rolled-up line (F-0078). A line drawn to a folded
 * container stands for several relations of what lies inside; its label
 * lists their names, one a line, a name several of them share once with
 * how many (the person, 2026-12-03: "the labels repeat"), and shows a
 * technology only when they all use it: the first relation's alone read as
 * the whole line's.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { C4Node, DiagramData } from '@radical/common/c4'
import { NODE_SIZES } from '@radical/common/c4'
import { relationTypeName } from '@radical/common/metamodel'
import { useDiagramStore } from '../src/store/diagramStore'

const s = useDiagramStore.getState
const node = (id: string, type: 'system' | 'container', x: number, y: number, parentId?: string): C4Node =>
  ({ id, type, label: id, collapsed: false, x, y, ...NODE_SIZES[type], ...(parentId ? { parentId } : {}) } as C4Node)

function model(techs: [string, string, string]): DiagramData {
  return {
    nodes: [
      { ...node('channels', 'system', 0, 0), width: 700, height: 400 },
      node('backoffice', 'container', 40, 120, 'channels'),
      node('mobile', 'container', 360, 120, 'channels'),
      node('web', 'container', 40, 300, 'channels'),
      node('core', 'system', 1400, 0),
    ],
    relations: [
      { id: 'r1', sourceId: 'backoffice', targetId: 'core', label: 'Admin API calls', technology: techs[0] },
      { id: 'r2', sourceId: 'mobile', targetId: 'core', label: 'API calls', technology: techs[1] },
      { id: 'r3', sourceId: 'web', targetId: 'core', label: 'API calls', technology: techs[2] },
    ],
    views: [{ id: 'ctx', name: 'Context', nodeIds: ['channels', 'core'], positions: {}, collapsedNodeIds: ['channels'] }],
  }
}

const line = () => s().rfEdges.find((e) => !e.hidden && e.source === 'channels' && e.target === 'core')!

afterEach(() => s().stopLiveLayout())

describe('A rolled-up line\'s label', () => {
  beforeEach(() => s().setAppMode('designer'))

  it('lists each name once, with how many relations share it, and no technology when they use different ones', () => {
    s().loadDiagram(model(['HTTPS / Admin API', 'HTTPS / REST', 'HTTPS / REST']))
    s().setActiveView('ctx')
    expect(line().data?.label).toBe('Admin API calls\nAPI calls ×2')
    // The line still stands for the three of them.
    expect(line().data?.relationIds).toEqual(['r1', 'r2', 'r3'])
    expect(line().data?.technology).toBeUndefined()
  })

  it('lists a relation without a name by its type, once for each type', () => {
    // Relations without a name were left out of the list, and unnamed ones
    // of two types read as the first one's type alone.
    const data = model(['HTTPS / REST', 'HTTPS / REST', 'HTTPS / REST'])
    data.relations = [
      { ...data.relations[0], label: undefined, relationType: 'uses' },
      data.relations[1],
      { ...data.relations[2], label: undefined, relationType: 'depends-on' },
    ]
    s().loadDiagram(data)
    s().setActiveView('ctx')
    const typeName = (id: string) => relationTypeName(s().metamodel, id, true, { from: 'container', to: 'system' })
    expect(typeName('uses')).not.toBe(typeName('depends-on'))
    expect(line().data?.label).toBe(`${typeName('uses')}\nAPI calls\n${typeName('depends-on')}`)
    // Two of one type, and none of them named: the type once, with how many.
    data.relations = data.relations.map((r) => ({ ...r, label: undefined, relationType: r.id === 'r3' ? 'depends-on' : 'uses' }))
    s().loadDiagram(data)
    s().setActiveView('ctx')
    expect(line().data?.label).toBe(`${typeName('uses')} ×2\n${typeName('depends-on')}`)
  })

  it('says a name forty relations share once', () => {
    // A view of domains: forty requirements of one derive from needs of another.
    const data = model(['', '', ''])
    data.relations = Array.from({ length: 40 }, (_, i) => ({ id: `d${i}`, sourceId: ['backoffice', 'mobile', 'web'][i % 3], targetId: 'core', relationType: 'depends-on' }))
    s().loadDiagram(data)
    s().setActiveView('ctx')
    const typeName = relationTypeName(s().metamodel, 'depends-on', true, { from: 'container', to: 'system' })
    expect(line().data?.label).toBe(`${typeName} ×40`)
    expect(line().data?.relationIds).toHaveLength(40)
  })

  it('shows the technology they all use', () => {
    s().loadDiagram(model(['HTTPS / REST', 'HTTPS / REST', 'HTTPS / REST']))
    s().setActiveView('ctx')
    expect(line().data?.technology).toBe('HTTPS / REST')
  })
})
