import { describe, expect, it } from 'vitest'
import { checkAddNode, checkAddRelation, insertNode, type ModelState } from '../src/model'
import { builtInC4Metamodel, builtInDddC4Metamodel, validateModel, type Metamodel } from '../src/metamodel'
import type { C4Node, C4Relation } from '../src/c4'

// The DDD layer over C4 (presets/ddd.ts), as a model under it behaves:
// domains at the root and inside each other, systems inside a domain, and
// the strategic relations between them. The C4 preset alone has none of it.

const node = (id: string, type: string, props: Record<string, unknown> = {}): C4Node =>
  ({ id, type, label: id, x: 0, y: 0, width: 200, height: 100, collapsed: false, ...props }) as C4Node
const fields = (n: C4Node | undefined): Record<string, unknown> => n as unknown as Record<string, unknown>

function state(metamodel: Metamodel, ...nodes: C4Node[]): ModelState {
  return { c4Nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), c4Relations: {}, views: {}, activeViewId: null, metamodel }
}

const ddd = builtInDddC4Metamodel()

/** Why an element of `type` cannot be added inside one of `parentType` (at the root when none), or null. */
function placed(metamodel: Metamodel, type: string, parentType?: string): string | null {
  const s = parentType ? state(metamodel, node('p', parentType)) : state(metamodel)
  return checkAddNode(s, node('n', type, parentType ? { parentId: 'p' } : {}))
}

/** Why a relation of `relationType` between elements of the two types is refused, or null. */
function refusal(relationType: string, from: string, to: string): string | null {
  const s = state(ddd, node('a', from), node('b', to))
  return checkAddRelation(s, { sourceId: 'a', targetId: 'b', relationType } as Omit<C4Relation, 'id'>)
}

describe('the C4 + DDD preset', () => {
  it('adds a Domain with a kind and a vision, at the root or inside a domain or group', () => {
    expect(builtInC4Metamodel().nodeTypes.domain).toBeUndefined()
    const s = state(ddd)
    insertNode(s, 'd', node('d', 'domain'))
    expect(fields(s.c4Nodes.d).kind).toBe('core')
    const kindIssues = (kind: string): string[] => {
      const m = state(ddd, node('x', 'domain', { kind }))
      return validateModel(m.c4Nodes, m.c4Relations, ddd).filter((i) => i.id === 'bad-option:x:kind').map((i) => i.message)
    }
    for (const kind of ['core', 'supporting', 'generic']) expect(kindIssues(kind), kind).toEqual([])
    expect(kindIssues('shared')).toEqual(['Domain "x": "Kind" is "shared", which is not one of its options (core, supporting, generic).'])
    expect(ddd.nodeTypes.domain.properties!.find((p) => p.key === 'vision')).toMatchObject({ label: 'Vision', type: 'textarea' })

    expect(placed(ddd, 'domain')).toBeNull()
    expect(placed(ddd, 'domain', 'domain')).toBeNull()
    expect(placed(ddd, 'domain', 'group')).toBeNull()
    expect(placed(ddd, 'domain', 'system')).toMatch(/^Cannot place Domain inside /)
  })

  it('lets a system lie inside a domain, which C4 alone has no place for', () => {
    expect(placed(ddd, 'system', 'domain')).toBeNull()
    expect(placed(ddd, 'system')).toBeNull()
    expect(placed(builtInC4Metamodel(), 'system', 'domain')).not.toBeNull()
  })

  it('adds Realises from a system or container to a domain, and Depends on and Partnership between domains, the latter with a context-mapping pattern', () => {
    const c4 = builtInC4Metamodel().relationTypes
    for (const id of ['realises', 'depends-on', 'partnership']) expect(c4[id], id).toBeUndefined()
    expect(ddd.relationTypes.realises.label).toBe('Realises')
    expect(ddd.relationTypes['depends-on'].label).toBe('Depends on')
    expect(ddd.relationTypes.partnership.label).toBe('Partnership')

    expect(refusal('realises', 'system', 'domain')).toBeNull()
    expect(refusal('realises', 'container', 'domain')).toBeNull()
    expect(refusal('realises', 'component', 'domain')).toMatch(/^Relation not allowed: /)
    expect(refusal('realises', 'domain', 'system')).toMatch(/^Relation not allowed: /)

    for (const type of ['depends-on', 'partnership']) {
      expect(refusal(type, 'domain', 'domain'), type).toBeNull()
      expect(refusal(type, 'domain', 'system'), type).toMatch(/^Relation not allowed: /)
      expect(refusal(type, 'system', 'system'), type).toMatch(/^Relation not allowed: /)
    }
    const pattern = ddd.relationTypes.partnership.properties!.find((p) => p.key === 'pattern')!
    expect(pattern).toMatchObject({ label: 'Pattern', type: 'enum', default: 'partnership' })
    expect(pattern.options).toEqual(['partnership', 'shared-kernel', 'customer-supplier', 'conformist', 'anti-corruption-layer', 'open-host-service', 'published-language', 'separate-ways'])
  })
})
