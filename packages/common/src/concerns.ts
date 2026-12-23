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
import { applyTemplateParams, buildConceptInsert, resolveParamValues, type ConceptInsert, type ConceptInsertOptions } from './hubImport'
import type { Metamodel } from './metamodel'
import { fullScopeAnswers, inScope, scopeProblems, whyOff, type ScopeAnswers } from './concernScope'
import { RADICAL_METAMODEL_NAME } from './metamodel/presets/governance'

/** What the check and the dialogs need of a pack: its hub block. */
export type ConcernPack = Pick<HubConceptMeta, 'id' | 'name' | 'description' | 'requiredMetamodel' | 'sources'> & {
  concern: ConcernMeta
  templateParams?: TemplateParam[]
}

/** The groups of concern packs, each with the ISO/IEC 25010 characteristics
 *  it serves. ADR The Hub holds best practices, switched on by a project
 *  profile. */
export const CONCERN_GROUPS = [
  { id: 'delivery', label: 'Code & Delivery', description: 'How a change is written, checked and brought to the people who use it.', iso: ['Maintainability', 'Reliability'] },
  { id: 'security', label: 'Security', description: 'Who may do what, and how the system is kept safe from leaks and abuse.', iso: ['Security'] },
  { id: 'data', label: 'Data', description: 'What is kept, for how long, who touched it, and how it is brought back.', iso: ['Security', 'Reliability'] },
  { id: 'operations', label: 'Operations', description: 'How it keeps running, answers fast and tells you when it does not.', iso: ['Reliability', 'Performance efficiency'] },
  { id: 'interface', label: 'API & Interface', description: 'What others build on and what people use: the API contract, and pages that are easy to use and open to everyone.', iso: ['Compatibility', 'Interaction capability'] },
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

/** A pack's question as an agent reads it: key, question, answers, default. */
export function askLine(q: TemplateParam): string {
  const options = q.options?.length ? ` [${q.options.map((o) => `${o.value} = ${o.label}`).join('; ')}]` : ''
  const start = q.defaultValue ? ` (default ${q.defaultValue})` : q.optional ? ' (the user\'s own words, never yours; may be left out)' : q.blank ? ' (the user\'s own words, never yours: propose nothing they did not say; left out, the decision comes in as proposed and the concern stays open)' : ''
  return `${q.key}: ${q.label}${options}${start}`
}

/** The questions with no default (`blank`) that the answers leave empty,
 *  those that may stay so (`optional`) aside: while there is one, the decision is not made. */
export const unanswered = (params: TemplateParam[] | undefined, answers: Record<string, string>): TemplateParam[] =>
  (params ?? []).filter((p) => p.blank && !p.optional && ['', p.blank].includes((answers[p.key] ?? '').trim()))

/** The status a pack's decision comes in with: accepted once every question is answered. */
export const decisionStatus = (params: TemplateParam[] | undefined, answers: Record<string, string>): 'accepted' | 'proposed' =>
  unanswered(params, answers).length ? 'proposed' : 'accepted'

/** Why a pack is not brought in again, or null: its decision is in the
 *  model already, proposed, and waits for its answer. */
export function alreadyProposed(pack: Pick<ConcernPack, 'name' | 'concern' | 'templateParams'>, nodes: Record<string, C4Node>): string | null {
  if (!pack.templateParams?.some((p) => p.blank)) return null
  const adr = Object.values(nodes).find((n) => n.type === 'adr' && prop(n, 'status') === 'proposed' && concernsOf(n).includes(pack.concern.id))
  return adr ? `the model has the decision of ${pack.name} already, proposed: ADR "${adr.label}" (${adr.id}). Write the person's answer into it and set its status to accepted, instead of importing the pack again` : null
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

/** Whether a pack is on for the project's profile (check.json's `profile`):
 *  its rule on the answers, those not given at their defaults. Without a
 *  profile every pack is. */
export const packIsOn = (pack: Pick<ConcernPack, 'concern'>, profile: ScopeAnswers | undefined): boolean =>
  !profile || inScope(pack.concern.scope, profile)

/** The project profile in words, for an agent: its answers with the packs
 *  they switch off and what would switch those on, or without a profile its
 *  questions (`ask`: only when a concern is open, else there is nothing to
 *  ask them for). */
export function profileLines(packs: ConcernPack[], profile: ScopeAnswers | undefined, ask: boolean): string[] {
  const questions = packs.find((p) => p.concern.scope)?.concern.scope?.questions ?? []
  if (!questions.length) return []
  if (!profile) {
    return ask ? [
      `The model has no project profile (check.json), so every pack whose trigger finds something is listed below, also those a project of this kind does not need. Ask the user these questions and save the answers with set_project_profile:`,
      ...questions.map((q) => `- ${q.key}: ${q.label} [${q.options.map((o) => `${o.value} = ${o.label}`).join('; ')}] (default ${q.default})`),
    ] : []
  }
  const full = fullScopeAnswers(questions, profile)
  const off = packs.filter((p) => !packIsOn(p, full))
  return [
    `Project profile: ${questions.map((q) => `${q.key} = ${full[q.key]} (${q.options.find((o) => o.value === full[q.key])!.label})`).join(', ')}. ${packs.length - off.length} of the Hub's ${packs.length} packs are on: ${packs.filter((p) => !off.includes(p)).map((p) => p.name).join(', ')}.`,
    ...(off.length ? ['Off, and when each would be on:', ...off.map((p) => `- ${p.name}: ${whyOff(p.concern.scope, full)}`)] : []),
  ]
}

/** Adds `value` to the list `key` has in `map`. */
function addTo<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key)
  if (list) list.push(value); else map.set(key, [value])
}

