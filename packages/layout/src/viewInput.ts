// ─── View layout input ──────────────────────────────────────────────────────
// What a layout run sees for one view — the node filter, view-level collapse
// rules and hidden relations the canvas applies when it renders — and how
// its result is written back. Shared by Studio's store and the MCP server.

import { COLLAPSED_HEIGHT, COLLAPSED_WIDTH, isContainerType, pinnedNodeIds, viewShowsEveryNode, type C4Node, type C4Relation, type DiagramView, type LayoutConstraint, type PositionMap } from '@radical/common/c4'
import { alignmentError, enforceAlignments, heldByPins, resolveAlignments, type Alignment } from './constraints'
import { chainCanvas, viewShownNodes, withAncestors } from '@radical/common/viewPipeline'
import type { Metamodel } from '@radical/common/metamodel'

/** Which elements a chain keeps does not depend on the metamodel's words. */
const NO_METAMODEL: Metamodel = { id: '', name: '', nodeTypes: {}, relationTypes: {} }

/** The relations a canvas view's chain leaves out (it draws only the ones
 *  it follows unless its steps say all); none without a chain. */
export function chainHiddenRelations(view: DiagramView | undefined, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>): string[] {
  const chain = chainCanvas(view, { nodes, relations, metamodel: NO_METAMODEL })
  if (!chain?.relationIds) return []
  return Object.keys(relations).filter((id) => !chain.relationIds!.has(id))
}
import { fittedParentSize, placeUnplaced, projectToVisibleGraph } from './geometry'
import { rolledUpLabel } from './edgeLabels'

/** The elements a canvas puts on React Flow for a view: those it shows
 *  (viewShownNodes: its chain's, or its list) and the containers they sit
 *  in, which it draws invisible when the view does not show them
 *  (viewFrames) — children are placed relative to their parent. Without
 *  relations, the list and its ancestors. Undefined: every element. */
export function computeViewNodeSet(view: DiagramView | undefined, nodes: Record<string, C4Node>, relations?: Record<string, C4Relation>): Set<string> | undefined {
  if (!view) return undefined
  if (relations) {
    const shown = viewShownNodes(view, nodes, relations)
    return shown && withAncestors(shown, nodes)
  }
  if (viewShowsEveryNode(view)) return undefined
  return withAncestors(view.nodeIds, nodes)
}

/** The containers a canvas puts on React Flow for a view only to hold the
 *  elements it shows: drawn invisible, never a line's end. */
export function viewFrames(view: DiagramView | undefined, nodes: Record<string, C4Node>, relations: Record<string, C4Relation>): Set<string> {
  const shown = viewShownNodes(view, nodes, relations)
  if (!shown) return new Set()
  const frames = withAncestors(shown, nodes)
  for (const id of shown) frames.delete(id)
  return frames
}

/** The containers a view draws open over their fold (`expandedSet` of
 *  isEffectivelyCollapsed): those opened in it (`expandedNodeIds`), and its
 *  frames, which it draws only to hold what it shows. A frame folded on the
 *  model (or in the view, from when the view showed it) hid all it holds:
 *  the view drew nothing of what its filter gives. `frames` when the caller
 *  has them (viewFrames). Undefined: none. */
export function viewExpandedSet(
  view: DiagramView | undefined,
  nodes: Record<string, C4Node>,
  relations: Record<string, C4Relation>,
  frames: Set<string> = viewFrames(view, nodes, relations),
): Set<string> | undefined {
  if (!view?.expandedNodeIds?.length && !frames.size) return undefined
  return new Set([...(view?.expandedNodeIds ?? []), ...frames])
}

/**
 * Compute which nodes should be treated as collapsed in a view.
 * A parent (system/container) is view-collapsed if:
 * - it has children in the full model, AND
 * - none of those children are in the view filter, AND
 * - it is not already collapsed on the model.
 * Returns empty set when no view filter is active.
 */
export function computeViewCollapsedSet(
  viewFilter: Set<string> | undefined,
  allNodes: Record<string, C4Node>
): Set<string> {
  const result = new Set<string>()
  if (!viewFilter) return result

  // Which parents have at least one child in the view, and in the model?
  const parentHasViewChild = new Set<string>()
  const parents = new Set<string>()
  for (const n of Object.values(allNodes)) {
    if (!n.parentId) continue
    parents.add(n.parentId)
    if (viewFilter.has(n.id)) parentHasViewChild.add(n.parentId)
  }

  for (const [id, n] of Object.entries(allNodes)) {
    if (!viewFilter.has(id)) continue
    if (!isContainerType(n.type)) continue
    if (n.collapsed) continue // already collapsed on the model
    if (parentHasViewChild.has(id)) continue // has visible children

    // Check it actually has children in the full model
    if (parents.has(id)) result.add(id)
  }
  return result
}

