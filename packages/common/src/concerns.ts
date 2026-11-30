// ─── Hub concern packs ───────────────────────────────────────────────────────
//
// A concern pack (a Hub concept of category `concern`) covers one concern a
// system must decide, such as authentication. Its trigger, a query in the
// model query language, finds the elements the concern applies to; its
// questions (template parameters with options) decide it; its slice (a
// need, requirements, an ADR marked with the concern, a fitness function and
// scenarios) is imported for the answers given and bound to the elements
// it covers.
//
// The check's concern-unaddressed rule (check/rules.ts) reports a concern
// whose elements no accepted ADR marked with it constrains. The packs come
// from the caller (the CLI and the MCP server read the catalogue they
// bundle, Studio the Hub catalogue it loads): this module does not read the
// catalogue.

import type { C4Node, C4Relation, DiagramView } from './c4'
import { uniqueName } from './hubViews'
import { runModelQuery } from './ai/queryLanguage'
import type { ConcernMeta, HubConcept, HubConceptMeta, HubRadicalDoc, TemplateParam } from './hubFormat'
import { buildConceptInsert, resolveParamValues, type ConceptInsert, type ConceptInsertOptions } from './hubImport'
import type { Metamodel } from './metamodel'
import { fullScopeAnswers, scopeProblems, type ScopeAnswers, type ScopeQuestion } from './concernScope'
import { RADICAL_METAMODEL_NAME } from './metamodel/presets/governance'

/** What the check and the dialogs need of a pack: its hub block. */
export type ConcernPack = Pick<HubConceptMeta, 'id' | 'name' | 'description' | 'requiredMetamodel' | 'sources'> & {
  concern: ConcernMeta
  templateParams?: TemplateParam[]
}

/** The groups of concern packs, by the standard a decision belongs to and
 *  the role that keeps it, each with the ISO/IEC 25010 characteristics it
 *  serves. ADR Concern groups and pack standard. */
export const CONCERN_GROUPS = [
  { id: 'security', label: 'Secure by Design', description: 'Who calls, what they may do, and how the system is kept safe from abuse, leaks and tampering, held to OWASP.', iso: ['Security'] },
  { id: 'api', label: 'API Guidelines', description: 'How the APIs that others call are shaped, versioned and evolved, held to a published guideline.', iso: ['Compatibility', 'Maintainability'] },
  { id: 'architecture', label: 'Architecture', description: 'How the system is structured and divided, and how its parts talk to each other and stay consistent.', iso: ['Maintainability', 'Compatibility', 'Flexibility', 'Reliability'] },
  { id: 'coding', label: 'Coding Standards', description: 'How the code is written: errors and logs, dependencies, documentation and technical debt.', iso: ['Maintainability'] },
  { id: 'sdlc', label: 'SDLC Standard', description: 'How a change travels from a branch to production: review, quality gates, tests and deployment.', iso: ['Maintainability', 'Reliability'] },
  { id: 'technology', label: 'Tech Radar', description: 'What it is built on and why: the stacks, the data stores and the infrastructure.', iso: ['Maintainability', 'Flexibility'] },
  { id: 'compliance', label: 'Compliance', description: 'What law and regulation require of the data and the system, such as the GDPR for personal data.', iso: ['Security'] },
  { id: 'operability', label: 'Operability & Reliability', description: 'How it is run, watched and kept available under failure and load.', iso: ['Reliability', 'Performance efficiency'] },
  { id: 'ux', label: 'UX & Accessibility', description: 'How people use it: usability held to ISO 9241-110, accessibility held to WCAG 2.2 AA, and the experience on phones.', iso: ['Interaction capability', 'Performance efficiency'] },
] as const

export type ConcernGroupId = typeof CONCERN_GROUPS[number]['id']

/** The group of a pack, or undefined for a group no longer known. */
export const concernGroup = (pack: Pick<ConcernPack, 'concern'>) =>
  CONCERN_GROUPS.find((g) => g.id === pack.concern.group)

/** The ADR property that names the concern a decision settles; one that
 *  records several concerns as not needed names them all, comma-separated. */
export const CONCERN_KEY = 'concern'

/** The concerns an ADR is marked with: one, or several comma-separated
 *  (the ADR that records the concerns a system does not need). */
