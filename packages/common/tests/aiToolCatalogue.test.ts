import { describe, it, expect } from 'vitest'
import { buildToolDefs, buildToolHandlers } from '../src/ai/tools/index'
import type { ToolResult, ToolRunContext } from '../src/ai/tools/types'
import type { DiagramFacade } from '../src/ai/diagramFacade'
import type { C4Node, C4Relation, DiagramView } from '../src/c4'
import { builtInGovernanceMetamodel, type Metamodel } from '../src/metamodel/index'
import { createModelFacade } from '../src/ai/modelFacade'

function makeFacade(mm?: Metamodel): DiagramFacade & {
  _nodes: Record<string, C4Node>
  _rels: Record<string, C4Relation>
  _views: Record<string, DiagramView>
} {
  const nodes: Record<string, C4Node> = {}
  const rels: Record<string, C4Relation> = {}
  const views: Record<string, DiagramView> = {}
  let seq = 0
  return {
    _nodes: nodes,
    _rels: rels,
    _views: views,
    getNodes: () => nodes,
    getRelations: () => rels,
    getViews: () => views,
    getMetamodel: () => mm,
    addNode: (n) => { const id = `n${++seq}`; nodes[id] = { id, ...n }; return id },
    updateNode: (id, u) => { if (nodes[id]) Object.assign(nodes[id], u) },
    removeNode: (id) => { delete nodes[id] },
    addRelation: (r) => { const id = `r${++seq}`; rels[id] = { id, ...r } },
    updateRelation: (id, u) => { if (rels[id]) Object.assign(rels[id], u) },
    removeRelation: (id) => { delete rels[id] },
    addView: (name) => { const id = `v${++seq}`; views[id] = { id, name, nodeIds: [], positions: {} }; return id },
    setViewNodes: (id, nodeIds) => { if (views[id]) views[id].nodeIds = nodeIds },
    removeView: (id) => { delete views[id] },
    setActiveView: () => {},
    setViewKind: (id, kind) => { if (views[id]) views[id].kind = kind },
    clearDiagram: () => {
      for (const id of Object.keys(nodes)) delete nodes[id]
      for (const id of Object.keys(rels)) delete rels[id]
      for (const id of Object.keys(views)) delete views[id]
    },
  }
}

function makeCtx(diagram: DiagramFacade): ToolRunContext {
  const tempToReal = new Map<string, string>()
  let placed = 0
  return {
    diagram,
    resolveId: (id) => tempToReal.get(id) ?? id,
    registerTempId: (t, r) => { tempToReal.set(t, r) },
    resetTempIds: () => { tempToReal.clear() },
    placeNext: () => { placed++; return { x: placed * 10, y: 0 } },
  }
}

const REQUIREMENT_MM: Metamodel = {
  id: 'test',
  name: 'Test',
  nodeTypes: {
    system: { id: 'system', label: 'System', color: '', fg: '', iconPath: '', width: 0, height: 0, allowedAtRoot: true },
    requirement: {
      id: 'requirement', label: 'Requirement', color: '', fg: '', iconPath: '', width: 0, height: 0,
      allowedAtRoot: true,
      properties: [
        { key: 'ears_type', label: 'EARS type', type: 'enum', options: ['ubiquitous', 'event-driven'] },
        { key: 'action', label: 'Action', type: 'textarea' },
      ],
    },
  },
  relationTypes: {
    derives: { id: 'derives', label: 'Derives from', allowedPairs: [{ from: 'requirement', to: 'requirement' }], properties: [] },
  },
}

describe('buildToolDefs', () => {
  it('includes every tool, with a metamodel-driven node-type enum', () => {
    const defs = buildToolDefs(REQUIREMENT_MM)
    const names = defs.map((d) => d.name)
    expect(names).toEqual(expect.arrayContaining([
      'add_node', 'update_node', 'move_node', 'delete_node',
      'add_relation', 'update_relation', 'delete_relation',
      'create_view', 'set_view_nodes', 'order_views', 'delete_view', 'set_active_view',
      'search_model', 'focus_node', 'reset_diagram',
    ]))
    const addNode = defs.find((d) => d.name === 'add_node')!
    const schema = addNode.inputSchema as { properties: { type: { enum: string[] } } }
    expect(schema.properties.type.enum).toEqual(['system', 'requirement'])
  })
})

