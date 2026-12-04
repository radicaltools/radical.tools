// ─── Inspector: the list of the Paths tab ────────────────────────────────────
//
// Every element a verification path can go through (traceOf's types), with
// its status, found by words of its name and filtered by type: the list the
// Paths tab draws beside the path of the element picked.

import { TRACE_TYPES, type EvidenceEntry } from '@radical/common/check'
import type { C4Node } from '@radical/common/c4'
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

export function pathRows(nodes: Record<string, C4Node>, evidence: Record<string, EvidenceEntry> | undefined, filter: PathFilter = {}): PathRow[] {
  const words = (filter.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const order = new Map<string, number>(TRACE_TYPES.map((t, i) => [t, i]))
  return Object.values(nodes)
    .filter((n): n is C4Node & { type: PathType } => order.has(n.type))
    .filter((n) => !filter.type || n.type === filter.type)
    .filter((n) => { const name = (n.label ?? '').toLowerCase(); return words.every((w) => name.includes(w)) })
    .map((n) => ({ id: n.id, label: n.label ?? n.id, type: n.type, status: evidence?.[n.id]?.status }))
    .filter((r) => !filter.onlyFailing || rank(r.status) < 2)
    .sort((a, b) => rank(a.status) - rank(b.status) || order.get(a.type)! - order.get(b.type)! || a.label.localeCompare(b.label))
}
