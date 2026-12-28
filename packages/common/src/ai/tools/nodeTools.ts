// ─── Node tools: add_node / update_node / move_node / delete_node ───────────

import { NODE_SIZES, type C4ElementType, type C4Node } from '../../c4'
import type { Metamodel } from '../../metamodel'
import { checkNodeUpdate, checkRemove, checkReparent, relationsToNewHolders } from '../../model'
import { fail, sequenceStepCount, stepsGone, tempIdTaken, unknownIdHint, type ToolDef, type ToolHandler } from './types'
import { validateProperties } from './propertyBag'

export function buildNodeToolDefs(mm: Metamodel | undefined): ToolDef[] {
  const typeEnum = mm ? Object.keys(mm.nodeTypes) : []
  const typeSchema = typeEnum.length ? { type: 'string', enum: typeEnum } : { type: 'string' }
  return [
    {
      name: 'add_node',
      description: 'Add a new node (element) to the model.',
      inputSchema: {
        type: 'object',
        properties: {
          tempId: { type: 'string', description: 'Reusable id for this node in later tool calls in this run, before the real id is known. Its own for each node: one that leads to an element already is refused.' },
          type: typeSchema,
          label: { type: 'string', description: 'Short (1-4 words). Put detail in description.' },
          description: { type: 'string' },
          technology: { type: 'string' },
          parentId: { type: 'string', description: 'Real node id or a tempId used earlier in this run. Omit for a root node.' },
          external: { type: 'boolean' },
          properties: {
            type: 'object',
            description: 'Custom/governance values keyed by property id for this type — see the metamodel context message for the exact keys/types/enum options per type (e.g. requirement: ears_type/trigger/action/rationale; adr: status/decision/consequences).',
            additionalProperties: true,
          },
        },
        required: ['tempId', 'type', 'label'],
        additionalProperties: false,
      },
    },
    {
      name: 'update_node',
      description: 'Update fields on an existing node.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          description: { type: 'string' },
          technology: { type: 'string' },
          external: { type: 'boolean' },
          type: typeSchema,
          properties: { type: 'object', additionalProperties: true },
        },
        required: ['id'],
        additionalProperties: false,
      },
    },
    {
      name: 'move_node',
      description: 'Move an existing node (with its children) into another parent, or to the root with parentId null. It keeps its place on a canvas where that lies inside the new parent and clear of its new siblings; elsewhere it is placed inside the parent beside them, and what lies round the grown parent makes room. The metamodel\'s allowedParents applies, and a group holds only what its place allows.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Real node id or a tempId used earlier in this run.' },
          parentId: { type: ['string', 'null'], description: 'New parent: real node id or tempId, or null for the root.' },
        },
        required: ['id', 'parentId'],
        additionalProperties: false,
      },
    },
    {
      name: 'delete_node',
      description: 'Delete an existing node.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
        additionalProperties: false,
      },
    },
  ]
}

