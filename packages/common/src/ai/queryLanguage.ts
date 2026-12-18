import { isBackwardStep, type C4Node, type C4Relation, type DiagramSequence, type DiagramView } from '../c4'
import { viewShownNodes } from '../viewPipeline'
import type { Metamodel } from '../metamodel/types'
import { searchModel } from '../search'
import { composeEarsSentence } from '../metamodel/ears'
import { requirementStatePhrase } from '../metamodel/statechart'

export const MODEL_QUERY_LANGUAGE_HELP = `Query the CURRENT diagram structure with a small built-in query language —
use this whenever you need exact data before answering or acting, instead of
guessing from the context block. Free to call alongside other tools in the
same turn.

Syntax:
- LIST NODES
- LIST NODES WHERE <expr> [LIMIT n]
- LIST <type, plural or not> [WHERE <expr>] [LIMIT n]  — the same as
  LIST NODES WHERE type = "<type>" (LIST REQUIREMENTS, LIST FITNESS-FNS)
- LIST RELATIONS
- LIST RELATIONS WHERE <expr> [LIMIT n]
- LIST VIEWS
- LIST VIEWS WHERE <expr> [LIMIT n]
- LIST SEQUENCES
- LIST TECHNOLOGIES
- GET NODE <id>  — the element whole, with its ancestors, children and relations
- GET VIEW <id>
- GET SEQUENCE <id>
- GET CHILDREN OF <id>
- GET NEIGHBORS OF <id> [DEPTH n]
- GET DEPENDENCIES OF <id> [DEPTH n]
- GET DEPENDENTS OF <id> [DEPTH n]
- STATS MODEL
- FIND <words> [LIMIT n]  — the loose search of Studio's Quick Search: every
  word matches, in any order, without case or accents, in names, types,
  technologies, descriptions and property values. Prefixes narrow it:
  v: views, f: folders, e: elements, r: relations, s: sequences,
  in:"View name" the elements of a view, type:<type>, <property>:<value>

Operators:
- =   exact match
- !=  exact non-match
- ~   case-insensitive substring match

Boolean logic in WHERE:
- AND, OR, NOT
- Parentheses are supported: ( ... )

Answers to search_model are in brief: LIST NODES, LIST RELATIONS, GET
CHILDREN OF and the traversals give each element its id, type, label,
parent, technology, origin, its short properties (enums, numbers, yes/no:
status, kind, order, ears_type, …) and one sentence (a requirement's EARS
sentence, an ADR's decision, a scenario's given/when/then, else its
description, cut to 160 characters), and each relation once. GET NODE <id>
gives one element whole; FULL at the end of a query gives every field of
every row ("LIST NODES WHERE type = \"adr\" FULL").

Supported node fields:
- id, type, label, description, technology, parentId, external,
  plus any custom/governance property key for that node's type
  (e.g. status, ears_type, characteristic — see the metamodel context message)

Supported relation fields:
- id, sourceId, targetId, label, technology, relationType,
  source.label, source.type, source.external, target.label, target.type,
  target.external, plus any custom property key for that relation's type

Supported view fields:
- id, name, kind

Examples:
- "LIST TECHNOLOGIES"
- "LIST NODES WHERE label ~ \"auth\" OR technology ~ \"oauth\" LIMIT 5"
- "LIST NODES WHERE type = \"requirement\" AND ears_type = \"unwanted-behaviour\""
- "LIST RELATIONS WHERE relationType = \"derives\""
- "LIST VIEWS WHERE kind = \"table\""
- "GET NEIGHBORS OF node-123 DEPTH 2"
- "GET DEPENDENTS OF database-1 DEPTH 4"
- "FIND payment ledger"
- "FIND type:requirement status:accepted search"
- "FIND v: deployment"`.trim()

export interface ModelQueryContext {
  /** Lists and traversals in brief (search_model for agents): each element in
   *  one sentence, each relation once; a trailing FULL in the query, or GET
   *  NODE, gives everything (ADR Agent answers brief, details on request). */
  brief?: boolean
  nodes: Record<string, C4Node>
  relations: Record<string, C4Relation>
  views?: Record<string, DiagramView>
  sequences?: Record<string, DiagramSequence>
  /** For FIND: the property names a prefix may use. */
  metamodel?: Metamodel
  /** LIST NODES and LIST RELATIONS without a LIMIT give their rows in the
   *  model's order, for a caller that orders them itself (the Inspector's
   *  concern packs, 33 queries at each check). */
  unordered?: boolean
}

export interface ModelQueryResult {
  query: string
  command: string
  result: unknown
}

type ConditionOp = '=' | '!=' | '~'

interface Condition {
  field: string
  op: ConditionOp
  value: string | boolean | null
}

