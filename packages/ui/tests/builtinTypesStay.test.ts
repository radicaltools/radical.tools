/**
 * A type the preset brings (built-in) is never deleted from the metamodel:
 * the metamodel editor offers Delete type only on the types the user
 * added, and the store leaves a built-in one where it is when asked. A
 * type the user added goes.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { useDiagramStore } from '../src/store/diagramStore'

const s = useDiagramStore.getState

beforeEach(() => {
  s().setAppMode('designer')
  s().loadDiagram({ metamodel: builtInGovernanceMetamodel(), nodes: [], relations: [] })
  s().upsertNodeType({ id: 'gadget', label: 'Gadget', allowedParents: [], allowedAtRoot: true, builtin: false } as never)
})
afterEach(() => s().stopLiveLayout())

describe('deleting types of the metamodel', () => {
  it('marks the ADR type built-in and the type the user added not', () => {
    expect(s().metamodel.nodeTypes.adr.builtin).toBe(true)
    expect(s().metamodel.nodeTypes.gadget.builtin).toBe(false)
  })

  it('leaves a built-in type in the metamodel, asked or not, and deletes the one the user added', () => {
    let asked = 0
    s().removeNodeType('adr', () => { asked++; return true })
    s().removeNodeType('adr')
    expect(asked).toBe(0)
    expect(s().metamodel.nodeTypes.adr).toMatchObject({ id: 'adr', label: 'ADR', builtin: true })

    s().removeNodeType('gadget', () => { asked++; return true })
    expect(asked).toBe(1)
    expect(s().metamodel.nodeTypes.gadget).toBeUndefined()
    // Every type of the preset is still there.
    expect(Object.keys(s().metamodel.nodeTypes).sort()).toEqual(Object.keys(builtInGovernanceMetamodel().nodeTypes).sort())
  })

  it('leaves a built-in relation type too', () => {
    s().upsertRelationType({ id: 'feeds', label: 'Feeds', allowedPairs: [{ from: 'system', to: 'system' }], builtin: false } as never)
    s().removeRelationType('constrains')
    expect(s().metamodel.relationTypes.constrains).toBeDefined()
    s().removeRelationType('feeds')
    expect(s().metamodel.relationTypes.feeds).toBeUndefined()
  })
})