/** Is the node effectively collapsed (model-collapsed OR view-collapsed)?
 *  Pass `expandedSet` (from `view.expandedNodeIds`) to allow a named view to
 *  override a model-level collapse. */
export function isEffectivelyCollapsed(
  node: C4Node,
  viewCollapsedSet?: Set<string>,
  expandedSet?: Set<string>
): boolean {
  if (expandedSet?.has(node.id)) return false  // view-level explicit expansion
  return node.collapsed || (viewCollapsedSet?.has(node.id) ?? false)
}

/** Return the subset of nodes/relations visible in the active view (or all if no view). */
export function filterForView(
  allNodes: Record<string, C4Node>,
  allRelations: Record<string, C4Relation>,
  viewFilter: Set<string> | undefined,
  viewCollapsedSet?: Set<string>
): { nodes: Record<string, C4Node>; relations: Record<string, C4Relation> } {
  if (!viewFilter) return { nodes: allNodes, relations: allRelations }
  const nodes: Record<string, C4Node> = {}
  for (const [id, n] of Object.entries(allNodes)) {
    if (viewFilter.has(id)) {
      nodes[id] = viewCollapsedSet?.has(id) ? { ...n, collapsed: true } : n
    }
  }

  // A relation from or to an element the view does not list is drawn to its
  // nearest ancestor the view does (deriveRFEdges); the relations rolled up
  // onto one pair share one line, labelled with all their names. Layouts and
  // their score used to leave them out: on the "Shared packages" view of
  // radical.tools' own model, 20 of the 45 lines drawn.
  const inView = (id: string): string | undefined => {
    for (let cur: string | undefined = id; cur; cur = allNodes[cur]?.parentId) if (viewFilter.has(cur)) return cur
    return undefined
  }
  const isAncestor = (a: string, b: string): boolean => {
    for (let cur = allNodes[b]?.parentId; cur; cur = allNodes[cur]?.parentId) if (cur === a) return true
    return false
  }
  const relations: Record<string, C4Relation> = {}
  const rolledUpLine = new Map<string, string>()
  const rolledUpNames = new Map<string, Map<string, number>>()
  for (const id of Object.keys(allRelations).sort()) {
    const r = allRelations[id]
    if (viewFilter.has(r.sourceId) && viewFilter.has(r.targetId)) { relations[id] = r; continue }
    const s = inView(r.sourceId), t = inView(r.targetId)
    if (!s || !t || s === t || isAncestor(s, t) || isAncestor(t, s)) continue
    const key = `${s}\u0000${t}`
    const kept = rolledUpLine.get(key)
    if (kept) {
      const names = rolledUpNames.get(kept)
      if (r.label && names) names.set(r.label, (names.get(r.label) ?? 0) + 1)
      // A technology only when they all use it (deriveRFEdges).
      if (relations[kept].technology !== r.technology) relations[kept] = { ...relations[kept], technology: undefined }
      continue
    }
    rolledUpLine.set(key, id)
    rolledUpNames.set(id, new Map(r.label ? [[r.label, 1]] : []))
    relations[id] = { ...r, sourceId: s, targetId: t }
  }
  // Labelled as the canvas labels them: each name once, with how many relations share it.
  for (const [id, names] of rolledUpNames) if (names.size) relations[id] = { ...relations[id], label: rolledUpLabel(names) }
  return { nodes, relations }
}

export interface LayoutInput {
  nodes: Record<string, C4Node>
  relations: Record<string, C4Relation>
  viewFilter: Set<string> | undefined
  viewCollapsedSet: Set<string>
  expandedSet: Set<string> | undefined
  /** The view's alignment rules that hold on this canvas (resolveAlignments). */
  alignments: Alignment[]
  /** The containers the view draws only to hold what it shows (viewFrames): drawn tight round it, no frame of their own. */
  frames: Set<string>
  /** What the view pins (dropped after a drag): lining up a row leaves it where it is. */
  pinned: string[]
}