/** The ADRs by the concern they are marked with. */
function adrsByConcern(nodes: Record<string, C4Node>): Map<string, C4Node[]> {
  const out = new Map<string, C4Node[]>()
  for (const n of Object.values(nodes)) if (n.type === 'adr') for (const concern of concernsOf(n)) addTo(out, concern, n)
  return out
}

/** The concerns whose mark on an ADR counts for the pack: its own and those
 *  of the packs it took the place of. */
const marksOf = (pack: Pick<ConcernPack, 'concern'>): string[] => [pack.concern.id, ...(pack.concern.formerly ?? [])]

/** Whether an ADR's mark counts for the pack. One that records concerns as
 *  not needed speaks of those it names: that an older pack was not needed
 *  says nothing of the practice that took its place. */
export const marksPack = (adr: C4Node, pack: Pick<ConcernPack, 'concern'>): boolean => {
  const marks = prop(adr, CONCERN_OUTCOME_KEY) === 'not-needed' ? [pack.concern.id] : marksOf(pack)
  return concernsOf(adr).some((c) => marks.includes(c))
}

/** The packs the ids of a link name, each once: an id the Hub no longer has
 *  is the pack that took its place, and one nothing took the place of is
 *  `gone`, in words ("eu dora"). */
export function linkedPacks<T extends Pick<HubConceptMeta, 'id' | 'concern'>>(ids: string[], packs: T[]): { found: T[]; gone: string[] } {
  const found = new Set<T>()
  const gone = new Set<string>()
  for (const id of ids) {
    const old = id.replace(/^concern-/, '')
    const pack = packs.find((p) => p.id === id) ?? packs.find((p) => p.concern?.formerly?.includes(old))
    if (pack) found.add(pack); else gone.add(old.replace(/-/g, ' '))
  }
  return { found: [...found], gone: [...gone] }
}

/** What a link named that the Hub no longer has, as a sentence. */
export const goneFromHub = (gone: string[]): string =>
  gone.length ? `The Hub no longer has ${gone.map((g) => `“${g}”`).join(', ')}.` : ''

/** The pack's decision, where the model has one already: an ADR marked with
 *  its concern that is accepted, else one still proposed. */