type WhereExpr =
  | { kind: 'condition'; condition: Condition }
  | { kind: 'and'; left: WhereExpr; right: WhereExpr }
  | { kind: 'or'; left: WhereExpr; right: WhereExpr }
  | { kind: 'not'; expr: WhereExpr }

type QueryToken =
  | { kind: 'ident'; value: string }
  | { kind: 'string'; value: string }
  | { kind: 'op'; value: ConditionOp }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'logic'; value: 'AND' | 'OR' | 'NOT' }

const stripQuotes = (raw: string): string => {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

const parseValue = (raw: string): string | boolean | null => {
  const trimmed = stripQuotes(raw)
  if (/^true$/i.test(trimmed)) return true
  if (/^false$/i.test(trimmed)) return false
  if (/^null$/i.test(trimmed)) return null
  return trimmed
}

function cmp(actual: unknown, cond: Condition): boolean {
  // A list (a multiple reference: ids) matches when one of its items does;
  // `!=` when none does.
  if (Array.isArray(actual) && actual.length === 0) return cmp(undefined, cond)
  if (Array.isArray(actual)) {
    if (cond.op === '!=') return !actual.some((item) => cmp(item, { ...cond, op: '=' }))
    return actual.some((item) => cmp(item, cond))
  }
  if (cond.op === '~') {
    if (actual === undefined || actual === null) return false
    return String(actual).toLowerCase().includes(String(cond.value).toLowerCase())
  }
  if (cond.value === null) {
    const isNullish = actual === undefined || actual === null || actual === ''
    return cond.op === '=' ? isNullish : !isNullish
  }
  if (typeof cond.value === 'boolean') {
    return cond.op === '=' ? actual === cond.value : actual !== cond.value
  }
  const left = actual === undefined || actual === null ? '' : String(actual)
  const right = String(cond.value)
  return cond.op === '=' ? left === right : left !== right
}

function tokenizeWhere(whereRaw: string): QueryToken[] {
  const tokens: QueryToken[] = []
  let i = 0
  while (i < whereRaw.length) {
    const ch = whereRaw[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' })
      i++
      continue
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' })
      i++
      continue
    }
    if (ch === '!' && whereRaw[i + 1] === '=') {
      tokens.push({ kind: 'op', value: '!=' })
      i += 2
      continue
    }
    if (ch === '=') {
      tokens.push({ kind: 'op', value: '=' })
      i++
      continue
    }
    if (ch === '~') {
      tokens.push({ kind: 'op', value: '~' })
      i++
      continue
    }
    if (ch === '"' || ch === "'") {
      const quote = ch
      i++
      let value = ''
      while (i < whereRaw.length && whereRaw[i] !== quote) {
        if (whereRaw[i] === '\\' && i + 1 < whereRaw.length) {
          value += whereRaw[i + 1]
          i += 2
          continue
        }
        value += whereRaw[i]
        i++
      }
      if (i >= whereRaw.length) throw new Error('Unterminated string in WHERE clause')
      i++
      tokens.push({ kind: 'string', value })
      continue
    }
    const identMatch = whereRaw.slice(i).match(/^[A-Za-z0-9_.-]+/)
    if (identMatch) {
      const value = identMatch[0]
      const upper = value.toUpperCase()
      if (upper === 'AND' || upper === 'OR' || upper === 'NOT') {
        tokens.push({ kind: 'logic', value: upper })
      } else {
        tokens.push({ kind: 'ident', value })
      }
      i += value.length
      continue
    }
    throw new Error(`Unexpected token in WHERE clause near: ${whereRaw.slice(i)}`)
  }
  return tokens
}

function parseWhereExpr(whereRaw: string | undefined): WhereExpr | null {
  if (!whereRaw) return null
  const tokens = tokenizeWhere(whereRaw)
  let index = 0

  const parseValueToken = (): string | boolean | null => {
    const token = tokens[index]
    if (!token) throw new Error('Expected value in WHERE clause')
    if (token.kind === 'string' || token.kind === 'ident') {
      index++
      return parseValue(token.value)
    }
    throw new Error('Expected value in WHERE clause')
  }

  const parsePrimary = (): WhereExpr => {
    const token = tokens[index]
    if (!token) throw new Error('Unexpected end of WHERE clause')
    if (token.kind === 'lparen') {
      index++
      const expr = parseOr()
      if (!tokens[index] || tokens[index].kind !== 'rparen') {
        throw new Error('Expected closing parenthesis in WHERE clause')
      }
      index++
      return expr
    }
    if (token.kind !== 'ident') throw new Error('Expected field name in WHERE clause')
    const field = token.value
    index++
    const op = tokens[index]
    if (!op || op.kind !== 'op') throw new Error(`Expected operator after field ${field}`)
    index++
    return {
      kind: 'condition',
      condition: {
        field,
        op: op.value,
        value: parseValueToken(),
      },
    }
  }

  const parseUnary = (): WhereExpr => {
    const token = tokens[index]
    if (token?.kind === 'logic' && token.value === 'NOT') {
      index++
      return { kind: 'not', expr: parseUnary() }
    }
    return parsePrimary()
  }

  const parseAnd = (): WhereExpr => {
    let expr = parseUnary()
    let token = tokens[index]
    while (token?.kind === 'logic' && token.value === 'AND') {
      index++
      expr = { kind: 'and', left: expr, right: parseUnary() }
      token = tokens[index]
    }
    return expr
  }

  const parseOr = (): WhereExpr => {
    let expr = parseAnd()
    let token = tokens[index]
    while (token?.kind === 'logic' && token.value === 'OR') {
      index++
      expr = { kind: 'or', left: expr, right: parseAnd() }
      token = tokens[index]
    }
    return expr
  }

  const expr = parseOr()
  if (index !== tokens.length) throw new Error('Unexpected trailing tokens in WHERE clause')
  return expr
}

function evalWhereExpr<T>(expr: WhereExpr | null, row: T, getter: (row: T, field: string) => unknown): boolean {
  if (!expr) return true
  switch (expr.kind) {
    case 'condition':
      return cmp(getter(row, expr.condition.field), expr.condition)
    case 'and':
      return evalWhereExpr(expr.left, row, getter) && evalWhereExpr(expr.right, row, getter)
    case 'or':
      return evalWhereExpr(expr.left, row, getter) || evalWhereExpr(expr.right, row, getter)
    case 'not':
      return !evalWhereExpr(expr.expr, row, getter)
  }
}

function applyWhere<T>(rows: T[], expr: WhereExpr | null, getter: (row: T, field: string) => unknown): T[] {
  if (!expr) return rows
  return rows.filter((row) => evalWhereExpr(expr, row, getter))
}

function viewNodeSet(view: DiagramView, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>): Set<string> {
  // A view that lists none shows every node, as in Studio (it answered that
  // such a view was empty); one with a chain, what the chain gives.
  return viewShownNodes(view, nodes, relations) ?? new Set(Object.keys(nodes))
}

const LAYOUT_ONLY_NODE_KEYS = new Set(['collapsed', 'x', 'y', 'width', 'height'])

/** Custom/governance properties ride as extra own-keys on the node/relation
 *  (see diagramStore's addNode/updateNode/addRelation) — spread them in so
 *  search results actually surface e.g. a Requirement's ears_type, not just
 *  let WHERE filter on it. */
function summarizeNode(node: C4Node) {
  const out: Record<string, unknown> = {
    id: node.id,
    type: node.type,
    label: node.label,
    description: node.description ?? null,
    technology: node.technology ?? null,
    parentId: node.parentId ?? null,
    external: node.external ?? false,
  }
  for (const [key, val] of Object.entries(node as unknown as Record<string, unknown>)) {
    if (key in out || LAYOUT_ONLY_NODE_KEYS.has(key)) continue
    if (val === undefined || val === '') continue
    out[key] = val
  }
  return out
}

function summarizeRelation(rel: C4Relation, nodes: Record<string, C4Node>) {
  const source = nodes[rel.sourceId]
  const target = nodes[rel.targetId]
  const out: Record<string, unknown> = {
    id: rel.id,
    sourceId: rel.sourceId,
    sourceLabel: source?.label ?? null,
    sourceType: source?.type ?? null,
    targetId: rel.targetId,
    targetLabel: target?.label ?? null,
    targetType: target?.type ?? null,
    label: rel.label ?? null,
    technology: rel.technology ?? null,
    relationType: rel.relationType ?? null,
  }
  for (const [key, val] of Object.entries(rel as unknown as Record<string, unknown>)) {
    if (key in out) continue
    if (val === undefined || val === '') continue
    out[key] = val
  }
  return out
}

function summarizeView(view: DiagramView, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>) {
  const set = viewNodeSet(view, nodes, relations)
  const hidden = new Set(view.hiddenRelationIds ?? [])
  const relationCount = Object.values(relations).filter((rel) => (
    set.has(rel.sourceId) && set.has(rel.targetId) && !hidden.has(rel.id)
  )).length
  return {
    id: view.id,
    name: view.name,
    kind: view.kind ?? 'static',
    ...(view.folder ? { folder: view.folder } : {}),
    ...(view.edgeStyle ? { edgeStyle: view.edgeStyle } : {}),
    nodeCount: set.size,
    relationCount,
    hiddenRelationCount: hidden.size,
  }
}

function getNodeField(node: C4Node, field: string): unknown {
  switch (field) {
    case 'id': return node.id
    case 'type': return node.type
    case 'label': return node.label
    case 'description': return node.description ?? null
    case 'technology': return node.technology ?? null
    case 'parentId': return node.parentId ?? null
    case 'external': return node.external ?? false
    // Custom/governance properties (ears_type, status, characteristic, ...) ride as
    // extra own-keys on the node — fall through to a generic read instead of
    // rejecting any field not in the fixed list above.
    default: return (node as unknown as Record<string, unknown>)[field] ?? null
  }
}

function getRelationField(rel: C4Relation, field: string, nodes: Record<string, C4Node>): unknown {
  const source = nodes[rel.sourceId]
  const target = nodes[rel.targetId]
  switch (field) {
    case 'id': return rel.id
    case 'sourceId': return rel.sourceId
    case 'targetId': return rel.targetId
    case 'label': return rel.label ?? null
    case 'technology': return rel.technology ?? null
    case 'relationType': return rel.relationType ?? null
    case 'source.label': return source?.label ?? null
    case 'source.type': return source?.type ?? null
    case 'source.external': return source ? source.external ?? false : null
    case 'target.label': return target?.label ?? null
    case 'target.type': return target?.type ?? null
    case 'target.external': return target ? target.external ?? false : null
    default: return (rel as unknown as Record<string, unknown>)[field] ?? null
  }
}

function getViewField(view: DiagramView, field: string): unknown {
  switch (field) {
    case 'id': return view.id
    case 'name': return view.name
    case 'kind': return view.kind ?? 'static'
    default: return (view as unknown as Record<string, unknown>)[field] ?? null
  }
}

function parseListQuery(query: string, kind: 'NODES' | 'RELATIONS' | 'VIEWS') {
  const match = query.match(new RegExp(`^LIST\\s+${kind}(?:\\s+WHERE\\s+(.+?))?(?:\\s+LIMIT\\s+(\\d+))?$`, 'i'))
  if (!match) return null
  const limit = match[2] ? Number(match[2]) : null
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error('LIMIT must be a positive integer')
  }
  return {
    expr: parseWhereExpr(match[1]),
    limit,
  }
}

