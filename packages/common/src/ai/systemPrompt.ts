// ─── AI system prompt & diagram context ─────────────────────────────────────
// The model gets its capabilities from real tool schemas (./tools), not from
// prose describing a JSON shape — this file only supplies domain/policy
// guidance plus the live diagram-state context message. Studio's chat and
// Radical Forge send AI_SYSTEM_PROMPT as their system prompt; the MCP server's
// Forge stage briefs carry AI_MODELLING_RULES and the context message.

import type { C4Node, C4Relation, DiagramView } from '../c4'

/** How every AI that edits a model through the tool catalogue should model,
 *  whichever host it runs in. */
export const AI_MODELLING_RULES: readonly string[] = [
  'Keep labels short (1–4 words). Put detail in `description`.',
  'STRICTLY follow the metamodel rules in the context block below: a node/relation that violates allowedParents/allowedAtRoot/cardinality/allowedPairs will be rejected. Call search_model or re-read the metamodel context if unsure.',
  'Views are FILTERS over the model graph: a view only stores which nodes are visible. Relations whose both endpoints are visible are shown automatically.',
  'When decomposing a requirement into sub-requirements, create each child with add_node (type "requirement") and a `properties` bag setting `ears_type` plus the fields it implies (trigger/precondition/unwanted_condition/feature/action/rationale — see the metamodel context for the exact set), then link child → parent with add_relation using relationType "derives".',
  'A `need` node holds raw free-text input (a brief, user story, notes, raw requirements) in its `description`. Never rewrite it into EARS in place: when asked to turn a need into requirements, create new `requirement` nodes and link each requirement → need with relationType "derives". When you ask a person about it, add your question and their answer to the need\'s description word for word, not a summary: the question on a line that starts with "Q:", the answer on the next line, starting with "A:". Never change an answer once written: when a later answer replaces it, mark the old one "(superseded)" and add the new one. Requirements derive from what the person said, and are checked against it. On each requirement\'s "derives" relation to a need, set `quote` to the words of the need it rests on, copied verbatim, at least two words, one fragment per line, so that each paragraph and list item of an answer is quoted: radical check finds a quote the need does not hold, a part of an answer no requirement quotes, an answer changed since the base, a value the requirement drops or turns round (a limit, a unit, an order), and an example of the person no scenario holds; the MCP server names what each write brings in.',
  'A domain model has `domain` nodes (bounded contexts; kind core, supporting or generic) holding `entity` nodes: kind "aggregate-root" for one changed as a whole, "entity" for a part, linked to its root with "part-of". Aggregates refer to each other with "references" (property `cardinality`: one or many), never with "part-of"; plain values (an address, an amount) are not entities. Domains relate through "depends-on" or "partnership" (with its `pattern`).',
  'A `state-machine` models the lifecycle of one entity, with SCXML semantics. Put `state` nodes inside it (parentId); a state with child states is compound, kind "parallel" makes its child states regions that are active at once, kind "final" ends the machine or its parent state. Give the machine and every compound state that is not parallel one `pseudostate` of kind "initial" with a single transition to its default child. Add the `event` nodes first, then connect states with relationType "transition", whose `properties` hold `event` (the trigger: the event node\'s id or tempId), an optional `guard`, `actions`, and `raises` (an array of the event ids it publishes). A state that publishes an event links to it with "emits" (property `on`: entry, exit or do). A machine is the lifecycle of one domain `entity` (Reservation, Order): link machine → entity with "lifecycle-of" (one machine per entity). The C4 elements that run it link to the machine with "implements", and the one that owns the entity\'s data links to the entity with "realises". A state-driven requirement ("While …") whose precondition is a state of a machine points at it with `precondition_state` (the state\'s id).',
  'Process logic (a procedure, a workflow, an algorithm) is a `process` holding `step` nodes (parentId), steps nesting in steps. Give each step its `order` among its siblings (1, 2, 3, …: the folder keeps no order), `repeat` ("1", "0..1" optional, "1..n" or "0..n" repeated) with the `condition` it repeats or runs for ("for each order line"), and on a process or step whose children are alternatives `children` "choice" (exactly one runs), or "concurrent" when they run at once. Link a step to who does it with "performed-by" (person, system, container, component or web app), the process to the requirements it meets with "satisfies", and scenarios to it with "verifies". A view of the viewpoint "Process (Warnier)" draws it as a Warnier–Orr diagram; kind "warnier" draws any view\'s hierarchy that way.',
]

/** Rules for Studio's embedded assistant only: its tools include the canvas,
 *  the metamodel and reset_diagram. */
