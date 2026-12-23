// ─── Hub concept → DiagramData ───────────────────────────────────────────────
//
// Turns a catalogue concept (the raw `nodes` / `relations` arrays of
// its .radical file) into a self-contained `DiagramData` the embedded viewer can
// `loadDiagram()`. Ids are kept as-is (there is no model to collide with), the
// governance metamodel is attached so ADR / requirement / fitness-fn nodes
// render with their full property sets, and synthetic views (wiki, table, and
// for a concern pack its page) are provided so the viewer can switch presentation without any store
// mutations beyond `setActiveView`.

import type { C4Node, C4Relation, C4ElementType, DiagramData, DiagramSequence, DiagramView } from '@radical/common/c4'
import { NODE_SIZES, trimStepBackward } from '@radical/common/c4'
import { builtInGovernanceMetamodel } from '@radical/common/metamodel'
import { twinIds, type HubConcept, type TemplateParam } from '@radical/common/hubFormat'
import { resolveParamValues } from '@radical/common/hubImport'
import { answerTexts, decisionStatus, pickVariant } from '@radical/common/concerns'
import { scopeAnswersFor, type ScopeAnswers } from '@radical/common/concernScope'
import { conceptViewsToDiagram } from '@radical/ui/viewer'

export const HUB_WIKI_VIEW_ID = 'hub-wiki'
export const HUB_TABLE_VIEW_ID = 'hub-table'
/** The pack as one page (PackPage.tsx), which reads the pack, not the store. */
export const HUB_READ_VIEW_ID = 'hub-read'

export type HubViewKind = 'read' | 'canvas' | 'wiki' | 'table'

/** The views a concept can be shown in, in the order of its tabs. */
export const viewKindsOf = (concept: Pick<HubConcept, 'category'>): HubViewKind[] =>
  concept.category === 'concern' ? ['read', 'canvas', 'wiki', 'table'] : ['canvas', 'wiki', 'table']

/** View a concept opens in by default: a concern pack as its page, single-element governance concepts
 *  read best as a document page, multi-element bundles as a diagram. */
export function defaultViewKind(concept: HubConcept): HubViewKind {
  if (concept.category === 'concern') return 'read'
  if (concept.nodes.length > 1) return 'canvas'
  return concept.category === 'pattern' || concept.category === 'blueprint' ? 'canvas' : 'wiki'
}

export function viewIdForKind(kind: HubViewKind): string | null {
  if (kind === 'read') return HUB_READ_VIEW_ID
  if (kind === 'wiki') return HUB_WIKI_VIEW_ID
  if (kind === 'table') return HUB_TABLE_VIEW_ID
  return null
}

/** Mode a view belongs to. Pass the loaded views so the concept's own named
 *  wiki / table views are recognised (everything else is a canvas view). */
export function kindForViewId(viewId: string | null, views?: Record<string, DiagramView>): HubViewKind {
  if (viewId === HUB_READ_VIEW_ID) return 'read'
  if (viewId === HUB_WIKI_VIEW_ID) return 'wiki'
  if (viewId === HUB_TABLE_VIEW_ID) return 'table'
  const kind = viewId ? views?.[viewId]?.kind : undefined
  if (kind === 'wiki') return 'wiki'
  if (kind === 'table') return 'table'
  return 'canvas'
}

/** True for the viewer's synthetic views of the whole concept. */
export function isSyntheticViewId(viewId: string | null): boolean {
  return viewId === HUB_WIKI_VIEW_ID || viewId === HUB_TABLE_VIEW_ID || viewId === HUB_READ_VIEW_ID
}

/** Fill `{{KEY}}` placeholders with each parameter's default, or its hint, as
 *  plain text: a pack reads as a finished decision, and its questions, shown
 *  beside it, say what can be changed. A default that is one of a question's
 *  options reads as that option's label. Keys without either stay as the raw
 *  `{{KEY}}` token. */
export function substituteTemplateDefaults(str: string, params: TemplateParam[] | undefined): string {
  if (!params?.length) return str
  const defaults = new Map(params.map((p) => [p.key, p.options?.find((o) => o.value === p.defaultValue)?.label ?? p.defaultValue ?? p.blank ?? p.hint]))
  return str.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, key: string) => defaults.get(key) ?? m)
}

/** What a reader can answer beside the preview: all a concern pack asks, a
 *  number or a text too; of another concept the parameters with options. */