function parseDepthQuery(query: string, command: string) {
  const match = query.match(new RegExp(`^${command}\\s+(.+?)(?:\\s+DEPTH\\s+(\\d+))?$`, 'i'))
  if (!match) return null
  const depth = match[2] ? Number(match[2]) : 1
  if (!Number.isInteger(depth) || depth < 1) throw new Error('DEPTH must be a positive integer')
  return {
    id: stripQuotes(match[1]),
    depth,
  }
}

interface TraversalSummaryRow {
  node: ReturnType<typeof summarizeNode>
  depth: number
}

function traverseFrom(
  startNodeId: string,
  maxDepth: number,
  neighborsOf: (id: string) => string[],
): Map<string, number> {
  const seen = new Set<string>([startNodeId])
  const reached = new Map<string, number>()
  const queue: Array<{ id: string; depth: number }> = [{ id: startNodeId, depth: 0 }]
  while (queue.length > 0) {
    const current = queue.shift()!
    if (current.depth >= maxDepth) continue
    for (const nextId of neighborsOf(current.id)) {
      if (seen.has(nextId)) continue
      seen.add(nextId)
      const depth = current.depth + 1
      reached.set(nextId, depth)
      queue.push({ id: nextId, depth })
    }
  }
  return reached
}

function summarizeTraversalResults(
  startNodeId: string,
  reached: Map<string, number>,
  nodes: Record<string, C4Node>,
  relations: C4Relation[],
) {
  const rows: TraversalSummaryRow[] = [...reached.entries()]
    .map(([id, depth]) => ({ id, depth, node: nodes[id] }))
    .filter((item): item is { id: string; depth: number; node: C4Node } => !!item.node)
    .sort((a, b) => a.depth - b.depth || a.node.label.localeCompare(b.node.label) || a.id.localeCompare(b.id))
    .map(({ node, depth }) => ({ node: summarizeNode(node), depth }))
  const reachedSet = new Set(reached.keys())
  const relationRows = relations
    .filter((rel) => (
      (rel.sourceId === startNodeId && reachedSet.has(rel.targetId))
      || (rel.targetId === startNodeId && reachedSet.has(rel.sourceId))
      || (reachedSet.has(rel.sourceId) && reachedSet.has(rel.targetId))
    ))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((rel) => summarizeRelation(rel, nodes))
  return {
    nodeId: startNodeId,
    total: rows.length,
    neighbors: rows.map((row) => row.node),
    rows,
    relations: relationRows,
  }
}