describe('node tools', () => {
  it('add_node applies a valid properties bag and drops unknown keys with a note', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    const result = handlers.get('add_node')!(
      { tempId: 't1', type: 'requirement', label: 'REQ', properties: { ears_type: 'event-driven', action: 'do X', bogus: 'nope' } },
      ctx,
    )
    expect(result.ok).toBe(true)
    expect(result.added).toEqual({ nodes: 1 })
    expect(result.resultText).toMatch(/ignored property "bogus"/)
    const node = Object.values(facade._nodes)[0] as unknown as Record<string, unknown>
    expect(node.ears_type).toBe('event-driven')
    expect(node.action).toBe('do X')
    expect(node.bogus).toBeUndefined()
  })

  it('add_node drops an invalid enum value instead of failing the whole call', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    const result = handlers.get('add_node')!(
      { tempId: 't1', type: 'requirement', label: 'REQ', properties: { ears_type: 'not-a-real-option' } },
      ctx,
    )
    expect(result.ok).toBe(true)
    const node = Object.values(facade._nodes)[0] as unknown as Record<string, unknown>
    expect(node.ears_type).toBeUndefined()
    expect(result.resultText).toMatch(/must be one of/)
  })

  it('update_node validates properties against the node type', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 't1', type: 'requirement', label: 'REQ' }, ctx)
    const id = ctx.resolveId('t1')
    const result = handlers.get('update_node')!({ id, properties: { action: 'updated' } }, ctx)
    expect(result.ok).toBe(true)
    expect((facade._nodes[id] as unknown as Record<string, unknown>).action).toBe('updated')
  })

  it('delete_node resolves a tempId and removes the node', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 't1', type: 'system', label: 'Sys' }, ctx)
    const result = handlers.get('delete_node')!({ id: 't1' }, ctx)
    expect(result.ok).toBe(true)
    expect(Object.keys(facade._nodes)).toHaveLength(0)
  })

  it('move_node resolves tempIds, moves to the root with null, and reports refusals', () => {
    const mm: Metamodel = {
      id: 'test',
      name: 'Test',
      nodeTypes: {
        system: { id: 'system', label: 'System', color: '', fg: '', iconPath: '', width: 0, height: 0, allowedAtRoot: true, allowedParents: ['group'] },
        group: { id: 'group', label: 'Group', color: '', fg: '', iconPath: '', width: 0, height: 0, allowedAtRoot: true },
        container: { id: 'container', label: 'Container', color: '', fg: '', iconPath: '', width: 0, height: 0, allowedParents: ['system'] },
      },
      relationTypes: {},
    }
    const facade = createModelFacade({ nodes: [], relations: [], metamodel: mm })
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 'grp', type: 'group', label: 'Group' }, ctx)
    handlers.get('add_node')!({ tempId: 'sys', type: 'system', label: 'Sys' }, ctx)
    handlers.get('add_node')!({ tempId: 'api', type: 'container', label: 'API', parentId: 'sys' }, ctx)

    const moved = handlers.get('move_node')!({ id: 'sys', parentId: 'grp' }, ctx)
    expect(moved.ok, moved.resultText).toBe(true)
    expect(facade.getNodes()[ctx.resolveId('sys')].parentId).toBe(ctx.resolveId('grp'))

    const toRoot = handlers.get('move_node')!({ id: 'sys', parentId: null }, ctx)
    expect(toRoot.ok).toBe(true)
    expect(facade.getNodes()[ctx.resolveId('sys')].parentId).toBeUndefined()

    const forbidden = handlers.get('move_node')!({ id: 'api', parentId: 'grp' }, ctx)
    expect(forbidden.ok).toBe(false)
    expect(forbidden.resultText).toContain('Allowed parents: System')
    expect(handlers.get('move_node')!({ id: 'sys', parentId: 'api' }, ctx).ok).toBe(false)
    expect(facade.getNodes()[ctx.resolveId('api')].parentId).toBe(ctx.resolveId('sys'))
  })

  // F-0035 (decided 2026-10-23): governance relations are outside the
  // holder rule, over MCP as in Studio.
  it('move_node keeps a governance relation with what then holds the element, and add_relation takes one there', () => {
    const facade = createModelFacade({ nodes: [], relations: [], metamodel: builtInGovernanceMetamodel() })
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 'shop', type: 'system', label: 'Shop' }, ctx)
    handlers.get('add_node')!({ tempId: 'req', type: 'requirement', label: 'Pay by card' }, ctx)
    handlers.get('add_node')!({ tempId: 'legacy', type: 'system', label: 'Legacy' }, ctx)
    handlers.get('add_node')!({ tempId: 'api', type: 'container', label: 'API', parentId: 'legacy' }, ctx)
    handlers.get('add_node')!({ tempId: 'adr', type: 'adr', label: 'Use Postgres', parentId: 'shop' }, ctx)
    expect(handlers.get('add_relation')!({ sourceId: 'shop', targetId: 'req', relationType: 'satisfies' }, ctx).ok).toBe(true)
    expect(handlers.get('add_relation')!({ sourceId: 'api', targetId: 'shop', relationType: 'interacts' }, ctx).ok).toBe(true)
    const kept = handlers.get('move_node')!({ id: 'req', parentId: 'shop' }, ctx)
    expect(kept.resultText).not.toMatch(/Removed/)
    const gone = handlers.get('move_node')!({ id: 'api', parentId: 'shop' }, ctx)
    expect(gone.resultText).toMatch(/Removed 1 relation/)
    expect(Object.values(facade.getRelations()).map((r) => r.relationType)).toEqual(['satisfies'])
    expect(handlers.get('add_relation')!({ sourceId: 'adr', targetId: 'shop', relationType: 'constrains' }, ctx).ok).toBe(true)
    expect(handlers.get('add_relation')!({ sourceId: 'api', targetId: 'shop', relationType: 'interacts' }, ctx).ok).toBe(false)
  })

  it('add_node fails cleanly when the store rejects it (empty id)', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    facade.addNode = () => ''
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    const result = handlers.get('add_node')!({ tempId: 't1', type: 'system', label: 'X' }, ctx)
    expect(result.ok).toBe(false)
    expect(result.resultText).toMatch(/rejected by the metamodel/)
  })
})