export function concernsOf(node: C4Node): string[] {
  const value = (node as unknown as Record<string, unknown>)[CONCERN_KEY]
  return typeof value === 'string' ? value.split(',').map((c) => c.trim()).filter(Boolean) : []
}
/** The ADR property that says how it settles its concern: `not-needed` for
 *  a decision that the system does not need it (nothing to check, so no
 *  fitness function); a pack's own decision leaves it unset. */
export const CONCERN_OUTCOME_KEY = 'concern_outcome'
/** An element's answers it is imported for: `{ KEY: [values] }`, every key
 *  matching. Removed on import. */
export const HUB_WHEN_KEY = 'hubWhen'

export const isConcernPack = (meta: HubConceptMeta): meta is HubConceptMeta & ConcernPack =>
  meta.category === 'concern' && !!meta.concern

/** The concern packs among Hub concepts or summaries. */
export const concernPacks = (metas: HubConceptMeta[]): ConcernPack[] => metas.filter(isConcernPack)

/** The question a parameter asks, with its choices, for findings and agents. */
export function questionLine(param: TemplateParam): string {
  const choices = param.options?.length ? ` (${param.options.map((o) => `${o.value}: ${o.label}`).join(' | ')})` : ''
  return `${param.label}${choices}`
}

/** The ids of the elements the pack's trigger finds, by label. */
export function concernTargets(pack: ConcernPack, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, asked?: Map<string, Array<Record<string, unknown>>>): string[] {
  // In the model's order: they are put in order here. Many packs ask the
  // same: asked once for all of them (`asked`, by the query).
  let rows = asked?.get(pack.concern.trigger)
  if (!rows) {
    const { result } = runModelQuery(pack.concern.trigger, { nodes, relations, unordered: true })
    rows = (result as { rows?: Array<Record<string, unknown>> }).rows ?? []
    asked?.set(pack.concern.trigger, rows)
  }
  const key = /^\s*LIST\s+RELATIONS/i.test(pack.concern.trigger) ? (pack.concern.applyTo === 'source' ? 'sourceId' : 'targetId') : 'id'
  const ids = new Set(rows.map((row) => row[key]).filter((id): id is string => typeof id === 'string' && !!nodes[id]))
  return [...ids].sort((a, b) => nodes[a].label.localeCompare(nodes[b].label) || a.localeCompare(b))
}

/** Whether the model's metamodel can hold a decision marked with a concern. */
export const holdsConcerns = (metamodel: Metamodel | undefined): boolean =>
  !!metamodel?.nodeTypes.adr?.properties?.some((p) => p.key === CONCERN_KEY)

export interface ConcernStatus {
  pack: ConcernPack
  /** The elements the concern applies to. */
  targets: string[]
  /** Those that no accepted ADR marked with the concern constrains, directly
   *  or through an element containing them. */
  open: string[]
  /** Proposed ADRs marked with the concern: the decision is being made. */
  pending: C4Node[]
}