/** The longest sentence a brief row carries. */
export const BRIEF_SENTENCE_CHARS = 160
const BRIEF_NOTE = 'In brief: GET NODE <id> gives an element whole, FULL at the end of the query every field of every row.'

const cut = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= BRIEF_SENTENCE_CHARS ? flat : `${flat.slice(0, BRIEF_SENTENCE_CHARS - 1).trimEnd()}…`
}

/** One sentence that says what the element is: a requirement's EARS
 *  sentence, an ADR's decision, a scenario's given, when and then, else its
 *  description; cut to BRIEF_SENTENCE_CHARS. */
function briefSentence(node: C4Node, ctx: ModelQueryContext): string {
  const p = node as unknown as Record<string, unknown>
  const str = (key: string) => (typeof p[key] === 'string' ? (p[key] as string).trim() : '')
  if (node.type === 'requirement' && str('action')) return cut(composeEarsSentence(p, undefined, requirementStatePhrase(node, ctx.nodes, ctx.relations)).sentence)
  if (node.type === 'adr' && str('decision')) return cut(str('decision'))
  if (node.type === 'scenario' && (str('given') || str('when') || str('then'))) {
    return cut([str('given') && `Given ${str('given')}`, str('when') && `when ${str('when')}`, str('then') && `then ${str('then')}`].filter(Boolean).join(', '))
  }
  return node.description ? cut(node.description) : ''
}