export function decisionMade(pack: Pick<ConcernPack, 'concern'>, nodes: Record<string, C4Node>): C4Node | undefined {
  const marked = Object.values(nodes).filter((n) => n.type === 'adr' && marksPack(n, pack))
  return ['accepted', 'proposed'].map((status) => marked.find((n) => prop(n, 'status') === status)).find(Boolean)
}

/** The relations that make an accepted decision of the pack, already in the
 *  model, cover `elements` too: from the ADR and the fitness functions that
 *  implement it to each it does not constrain yet. Null when the model has no
 *  such decision, and for an ADR that settles several concerns at once or
 *  records them as not needed ("Concerns not needed"). Brought in again instead, the pack stood in the
 *  model twice, its rules with it. `wanted`, the decision the person's own
 *  answers make (decisionText), asks for one that says the same: null when
 *  the model decided otherwise, for other elements. */
export function coverWithDecision(pack: Pick<ConcernPack, 'concern'>, elements: string[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, wanted?: string): { adr: C4Node; rules: string[]; relations: Array<Omit<C4Relation, 'id'>> } | null {
  const adr = Object.values(nodes).find((n) => (wanted === undefined || prop(n, 'decision') === wanted) && n.type === 'adr' && prop(n, 'status') === 'accepted' && prop(n, CONCERN_OUTCOME_KEY) !== 'not-needed' && concernsOf(n).join() === pack.concern.id)
  if (!adr) return null
  const all = Object.values(relations)
  const rules = all.filter((r) => r.relationType === 'implements' && r.targetId === adr.id && nodes[r.sourceId]?.type === 'fitness-fn').map((r) => r.sourceId)
  const there = new Set(all.filter((r) => r.relationType === 'constrains').map((r) => `${r.sourceId} ${r.targetId}`))
  return {
    adr,
    rules,
    relations: [adr.id, ...rules].flatMap((sourceId) => elements.filter((el) => !there.has(`${sourceId} ${el}`)).map((targetId) => ({ sourceId, targetId, relationType: 'constrains' }))),
  }
}

/** Whether `id`, or an element that contains it, is in `settled`. */
function within(id: string, settled: Set<string>, nodes: Record<string, C4Node>): boolean {
  for (let cur: string | undefined = id; cur; cur = nodes[cur]?.parentId) if (settled.has(cur)) return true
  return false
}

/** Where the model stands on each pack that is on for the project's profile
 *  and whose trigger finds something. */
export function concernStatuses(packs: ConcernPack[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, profile?: ScopeAnswers): ConcernStatus[] {
  const out: ConcernStatus[] = []
  // The ADRs by concern, and what each constrains: once for all the packs,
  // not for each.
  const adrsBy = adrsByConcern(nodes)
  const constrained = new Map<string, string[]>()
  for (const r of Object.values(relations)) if (r.relationType === 'constrains') addTo(constrained, r.sourceId, r.targetId)
  const asked = new Map<string, Array<Record<string, unknown>>>()
  for (const pack of packs) {
    if (!packIsOn(pack, profile)) continue
    const targets = concernTargets(pack, nodes, relations, asked)
    if (!targets.length) continue
    // An ADR of a pack this one took the place of settles it too.
    const marked = [...new Set(marksOf(pack).flatMap((id) => adrsBy.get(id) ?? []))].filter((n) => marksPack(n, pack))
    const settled = new Set(marked.filter((n) => prop(n, 'status') === 'accepted').flatMap((n) => constrained.get(n.id) ?? []))
    out.push({ pack, targets, open: targets.filter((id) => !within(id, settled, nodes)), pending: marked.filter((n) => prop(n, 'status') === 'proposed') })
  }
  return out
}

/** The concerns the model raises that are not settled: the packs whose
 *  trigger finds an element no accepted ADR marked with the concern
 *  constrains. What the check's concern-unaddressed reports, and what
 *  Forge's Review stage asks about. None while the metamodel gives an ADR
 *  no concern to mark. */
export function openConcerns(packs: ConcernPack[], nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined, profile?: ScopeAnswers): ConcernStatus[] {
  if (!holdsConcerns(metamodel)) return []
  return concernStatuses(packs, nodes, relations, profile).filter((s) => s.open.length)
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
      const pack = marked.length === 1 ? packs.find((p) => p.concern.id === marked[0] || p.concern.formerly?.includes(marked[0])) : undefined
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
    // The unit stands in the pack's texts: "80%" came in as "80%%".
    if (param.type === 'number' && value.trim() !== '' && !/^\d+(\.\d+)?$/.test(value.trim())) return `"${value}" is not a plain number, which ${key} asks for (its unit stands in the text): such as ${param.defaultValue || '10'}`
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

/** The pack with only the elements the answers pick, and the relations
 *  between them; hubWhen removed. */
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
  const relationTypes = [...new Set([...(concept.relations ?? []).map((r) => String(r.relationType)), 'constrains'])]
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
 *  functions constrain it, and it is something built (what can satisfy a
 *  requirement), not an entity or a requirement itself. */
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
}

/** The folder of the views concern packs bring. */
export const CONCERN_VIEWS_FOLDER = 'Concerns'
const VIEW_COLUMN_GAP = 60
const VIEW_ROW_GAP = 40

/** The part of a concern pack the answers pick, its texts filled, bound to
 *  `elements`: the ADR (dated today; accepted, or proposed while a question
 *  with no default is unanswered) and the fitness functions
 *  constrain each. No template record:
 *  the answers also chose the elements, which a later change of value would
 *  not. Throws when the metamodel cannot hold the pack, or the answers or
 *  an element do not fit. */
export function buildConcernInsert(concept: HubConcept, options: ConcernInsertOptions): ConceptInsert {
  const problem = metamodelProblem(concept, options.metamodel) ?? answersProblem(concept, options.answers)
    ?? options.elements.map((e) => bindProblem(e, options.metamodel)).find(Boolean) ?? null
  if (problem) throw new Error(problem)
  const values = resolveParamValues(concept.templateParams, options.answers)
  const insert = buildConceptInsert({ ...pickVariant(concept, values), templateParams: undefined }, {
    ...options,
    paramValues: answerTexts(concept.templateParams, values),
  })
  const bind = (relationType: string, sourceId: string, targetId: string): void => {
    const id = options.newId()
    insert.relations[id] = { id, sourceId, targetId, relationType }
  }
  for (const node of Object.values(insert.nodes)) {
    if (node.type === 'adr') Object.assign(node, { status: decisionStatus(concept.templateParams, values), ...(prop(node, 'date') ? {} : { date: options.today }) })
    for (const { id: elementId } of options.elements) {
      if (node.type === 'adr' || node.type === 'fitness-fn') bind('constrains', node.id, elementId)
    }
  }
  insert.views.push(concernView(concept.name, insert, options))
  return insert
}

/** The canvas view a pack brings, in the folder Concerns: its elements as
 *  the pack lays them out (the decision, its fitness functions beside it),
 *  and the elements it is bound to, inside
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

/** What is left to do so that each rule a pack brought in is checked, for
 *  the agent or person who imported it: the numbers the repository has to
 *  measure, the tests to bind, the reviews a person makes. */
export function leftToCheck(nodes: Record<string, C4Node>): string[] {
  const rules = Object.values(nodes).filter((n) => n.type === 'fitness-fn')
  const conditions = (n: C4Node): string => prop(n, 'metrics').split('\n').filter((line) => !line.startsWith('review(')).join(' and ')
  const list = (of: C4Node[], line: (n: C4Node) => string): string[] => of.map((n) => `  - ${line(n)}`)
  const measured = rules.filter((n) => prop(n, 'metrics') && prop(n, 'measure'))
  const reviewed = rules.filter((n) => /^review\(/m.test(prop(n, 'metrics')))
  const counted = rules.filter((n) => prop(n, 'metrics') && !measured.includes(n) && prop(n, 'invocation') !== 'manual')
  const tested = rules.filter((n) => !prop(n, 'metrics'))
  return [
    ...(measured.length ? ['Measured by a built-in sensor, once radical sense runs:', ...list(measured, (n) => `${n.label}: ${prop(n, 'measure')}`)] : []),
    ...(counted.length ? [
      'To measure. Where the rule\'s description gives a radical sense sarif command, no script is needed: name it in .radical/sensors/sensors.json ({ "sensors": { "<name>": { "adapter": "sarif", "args": ["<file>", "--metric", "…"] } } }) and in the rule\'s measure. Else each with a script of the repository that counts what the rule\'s description says and writes the number under the name below. Name the script in .radical/sensors/sensors.json ({ "sensors": { "<name>": { "command": "…" } } }) and in the rule\'s measure; it writes to the metricsOut of its --context: { "format": "radical-metrics", "version": 1, "source": "<name>", "at": "<ISO time>", "measurements": [{ "metric": "…", "value": 0, "unit": "…" }] }. Try it once on something that breaks the rule. Or change the condition to the metric of a sensor the repository has:',
      ...list(counted, (n) => `${n.label}: ${conditions(n)}`)] : []),
    ...(tested.length ? ['To test: write the test the rule describes and bind it with set_verification:', ...list(tested, (n) => `${n.label} (${n.id})`)] : []),
    ...(reviewed.length ? ['For a person, who records it with radical sense review "<name>" --passed --by <who>:', ...list(reviewed, (n) => `${n.label}: every ${prop(n, 'every') || prop(n, 'max_age')}`)] : []),
  ]
}

/** What each answer reads as in the pack's texts: a chosen option's label,
 *  free text as it is. The values pick the variant; the labels fill it. */
export function answerTexts(params: TemplateParam[] | undefined, values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    const option = params?.find((p) => p.key === key)?.options?.find((o) => o.value === value)
    return [key, option?.label ?? value]
  }))
}