/** Where the model stands on each pack whose trigger finds something. */
export function concernStatuses(packs: ConcernPack[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>): ConcernStatus[] {
  const out: ConcernStatus[] = []
  // The ADRs by the concern they are marked with, and what each constrains:
  // once for all the packs, not for each.
  const adrsBy = new Map<string, C4Node[]>()
  for (const n of Object.values(nodes)) {
    if (n.type !== 'adr') continue
    for (const concern of concernsOf(n)) {
      const list = adrsBy.get(concern)
      if (list) list.push(n); else adrsBy.set(concern, [n])
    }
  }
  const constrained = new Map<string, string[]>()
  for (const r of Object.values(relations)) {
    if (r.relationType !== 'constrains') continue
    const list = constrained.get(r.sourceId)
    if (list) list.push(r.targetId); else constrained.set(r.sourceId, [r.targetId])
  }
  const asked = new Map<string, Array<Record<string, unknown>>>()
  for (const pack of packs) {
    const targets = concernTargets(pack, nodes, relations, asked)
    if (!targets.length) continue
    const marked = adrsBy.get(pack.concern.id) ?? []
    const settled = new Set<string>()
    for (const n of marked) {
      if (prop(n, 'status') === 'accepted') for (const id of constrained.get(n.id) ?? []) settled.add(id)
    }
    const covered = (id: string): boolean => {
      for (let cur: string | undefined = id; cur; cur = nodes[cur]?.parentId) if (settled.has(cur)) return true
      return false
    }
    out.push({ pack, targets, open: targets.filter((id) => !covered(id)), pending: marked.filter((n) => prop(n, 'status') === 'proposed') })
  }
  return out
}

/** The concerns the model raises that are not settled: the packs whose
 *  trigger finds an element no accepted ADR marked with the concern
 *  constrains. What the check's concern-unaddressed reports, and what
 *  Forge's Review stage asks about. None while the metamodel gives an ADR
 *  no concern to mark. */
export function openConcerns(packs: ConcernPack[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined): ConcernStatus[] {
  if (!holdsConcerns(metamodel)) return []
  return concernStatuses(packs, nodes, relations).filter((s) => s.open.length)
}

const prop = (node: C4Node, key: string): string => {
  const value = (node as unknown as Record<string, unknown>)[key]
  return typeof value === 'string' ? value.trim() : ''
}

export interface UnboundDecision {
  /** The accepted ADR marked with a concern that constrains no element. */
  adr: C4Node
  /** The concern it is marked with. */
  concern: string
  /** The pack of that concern, when one is known. */
  pack?: ConcernPack
  /** The fitness functions that implement it. */
  checks: string[]
  /** Where to bind it: the fewest elements that settle every element the
   *  concern applies to (suggestedCover); none while it applies to nothing. */
  bindTo: string[]
}

/** The accepted ADRs marked with a concern that constrain no element, so
 *  settle it for nothing: what the check's concern-unbound reports, and
 *  get_issues with it. */
export function unboundDecisions(packs: ConcernPack[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined): UnboundDecision[] {
  if (!holdsConcerns(metamodel)) return []
  const constraining = new Set<string>()
  const implementedBy = new Map<string, string[]>()
  for (const r of Object.values(relations)) {
    if (r.relationType === 'constrains') constraining.add(r.sourceId)
    if (r.relationType === 'implements' && nodes[r.sourceId]?.type === 'fitness-fn') implementedBy.set(r.targetId, [...(implementedBy.get(r.targetId) ?? []), r.sourceId])
  }
  return Object.values(nodes)
    .filter((n) => n.type === 'adr' && prop(n, CONCERN_KEY) && prop(n, 'status') === 'accepted' && !constraining.has(n.id))
    .map((adr) => {
      const marked = concernsOf(adr)
      const pack = marked.length === 1 ? packs.find((p) => p.concern.id === marked[0]) : undefined
      return {
        adr,
        concern: prop(adr, CONCERN_KEY),
        ...(pack ? { pack } : {}),
        checks: implementedBy.get(adr.id) ?? [],
        bindTo: pack ? suggestedCover(bindSuggestions(pack, nodes, relations, metamodel)) : [],
      }
    })
}

// ─── Import: the answers pick the slice, the element binds it ───────────────

/** Why the answers do not fit the pack's questions, or null. */
export function answersProblem(pack: Pick<ConcernPack, 'templateParams'>, answers: Record<string, string>): string | null {
  for (const [key, value] of Object.entries(answers)) {
    const param = pack.templateParams?.find((p) => p.key === key)
    if (!param) return `the pack asks no question ${key}`
    if (param.options?.length && value.trim() !== '' && !param.options.some((o) => o.value === value)) {
      return `"${value}" is not an answer to ${key}; it is one of ${param.options.map((o) => o.value).join(', ')}`
    }
  }
  return null
}

/** Whether an element the pack's elements come in for: every key of its
 *  hubWhen holds one of the values it lists. */
function picked(node: Record<string, unknown>, values: Record<string, string>): boolean {
  const when = node[HUB_WHEN_KEY] as Record<string, string[]> | undefined
  if (!when) return true
  return Object.entries(when).every(([key, wanted]) => wanted.includes(values[key] ?? ''))
}

/** The pack's questions asked for its group's scope answers: those of the
 *  second level whose scopeWhen the answers hold (the scope's defaults
 *  where unanswered), and every one without a condition. Without scope
 *  answers (the Hub's own wizard), every question. */
export function askedParams(params: TemplateParam[] | undefined, questions: ScopeQuestion[] | undefined, scope: ScopeAnswers | undefined): TemplateParam[] {
  if (!params) return []
  if (!scope) return params
  const full = fullScopeAnswers(questions ?? [], scope)
  return params.filter((p) => !p.scopeWhen || Object.entries(p.scopeWhen).every(([key, wanted]) => wanted.includes(full[key] ?? '')))
}

/** The pack with only the elements the answers pick, and the relations
 *  between them; hubWhen removed. A question not asked (askedParams) has
 *  no value, so the elements it picks stay out. */
export function pickVariant(concept: HubConcept, values: Record<string, string>): HubConcept {
  const nodes = concept.nodes.filter((n) => picked(n, values)).map((n) => {
    const { [HUB_WHEN_KEY]: _when, ...rest } = n
    return rest
  })
  const kept = new Set(nodes.map((n) => n.id as string))
  const relations = (concept.relations ?? []).filter((r) => kept.has(r.sourceId as string) && kept.has(r.targetId as string))
  return { ...concept, nodes, relations }
}

/** Why the model's metamodel cannot hold the pack, or null: a type of
 *  element or relation the pack brings or binds with that it lacks, or an
 *  ADR with no concern to mark. Brought in anyway, every one of them was an
 *  'unknown type' issue (the MCP server refused them). No metamodel:
 *  nothing to check. */
export function metamodelProblem(concept: Pick<HubConcept, 'nodes' | 'relations'>, metamodel: Metamodel | undefined): string | null {
  if (!metamodel) return null
  const nodeTypes = [...new Set(concept.nodes.map((n) => String(n.type)))].filter((t) => !metamodel.nodeTypes[t])
  const relationTypes = [...new Set([...(concept.relations ?? []).map((r) => String(r.relationType)), 'constrains', 'satisfies'])]
    .filter((t) => !metamodel.relationTypes[t])
  const lacks = [
    ...(nodeTypes.length ? [`type ${nodeTypes.join(', ')}`] : []),
    ...(relationTypes.length ? [`relation ${relationTypes.join(', ')}`] : []),
  ]
  const advice = `it needs one that holds decisions and requirements, such as ${RADICAL_METAMODEL_NAME}`
  if (lacks.length) return `the metamodel "${metamodel.name}" has no ${lacks.join(', nor ')}, which the pack brings: ${advice}`
  if (concept.nodes.some((n) => n.type === 'adr') && !holdsConcerns(metamodel)) return `the metamodel "${metamodel.name}" gives an ADR no ${CONCERN_KEY} to mark: ${advice}`
  return null
}

/** Why `element` cannot carry the pack, or null: the pack's ADR and fitness
 *  function constrain it and it satisfies the pack's requirements. */
export function bindProblem(element: C4Node | undefined, metamodel: Metamodel | undefined): string | null {
  if (!element) return 'no such element'
  const allows = (type: string, from: string, to: string): boolean =>
    !metamodel || !!metamodel.relationTypes[type]?.allowedPairs.some((p) => p.from === from && p.to === to)
  if (!allows('constrains', 'adr', element.type) || !allows('satisfies', element.type, 'requirement')) {
    return `${/^[aeiou]/.test(element.type) ? 'an' : 'a'} ${element.type} ("${element.label}") cannot be constrained by an ADR and satisfy requirements`
  }
  return null
}

export interface BindSuggestion {
  id: string
  /** The open elements of the concern binding it settles: itself, or those
   *  inside it. */
  covers: string[]
  /** The first: it settles the most, and is the smallest that does. */
  recommended: boolean
}

/** Where to bind a concern pack, best first: the elements the concern is
 *  open for and what contains them, each with the open elements it would
 *  settle (an ADR on a system settles what is inside it). Ranked by how
 *  many it settles, then the more specific first; of an element and its
 *  container settling the same, only the element is offered. When nothing
 *  is open, the elements the trigger finds stand in for them. */
export function bindSuggestions(pack: ConcernPack, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined): BindSuggestion[] {
  const status = concernStatuses([pack], nodes, relations)[0]
  const pool = status?.open.length ? status.open : status?.targets ?? []
  const chain = (id: string): string[] => {
    const out: string[] = []
    for (let cur: string | undefined = id; cur && nodes[cur] && !out.includes(cur); cur = nodes[cur].parentId) out.push(cur)
    return out
  }
  const candidates = new Set(pool.flatMap(chain))
  const ranked = [...candidates]
    .filter((id) => !bindProblem(nodes[id], metamodel))
    .map((id) => ({ id, covers: pool.filter((t) => chain(t).includes(id)), depth: chain(id).length }))
    .sort((a, b) => b.covers.length - a.covers.length || b.depth - a.depth || nodes[a.id].label.localeCompare(nodes[b.id].label))
  const seen = new Set<string>()
  const out: BindSuggestion[] = []
  for (const { id, covers } of ranked) {
    const key = covers.join(' ')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ id, covers, recommended: out.length === 0 })
  }
  return out
}

/** The fewest suggestions that together cover every element the best ones
 *  cover: the best first, then each that covers the most still left. What
 *  a wizard checks to begin with. */
export function suggestedCover(suggestions: BindSuggestion[]): string[] {
  const left = new Set(suggestions.flatMap((s) => s.covers))
  const picked: string[] = []
  while (left.size) {
    const best = suggestions
      .map((s) => ({ s, gain: s.covers.filter((c) => left.has(c)).length }))
      .filter((x) => x.gain > 0)
      .sort((a, b) => b.gain - a.gain)[0]
    if (!best) break
    picked.push(best.s.id)
    best.s.covers.forEach((c) => left.delete(c))
  }
  return picked
}

export interface ConcernInsertOptions extends Omit<ConceptInsertOptions, 'paramValues'> {
  answers: Record<string, string>
  /** The elements the pack is bound to; none leaves it unbound, which the
   *  check's concern-unbound reports until it is bound. */
  elements: C4Node[]
  metamodel: Metamodel | undefined
  /** The ADR's date, YYYY-MM-DD. */
  today: string
  /** The model's elements, to place the bound elements' outermost
   *  containers in the pack's view. */
  nodes?: Record<string, C4Node>
  /** The pack's group's scope answers: its questions of the second level
   *  they do not open are not asked (askedParams). */
  scope?: ScopeAnswers
}

/** The folder of the views concern packs bring. */
export const CONCERN_VIEWS_FOLDER = 'Concerns'
const VIEW_COLUMN_GAP = 60
const VIEW_ROW_GAP = 40

/** The part of a concern pack the answers pick, its texts filled, bound to
 *  `elements`: the ADR (accepted, dated today) and the fitness functions
 *  constrain each and each satisfies the requirements. No template record:
 *  the answers also chose the elements, which a later change of value would
 *  not. Throws when the metamodel cannot hold the pack, or the answers or
 *  an element do not fit. */
export function buildConcernInsert(concept: HubConcept, options: ConcernInsertOptions): ConceptInsert {
  const problem = metamodelProblem(concept, options.metamodel) ?? answersProblem(concept, options.answers)
    ?? options.elements.map((e) => bindProblem(e, options.metamodel)).find(Boolean) ?? null
  if (problem) throw new Error(problem)
  // A question of the second level its group's scope answers do not open is
  // not asked: no answer, no default, so the elements it picks stay out.
  const asked = askedParams(concept.templateParams, concept.concern?.scope?.questions, options.scope)
  const askedKeys = new Set(asked.map((p) => p.key))
  const values = resolveParamValues(asked, Object.fromEntries(Object.entries(options.answers).filter(([k]) => askedKeys.has(k) || !concept.templateParams?.some((p) => p.key === k))))
  const insert = buildConceptInsert({ ...pickVariant(concept, values), templateParams: undefined }, {
    ...options,
    paramValues: answerTexts(asked, values),
  })
  const bind = (relationType: string, sourceId: string, targetId: string): void => {
    const id = options.newId()
    insert.relations[id] = { id, sourceId, targetId, relationType }
  }
  for (const node of Object.values(insert.nodes)) {
    if (node.type === 'adr') Object.assign(node, { status: 'accepted', ...(prop(node, 'date') ? {} : { date: options.today }) })
    for (const { id: elementId } of options.elements) {
      if (node.type === 'adr' || node.type === 'fitness-fn') bind('constrains', node.id, elementId)
      else if (node.type === 'requirement') bind('satisfies', elementId, node.id)
    }
  }
  insert.views.push(concernView(concept.name, insert, options))
  return insert
}

/** The canvas view a pack brings, in the folder Concerns: its elements as
 *  the pack lays them out (need, requirements, scenarios, decisions,
 *  fitness functions in columns), and the elements it is bound to, inside
 *  what holds them, in a column on their left: the outermost containers
 *  there, each element below them where the model has it (relative to its
 *  parent). It lists and places every element it draws: one it listed
 *  without a place, or placed without listing, was laid out again the
 *  first time the view was opened. */
function concernView(name: string, insert: ConceptInsert, options: ConcernInsertOptions): DiagramView {
  const packNodes = Object.values(insert.nodes)
  const minX = Math.min(...packNodes.map((n) => n.x))
  const minY = Math.min(...packNodes.map((n) => n.y))
  const positions: DiagramView['positions'] = {}
  for (const n of packNodes) positions[n.id] = { x: n.x - minX, y: n.y - minY, width: n.width, height: n.height }
  const all = options.nodes ?? {}
  /** The element and what holds it, the outermost first. */
  const chain = (n: C4Node): C4Node[] => {
    const out = [n]
    for (let p = all[n.parentId ?? '']; p && !out.includes(p); p = all[p.parentId ?? '']) out.unshift(p)
    return out
  }
  const chains = options.elements.map((e) => chain(all[e.id] ?? e))
  const roots = [...new Map(chains.map((c) => [c[0].id, c[0]])).values()]
  const width = Math.max(0, ...roots.map((r) => r.width))
  let y = 0
  for (const r of roots) {
    positions[r.id] = { x: -width - VIEW_COLUMN_GAP * 2, y, width: r.width, height: r.height }
    y += r.height + VIEW_ROW_GAP
  }
  const held = chains.flatMap((c) => c.slice(1))
  for (const n of held) positions[n.id] = { x: n.x, y: n.y, width: n.width, height: n.height }
  return {
    id: options.newId(),
    name: uniqueName(name, new Set(options.takenNames?.views ?? [])),
    kind: 'static',
    folder: CONCERN_VIEWS_FOLDER,
    nodeIds: [...new Set([...packNodes.map((n) => n.id), ...roots.map((r) => r.id), ...held.map((n) => n.id)])],
    positions,
  }
}

/** The requirements the answers bring, by label: what the import dialog
 *  shows before the import. */
export function requirementsFor(concept: HubConcept, answers: Record<string, string>): string[] {
  const values = resolveParamValues(concept.templateParams, answers)
  const texts = answerTexts(concept.templateParams, values)
  return pickVariant(concept, values).nodes
    .filter((n) => n.type === 'requirement')
    .map((n) => String(n.label ?? '').replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, k: string) => texts[k] ?? ''))
}