// Issue #463: a second add with one tempId took the name over in silence, and
// the first element stayed without the relations written later.
describe('a tempId that leads to something already', () => {
  const setUp = () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    return { facade, ctx, run: (name: string, input: unknown) => handlers.get(name)!(input, ctx) as ToolResult }
  }

  it('refuses a second add with it, naming the element it has', () => {
    const { facade, ctx, run } = setUp()
    run('add_node', { tempId: 'sys', type: 'system', label: 'Shop' })
    const id = ctx.resolveId('sys')
    const again = run('add_node', { tempId: 'sys', type: 'system', label: 'Shop' })
    expect(again.ok).toBe(false)
    expect(again.resultText).toContain(`tempId "sys" is taken, it leads to system "Shop" (${id})`)
    expect(Object.keys(facade._nodes)).toEqual([id])
    expect(ctx.resolveId('sys')).toBe(id)
  })

  it('refuses it for a view too, and an id of the model as a tempId', () => {
    const { facade, ctx, run } = setUp()
    run('add_node', { tempId: 'sys', type: 'system', label: 'Shop' })
    expect(run('create_view', { tempId: 'sys', name: 'Shop' }).resultText).toContain('create_view: tempId "sys" is taken')
    expect(facade._views).toEqual({})
    run('create_view', { tempId: 'v', name: 'Context' })
    expect(run('create_view', { tempId: 'v', name: 'Context' }).resultText).toContain('it leads to view "Context"')
    expect(Object.keys(facade._views)).toHaveLength(1)
    // Taken as a tempId, it hid the element of that id.
    expect(run('add_node', { tempId: ctx.resolveId('sys'), type: 'system', label: 'Other' }).ok).toBe(false)
    expect(Object.keys(facade._nodes)).toHaveLength(1)
  })

  it('takes it again once its element is deleted', () => {
    const { facade, ctx, run } = setUp()
    run('add_node', { tempId: 'sys', type: 'system', label: 'Shop' })
    const first = ctx.resolveId('sys')
    run('delete_node', { id: 'sys' })
    expect(run('add_node', { tempId: 'sys', type: 'system', label: 'Store' }).ok).toBe(true)
    expect(ctx.resolveId('sys')).not.toBe(first)
    expect(Object.values(facade._nodes).map((n) => n.label)).toEqual(['Store'])
  })

  it('takes a tempId that is a word every object has', () => {
    expect(setUp().run('add_node', { tempId: 'constructor', type: 'system', label: 'Shop' }).ok).toBe(true)
  })

  it('says why a tempId is unknown, for a relation and for a parent', () => {
    const { facade, run } = setUp()
    run('add_node', { tempId: 'sys', type: 'system', label: 'Shop' })
    for (const result of [run('add_relation', { sourceId: 'sys', targetId: 'gone' }), run('add_relation', { sourceId: 'gone', targetId: 'sys' }), run('add_node', { tempId: 'n', type: 'system', label: 'N', parentId: 'gone' })]) {
      expect(result.ok).toBe(false)
      expect(result.resultText).toMatch(/unknown (sourceId|targetId|parentId) "gone"\. .*lasts only for the AI run or the MCP server process/)
    }
    expect(facade._rels).toEqual({})
    expect(Object.keys(facade._nodes)).toHaveLength(1)
  })
})