/**
 * The graph a layout algorithm should see for `view` (undefined = All
 * elements): the same
 * node filter, collapse rules (view-collapsed, per-view collapsed and
 * expanded overrides) and hidden relations the canvas applies when it
 * renders. `collapsed` on the returned nodes is the effective state.
 * `constraints` defaults to the view's own; All elements keeps its rules in
 * the document (DiagramData.defaultLayoutConstraints), so pass those.
 */
export function viewLayoutInput(
  view: DiagramView | undefined,
  allNodes: Record<string, C4Node>,
  allRelations: Record<string, C4Relation>,
  constraints: readonly LayoutConstraint[] | undefined = view?.layoutConstraints,
): LayoutInput {
  const viewFilter = computeViewNodeSet(view, allNodes, allRelations)
  const viewCollapsedSet = computeViewCollapsedSet(viewFilter, allNodes)
  for (const id of view?.collapsedNodeIds ?? []) viewCollapsedSet.add(id)
  const frames = viewFrames(view, allNodes, allRelations)
  const expandedSet = viewExpandedSet(view, allNodes, allRelations, frames)

  const filtered = filterForView(allNodes, allRelations, viewFilter)
  // Lines end only at elements the view shows, never at a frame drawn
  // invisible to hold them.
  const lines = frames.size ? filterForView(allNodes, allRelations, new Set([...viewFilter!].filter((id) => !frames.has(id)))).relations : filtered.relations
  const nodes: Record<string, C4Node> = {}
  for (const [id, n] of Object.entries(filtered.nodes)) {
    const collapsed = isEffectivelyCollapsed(n, viewCollapsedSet, expandedSet)
    nodes[id] = collapsed === n.collapsed ? n : { ...n, collapsed }
  }
  const hidden = new Set([...(view?.hiddenRelationIds ?? []), ...chainHiddenRelations(view, allNodes, allRelations)])
  const relations: Record<string, C4Relation> = {}
  for (const [id, r] of Object.entries(lines)) {
    if (!hidden.has(id)) relations[id] = r
  }
  return { nodes, relations, viewFilter, viewCollapsedSet, expandedSet, alignments: resolveAlignments(constraints, nodes), frames: new Set([...frames].filter((id) => nodes[id])), pinned: pinnedNodeIds(constraints).filter((id) => nodes[id]) }
}

/**
 * The canvas a view opens with, from the places it has (`positions` already
 * on `nodes`: the view's own, or All elements' for a view never laid out):
 * what it has no place for, or what lies mostly outside its parent there,
 * placed in its parent beside its siblings (placeUnplaced), as the view
 * folds and frames it. Studio opens a view on it, and the MCP server lays a
 * view never laid out out from it, so both start from the same canvas.
 * Mutates `nodes`; returns the ids placed.
 */
export function placeOnViewCanvas(
  nodes: Record<string, C4Node>,
  positions: Record<string, unknown>,
  view: DiagramView | undefined,
  relations: Record<string, C4Relation>,
  wrap?: { ids: ReadonlySet<string>; wrapped: string[] },
): string[] {
  const shown = view ? computeViewNodeSet(view, nodes, relations) ?? undefined : undefined
  // Folded as the view draws it: its own folds over the model's, and a
  // container none of whose children it shows.
  const childless = computeViewCollapsedSet(shown, nodes)
  const folded = view
    ? (n: C4Node): boolean => (n.collapsed && !(view.expandedNodeIds?.includes(n.id) ?? false)) || (view.collapsedNodeIds?.includes(n.id) ?? false) || childless.has(n.id)
    : undefined
  // The containers the view draws only to hold what it shows: a new one
  // goes tightly round what it holds there, and nothing is astray in one.
  const frames = viewFrames(view, nodes, relations)
  return placeUnplaced(nodes, positions, shown, folded, { frames, wrap: wrap?.ids, wrapped: wrap?.wrapped })
}

/**
 * Write a layout result into the model. Collapsed nodes keep their stored
 * size: the canvas draws them at the collapsed size anyway, and the stored
 * one is what they expand back to.
 */
export function applyLayoutPositions(
  c4Nodes: Record<string, C4Node>,
  positions: PositionMap,
  input: LayoutInput,
): void {
  for (const [id, pos] of Object.entries(positions)) {
    const node = c4Nodes[id]
    if (!node) continue
    node.x = pos.x
    node.y = pos.y
    if (input.nodes[id]?.collapsed) continue
    if (pos.width)  node.width  = pos.width
    if (pos.height) node.height = pos.height
  }
}

