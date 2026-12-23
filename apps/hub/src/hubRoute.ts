// ─── Hub deep links ──────────────────────────────────────────────────────────
//
// Same key/value segment grammar as the studio router (route.ts), scoped to
// the catalogue:
//
//   #/browse
//   #/for/<QUESTION:answer,…>
//   #/c/<conceptId>[/v/<read|canvas|wiki|table>][/cv/<namedViewId>][/cat/<category>][/tag/<tag,tag>][/status/<status,status>][/sort/<name|category|connections>][/for/<QUESTION:answer,…>]
//
// `c` selects the concept shown in the viewer, `v` its presentation, `cat` /
// `tag` / `status` / `sort` the catalogue filters. `tag` and `status` hold a
// comma-separated list (multiple values in the same facet OR together — see
// hubStore's filteredConcepts). An empty hash is the landing page; `browse`
// is the unfiltered catalogue with nothing selected (any concept / filter
// implies the catalogue too). `for` holds the answers to the project
// profile's questions, on the landing page and in the catalogue; an answer
// the profile does not have is left out where the questions are known (HubApp).

import type { HubViewKind } from './conceptToDiagram'
import type { HubSortKey } from '@radical/ui/viewer'
import { formatProfile, parseProfile, type ScopeAnswers } from '@radical/common/concernScope'

export interface HubRoute {
  /** Catalogue is open (implied when concept / category / tag / status is set). */
  browse?: boolean
  concept?: string
  view?: HubViewKind
  /** One of the concept's named views, in the mode given by `view`. */
  namedView?: string
  category?: string
  /** Comma-separated tag list. */
  tag?: string
  /** Comma-separated status list. */
  status?: string
  sort?: HubSortKey
  /** The answers to the project profile's questions. */
  profile?: ScopeAnswers
}

const VIEW_KINDS: readonly HubViewKind[] = ['read', 'canvas', 'wiki', 'table']
const SORT_KEYS: readonly HubSortKey[] = ['name', 'category', 'connections']

export function parseHubHash(hash: string): HubRoute {
  const raw = hash.replace(/^#\/?/, '')
  if (!raw) return {}
  const parts = raw.split('/').filter(Boolean)
  const browseFlag = parts[0] === 'browse'
  if (browseFlag) parts.shift()
  const entries: Array<[string, string]> = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    try {
      entries.push([parts[i], decodeURIComponent(parts[i + 1])])
    } catch {
      entries.push([parts[i], parts[i + 1]])
    }
  }
  const map: Record<string, string> = Object.fromEntries(entries)
  const view = (VIEW_KINDS as readonly string[]).includes(map.v) ? (map.v as HubViewKind) : undefined
  const sort = (SORT_KEYS as readonly string[]).includes(map.sort) ? (map.sort as HubSortKey) : undefined
  const concept = map.c || undefined
  const namedView = map.cv || undefined
  const category = map.cat || undefined
  const tag = map.tag || undefined
  const status = map.status || undefined
  const profile = parseProfile(map.for)
  const browse = browseFlag || !!(concept || category || tag || status || sort)
  return {
    ...(browse ? { browse: true } : {}),
    concept,
    view,
    ...(namedView ? { namedView } : {}),
    category,
    tag,
    status,
    sort,
    ...(profile ? { profile } : {}),
  }
}

export function formatHubHash(route: HubRoute): string {
  const segs: string[] = []
  if (route.concept) segs.push('c', encodeURIComponent(route.concept))
  if (route.concept && route.view) segs.push('v', route.view)
  if (route.concept && route.view && route.namedView) segs.push('cv', encodeURIComponent(route.namedView))
  if (route.category) segs.push('cat', encodeURIComponent(route.category))
  if (route.tag) segs.push('tag', encodeURIComponent(route.tag))
  if (route.status) segs.push('status', encodeURIComponent(route.status))
  if (route.sort) segs.push('sort', route.sort)
  if (segs.length === 0 && route.browse) segs.push('browse')
  if (route.profile) segs.push('for', encodeURIComponent(formatProfile(route.profile)))
  if (segs.length === 0) return ''
  return '#/' + segs.join('/')
}

/** Deep link that opens the studio with the given concepts pre-selected in
 *  its import modal (App.tsx, takeHubLink), with the project profile where
 *  the packs were picked by one. */
export function studioImportUrl(studioUrl: string, conceptIds: string[], profile?: ScopeAnswers): string {
  return `${studioUrl}?hub=${encodeURIComponent(conceptIds.join(','))}${profile ? `&profile=${encodeURIComponent(formatProfile(profile))}` : ''}`
}