describe('relation tools', () => {
  it('add_relation with an explicit relationType validated against allowedPairs', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 'a', type: 'requirement', label: 'A' }, ctx)
    handlers.get('add_node')!({ tempId: 'b', type: 'requirement', label: 'B' }, ctx)
    const result = handlers.get('add_relation')!({ sourceId: 'a', targetId: 'b', relationType: 'derives' }, ctx)
    expect(result.ok).toBe(true)
    expect(Object.values(facade._rels)[0].relationType).toBe('derives')
  })

  it('rejects an explicit relationType that does not match allowedPairs', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 'a', type: 'system', label: 'Sys' }, ctx)
    handlers.get('add_node')!({ tempId: 'b', type: 'requirement', label: 'Req' }, ctx)
    const result = handlers.get('add_relation')!({ sourceId: 'a', targetId: 'b', relationType: 'derives' }, ctx)
    expect(result.ok).toBe(false)
    expect(result.resultText).toMatch(/does not allow/)
    expect(Object.keys(facade._rels)).toHaveLength(0)
  })

  it('omitting relationType lets the store auto-infer', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 'a', type: 'requirement', label: 'A' }, ctx)
    handlers.get('add_node')!({ tempId: 'b', type: 'requirement', label: 'B' }, ctx)
    // Mimics the store's own auto-infer behaviour (derives is the sole
    // requirement->requirement relation type, so inference is unambiguous).
    facade.addRelation = (r) => {
      facade._rels.r1 = { id: 'r1', ...r, relationType: r.relationType ?? 'derives' }
    }
    const result = handlers.get('add_relation')!({ sourceId: 'a', targetId: 'b' }, ctx)
    expect(result.ok).toBe(true)
    expect(facade._rels.r1.relationType).toBe('derives')
  })

  it('delete_relation removes an existing relation', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    facade._rels.r1 = { id: 'r1', sourceId: 'x', targetId: 'y' }
    const handlers = buildToolHandlers()
    const result = handlers.get('delete_relation')!({ id: 'r1' }, ctx)
    expect(result.ok).toBe(true)
    expect(facade._rels.r1).toBeUndefined()
  })
})

describe('view tools', () => {
  it('create_view sets kind via setViewKind', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    const result = handlers.get('create_view')!({ tempId: 'v1', name: 'Governance', kind: 'table' }, ctx)
    expect(result.ok).toBe(true)
    expect(Object.values(facade._views)[0].kind).toBe('table')
  })

  it('reports an error when the facade has no view support', () => {
    const facade: DiagramFacade = {
      getNodes: () => ({}),
      getRelations: () => ({}),
      addNode: () => 'n1',
      updateNode: () => {},
      removeNode: () => {},
      addRelation: () => {},
      removeRelation: () => {},
    }
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    const result = handlers.get('create_view')!({ tempId: 'v1', name: 'X' }, ctx)
    expect(result.ok).toBe(false)
    expect(result.resultText).toMatch(/not editable/)
  })
})

describe('model tools', () => {
  it('search_model runs the query language against the live facade', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    facade._nodes.n1 = { id: 'n1', type: 'system', label: 'Sys', collapsed: false, x: 0, y: 0, width: 1, height: 1 }
    const handlers = buildToolHandlers()
    const result = handlers.get('search_model')!({ query: 'LIST NODES' }, ctx)
    expect(result.ok).toBe(true)
    expect(result.resultText).toMatch(/Sys/)
  })

  it('search_model filters on a custom property via the WHERE fallback', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    facade._nodes.n1 = {
      id: 'n1', type: 'requirement', label: 'R', collapsed: false, x: 0, y: 0, width: 1, height: 1,
      ears_type: 'event-driven',
    } as unknown as C4Node
    const handlers = buildToolHandlers()
    const result = handlers.get('search_model')!({ query: 'LIST NODES WHERE ears_type = "event-driven"' }, ctx)
    expect(result.ok).toBe(true)
    expect(result.resultText).toMatch(/"R"/)
  })

  it('focus_node resolves a tempId and records it', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 't1', type: 'system', label: 'Sys' }, ctx)
    const result = handlers.get('focus_node')!({ id: 't1' }, ctx)
    expect(result.ok).toBe(true)
    expect(result.focusNodeId).toBe(ctx.resolveId('t1'))
  })

  it('reset_diagram clears the diagram and the tempId map', () => {
    const facade = makeFacade(REQUIREMENT_MM)
    const ctx = makeCtx(facade)
    const handlers = buildToolHandlers()
    handlers.get('add_node')!({ tempId: 't1', type: 'system', label: 'Sys' }, ctx)
    const result = handlers.get('reset_diagram')!({}, ctx)
    expect(result.ok).toBe(true)
    expect(Object.keys(facade._nodes)).toHaveLength(0)
    expect(ctx.resolveId('t1')).toBe('t1') // no longer resolves — map was cleared
  })
})