/** The decision a pack comes in with for these answers. */
export function decisionText(concept: HubConcept, answers: Record<string, string>): string {
  const values = resolveParamValues(concept.templateParams, answers)
  const filled = applyTemplateParams(pickVariant(concept, values), answerTexts(concept.templateParams, values))
  const adr = filled.nodes.find((n) => n.type === 'adr')
  return typeof adr?.decision === 'string' ? adr.decision.trim() : ''
}

// ─── Validation of a pack in the catalogue ───────────────────────────────────

/** The upper limits of a pack: what one screen holds. Never raised to let
 *  a pack grow. A question is one to weigh; an empty place (`blank`), where
 *  the team only writes down what it has, counts apart. ADR The Hub holds best practices, switched on by a project
 *  profile. */
export const PACK_LIMITS = { questions: 2, blanks: 7, decisions: 1, rules: 3, label: 28, decision: 320, rule: 260, measured: 420 } as const

/** What starts the paragraph of a rule's description that says how it is measured. */
export const MEASURED_BY = 'Measured by: '

type PackNode = HubRadicalDoc['nodes'][number]
/** The answers an element of a pack is imported for (hubWhen). */
const whenOf = (n: PackNode): Record<string, string[]> => (n[HUB_WHEN_KEY] as Record<string, string[]> | undefined) ?? {}

