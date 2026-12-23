/**
 * Several concern packs added together (HubPackList): one undo step, also
 * with the undo history at its limit, each pack in its own view alone.
 */
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { C4Node } from '@radical/common/c4'
import { decisionMade } from '@radical/common/concerns'
import type { HubConcept } from '@radical/common/hubFormat'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import { importConcernPacksIntoDiagram } from '../src/renderer/src/hub/importConcept'

const s = useDiagramStore.getState
const pack = (id: string): HubConcept => ({
  id: `concern-${id}`, category: 'concern', name: id, description: 'd', tags: [],
  concern: { id, trigger: 'LIST NODES WHERE type = "webapp"', why: 'w', group: 'security', formerly: [`old-${id}`] },
  nodes: [{ id: 'adr', type: 'adr', label: id, concern: id, x: 0, y: 0 }],
  relations: [],
})

beforeEach(() => {
  s().setAppMode('designer')
  s().loadDiagram({
    metamodel: builtInGovernanceMetamodel(),
    nodes: [{ id: 'web', type: 'webapp', label: 'Web', collapsed: false, x: 0, y: 0, width: 200, height: 100 } as C4Node],
    relations: [],
    views: [{ id: 'v', name: 'Shop', kind: 'static', nodeIds: ['web'], positions: { web: { x: 0, y: 0, width: 200, height: 100 } } }],
  } as never)
  s().setActiveView('v')
})
afterEach(() => s().stopLiveLayout())

it('adds them as one undo step, each in its own view and none in the view open', () => {
  // More steps than the history keeps: merging by its length would fail here.
  for (let i = 0; i < 300; i++) s().updateNode('web', { x: i })
  const x = s().c4Nodes.web.x
  importConcernPacksIntoDiagram(['a', 'b', 'c'].map((id) => ({ concept: pack(id), answers: {}, elements: ['web'] })))
  expect(Object.values(s().c4Nodes).filter((n) => n.type === 'adr').map((n) => n.label).sort()).toEqual(['a', 'b', 'c'])
  expect(s().views.v.nodeIds).toEqual(['web'])
  expect(Object.values(s().views).filter((v) => v.folder === 'Concerns')).toHaveLength(3)
  s().undo()
  expect(Object.keys(s().c4Nodes)).toEqual(['web'])
  expect(Object.keys(s().views)).toEqual(['v'])
  expect(s().c4Nodes.web.x).toBe(x)
})

it('finds the decision a model has on a pack: accepted before proposed, an older pack\'s too, none that is rejected', () => {
  const adr = (id: string, status: string, concern: string) => ({ id, type: 'adr', label: id, status, concern }) as unknown as C4Node
  const of = (...nodes: C4Node[]) => decisionMade(pack('a') as never, Object.fromEntries(nodes.map((n) => [n.id, n])))?.id
  expect(of(adr('p', 'proposed', 'a'), adr('x', 'accepted', 'old-a'))).toBe('x')
  expect(of(adr('p', 'proposed', 'a'))).toBe('p')
  expect(of(adr('r', 'rejected', 'a'), adr('o', 'accepted', 'b'))).toBeUndefined()
})