export function buildNodeToolHandlers(): Record<string, ToolHandler> {
  return {
    add_node: (rawInput, ctx) => {
      const input = rawInput as {
        tempId?: unknown; type?: unknown; label?: unknown; description?: unknown
        technology?: unknown; parentId?: unknown; external?: unknown; properties?: unknown
      }
      if (typeof input.tempId !== 'string' || !input.tempId) return fail('add_node: tempId is required')
      if (typeof input.type !== 'string' || !input.type) return fail('add_node: type is required')
      if (typeof input.label !== 'string' || !input.label.trim()) return fail('add_node: label is required')
      const taken = tempIdTaken('add_node', input.tempId, ctx)
      if (taken) return taken

      const mm = ctx.diagram.getMetamodel?.()
      // The schema an MCP client validates with may be older than the
      // metamodel (another writer added a type): the handler checks it.
      if (mm && !mm.nodeTypes[input.type]) return fail(`add_node: unknown type "${input.type}". The metamodel has: ${Object.keys(mm.nodeTypes).join(', ')}`)
      const { values: propValues, notes } = validateProperties(input.properties, mm?.nodeTypes[input.type]?.properties, { nodes: ctx.diagram.getNodes(), resolveId: ctx.resolveId })

      const size = NODE_SIZES[input.type as C4ElementType] ?? { width: 240, height: 140 }
      const parentReal = typeof input.parentId === 'string' && input.parentId ? ctx.resolveId(input.parentId) : undefined
      if (parentReal && !(parentReal in ctx.diagram.getNodes())) {
        return fail(`add_node "${input.label}": unknown parentId "${input.parentId}". ${unknownIdHint}`)
      }
      const pos = ctx.placeNext(parentReal)

      const nodeInput = {
        type: input.type as C4ElementType,
        label: input.label.trim(),
        description: typeof input.description === 'string' ? input.description : undefined,
        technology: typeof input.technology === 'string' ? input.technology : undefined,
        parentId: parentReal,
        external: input.external === true ? true : undefined,
        collapsed: false,
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        ...propValues,
      } as Omit<C4Node, 'id'>

      const realId = ctx.diagram.addNode(nodeInput)
      if (!realId) return fail(`add_node "${input.label}" was rejected by the metamodel — check allowedParents/cardinality`)
      ctx.registerTempId(input.tempId, realId)
      const resultText = notes.length ? `Created node ${realId}. ${notes.join('; ')}` : `Created node ${realId}.`
      return { ok: true, resultText, added: { nodes: 1 } }
    },

    update_node: (rawInput, ctx) => {
      const input = rawInput as {
        id?: unknown; label?: unknown; description?: unknown; technology?: unknown
        external?: unknown; type?: unknown; properties?: unknown
      }
      if (typeof input.id !== 'string' || !input.id) return fail('update_node: id is required')
      const realId = ctx.resolveId(input.id)
      const nodes = ctx.diagram.getNodes()
      if (!(realId in nodes)) return fail(`update_node: unknown id "${input.id}"`)
      if (input.type !== undefined && typeof input.type !== 'string') return fail('update_node: type must be a string')
      if (typeof input.label === 'string' && !input.label.trim()) return fail('update_node: label cannot be empty')

      const mm = ctx.diagram.getMetamodel?.()
      if (mm && typeof input.type === 'string' && !mm.nodeTypes[input.type]) return fail(`update_node: unknown type "${input.type}". The metamodel has: ${Object.keys(mm.nodeTypes).join(', ')}`)
      const effectiveType = typeof input.type === 'string' ? input.type : nodes[realId].type
      const { values: propValues, notes } = validateProperties(input.properties, mm?.nodeTypes[effectiveType]?.properties, { nodes, resolveId: ctx.resolveId })

      const updates = Object.fromEntries(Object.entries({
        label: typeof input.label === 'string' ? input.label.trim() : undefined,
        description: typeof input.description === 'string' ? input.description : undefined,
        technology: typeof input.technology === 'string' ? input.technology : undefined,
        external: typeof input.external === 'boolean' ? input.external : undefined,
        type: typeof input.type === 'string' ? (input.type as C4ElementType) : undefined,
        ...propValues,
      }).filter(([, value]) => value !== undefined)) as Partial<Omit<C4Node, 'id'>>

      const refused = checkNodeUpdate({
        c4Nodes: nodes,
        c4Relations: ctx.diagram.getRelations(),
        views: ctx.diagram.getViews?.() ?? {},
        activeViewId: null,
        metamodel: mm,
      }, realId, updates)
      if (refused) return fail(`update_node: ${refused}`)
      ctx.diagram.updateNode(realId, updates)
      const resultText = notes.length ? `Updated node ${realId}. ${notes.join('; ')}` : `Updated node ${realId}.`
      return { ok: true, resultText, updated: { nodes: 1 } }
    },

    move_node: (rawInput, ctx) => {
      const input = rawInput as { id?: unknown; parentId?: unknown }
      if (typeof input.id !== 'string' || !input.id) return fail('move_node: id is required')
      if (input.parentId !== null && (typeof input.parentId !== 'string' || !input.parentId)) {
        return fail('move_node: parentId must be a node id or null')
      }
      if (!ctx.diagram.moveNodes) return fail('move_node: nodes cannot be moved in this context')
      const realId = ctx.resolveId(input.id)
      const nodes = ctx.diagram.getNodes()
      if (!(realId in nodes)) return fail(`move_node: unknown id "${input.id}"`)
      const parentReal = input.parentId === null ? null : ctx.resolveId(input.parentId)
      if (parentReal && !(parentReal in nodes)) return fail(`move_node: unknown parentId "${input.parentId}"`)
      if ((nodes[realId].parentId ?? null) === parentReal) return { ok: true, resultText: `Node ${realId} is already there.` }
      const refused = checkReparent({
        c4Nodes: nodes,
        c4Relations: ctx.diagram.getRelations(),
        views: ctx.diagram.getViews?.() ?? {},
        activeViewId: null,
        metamodel: ctx.diagram.getMetamodel?.(),
      }, [realId], parentReal)
      if (refused) return fail(`move_node: ${refused}`)
      // Its relations with what will hold it go with the move (reparentNodes).
      const gone = relationsToNewHolders({ c4Nodes: nodes, c4Relations: ctx.diagram.getRelations(), metamodel: ctx.diagram.getMetamodel?.() }, [realId], parentReal)
      ctx.diagram.moveNodes([realId], parentReal)
      const goneText = gone.length ? ` Removed ${gone.length} relation${gone.length === 1 ? '' : 's'} to what now holds it (containment already joins them): ${gone.map((r) => r.id).join(', ')}.` : ''
      return { ok: true, resultText: `Moved node ${realId} to ${parentReal ?? 'the root'}.${goneText}`, updated: { nodes: 1 }, ...(gone.length ? { deleted: { relations: gone.length } } : {}) }
    },

    delete_node: (rawInput, ctx) => {
      const input = rawInput as { id?: unknown }
      if (typeof input.id !== 'string' || !input.id) return fail('delete_node: id is required')
      const realId = ctx.resolveId(input.id)
      if (!(realId in ctx.diagram.getNodes())) return fail(`delete_node: unknown id "${input.id}"`)
      const refused = checkRemove({
        c4Nodes: ctx.diagram.getNodes(),
        c4Relations: ctx.diagram.getRelations(),
        views: ctx.diagram.getViews?.() ?? {},
        activeViewId: null,
      }, [realId])
      if (refused) return fail(`delete_node: ${refused}`)
      const steps = sequenceStepCount(ctx)
      ctx.diagram.removeNode(realId)
      return { ok: true, resultText: `Deleted node ${realId}${stepsGone(steps - sequenceStepCount(ctx))}.`, deleted: { nodes: 1 } }
    },
  }
}