export function packQuestions(concept: HubConcept): TemplateParam[] {
  return (concept.templateParams ?? []).filter((p) => concept.category === 'concern' || p.options?.length)
}

/** The answers a concern pack opens with: what the project profile
 *  proposes, else each question's default, as Studio's wizard does. */
export function defaultAnswers(concept: HubConcept, profile?: ScopeAnswers): Record<string, string> {
  const proposed = profile ? scopeAnswersFor(concept.concern?.scopeAnswers, concept.concern?.scope?.questions, profile) : {}
  return Object.fromEntries(packQuestions(concept).map((p) => [p.key, proposed[p.key] ?? p.defaultValue ?? p.options?.[0].value ?? '']))
}

/** The pack as the answers make it, as Studio's concern wizard imports it:
 *  only the elements they pick, and each answer's words in place of the
 *  default, so the texts read with the answers. An element that comes in two
 *  forms keeps one id, so another answer changes it and adds nothing. */
export function answeredConcept(concept: HubConcept, answers: Record<string, string>): HubConcept {
  const values = resolveParamValues(concept.templateParams, answers)
  const texts = answerTexts(concept.templateParams, values)
  const picked = oneIdEach(pickVariant(concept, values), twinIds(concept.nodes))
  return {
    ...picked,
    nodes: picked.nodes.map((n) => (concept.category === 'concern' && n.type === 'adr' ? { ...n, status: decisionStatus(concept.templateParams, values) } : n)),
    templateParams: concept.templateParams?.map((p) => (values[p.key] === undefined ? p : { ...p, defaultValue: texts[p.key] })),
  }
}

/** The concept with every twin under the id of the first, once. */
function oneIdEach(concept: HubConcept, twins: Map<string, string>): HubConcept {
  if (!twins.size) return concept
  const id = (x: unknown): string => twins.get(String(x)) ?? String(x)
  const seen = new Set<string>()
  const once = <T extends Record<string, unknown>>(item: T, key: string): T[] => (seen.has(key) ? [] : (seen.add(key), [item]))
  return {
    ...concept,
    nodes: concept.nodes.flatMap((n) => once({ ...n, id: id(n.id) }, id(n.id))),
    relations: concept.relations?.flatMap((r) => once({ ...r, sourceId: id(r.sourceId), targetId: id(r.targetId) }, `${id(r.sourceId)} ${String(r.relationType)} ${id(r.targetId)}`)),
  }
}

/** Every variant of a concept at once, an element that comes in two forms once. */
export const everyVariant = (concept: HubConcept): HubConcept => oneIdEach(concept, twinIds(concept.nodes))

/** How many elements picking `value` for `key` would add to, and remove
 *  from, what the current answers bring in. */
export function answerDelta(concept: HubConcept, answers: Record<string, string>, key: string, value: string): { added: number; removed: number } {
  const ids = (a: Record<string, string>) => new Set(answeredConcept(concept, a).nodes.map((n) => String(n.id)))
  const now = ids(answers)
  const next = ids({ ...answers, [key]: value })
  let added = 0
  let removed = 0
  for (const id of next) if (!now.has(id)) added++
  for (const id of now) if (!next.has(id)) removed++
  return { added, removed }
}

/** Each of `views` stays where it was looking (`was`): the wiki on its page
 *  while that element is still in the pack, in its page mode, the table on
 *  its tab. An answer reloads the pack, and the wiki went back to the pack's
 *  first page, also for an answer that changed nothing. */
function lookingAt(views: DiagramView[], was: Record<string, DiagramView>, ids: Set<string>): void {
  for (const v of views) {
    const before = was[v.id]
    if (!before) continue
    if (before.wikiFocusId === null || (before.wikiFocusId && ids.has(before.wikiFocusId))) v.wikiFocusId = before.wikiFocusId
    if (before.wikiPageMode) v.wikiPageMode = before.wikiPageMode
    if (before.tableActiveTab) v.tableActiveTab = before.tableActiveTab
  }
}

/** `answers`: a concern pack's answers, to show only what they bring in
 *  (null or absent: every variant at once). `layoutFrom`: id of one of the
 *  concept's views whose stored positions replace the node coordinates — the Hub viewer runs in explore mode, where
 *  switching the active view deliberately keeps the current layout, so it
 *  reloads the concept laid out for the chosen view instead. `lookingAt`:
 *  the views as shown now, when other answers reload the pack: each stays
 *  on its page (lookingAt). */