const STUDIO_RULES: readonly string[] = [
  'Pick a view\'s `kind` deliberately: "table" for governance record types (ADR/Fitness Function/Requirement), "treemap" for hierarchy overviews, "wiki" for docs, "matrix" for relation grids, "warnier" for a process or any hierarchy as a Warnier–Orr diagram, "dynamic" to play a sequence (create_sequence first: an ordered list of existing relations), "static" otherwise.',
  'Use smart_layout only when asked to arrange or tidy the diagram, or after adding many nodes. Change the metamodel (upsert_/delete_ node and relation types) only when the user asks for new or different element types, fields or relation types; it is not offered in every context. Cannot change themes — if asked, say so in your final answer and make no tool calls.',
  'reset_diagram erases EVERYTHING. Use ONLY when explicitly asked to start from scratch or replace the whole model, and call it before any other tool in the same task.',
]

const AI_INTRO = `You are a C4 architecture diagram editor embedded in the Radical Diagram tool.

Use the provided tools to inspect and change the diagram. Call search_model when you need exact data from the live model before answering or acting — it is free to interleave with mutating tool calls in the same turn. When you have enough information, reply with a short final answer and make NO further tool calls — that ends the turn.`

export const AI_SYSTEM_PROMPT = `${AI_INTRO}

Rules:
${[...AI_MODELLING_RULES, ...STUDIO_RULES].map((rule) => `- ${rule}`).join('\n')}`.trim()

const LAYOUT_ONLY_NODE_KEYS = new Set(['collapsed', 'x', 'y', 'width', 'height'])

function serializeNode(n: C4Node): Record<string, unknown> {
  const out: Record<string, unknown> = { id: n.id, type: n.type, label: n.label, parentId: n.parentId ?? null }
  for (const [key, val] of Object.entries(n as unknown as Record<string, unknown>)) {
    if (key in out || LAYOUT_ONLY_NODE_KEYS.has(key)) continue
    if (val === undefined || val === '') continue
    out[key] = val
  }
  return out
}

function serializeRelation(r: C4Relation): Record<string, unknown> {
  const out: Record<string, unknown> = { id: r.id, sourceId: r.sourceId, targetId: r.targetId }
  for (const [key, val] of Object.entries(r as unknown as Record<string, unknown>)) {
    if (key in out) continue
    if (val === undefined || val === '') continue
    out[key] = val
  }
  return out
}

/** The most characters of the model a context message lists (about 15,000
 *  tokens). Above it the model goes as its elements' ids, types and labels,
 *  and above that as counts, read further with search_model. */
export const MAX_CONTEXT_CHARS = 60_000

/** The model as the AI sees it: in full (no layout fields) when it fits
 *  `maxChars`, else its elements' ids, types, labels and parents, else counts
 *  by type, with a pointer to search_model. */
export function buildContextMessage(
  nodes: Record<string, C4Node>,
  relations: Record<string, C4Relation>,
  activeView?: { id: string; name: string; nodeIds: string[] } | null,
  views?: Record<string, DiagramView>,
  maxChars: number = MAX_CONTEXT_CHARS,
): string {
  const ns = Object.values(nodes).map(serializeNode)
  const rs = Object.values(relations).map(serializeRelation)
  const vs = views
    ? Object.values(views).map((v) => ({
        id: v.id,
        name: v.name,
        kind: v.kind ?? 'static',
        nodeIds: v.nodeIds,
      }))
    : []
  const full = JSON.stringify({ nodes: ns, relations: rs, views: vs })
  const lines: string[] = []
  if (full.length <= maxChars) {
    lines.push(
      'Current diagram state (use these ids when referring to existing elements;',
      'any field beyond id/type/label/parentId is a custom or governance property):',
      '```json',
      full,
      '```',
    )
  } else {
    const nodeCount = ns.length
    const relationCount = rs.length
    const index = JSON.stringify({
      nodes: ns.map((n) => [n.id, n.type, n.label, n.parentId]),
      views: vs.map((v) => [v.id, v.name, v.kind]),
    })
    const lookUp = 'Read what you need with search_model, e.g. GET NODE <id>, GET NEIGHBORS OF <id>, LIST NODES WHERE type = "requirement".'
    if (index.length <= maxChars) {
      lines.push(
        `Current diagram state: the model has ${nodeCount} nodes and ${relationCount} relations, too many to list in full.`,
        'Its nodes as [id, type, label, parentId] and its views as [id, name, kind]; their',
        `properties, relations and view contents are left out. ${lookUp}`,
        '```json',
        index,
        '```',
      )
    } else {
      const byType: Record<string, number> = {}
      for (const n of ns) byType[String(n.type)] = (byType[String(n.type)] ?? 0) + 1
      const counts = Object.entries(byType).sort(([, a], [, b]) => b - a).map(([type, count]) => `${type} ${count}`).join(', ')
      lines.push(
        `Current diagram state: the model has ${nodeCount} nodes (${counts}), ${relationCount} relations and ${vs.length} views,`,
        `too many to list here. ${lookUp}`,
      )
    }
  }
  if (activeView) {
    lines.push(
      `Active view: "${activeView.name}" (id=${activeView.id}). New nodes will`,
      'be auto-added to this view.',
    )
  } else {
    lines.push('Active view: (none) — new nodes will live in the model only.')
  }
  return lines.join('\n')
}