/** What is wrong with a concern pack's file: no group, profile rule or
 *  source, a trigger that does not run, texts that name no question, a rule
 *  that does not say how it is measured, and anything over the limits
 *  (PACK_LIMITS). */
export function concernPackProblems(doc: HubRadicalDoc): string[] {
  const concern = doc.hub.concern
  if (!concern?.id || !concern.trigger || !concern.why) return ['hub.concern needs id, trigger and why']
  return [
    ...triggerProblems(concern.trigger),
    ...scopeProblems(concern.scope, concern.scopeAnswers, doc.hub.templateParams),
    ...(CONCERN_GROUPS.some((g) => g.id === concern.group) ? [] : [`hub.concern.group must be one of ${CONCERN_GROUPS.map((g) => g.id).join(', ')}`]),
    ...questionProblems(doc.hub.templateParams ?? []),
    ...sourceProblems(doc.hub.sources ?? []),
    ...doc.nodes.flatMap((n) => elementProblems(n, doc.hub.templateParams ?? [])),
    ...decisionProblems(doc, concern.id),
    ...ruleProblems(doc),
    ...uncheckedNumbers(doc),
    ...textProblems(doc),
  ]
}

function triggerProblems(trigger: string): string[] {
  const errors = /^\s*LIST\s+(NODES|RELATIONS)\b/i.test(trigger) ? [] : ['hub.concern.trigger must be a LIST NODES or LIST RELATIONS query']
  try { runModelQuery(trigger, { nodes: {}, relations: {} }) } catch (error) {
    errors.push(`hub.concern.trigger does not run: ${(error as Error).message}`)
  }
  return errors
}