export function conceptToDiagramData(concept: HubConcept, opts: { layoutFrom?: string | null; answers?: Record<string, string> | null; lookingAt?: Record<string, DiagramView> | null } = {}): DiagramData {
  concept = opts.answers ? answeredConcept(concept, opts.answers) : everyVariant(concept)
  const ids = new Set(concept.nodes.map((n) => String(n.id)))
  const params = concept.templateParams

  const nodes: C4Node[] = concept.nodes.map((raw) => {
    const type = ((raw.type as string) ?? 'component') as C4ElementType
    const size = NODE_SIZES[type] ?? { width: 200, height: 120 }
    const node: Record<string, unknown> = { ...raw }
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string') node[k] = substituteTemplateDefaults(v, params)
    }
    delete node.templateParams
    const parentId = typeof raw.parentId === 'string' && ids.has(raw.parentId) ? raw.parentId : undefined
    return {
      ...node,
      id: String(raw.id),
      type,
      label: (node.label as string) ?? concept.name,
      parentId,
      collapsed: Boolean(raw.collapsed),
      x: typeof raw.x === 'number' ? raw.x : 0,
      y: typeof raw.y === 'number' ? raw.y : 0,
      width: typeof raw.width === 'number' ? raw.width : size.width,
      height: typeof raw.height === 'number' ? raw.height : size.height,
    } as C4Node
  })

  const relations: C4Relation[] = (concept.relations ?? [])
    .filter((r) => ids.has(String(r.sourceId)) && ids.has(String(r.targetId)))
    .map((r, i) => ({
      id: typeof r.id === 'string' ? r.id : `${concept.id}-rel-${i}`,
      sourceId: String(r.sourceId),
      targetId: String(r.targetId),
      label: typeof r.label === 'string' ? substituteTemplateDefaults(r.label, params) : undefined,
      technology: typeof r.technology === 'string' ? r.technology : undefined,
      relationType: typeof r.relationType === 'string' ? r.relationType : undefined,
    }))

  const relIds = new Set(relations.map((r) => r.id))
  const sequences: DiagramSequence[] = (concept.sequences ?? [])
    .filter((s) => Array.isArray(s.relationIds) && (s.relationIds as string[]).length > 0 && (s.relationIds as string[]).every((id) => relIds.has(id)))
    .map((s, i) => ({
      id: typeof s.id === 'string' ? s.id : `${concept.id}-seq-${i}`,
      name: typeof s.name === 'string' ? s.name : concept.name,
      relationIds: s.relationIds as string[],
      stepDescriptions: Array.isArray(s.stepDescriptions) ? (s.stepDescriptions as (string | undefined)[]) : undefined,
      stepBackward: trimStepBackward(Array.isArray(s.stepBackward) ? s.stepBackward : undefined),
    }))

  const allIds = nodes.map((n) => n.id)
  const firstRoot = nodes.find((n) => !n.parentId)?.id ?? allIds[0] ?? null
  const seqIds = new Set(sequences.map((s) => s.id))
  const keep = (set: Set<string>) => (id: string) => (set.has(id) ? id : undefined)
  const views: DiagramView[] = [
    ...conceptViewsToDiagram(
      concept.views,
      { node: keep(ids), relation: keep(relIds), sequence: keep(seqIds) },
      { keepPositions: true },
    ),
    { id: HUB_WIKI_VIEW_ID, name: 'Wiki', kind: 'wiki', nodeIds: allIds, positions: {}, wikiFocusId: firstRoot },
    { id: HUB_TABLE_VIEW_ID, name: 'Table', kind: 'table', nodeIds: allIds, positions: {} },
    ...(concept.category === 'concern' ? [{ id: HUB_READ_VIEW_ID, name: 'Read', kind: 'wiki' as const, nodeIds: allIds, positions: {}, wikiFocusId: firstRoot }] : []),
  ]

  if (opts.lookingAt) lookingAt(views, opts.lookingAt, ids)

  const layout = opts.layoutFrom ? views.find((v) => v.id === opts.layoutFrom)?.positions : undefined
  if (layout) {
    for (const n of nodes) {
      const p = layout[n.id]
      if (p) Object.assign(n, { x: p.x, y: p.y, width: p.width, height: p.height })
    }
  }

  return {
    nodes,
    relations,
    sequences,
    views,
    metamodel: builtInGovernanceMetamodel(),
  }
}
