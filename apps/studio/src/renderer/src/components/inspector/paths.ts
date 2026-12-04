// ─── Inspector: the tree of the Paths tab ────────────────────────────────────
//
// Every verification path of the model at once, as the paths run: need →
// need inside it → requirement → requirement derived from it → scenario, and
// ADR → fitness function; then what is on no such path. The Paths tab draws
// it as one verification path (TracePanel), found by words of a name.

import { TRACE_TYPES, traceOf, type EvidenceEntry, type TraceInput, type TraceNode } from '@radical/common/check'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { FAILING, PASSING } from './shared'

export type PathType = (typeof TRACE_TYPES)[number]
export type Tone = 'bad' | 'none' | 'ok'

export interface PathTreeNode {
  /** Unique on the tree: an element under two parents is drawn twice. */
  key: string
  /** The element's id; empty for the group of what is on no path. */
  id: string
  label: string
  type: PathType | 'group'
  status: string | undefined
  /** Scenarios and fitness functions under it, itself included, that fail. */
  failing: number
  children: PathTreeNode[]
  /** What is missing under it, as the path says it. */
  gap?: string
}

export interface PathTree { roots: PathTreeNode[]; counts: Record<Tone, number> }

export const toneOf = (status: string | undefined): Tone => (status && FAILING.has(status) ? 'bad' : status && PASSING.has(status) ? 'ok' : 'none')
const RANK: Record<Tone, number> = { bad: 0, none: 1, ok: 2 }

const GAP: Partial<Record<string, string>> = {
  need: 'no requirement derives from it',
  requirement: 'no scenario verifies it',
  adr: 'no fitness function implements it',
}

/** The tree of every path in the model. */
export function pathTree(nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, evidence: Record<string, EvidenceEntry> | undefined): PathTree {
  const order = new Map<string, number>(TRACE_TYPES.map((t, i) => [t, i]))
  const onPath = (id: string): boolean => order.has(nodes[id]?.type)
  // What sits under each element: derived from it, verifying it, implementing it.
  const under = new Map<string, string[]>()
  const hasParent = new Set<string>()
  const link = (parent: string, child: string): void => {
    if (!onPath(parent) || !onPath(child) || parent === child) return
    if (!under.has(parent)) under.set(parent, [])
    under.get(parent)!.push(child)
    hasParent.add(child)
  }
  for (const r of Object.values(relations)) {
    const s = nodes[r.sourceId]?.type, t = nodes[r.targetId]?.type
    if (r.relationType === 'derives' && (t === 'need' || t === 'requirement') && (s === 'need' || s === 'requirement')) link(r.targetId, r.sourceId)
    else if (r.relationType === 'verifies' && s === 'scenario' && t === 'requirement') link(r.targetId, r.sourceId)
    else if (r.relationType === 'implements' && s === 'fitness-fn' && t === 'adr') link(r.targetId, r.sourceId)
  }

  const byRank = (a: PathTreeNode, b: PathTreeNode): number =>
    RANK[toneOf(a.status)] - RANK[toneOf(b.status)] || (order.get(a.type) ?? 9) - (order.get(b.type) ?? 9) || a.label.localeCompare(b.label)
  const build = (id: string, key: string, path: Set<string>): PathTreeNode => {
    const n = nodes[id]
    const type = n.type as PathType
    const inner = new Set(path).add(id)
    const kids = [...new Set(under.get(id) ?? [])].filter((c) => !inner.has(c))
    const children = kids.map((c) => build(c, `${key}/${c}`, inner)).sort(byRank)
    let status = evidence?.[id]?.status
    if (type === 'need' && evidence) {
      const tones = children.map((c) => toneOf(c.status))
      status = !children.length ? undefined : tones.includes('bad') ? 'broken' : tones.every((t) => t === 'ok') ? 'verified' : 'unverified'
    }
    const self = (type === 'scenario' || type === 'fitness-fn') && toneOf(status) === 'bad' ? 1 : 0
    const gap = !children.length && !(under.get(id)?.length) ? GAP[type] : undefined
    return { key, id, label: n.label ?? id, type, status, failing: self + children.reduce((a, c) => a + c.failing, 0), children, ...(gap ? { gap } : {}) }
  }

  const tops = Object.values(nodes).filter((n) => (n.type === 'need' || n.type === 'adr') && !hasParent.has(n.id))
  const roots = tops.map((n) => build(n.id, n.id, new Set())).sort(byRank)
  const loose = Object.values(nodes).filter((n) => onPath(n.id) && n.type !== 'need' && n.type !== 'adr' && !hasParent.has(n.id))
  if (loose.length) {
    const children = loose.map((n) => build(n.id, `~/${n.id}`, new Set())).sort(byRank)
    roots.push({ key: '~', id: '', label: 'On no path from a need or ADR', type: 'group', status: children[0].status, failing: children.reduce((a, c) => a + c.failing, 0), children })
  }

  const counts: Record<Tone, number> = { bad: 0, none: 0, ok: 0 }
  const seen = new Set<string>()
  const count = (n: PathTreeNode): void => {
    if (n.id && !seen.has(n.id)) { seen.add(n.id); counts[toneOf(n.status)]++ }
    n.children.forEach(count)
  }
  roots.forEach(count)
  return { roots, counts }
}

/** Every path of the model as the verification path draws one: a root for
 *  each need and ADR on top, then each element on no path from one, in the
 *  tree's order (what fails first). */
export function pathForest(input: TraceInput): TraceNode[] {
  const tree = pathTree(input.nodes, input.relations, input.evidence?.nodes)
  const tops = tree.roots.flatMap((r) => (r.type === 'group' ? r.children.map((c) => c.id) : [r.id]))
  return tops.flatMap((id) => traceOf(input, id).roots.filter((r) => r.id === id).map(({ target: _target, ...r }) => r))
}

/** Only the paths with an element whose name has every word (any case, any
 *  order): each such element with all under it, and what leads to it. */
export function findInForest(roots: TraceNode[], query: string): TraceNode[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return roots
  const keep = (n: TraceNode): TraceNode | null => {
    const name = n.label.toLowerCase()
    if (words.every((w) => name.includes(w))) return n
    const children = n.children.map(keep).filter((c): c is TraceNode => !!c)
    return children.length ? { ...n, children, results: [], elements: undefined } : null
  }
  return roots.map(keep).filter((r): r is TraceNode => !!r)
}