/**
 * Moves `c4Nodes` (the model, mutated) so the view's alignments hold, when
 * they do not yet. `input` must describe the current positions. What the
 * view pins stays where it is (heldByPins), unless it is on a line that
 * cannot hold round it (its pinned members on different lines): the rule
 * wins over the places they were dropped at. True when anything moved.
 */
export function applyAlignments(c4Nodes: Record<string, C4Node>, input: LayoutInput): boolean {
  if (!input.alignments.length) return false
  const { nodes } = projectToVisibleGraph(input.nodes, input.relations)
  if (alignmentError(nodes, {}, input.alignments) <= 0.5) return false
  const held = heldByPins(nodes, input.pinned)
  let positions = enforceAlignments(nodes, {}, input.alignments, held)
  let off = input.alignments.filter((a) => alignmentError(nodes, positions, [a]) > 0.5).flatMap((a) => a.ids)
  // A grid's rows out of order, each on its line.
  if (!off.length && alignmentError(nodes, positions, input.alignments) > 0.5) off = input.alignments.filter((a) => a.rank).flatMap((a) => a.ids)
  if (off.length) positions = enforceAlignments(nodes, {}, input.alignments, new Set([...held].filter((id) => !off.includes(id))))
  const changed: PositionMap = {}
  for (const [id, p] of Object.entries(positions)) {
    const n = nodes[id]
    if (Math.abs(p.x - n.x) > 0.01 || Math.abs(p.y - n.y) > 0.01 || Math.abs((p.width ?? n.width) - n.width) > 0.01 || Math.abs((p.height ?? n.height) - n.height) > 0.01) changed[id] = p
  }
  applyLayoutPositions(c4Nodes, changed, input)
  return Object.keys(changed).length > 0
}

/**
 * The frames a Tidy that keeps something (round a selection, or with pins)
 * hands back as it found them (`drawn`, the layout's input nodes), with
 * everything they hold: a pinned frame, or one Tidy round a selection did
 * not reach. The refit after the layout leaves them at their size; only a
 * frame round something that moved is fitted. Not the frames a view draws
 * only to hold what it shows (`tight`): they are refitted as always.
 */
export function keptFrames(drawn: Record<string, C4Node>, positions: PositionMap, tight: ReadonlySet<string>): Set<string> {
  const near = (a: number | undefined, b: number | undefined): boolean => a === undefined || b === undefined || Math.abs(a - b) < 0.5
  // Where it stands on the canvas: a frame round it refitted moves its place in it, not on the canvas.
  const at = (id: string, after: boolean): { x: number; y: number } => {
    let x = 0, y = 0
    for (let c: string | undefined = id; c && drawn[c]; c = drawn[c].parentId) {
      const p = (after && positions[c]) || drawn[c]
      x += p.x; y += p.y
    }
    return { x, y }
  }
  const same = (id: string): boolean => {
    const n = drawn[id], p = positions[id]
    if (!p) return true
    const was = at(id, false), now = at(id, true)
    return near(was.x, now.x) && near(was.y, now.y) && near(n.width, p.width) && near(n.height, p.height)
  }
  const children = new Map<string, string[]>()
  for (const n of Object.values(drawn)) if (n.parentId && drawn[n.parentId]) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n.id])
  const kept = new Map<string, boolean>()
  const keeps = (id: string): boolean => {
    let hit = kept.get(id)
    if (hit === undefined) { hit = same(id) && (children.get(id) ?? []).every(keeps); kept.set(id, hit) }
    return hit
  }
  return new Set([...children.keys()].filter((id) => !tight.has(id) && keeps(id)))
}

/**
 * Refits every compound node that has children in the view, deepest first,
 * to wrap those children at their effective (view-collapsed) size — what
 * Studio's store does after a layout run. Mutates `nodes`. Frames in `keep`
 * (keptFrames) stay as they are.
 */
