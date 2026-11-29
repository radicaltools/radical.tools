// ─── Hub concern pack → live diagram insertion ──────────────────────────────
// Inserts the part of a concern pack its answers pick into the current
// document, bound to the elements chosen, as one undo step: the import of
// the concern wizard (components/ConcernWizard.tsx) and of Radical Forge's
// Requirements stage. What to insert comes from @radical/common/concerns,
// which the MCP server uses too.

import type { ConceptInsert } from '@radical/common/hubImport'
import { buildConcernInsert } from '@radical/common/concerns'
import { freeSpotNear } from '@radical/layout/geometry'
import { computeViewNodeSet } from '@radical/layout/viewInput'
import { useDiagramStore } from '@radical/ui/store/diagramStore'
import type { HubConcept } from '@radical/ui/store/hubStore'
import { addToViewList, type DiagramView } from '@radical/common/c4'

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
/** `scope`: the pack's group's scope answers, which leave out what a smaller system does not need. */
export function importConcernPackIntoDiagram(concept: HubConcept, answers: Record<string, string>, elementIds: string[], intoOpenView = true, scope?: Record<string, string>): ImportHubConceptResult & { insert: ConceptInsert } {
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
    ...(scope ? { scope } : {}),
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