/** The node's short properties: those its type defines as an enum, a
 *  number or a yes/no (status, kind, order, ears_type, …). */
function shortProperties(node: C4Node, ctx: ModelQueryContext): Record<string, unknown> {
  const p = node as unknown as Record<string, unknown>
  const defs = ctx.metamodel?.nodeTypes[node.type]?.properties ?? []
  const keys = defs.filter((d) => d.type === 'enum' || d.type === 'number' || d.type === 'boolean').map((d) => d.key)
  if (!ctx.metamodel && typeof p.status === 'string') keys.push('status')
  return Object.fromEntries(keys.filter((k) => p[k] !== undefined && p[k] !== '' && p[k] !== null).map((k) => [k, p[k]]))
}

function briefNode(node: C4Node, ctx: ModelQueryContext): Record<string, unknown> {
  const p = node as unknown as Record<string, unknown>
  const sentence = briefSentence(node, ctx)
  return {
    id: node.id,
    type: node.type,
    label: node.label,
    ...(node.parentId ? { parentId: node.parentId } : {}),
    ...(node.technology ? { technology: node.technology } : {}),
    ...(node.external ? { external: true } : {}),
    ...(typeof p.origin === 'string' && p.origin ? { origin: p.origin } : {}),
    ...shortProperties(node, ctx),
    ...(sentence ? { text: sentence } : {}),
  }
}

function briefRelation(rel: C4Relation, nodes: Record<string, C4Node>, labels: boolean): Record<string, unknown> {
  return {
    id: rel.id,
    relationType: rel.relationType ?? null,
    sourceId: rel.sourceId,
    ...(labels ? { sourceLabel: nodes[rel.sourceId]?.label ?? null } : {}),
    targetId: rel.targetId,
    ...(labels ? { targetLabel: nodes[rel.targetId]?.label ?? null } : {}),
    ...(rel.label ? { label: rel.label } : {}),
    // A relation's own properties are short (a guard, an event, a note): kept, long text cut.
    ...Object.fromEntries(Object.entries(rel as unknown as Record<string, unknown>)
      .filter(([key, value]) => !RELATION_BASE_KEYS.has(key) && value !== undefined && value !== '' && value !== null)
      .map(([key, value]) => [key, typeof value === 'string' ? cut(value) : value])),
  }
}
const RELATION_BASE_KEYS = new Set(['id', 'relationType', 'sourceId', 'targetId', 'label', 'technology', 'sourceHandle', 'targetHandle', 'waypoints', 'labelPosition'])

/** The result of a list or traversal, in brief; others as they are. */
function inBrief(result: ModelQueryResult, ctx: ModelQueryContext): ModelQueryResult {
  const r = result.result as Record<string, unknown>
  const node = (row: { id: string }) => briefNode(ctx.nodes[row.id] ?? (row as unknown as C4Node), ctx)
  switch (result.command) {
    case 'LIST NODES':
    case 'GET CHILDREN OF':
      return { ...result, result: { total: r.total, rows: (r.rows as Array<{ id: string }>).map(node), note: BRIEF_NOTE } }
    case 'LIST RELATIONS':
      return { ...result, result: { total: r.total, rows: (r.rows as Array<{ id: string }>).map((row) => briefRelation(ctx.relations[row.id] ?? (row as unknown as C4Relation), ctx.nodes, true)), note: BRIEF_NOTE } }
    case 'GET NEIGHBORS OF':
    case 'GET DEPENDENCIES OF':
    case 'GET DEPENDENTS OF':
      return {
        ...result,
        result: {
          nodeId: r.nodeId,
          total: r.total,
          neighbors: (r.rows as Array<{ node: { id: string }; depth: number }>).map((row) => ({ ...node(row.node), depth: row.depth })),
          relations: (r.relations as Array<{ id: string }>).map((row) => briefRelation(ctx.relations[row.id] ?? (row as unknown as C4Relation), ctx.nodes, false)),
          note: BRIEF_NOTE,
        },
      }
    default:
      return result
  }
}