/** What each answer reads as in the pack's texts: a chosen option's label,
 *  free text as it is. The values pick the variant; the labels fill it. */
export function answerTexts(params: TemplateParam[] | undefined, values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    const option = params?.find((p) => p.key === key)?.options?.find((o) => o.value === value)
    return [key, option?.label ?? value]
  }))
}

// ─── Validation of a pack in the catalogue ───────────────────────────────────

/** What is wrong with a concern pack's file: a trigger that does not run, no
 *  question, answers its elements name that no question offers, and a slice
 *  that is not connected (each requirement derives from the need and is
 *  verified by a scenario, each fitness function implements an ADR marked
 *  with the concern). */
export function concernPackProblems(doc: HubRadicalDoc): string[] {
  const meta = doc.hub
  const errors: string[] = []
  const concern = meta.concern
  if (!concern?.id || !concern.trigger || !concern.why) return ['hub.concern needs id, trigger and why']
  if (!/^\s*LIST\s+(NODES|RELATIONS)\b/i.test(concern.trigger)) errors.push('hub.concern.trigger must be a LIST NODES or LIST RELATIONS query')
  try { runModelQuery(concern.trigger, { nodes: {}, relations: {} }) } catch (error) {
    errors.push(`hub.concern.trigger does not run: ${(error as Error).message}`)
  }
  errors.push(...scopeProblems(concern.scope, concern.scopeAnswers, meta.templateParams))
  for (const p of meta.templateParams ?? []) {
    for (const [key, values] of Object.entries(p.scopeWhen ?? {})) {
      const q = concern.scope?.questions.find((x) => x.key === key)
      if (!q) { errors.push(`question ${p.key}: scopeWhen names ${key}, which is no scope question of the group`); continue }
      for (const v of values) if (!q.options.some((o) => o.value === v)) errors.push(`question ${p.key}: scopeWhen ${key} = "${v}" is none of its answers`)
    }
  }
  if (!CONCERN_GROUPS.some((g) => g.id === concern.group)) errors.push(`hub.concern.group must be one of ${CONCERN_GROUPS.map((g) => g.id).join(', ')}`)
  const params = meta.templateParams ?? []
  const questions = params.filter((p) => p.options?.length)
  if (questions.length < 3) errors.push(`a concern pack asks at least three questions with options (it asks ${questions.length})`)
  for (const q of questions) {
    for (const o of q.options!) if (!o.description?.trim()) errors.push(`question ${q.key}: option "${o.value}" does not say what it means and when to pick it`)
  }
  const sources = meta.sources ?? []
  if (sources.length < 2) errors.push(`a concern pack names at least two sources (it names ${sources.length})`)
  for (const src of sources) if (!src.title?.trim() || !/^https?:\/\//.test(src.url ?? '')) errors.push(`source "${src.title ?? ''}" needs a title and an http(s) link`)
  const nodes = doc.nodes
  for (const n of nodes) {
    for (const [key, values] of Object.entries((n[HUB_WHEN_KEY] as Record<string, string[]> | undefined) ?? {})) {
      const param = params.find((p) => p.key === key)
      if (!param?.options) { errors.push(`node "${n.id}": hubWhen names ${key}, which is no question with options`); continue }
      for (const v of values) if (!param.options.some((o) => o.value === v)) errors.push(`node "${n.id}": hubWhen ${key} = "${v}" is none of its options`)
    }
  }
  const rels = doc.relations ?? []
  const has = (type: string, from: string, to?: string): boolean =>
    rels.some((r) => r.relationType === type && r.sourceId === from && (to === undefined || r.targetId === to))
  const into = (type: string, to: string): boolean => rels.some((r) => r.relationType === type && r.targetId === to)
  const ofType = (type: string) => nodes.filter((n) => n.type === type)
  const needs = ofType('need')
  if (needs.length !== 1) errors.push('a concern pack holds exactly one need')
  const adrs = ofType('adr')
  if (!adrs.length) errors.push('a concern pack holds an ADR')
  for (const a of adrs) if (a[CONCERN_KEY] !== concern.id) errors.push(`ADR "${a.id}" is not marked with the concern "${concern.id}"`)
  for (const r of ofType('requirement')) {
    if (!needs.some((need) => has('derives', r.id as string, need.id as string))) errors.push(`requirement "${r.id}" derives from no need of the pack`)
    if (!into('verifies', r.id as string)) errors.push(`requirement "${r.id}" is verified by no scenario`)
  }
  for (const f of ofType('fitness-fn')) {
    if (!adrs.some((a) => has('implements', f.id as string, a.id as string))) errors.push(`fitness function "${f.id}" implements no ADR of the pack`)
    const text = String(f.description ?? '')
    if (!/^Tool: \S/m.test(text)) errors.push(`fitness function "${f.id}" names no tool (a "Tool: …" line in its description)`)
    if (!/```[\s\S]+?```/.test(text)) errors.push(`fitness function "${f.id}" carries no snippet to copy (a fenced block in its description)`)
  }
  for (const s of ofType('scenario')) if (!has('verifies', s.id as string)) errors.push(`scenario "${s.id}" verifies nothing`)
  errors.push(...textProblems(doc))
  errors.push(...variantProblems(doc))
  return errors
}

const TOKENS = /\{\{([A-Z0-9_]+)\}\}/g

/** Every string a pack's elements and hub block hold, with where it is. */
function packTexts(doc: HubRadicalDoc): Array<{ where: string; text: string }> {
  const out: Array<{ where: string; text: string }> = [{ where: 'hub.description', text: doc.hub.description ?? '' }]
  for (const n of doc.nodes) for (const [key, value] of Object.entries(n)) {
    if (typeof value === 'string' && key !== 'id' && key !== 'type') out.push({ where: `node "${n.id}" ${key}`, text: value })
  }
  return out
}

/** What is wrong in the texts: a `{{KEY}}` naming no question or detail, a
 *  detail no text uses, a token in an option (an option's label fills the
 *  texts and its description is shown as written, so neither is filled), a
 *  snippet that hard-codes a detail's value beside a `# KEY` comment, and an
 *  EARS clause that repeats the keyword the sentence adds ("While while…"). */
function textProblems(doc: HubRadicalDoc): string[] {
  const errors: string[] = []
  const params = doc.hub.templateParams ?? []
  const keys = new Set(params.map((p) => p.key))
  const used = new Set<string>()
  for (const { where, text } of packTexts(doc)) {
    for (const m of text.matchAll(TOKENS)) {
      used.add(m[1])
      if (!keys.has(m[1])) errors.push(`${where}: {{${m[1]}}} names no question or detail of the pack`)
    }
  }
  for (const p of params) {
    if (!p.options?.length && !used.has(p.key)) errors.push(`detail ${p.key} is asked but no text uses {{${p.key}}}`)
    for (const o of p.options ?? []) {
      if (/\{\{/.test(o.label)) errors.push(`question ${p.key}: option "${o.value}" has {{…}} in its label; a label fills the texts and is not filled itself`)
      if (/\{\{/.test(o.description ?? '')) errors.push(`question ${p.key}: option "${o.value}" has {{…}} in its description; the wizard shows it as written`)
    }
  }
  for (const n of doc.nodes) {
    if (n.type === 'fitness-fn') {
      for (const line of String(n.description ?? '').split('\n')) {
        const m = line.match(/(?:#|\/\/|--)\s*([A-Z][A-Z0-9_]+)\b/)
        if (m && keys.has(m[1]) && !line.includes(`{{${m[1]}}}`)) errors.push(`fitness function "${n.id}": a line names ${m[1]} in a comment but hard-codes its value; use {{${m[1]}}}: ${line.trim()}`)
      }
    }
    if (n.type === 'requirement') {
      for (const [key, word] of [['precondition', 'while'], ['trigger', 'when'], ['unwanted_condition', 'if']] as const) {
        const text = n[key]
        if (typeof text === 'string' && new RegExp(`^\\s*${word}\\b`, 'i').test(text)) errors.push(`requirement "${n.id}": ${key} starts with "${word}", which the EARS sentence adds itself`)
      }
    }
  }
  return errors
}

/** Every combination of the answers to the questions with options. */
export function answerCombinations(params: Array<{ key: string; options?: Array<{ value: string }> }>): Array<Record<string, string>> {
  return params.filter((p) => p.options?.length).reduce<Array<Record<string, string>>>(
    (all, p) => all.flatMap((answers) => p.options!.map((o) => ({ ...answers, [p.key]: o.value }))),
    [{}],
  )
}

/** What is wrong across the answers: an option no element is imported for
 *  and no decision names, and a fitness function imported with none of the
 *  ADRs it implements. */
function variantProblems(doc: HubRadicalDoc): string[] {
  const errors: string[] = []
  const params = doc.hub.templateParams ?? []
  const nodes = doc.nodes
  const rels = doc.relations ?? []
  const adrDecisions = nodes.filter((n) => n.type === 'adr').map((n) => String(n.decision ?? ''))
  for (const p of params) {
    if (!p.options?.length) continue
    const named = adrDecisions.some((d) => d.includes(`{{${p.key}}}`))
    for (const o of p.options) {
      const imports = nodes.some((n) => ((n[HUB_WHEN_KEY] as Record<string, string[]> | undefined)?.[p.key] ?? []).includes(o.value))
      if (!imports && !named) errors.push(`question ${p.key}: option "${o.value}" decides nothing: no element is imported for it and no decision names {{${p.key}}}`)
    }
  }
  const byId = Object.fromEntries(nodes.map((n) => [n.id as string, n]))
  const combinations = answerCombinations(params)
  for (const f of nodes.filter((n) => n.type === 'fitness-fn')) {
    const adrs = rels.filter((r) => r.relationType === 'implements' && r.sourceId === f.id).map((r) => byId[r.targetId as string]).filter(Boolean)
    const orphan = combinations.find((values) => picked(f, values) && !adrs.some((a) => picked(a, values)))
    if (orphan) errors.push(`fitness function "${f.id}" is imported with none of the decisions it implements for ${JSON.stringify(orphan)}`)
  }
  return errors
}
