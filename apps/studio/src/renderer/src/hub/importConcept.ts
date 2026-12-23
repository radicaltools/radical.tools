// ─── Hub concern pack → live diagram insertion ──────────────────────────────
// Inserts the part of a concern pack its answers pick into the current
// document, bound to the elements chosen, as one undo step: the import of
// the concern wizard (components/ConcernWizard.tsx), of the list of several
// packs (components/HubPackList.tsx) and of Radical Forge's
// Requirements stage. What to insert comes from @radical/common/concerns,
// which the MCP server uses too.

import type { ConceptInsert } from '@radical/common/hubImport'
import { bindProblem, bindSuggestions, buildConcernInsert, isConcernPack, type BindSuggestion } from '@radical/common/concerns'
import { scopeAnswersFor, type ScopeAnswers } from '@radical/common/concernScope'
import type { Metamodel } from '@radical/common/metamodel'
import { freeSpotNear } from '@radical/layout/geometry'
import { computeViewNodeSet } from '@radical/layout/viewInput'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import type { HubConcept } from '@radical/ui/store/hubStore'
import { addToViewList, type C4Node, type C4Relation, type DiagramView } from '@radical/common/c4'

export interface ImportHubConceptResult {
  nodeIds: string[]
}

/** Inserts the part of a concern pack the answers pick, bound to the
 *  elements `elementIds` (buildConcernInsert), in the free spot nearest the
 *  viewport centre, as one undo step. It is listed in its own view and, with
 *  `intoOpenView`, in the view open too: not for an import offered in
 *  another perspective (editAsDesigner), where the view Designer has open is
 *  none the user chose. Throws when the answers or an element do not fit
 *  the pack, or an element is not in the model. */
export function importConcernPackIntoDiagram(concept: HubConcept, answers: Record<string, string>, elementIds: string[], intoOpenView = true): ImportHubConceptResult & { insert: ConceptInsert } {
  const store = useDiagramStore.getState()
  // As forge_import_hub_concept: an element the model does not have is refused, not dropped.
  const missing = elementIds.find((id) => !store.c4Nodes[id])
  if (missing) throw new Error(`The pack cannot be bound to an element this model does not have (${missing}).`)
  const openView = intoOpenView && store.activeViewId && store.views[store.activeViewId] ? store.activeViewId : null
  const getViewport = (window as unknown as { __rfGetViewport?: () => { x: number; y: number; zoom: number } }).__rfGetViewport
  const vp = getViewport?.() ?? { x: 0, y: 0, zoom: 1 }
  const centre = { x: (-vp.x + window.innerWidth / 2) / vp.zoom, y: (-vp.y + window.innerHeight / 2) / vp.zoom }
  const shown = openView ? computeViewNodeSet(store.views[openView], store.c4Nodes) : undefined
  const taken = Object.values(store.c4Nodes)
    .filter((n) => !n.parentId && (!shown || shown.has(n.id)))
    .map((n) => ({ x: n.x, y: n.y, width: n.width, height: n.height }))

  const insert = buildConcernInsert(concept, {
    answers,
    elements: elementIds.map((id) => store.c4Nodes[id]),
    nodes: store.c4Nodes,
    metamodel: store.metamodel,
    today: new Date().toISOString().slice(0, 10),
    newId: () => crypto.randomUUID(),
    place: (size) => freeSpotNear(taken, size, centre),
    takenNames: { views: Object.values(store.views).map((v) => v.name), sequences: Object.values(store.sequences).map((q) => q.name) },
  })

  // In a milestone the import is an edit of the milestone: the view it is
  // listed in is parked as the live model has it, and the pack's own view
  // waits for its elements to reach the live model.
  const inMilestone = !!store.activeSnapshotId && !!store.liveBackup && store.appMode === 'designer'
  store._pushUndo()
  if (openView) store._milestoneViewEdit(openView)
  else store._markMilestoneEdit()
  useDiagramStore.setState((state) => {
    Object.assign(state.c4Nodes, insert.nodes)
    Object.assign(state.c4Relations, insert.relations)
    // The pack's own view, in the folder Concerns.
    if (!inMilestone) for (const v of insert.views) state.views[v.id] = v
    if (openView && state.views[openView]) addToViewList(state.views[openView], Object.keys(insert.nodes))
  })
  if (inMilestone) addViewsOnceLive(insert.views, Object.keys(insert.nodes))
  useDiagramStore.getState()._placeOnAllElements()
  store._sync()
  return { nodeIds: Object.keys(insert.nodes), insert }
}

/** A pack to add, with the answers and the elements chosen for it. */
export interface PackToAdd {
  concept: HubConcept
  answers: Record<string, string>
  elements: string[]
}

/** Adds several packs at once, as one undo step: each in its own view alone,
 *  since the dozens of elements they bring would bury the view open. */
export function importConcernPacksIntoDiagram(packs: PackToAdd[]): ConceptInsert[] {
  return useDiagramStore.getState()._asOneStep(() =>
    packs.map((p) => importConcernPackIntoDiagram(p.concept, p.answers, p.elements, false).insert))
}

/** The answers a pack's questions open on: what the project profile
 *  proposes, else each question's default. */
export function openingAnswers(concept: HubConcept, profile: ScopeAnswers | undefined): Record<string, string> {
  return {
    ...Object.fromEntries((concept.templateParams ?? []).map((p) => [p.key, p.defaultValue ?? ''])),
    ...(profile ? scopeAnswersFor(concept.concern?.scopeAnswers, concept.concern?.scope?.questions, profile) : {}),
  }
}

/** Where a pack can be bound: best first (bindSuggestions), then every other
 *  element that can carry it, the selected one first. */
export function placesFor(concept: HubConcept, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, metamodel: Metamodel | undefined, selectedNodeId: string | null): { suggestions: BindSuggestion[]; others: string[] } {
  if (!isConcernPack(concept)) return { suggestions: [], others: [] }
  const suggestions = bindSuggestions(concept, nodes, relations, metamodel)
  const offered = new Set(suggestions.map((c) => c.id))
  const others = Object.values(nodes)
    .filter((n) => !offered.has(n.id) && !bindProblem(n, metamodel))
    .sort((a, b) => Number(b.id === selectedNodeId) - Number(a.id === selectedNodeId) || a.label.localeCompare(b.label))
    .map((n) => n.id)
  return { suggestions, others }
}

/** The pack's views, for a pack imported in a milestone: views are the live
 *  model's, so they come in when its elements reach the live model
 *  (Propagate), listing those there, and not at all when they do not
 *  (Discard, or Undo and then leaving). Made at once, a view was saved into
 *  the live model before the milestone question was answered, and stayed
 *  after Discard listing elements that do not exist. */
function addViewsOnceLive(views: DiagramView[], nodeIds: string[]): void {
  const unsubscribe = useDiagramStore.subscribe((s) => {
    const live = s.activeSnapshotId ? s.liveBackup?.nodes : s.c4Nodes
    const there = !!live && nodeIds.some((id) => live[id])
    if (!there && s.activeSnapshotId) return
    unsubscribe()
    if (!there) return
    useDiagramStore.setState((state) => {
      for (const v of views) {
        if (state.views[v.id]) continue
        const nodeIds = v.nodeIds.filter((id) => live[id])
        state.views[v.id] = { ...v, nodeIds, positions: Object.fromEntries(Object.entries(v.positions).filter(([id]) => live[id])) }
      }
    })
    useDiagramStore.getState()._sync()
  })
}