export function runModelQuery(query: string, ctx: ModelQueryContext): ModelQueryResult {
  const asked = query.trim()
  const full = /\sFULL$/i.test(asked)
  const raw = full ? asked.slice(0, -'FULL'.length).trimEnd() : asked
  const result = runFullQuery(raw, ctx)
  return ctx.brief && !full ? inBrief(result, ctx) : result
}

/** A query without the LIMIT it ends with, and that limit. */
function splitLimit(raw: string): { text: string; limit?: number } {
  const m = /\sLIMIT\s+(\d+)$/i.exec(raw)
  return m ? { text: raw.slice(0, m.index).trimEnd(), limit: Number(m[1]) } : { text: raw }
}

function runFullQuery(raw: string, ctx: ModelQueryContext): ModelQueryResult {
  const upper = raw.toUpperCase()
  const views = ctx.views ?? {}
  const relations = Object.values(ctx.relations)

  const find = /^FIND\s+(\S[\s\S]*)$/i.exec(raw)
  if (find) {
    const { text: words, limit = 30 } = splitLimit(find[1])
    const { hits, counts } = searchModel({ nodes: ctx.nodes, relations: ctx.relations, views, sequences: ctx.sequences, metamodel: ctx.metamodel }, words)
    return {
      query: raw,
      command: 'FIND',
      result: {
        total: hits.length,
        counts: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
        hits: hits.slice(0, limit).map((h) => ({
          kind: h.kind,
          id: h.id,
          label: h.label,
          ...(h.type ? { type: h.type } : {}),
          detail: h.detail,
          ...(h.snippet ? { match: h.snippet.field ? `${h.snippet.field}: ${h.snippet.text}` : h.snippet.text } : {}),
        })),
      },
    }
  }

  const listNodes = parseListQuery(raw, 'NODES')
  if (listNodes) {
    // Filtered, then sorted: the order is total (ids break ties), and a
    // model of 21,000 elements took 40 ms to sort for each query.
    const rows = applyWhere(Object.values(ctx.nodes), listNodes.expr, getNodeField)
    if (!ctx.unordered || listNodes.limit) rows.sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
    const limited = listNodes.limit ? rows.slice(0, listNodes.limit) : rows
    return {
      query: raw,
      command: 'LIST NODES',
      result: { total: rows.length, rows: limited.map(summarizeNode) },
    }
  }

  const listRelations = parseListQuery(raw, 'RELATIONS')
  if (listRelations) {
    const rows = applyWhere(relations, listRelations.expr, (rel, field) => getRelationField(rel, field, ctx.nodes))
    if (!ctx.unordered || listRelations.limit) rows.sort((a, b) => a.id.localeCompare(b.id))
    const limited = listRelations.limit ? rows.slice(0, listRelations.limit) : rows
    return {
      query: raw,
      command: 'LIST RELATIONS',
      result: { total: rows.length, rows: limited.map((rel) => summarizeRelation(rel, ctx.nodes)) },
    }
  }

  const listViews = parseListQuery(raw, 'VIEWS')
  if (listViews) {
    const rows = applyWhere(
      Object.values(views).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
      listViews.expr,
      getViewField,
    )
    const limited = listViews.limit ? rows.slice(0, listViews.limit) : rows
    return {
      query: raw,
      command: 'LIST VIEWS',
      result: { total: rows.length, rows: limited.map((view) => summarizeView(view, ctx.nodes, ctx.relations)) },
    }
  }

  if (upper === 'LIST SEQUENCES') {
    const rows = Object.values(ctx.sequences ?? {})
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .map((sequence) => ({ id: sequence.id, name: sequence.name, stepCount: sequence.relationIds.length }))
    return { query: raw, command: 'LIST SEQUENCES', result: { total: rows.length, rows } }
  }

  const getSequenceMatch = raw.match(/^GET\s+SEQUENCE\s+(\S.*)$/i)
  if (getSequenceMatch) {
    const sequenceId = stripQuotes(getSequenceMatch[1])
    const sequence = ctx.sequences?.[sequenceId]
    if (!sequence) throw new Error(`Unknown sequence id: ${sequenceId}`)
    const steps = sequence.relationIds.map((relationId, i) => {
      const rel = ctx.relations[relationId]
      return {
        step: i + 1,
        ...(rel ? summarizeRelation(rel, ctx.nodes) : { id: relationId, missing: true }),
        ...(sequence.stepDescriptions?.[i] ? { stepDescription: sequence.stepDescriptions[i] } : {}),
        // From the relation's target back to its source: a response.
        ...(isBackwardStep(sequence, i) ? { backward: true } : {}),
      }
    })
    const shownIn = Object.values(views).filter((view) => view.sequenceId === sequence.id).map((view) => ({ id: view.id, name: view.name }))
    return { query: raw, command: 'GET SEQUENCE', result: { id: sequence.id, name: sequence.name, steps, views: shownIn } }
  }

  if (upper === 'LIST TECHNOLOGIES') {
    const stats = new Map<string, { technology: string; nodeCount: number; relationCount: number }>()
    for (const node of Object.values(ctx.nodes)) {
      if (!node.technology) continue
      const key = node.technology
      const prev = stats.get(key) ?? { technology: key, nodeCount: 0, relationCount: 0 }
      prev.nodeCount++
      stats.set(key, prev)
    }
    for (const rel of relations) {
      if (!rel.technology) continue
      const key = rel.technology
      const prev = stats.get(key) ?? { technology: key, nodeCount: 0, relationCount: 0 }
      prev.relationCount++
      stats.set(key, prev)
    }
    const rows = [...stats.values()].sort((a, b) => a.technology.localeCompare(b.technology))
    return {
      query: raw,
      command: 'LIST TECHNOLOGIES',
      result: { total: rows.length, rows },
    }
  }

  if (upper === 'STATS MODEL') {
    const typeCounts = Object.values(ctx.nodes).reduce<Record<string, number>>((acc, node) => {
      acc[node.type] = (acc[node.type] ?? 0) + 1
      return acc
    }, {})
    return {
      query: raw,
      command: 'STATS MODEL',
      result: {
        nodeCount: Object.keys(ctx.nodes).length,
        relationCount: relations.length,
        viewCount: Object.keys(views).length,
        typeCounts,
      },
    }
  }

  const getNodeMatch = raw.match(/^GET\s+NODE\s+(\S.*)$/i)
  if (getNodeMatch) {
    const nodeId = stripQuotes(getNodeMatch[1])
    const node = ctx.nodes[nodeId]
    if (!node) throw new Error(`Unknown node id: ${nodeId}`)
    const children = Object.values(ctx.nodes)
      .filter((candidate) => candidate.parentId === nodeId)
      .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
      .map(summarizeNode)
    const incoming = relations
      .filter((rel) => rel.targetId === nodeId)
      .map((rel) => summarizeRelation(rel, ctx.nodes))
    const outgoing = relations
      .filter((rel) => rel.sourceId === nodeId)
      .map((rel) => summarizeRelation(rel, ctx.nodes))
    const ancestors: ReturnType<typeof summarizeNode>[] = []
    let cur = node.parentId ? ctx.nodes[node.parentId] : undefined
    while (cur) {
      ancestors.unshift(summarizeNode(cur))
      cur = cur.parentId ? ctx.nodes[cur.parentId] : undefined
    }
    const containingViews = Object.values(views)
      .filter((view) => viewNodeSet(view, ctx.nodes, ctx.relations).has(nodeId))
      .map((view) => ({ id: view.id, name: view.name }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    return {
      query: raw,
      command: 'GET NODE',
      result: {
        node: summarizeNode(node),
        ancestors,
        children,
        incoming,
        outgoing,
        views: containingViews,
      },
    }
  }

  const getViewMatch = raw.match(/^GET\s+VIEW\s+(\S.*)$/i)
  if (getViewMatch) {
    const viewId = stripQuotes(getViewMatch[1])
    const view = views[viewId]
    if (!view) throw new Error(`Unknown view id: ${viewId}`)
    const set = viewNodeSet(view, ctx.nodes, ctx.relations)
    const hidden = new Set(view.hiddenRelationIds ?? [])
    const nodes = [...set]
      .map((id) => ctx.nodes[id])
      .filter((node): node is C4Node => !!node)
      .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
      .map(summarizeNode)
    const visibleRelations = relations
      .filter((rel) => set.has(rel.sourceId) && set.has(rel.targetId) && !hidden.has(rel.id))
      .map((rel) => summarizeRelation(rel, ctx.nodes))
    return {
      query: raw,
      command: 'GET VIEW',
      result: {
        view: summarizeView(view, ctx.nodes, ctx.relations),
        nodes,
        relations: visibleRelations,
      },
    }
  }

  const getChildrenMatch = raw.match(/^GET\s+CHILDREN\s+OF\s+(\S.*)$/i)
  if (getChildrenMatch) {
    const nodeId = stripQuotes(getChildrenMatch[1])
    if (!ctx.nodes[nodeId]) throw new Error(`Unknown node id: ${nodeId}`)
    const rows = Object.values(ctx.nodes)
      .filter((node) => node.parentId === nodeId)
      .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
      .map(summarizeNode)
    return {
      query: raw,
      command: 'GET CHILDREN OF',
      result: { total: rows.length, rows },
    }
  }

  const neighborsQuery = parseDepthQuery(raw, 'GET\\s+NEIGHBORS\\s+OF')
  if (neighborsQuery) {
    const nodeId = neighborsQuery.id
    if (!ctx.nodes[nodeId]) throw new Error(`Unknown node id: ${nodeId}`)
    const reached = traverseFrom(nodeId, neighborsQuery.depth, (id) => (
      relations
        .filter((rel) => rel.sourceId === id || rel.targetId === id)
        .map((rel) => rel.sourceId === id ? rel.targetId : rel.sourceId)
    ))
    return {
      query: raw,
      command: 'GET NEIGHBORS OF',
      result: summarizeTraversalResults(nodeId, reached, ctx.nodes, relations),
    }
  }

  const dependenciesQuery = parseDepthQuery(raw, 'GET\\s+DEPENDENCIES\\s+OF')
  if (dependenciesQuery) {
    const nodeId = dependenciesQuery.id
    if (!ctx.nodes[nodeId]) throw new Error(`Unknown node id: ${nodeId}`)
    const reached = traverseFrom(nodeId, dependenciesQuery.depth, (id) => (
      relations.filter((rel) => rel.sourceId === id).map((rel) => rel.targetId)
    ))
    return {
      query: raw,
      command: 'GET DEPENDENCIES OF',
      result: summarizeTraversalResults(nodeId, reached, ctx.nodes, relations),
    }
  }

  const dependentsQuery = parseDepthQuery(raw, 'GET\\s+DEPENDENTS\\s+OF')
  if (dependentsQuery) {
    const nodeId = dependentsQuery.id
    if (!ctx.nodes[nodeId]) throw new Error(`Unknown node id: ${nodeId}`)
    const reached = traverseFrom(nodeId, dependentsQuery.depth, (id) => (
      relations.filter((rel) => rel.targetId === id).map((rel) => rel.sourceId)
    ))
    return {
      query: raw,
      command: 'GET DEPENDENTS OF',
      result: summarizeTraversalResults(nodeId, reached, ctx.nodes, relations),
    }
  }

  // LIST <node type>, in the plural or not: LIST REQUIREMENTS is
  // LIST NODES WHERE type = "requirement" (models wrote it often).
  const byType = typeListQuery(raw, ctx)
  if (byType) return { ...runFullQuery(byType, ctx), query: raw }

  throw new Error(`Unsupported query: ${raw}`)
}

/** The node type a word names, in the plural or not (requirements,
 *  fitness-fns, entities, processes, state machines), among the metamodel's
 *  types and those the model holds; null for none. */
export function nodeTypeNamed(word: string, ctx: Pick<ModelQueryContext, 'nodes' | 'metamodel'>): string | null {
  const types = new Set<string>([...Object.keys(ctx.metamodel?.nodeTypes ?? {}), ...Object.values(ctx.nodes).map((n) => n.type)])
  const w = word.trim().toLowerCase().replace(/[\s_]+/g, '-')
  const candidates = [w, w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, '')]
  for (const c of candidates) if (c && types.has(c)) return c
  return null
}

/** LIST <type>[S] [WHERE …] [LIMIT n] as the LIST NODES query it stands for. */
function typeListQuery(raw: string, ctx: ModelQueryContext): string | null {
  const { text, limit } = splitLimit(raw)
  const m = /^LIST\s+([A-Za-z][\w-]*(?: [A-Za-z][\w-]*)?)(?:\s+WHERE\s+(\S.*))?$/i.exec(text)
  if (!m || /^(NODES|RELATIONS|VIEWS|SEQUENCES|TECHNOLOGIES)$/i.test(m[1])) return null
  const type = nodeTypeNamed(m[1], ctx)
  if (!type) return null
  return `LIST NODES WHERE type = "${type}"${m[2] ? ` AND (${m[2]})` : ''}${limit !== undefined ? ` LIMIT ${limit}` : ''}`
}

export function formatModelQueryResults(results: ModelQueryResult[]): string {
  return JSON.stringify(results, null, 2)
}