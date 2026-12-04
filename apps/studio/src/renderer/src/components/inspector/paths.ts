// ─── Inspector: the list of the Paths tab ────────────────────────────────────
//
// Every element a verification path can go through (traceOf's types), with
// its status, found by words of its name and filtered by type: the list the
// Paths tab draws beside the path of the element picked.

import { TRACE_TYPES, type EvidenceEntry } from '@radical/common/check'
import type { C4Node, C4Relation } from '@radical/common/c4'
import { FAILING, PASSING } from './shared'

export type PathType = (typeof TRACE_TYPES)[number]

export interface PathRow { id: string; label: string; type: PathType; status: string | undefined }

export interface PathFilter {
  /** Words of the name, any case, in any order. */
  query?: string
  /** One type, or every one. */
  type?: PathType | null
  /** Only those that do not pass. */
  onlyFailing?: boolean
}

/** Failing first, then those not verified yet, then those that pass. */
const rank = (status: string | undefined): number => (status && FAILING.has(status) ? 0 : status && PASSING.has(status) ? 2 : 1)

/** No test checks a need itself: it passes when every requirement derived
 *  from it (also through the needs derived from it) is verified, and is
 *  broken when one of them is. A need with no requirement is not verified. */
function needStatus(id: string, nodes: Record<string, C4Node>, from: Map<string, string[]>, evidence: Record<string, EvidenceEntry> | undefined, seen = new Set<string>()): string | undefined {
  if (seen.has(id)) return undefined
  seen.add(id)
  const statuses = (from.get(id) ?? []).map((s) => nodes[s]?.type === 'need' ? needStatus(s, nodes, from, evidence, seen) : evidence?.[s]?.status)
  if (!statuses.length) return undefined
  if (statuses.some((s) => s && FAILING.has(s))) return 'broken'
  return statuses.every((s) => s && PASSING.has(s)) ? 'verified' : 'unverified'
}

export function pathRows(nodes: Record<string, C4Node>, relations: Record<string, C4Relation>, evidence: Record<string, EvidenceEntry> | undefined, filter: PathFilter = {}): PathRow[] {
  const words = (filter.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const order = new Map<string, number>(TRACE_TYPES.map((t, i) => [t, i]))
  // What is derived from each need: its requirements and its sub-needs.
  const from = new Map<string, string[]>()
  for (const r of Object.values(relations)) {
    if (r.relationType !== 'derives' || nodes[r.targetId]?.type !== 'need') continue
    if (!from.has(r.targetId)) from.set(r.targetId, [])
    from.get(r.targetId)!.push(r.sourceId)
  }
  return Object.values(nodes)
    .filter((n): n is C4Node & { type: PathType } => order.has(n.type))
    .filter((n) => !filter.type || n.type === filter.type)
    .filter((n) => { const name = (n.label ?? '').toLowerCase(); return words.every((w) => name.includes(w)) })
    .map((n) => ({ id: n.id, label: n.label ?? n.id, type: n.type, status: n.type === 'need' ? needStatus(n.id, nodes, from, evidence) : evidence?.[n.id]?.status }))
    .filter((r) => !filter.onlyFailing || rank(r.status) < 2)
    .sort((a, b) => rank(a.status) - rank(b.status) || order.get(a.type)! - order.get(b.type)! || a.label.localeCompare(b.label))
}