/** What a question starts at: a default, or an empty place that says what belongs there. */
function startProblems(q: TemplateParam): string[] {
  if (!q.blank) return q.defaultValue ? [] : [`question ${q.key} has neither a default nor what its empty place reads (blank)`]
  return [
    ...(q.defaultValue || q.options?.length ? [`question ${q.key}: an empty place (blank) has no default and no options`] : []),
    ...(q.hint?.trim() ? [] : [`question ${q.key}: an empty place (blank) says in its hint what belongs there`]),
  ]
}

function questionProblems(params: TemplateParam[]): string[] {
  const blanks = params.filter((p) => p.blank).length
  const asked = params.length - blanks
  const errors = [
    ...(asked > PACK_LIMITS.questions ? [`a concern pack asks at most ${PACK_LIMITS.questions} questions (it asks ${asked})`] : []),
    ...(blanks > PACK_LIMITS.blanks ? [`a concern pack has at most ${PACK_LIMITS.blanks} empty places (it has ${blanks})`] : []),
  ]
  for (const q of params) errors.push(...startProblems(q))
  for (const q of params) for (const o of q.options ?? []) {
    if (!o.description?.trim()) errors.push(`question ${q.key}: option "${o.value}" does not say what it means and when to pick it`)
  }
  return errors
}

