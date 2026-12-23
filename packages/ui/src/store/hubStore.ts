import { create } from 'zustand'
import {
  conceptMatches,
  docToConcept,
  type HubConcept,
  type HubConceptSummary,
  type HubRadicalDoc,
} from '@radical/common/hubFormat'
import { HubReader, checkedHub, hubGet, hubKnown, hubNote, type CheckedHub, type HubReading } from '@radical/common/hubReader'
import { HUB_GROUPS, hubGroupOf } from '../types/hubTheme'

export type { HubConcept, HubConceptMeta, HubConceptSummary, HubCategory, HubImportRecord, TemplateParam } from '@radical/common/hubFormat'

// ─── Hub catalogue ───────────────────────────────────────────────────────────
//
// The concern packs of a Hub, read with the reader every tool shares
// (@radical/common/hubReader): the list, and each pack on demand. The Hub's
// own site reads the catalogue served beside it; Studio says which Hub the
// project uses (setHubSource, in its hub/projectHub.ts).

// ─── Store types ────────────────────────────────────────────────────────────

interface HubState {
  concepts: HubConceptSummary[]
  /** Fully loaded concepts keyed by id. */
  loaded: Record<string, HubConcept>
  /** Raw catalogue documents keyed by id (exact file contents, for download / copy). */
  docs: Record<string, HubRadicalDoc>
  loading: boolean
  /** Why there are no packs to show; null while there are. */
  error: string | null
  /** The Hub they are of, and whether it was reached; null until it is asked. */
  hub: CheckedHub | null

  // Filters
  activeCategory: string | null
  searchQuery: string
  /** Multiple tags OR together (any match) — same facet, so union not intersection. */
  activeTags: Set<string>
  /** Same OR-within-facet semantics as tags. Values are the raw `preview.status`
   *  strings, which aren't a single shared enum across categories (e.g. a
   *  requirement's "draft" and an ADR's "proposed" are different fields), but
   *  browsing by the literal word is still useful. */
  activeStatuses: Set<string>
  sortBy: HubSortKey

  // Actions
  /** Asks the Hub for its packs: within five minutes of the last time it
   *  answers from memory, unless `again`. */
  fetchConcepts: (again?: boolean) => Promise<void>
  /** Fetch a concept file (cached). Throws on network / parse errors. */
  loadConcept: (id: string) => Promise<HubConcept>
  loadConcepts: (ids: string[]) => Promise<HubConcept[]>
  setCategory: (cat: string | null) => void
  setSearch: (q: string) => void
  toggleTag: (tag: string) => void
  setTags: (tags: Set<string>) => void
  toggleStatus: (status: string) => void
  setStatuses: (statuses: Set<string>) => void
  setSortBy: (sort: HubSortKey) => void
  resetFilters: () => void

  // Computed-like
  filteredConcepts: () => HubConceptSummary[]
  allTags: () => Array<{ tag: string; count: number }>
  allStatuses: () => Array<{ status: string; count: number }>
}

export type HubSortKey = 'name' | 'category' | 'connections'

// ─── Constants ──────────────────────────────────────────────────────────────

/** Where the packs come from: the reader, and the address it reads now. */
export interface HubSource {
  reader: HubReader
  /** Rejects when it cannot tell, saying why. */
  address(): Promise<string>
}

const own = async (): Promise<string> => (globalThis as { location?: { origin?: string } }).location?.origin ?? ''

/** The Hub's own site (the viewer): the catalogue it was built with. */
let source: HubSource = { reader: new HubReader({ get: hubGet((...args) => fetch(...args)), accepted: () => true }), address: own }

export function setHubSource(next: HubSource): void { source = next }

async function readSource(again: boolean): Promise<HubReading> {
  try {
    let address = await source.address()
    for (;;) {
      const reading = await source.reader.read(address, again)
      // Another model, or another address, came in while the Hub answered.
      const now = await source.address()
      if (now === address) return reading
      address = now
      again = false
    }
  } catch (error) {
    return { hub: '', state: 'no-address', concepts: [], problem: (error as Error).message }
  }
}

/** When the list each loaded pack belongs to was read: a pack corrected in
 *  the Hub since is asked for again. */
const loadedOf = new Map<string, string | undefined>()
let asking: Promise<void> | null = null

const inflight = new Map<string, Promise<HubConcept>>()

// ─── Store ──────────────────────────────────────────────────────────────────