export function resizeParentsBottomUp(
  nodes: Record<string, C4Node>,
  input: Pick<LayoutInput, 'viewFilter' | 'viewCollapsedSet' | 'expandedSet'>,
  keep?: ReadonlySet<string>,
): void {
  const { viewFilter, viewCollapsedSet, expandedSet } = input
  const inView = (n: C4Node): boolean => !viewFilter || viewFilter.has(n.id)
  const size = (n: C4Node): { width: number; height: number } => (
    isContainerType(n.type) && isEffectivelyCollapsed(n, viewCollapsedSet, expandedSet)
      ? { width: COLLAPSED_WIDTH[n.type], height: COLLAPSED_HEIGHT[n.type] }
      : { width: n.width, height: n.height }
  )
  const depth = (id: string): number => {
    let d = 0
    for (let cur = nodes[id]?.parentId; cur && d < 64; cur = nodes[cur]?.parentId) d++
    return d
  }
  const parentIds = [...new Set(Object.values(nodes).filter((n) => inView(n) && n.parentId).map((n) => n.parentId!))]
  parentIds.sort((a, b) => depth(b) - depth(a))
  for (const id of parentIds) {
    const parent = nodes[id]
    if (!parent || keep?.has(id) || !isContainerType(parent.type) || isEffectivelyCollapsed(parent, viewCollapsedSet, expandedSet)) continue
    const children = Object.values(nodes).filter((c) => c.parentId === id && inView(c))
    if (!children.length) continue
    const fitted = fittedParentSize(parent, children.map((c) => ({ x: c.x, y: c.y, ...size(c) })))
    parent.width = fitted.width
    parent.height = fitted.height
  }
}

/** Gap the tree layout keeps between siblings it had to part. */
const TREE_SIBLING_GAP = 28

/**
 * resizeParentsBottomUp for a layout that sized containers itself (the tree
 * layout): a container the refit makes larger than the engine laid it out
 * (it grows to its type's least size) comes to lie on the sibling beside it.
 * Level by level from the deepest, the siblings are parted (each moved right
 * of the ones it overlaps, in the order they stand) before their parent is
 * fitted. Mutates `nodes`.
 */
export function fitAndSeparateBottomUp(
  nodes: Record<string, C4Node>,
  input: Pick<LayoutInput, 'viewFilter' | 'viewCollapsedSet' | 'expandedSet'>,
): void {
  const { viewFilter, viewCollapsedSet, expandedSet } = input
  const inView = (n: C4Node): boolean => !viewFilter || viewFilter.has(n.id)
  const size = (n: C4Node): { width: number; height: number } => (
    isContainerType(n.type) && isEffectivelyCollapsed(n, viewCollapsedSet, expandedSet)
      ? { width: COLLAPSED_WIDTH[n.type], height: COLLAPSED_HEIGHT[n.type] }
      : { width: n.width, height: n.height }
  )
  const depth = (id: string | undefined): number => {
    let d = 0
    for (let cur = id ? nodes[id]?.parentId : undefined; cur && d < 64; cur = nodes[cur]?.parentId) d++
    return id ? d + 1 : 0
  }
  const part = (children: C4Node[]): void => {
    const ordered = [...children].sort((a, b) => a.x - b.x || a.y - b.y || (a.id < b.id ? -1 : 1))
    const placed: C4Node[] = []
    for (const c of ordered) {
      for (let guard = 0; guard < ordered.length; guard++) {
        const sc = size(c)
        const hit = placed.find((q) => {
          const sq = size(q)
          return c.x < q.x + sq.width + TREE_SIBLING_GAP && q.x < c.x + sc.width + TREE_SIBLING_GAP
            && c.y < q.y + sq.height && q.y < c.y + sc.height
        })
        if (!hit) break
        c.x = hit.x + size(hit).width + TREE_SIBLING_GAP
      }
      placed.push(c)
    }
  }
  const parents = new Set<string | undefined>([undefined])
  for (const n of Object.values(nodes)) if (inView(n) && n.parentId) parents.add(n.parentId)
  const byDepth = [...parents].sort((a, b) => depth(b) - depth(a))
  for (const id of byDepth) {
    const children = Object.values(nodes).filter((c) => (c.parentId ?? undefined) === id && inView(c))
    if (children.length > 1) part(children)
    const parent = id ? nodes[id] : undefined
    if (!parent || !isContainerType(parent.type) || isEffectivelyCollapsed(parent, viewCollapsedSet, expandedSet) || !children.length) continue
    const fitted = fittedParentSize(parent, children.map((c) => ({ x: c.x, y: c.y, ...size(c) })))
    parent.width = fitted.width
    parent.height = fitted.height
  }
}