function sourceProblems(sources: NonNullable<HubRadicalDoc['hub']['sources']>): string[] {
  if (!sources.length) return ['a concern pack names a source']
  return sources.filter((src) => !src.title?.trim() || !/^https?:\/\//.test(src.url ?? '')).map((src) => `source "${src.title ?? ''}" needs a title and an http(s) link`)
}

/** An element of a type a pack does not hold, or imported for answers no question has. */
function elementProblems(n: PackNode, params: TemplateParam[]): string[] {
  const errors = n.type === 'adr' || n.type === 'fitness-fn' ? [] : [`node "${n.id}" is a ${String(n.type)}: a pack holds a decision and the fitness functions that check it`]
  const label = String(n.label ?? '')
  if (label.length > PACK_LIMITS.label) errors.push(`node "${n.id}": the label has ${label.length} characters, over ${PACK_LIMITS.label}, and is cut off on the canvas`)
  for (const [key, values] of Object.entries(whenOf(n))) {
    const options = params.find((p) => p.key === key)?.options
    if (!options) { errors.push(`node "${n.id}": hubWhen names ${key}, which is no question with options`); continue }
    for (const v of values) if (!options.some((o) => o.value === v)) errors.push(`node "${n.id}": hubWhen ${key} = "${v}" is none of its options`)
  }
  return errors
}

function decisionProblems(doc: HubRadicalDoc, concern: string): string[] {
  const adrs = doc.nodes.filter((n) => n.type === 'adr')
  const errors = adrs.length === PACK_LIMITS.decisions ? [] : [`a concern pack holds one decision (it holds ${adrs.length})`]
  for (const a of adrs) {
    if (a[CONCERN_KEY] !== concern) errors.push(`ADR "${a.id}" is not marked with the concern "${concern}"`)
    const length = String(a.decision ?? '').length
    if (length > PACK_LIMITS.decision) errors.push(`ADR "${a.id}": the decision has ${length} characters, over ${PACK_LIMITS.decision}`)
  }
  return errors
}

function ruleProblems(doc: HubRadicalDoc): string[] {
  const errors: string[] = []
  const rules = doc.nodes.filter((n) => n.type === 'fitness-fn')
  const counts = answerCombinations(doc.hub.templateParams ?? []).map((values) => rules.filter((f) => picked(f, values)).length)
  if (Math.max(...counts) > PACK_LIMITS.rules) errors.push(`a concern pack holds at most ${PACK_LIMITS.rules} rules for any answers (it holds ${Math.max(...counts)})`)
  if (Math.min(...counts) < 1) errors.push('a concern pack holds a rule for any answers')
  const adrs = new Set(doc.nodes.filter((n) => n.type === 'adr').map((n) => n.id))
  for (const f of rules) {
    if (!(doc.relations ?? []).some((r) => r.relationType === 'implements' && r.sourceId === f.id && adrs.has(r.targetId))) errors.push(`fitness function "${f.id}" implements no ADR of the pack`)
    const [rule, measured = ''] = String(f.description ?? '').split(`\n\n${MEASURED_BY}`)
    if (!measured.trim()) errors.push(`fitness function "${f.id}" does not say how it is measured (a "${MEASURED_BY.trim()}" paragraph in its description)`)
    if (rule.length > PACK_LIMITS.rule) errors.push(`fitness function "${f.id}": the rule has ${rule.length} characters, over ${PACK_LIMITS.rule}`)
    if (measured.length > PACK_LIMITS.measured) errors.push(`fitness function "${f.id}": how it is measured takes ${measured.length} characters, over ${PACK_LIMITS.measured}`)
  }
  return errors
}

/** A number the pack asks for that no rule holds the project to: the
 *  decision promises it, and nothing would say that it is broken. */
function uncheckedNumbers(doc: HubRadicalDoc): string[] {
  const rules = doc.nodes.filter((n) => n.type === 'fitness-fn').map((f) => `${String(f.description ?? '').split(`\n\n${MEASURED_BY}`)[0]} ${String(f.metrics ?? '')}`)
  return (doc.hub.templateParams ?? []).filter((q) => q.type === 'number' && !rules.some((r) => r.includes(`{{${q.key}}}`)))
    .map((q) => `question ${q.key} asks for a number that no rule checks`)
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

/** What is wrong in the texts: a `{{KEY}}` naming no question, a question
 *  no text or element uses, a token in an option (its label fills the texts
 *  and its description is shown as written, so neither is filled). */
function textProblems(doc: HubRadicalDoc): string[] {
  const errors: string[] = []
  const params = doc.hub.templateParams ?? []
  const keys = new Set(params.map((p) => p.key))
  const used = new Set<string>()
  for (const { where, text } of packTexts(doc)) {
    for (const m of text.matchAll(TOKENS)) {
      used.add(m[1])
      if (!keys.has(m[1])) errors.push(`${where}: {{${m[1]}}} names no question of the pack`)
    }
  }
  for (const p of params) errors.push(...usageProblems(p, used.has(p.key), doc.nodes))
  return errors
}

/** A question nothing uses, and a token in one of its options. */
function usageProblems(p: TemplateParam, inTexts: boolean, nodes: PackNode[]): string[] {
  if (!p.options?.length) return inTexts ? [] : [`question ${p.key}: no text uses {{${p.key}}}`]
  const errors = inTexts || nodes.some((n) => whenOf(n)[p.key]) ? [] : [`question ${p.key} decides nothing: no text uses {{${p.key}}} and no element is imported for an answer`]
  for (const o of p.options) {
    if (o.label.includes('{{')) errors.push(`question ${p.key}: option "${o.value}" has {{…}} in its label; a label fills the texts and is not filled itself`)
    if (o.description?.includes('{{')) errors.push(`question ${p.key}: option "${o.value}" has {{…}} in its description; the wizard shows it as written`)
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