export const useHubStore = create<HubState>()((set, get) => ({
  concepts: [],
  loaded: {},
  docs: {},
  loading: false,
  error: null,
  hub: null,

  activeCategory: null,
  searchQuery: '',
  activeTags: new Set(),
  activeStatuses: new Set(),
  sortBy: 'name',

  async fetchConcepts(again = false) {
    if (asking && !again) return asking
    const ask = (async () => {
      set({ loading: true })
      const reading = await readSource(again)
      const { hub } = checkedHub(reading)
      const before = get()
      const same = before.hub?.hub === hub.hub && before.hub.readAt === hub.readAt
      set({
        hub, loading: false,
        error: hubKnown(hub) ? null : hubNote(hub),
        ...(same ? {} : { concepts: reading.concepts }),
        ...(before.hub && before.hub.hub !== hub.hub ? { loaded: {}, docs: {} } : {}),
      })
    })().finally(() => { if (asking === ask) asking = null })
    asking = ask
    return ask
  },

  loadConcept(id) {
    const { hub, concepts } = get()
    const cached = get().loaded[id]
    if (cached && loadedOf.get(id) === hub?.readAt) return Promise.resolve(cached)
    const pending = inflight.get(id)
    if (pending) return pending
    if (!concepts.some((c) => c.id === id)) return Promise.reject(new Error(`Unknown hub concept "${id}"`))
    const p = (hub ? Promise.resolve(hub.hub) : source.address()).then((address) => source.reader.pack(address, id))
      .then((doc) => {
        const concept = docToConcept(doc)
        loadedOf.set(id, hub?.readAt)
        set((s) => ({ loaded: { ...s.loaded, [id]: concept }, docs: { ...s.docs, [id]: doc } }))
        return concept
      })
      .finally(() => inflight.delete(id))
    inflight.set(id, p)
    return p
  },

  loadConcepts(ids) {
    return Promise.all(ids.map((id) => get().loadConcept(id)))
  },

  setCategory(cat) {
    set({ activeCategory: cat })
  },
  setSearch(q) {
    set({ searchQuery: q })
  },
  toggleTag(tag) {
    set((s) => ({ activeTags: toggleInSet(s.activeTags, tag) }))
  },
  setTags(tags) {
    set({ activeTags: tags })
  },
  toggleStatus(status) {
    set((s) => ({ activeStatuses: toggleInSet(s.activeStatuses, status) }))
  },
  setStatuses(statuses) {
    set({ activeStatuses: statuses })
  },
  setSortBy(sort) {
    set({ sortBy: sort })
  },
  resetFilters() {
    set({ activeCategory: null, searchQuery: '', activeTags: new Set(), activeStatuses: new Set() })
  },

  filteredConcepts() {
    const { concepts, activeCategory, searchQuery, activeTags, activeStatuses, sortBy } = get()
    const filtered = concepts.filter((c) => {
      // The category filter picks a concern pack's group (or a category).
      if (activeCategory && hubGroupOf(c) !== activeCategory) return false
      // Multiple tags/statuses are the same facet — OR within it (broadens),
      // combined with everything else via AND (narrows).
      if (activeTags.size > 0 && !c.tags.some((t) => activeTags.has(t))) return false
      if (activeStatuses.size > 0 && !activeStatuses.has(c.preview.status ?? '')) return false
      return conceptMatches(c, searchQuery)
    })
    // One comparator per sort key (built once, not one `[...].sort()` branch
    // per key) — and connections is looked up from a map built once, not
    // recomputed per comparison (that was O(n² log n) for this sort alone).
    const connectionCounts = sortBy === 'connections' ? buildConnectionCounts(concepts) : undefined
    const byName = (a: HubConceptSummary, b: HubConceptSummary) => a.name.localeCompare(b.name)
    const cmp: (a: HubConceptSummary, b: HubConceptSummary) => number =
      sortBy === 'category' ? (a, b) => groupRank(a) - groupRank(b) || byName(a, b)
      : sortBy === 'connections' ? (a, b) => (connectionCounts!.get(b.id) ?? 0) - (connectionCounts!.get(a.id) ?? 0) || byName(a, b)
      : byName
    return [...filtered].sort(cmp)
  },

  allTags() {
    const counts = new Map<string, number>()
    for (const c of get().concepts) {
      for (const t of c.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
    }
    return [...counts.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
  },

  allStatuses() {
    const counts = new Map<string, number>()
    for (const c of get().concepts) {
      // A pack that is a form to fill in is proposed until somebody does: no
      // status of a practice to pick by.
      const status = c.preview.status
      if (status && !c.templateParams?.some((p) => p.blank && !p.optional)) counts.set(status, (counts.get(status) ?? 0) + 1)
    }
    return [...counts.entries()]
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count)
  },

}))

const groupRank = (c: HubConceptSummary): number => {
  const i = HUB_GROUPS.indexOf(hubGroupOf(c))
  return i < 0 ? HUB_GROUPS.length : i
}

/** Toggle membership of `value` in `set`, returning a new Set (immutable). */
export function toggleInSet<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set)
  if (next.has(value)) next.delete(value); else next.add(value)
  return next
}

/**
 * Outgoing hubRefs + incoming references, for every concept, in one O(n)
 * pass — self-references and duplicate ids within one concept's own hubRefs
 * are ignored so they can't inflate its count.
 */
export function buildConnectionCounts(concepts: HubConceptSummary[]): Map<string, number> {
  const counts = new Map<string, number>()
  const bump = (id: string, by: number) => counts.set(id, (counts.get(id) ?? 0) + by)
  for (const c of concepts) {
    const refs = new Set(c.hubRefs ?? [])
    refs.delete(c.id)
    bump(c.id, refs.size)
    for (const r of refs) bump(r, 1)
  }
  return counts
}
