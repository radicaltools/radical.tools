/**
 * The Hub catalogue's list (hubStore): what the tag and status chips leave
 * in it, the counts the chips show, and the order of each sort.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { HubConceptSummary } from '@radical/common/hubFormat'
import { buildConnectionCounts, useHubStore } from '../src/store/hubStore'

interface Spec { id: string; name: string; group: string; tags: string[]; status?: string; description?: string; hubRefs?: string[] }

const concept = (s: Spec): HubConceptSummary => ({
  id: s.id,
  category: 'concern',
  name: s.name,
  description: s.description ?? `About ${s.name.toLowerCase()}.`,
  tags: s.tags,
  concern: { id: s.id, trigger: 'LIST NODES', why: 'It applies.', group: s.group },
  ...(s.hubRefs ? { hubRefs: s.hubRefs } : {}),
  file: `concern/${s.id}.radical`,
  nodeCount: 1,
  relationCount: 0,
  rootTypes: ['need'],
  preview: s.status ? { status: s.status } : {},
})

const CATALOGUE: HubConceptSummary[] = [
  concept({ id: 'auth', name: 'Authentication', group: 'security', tags: ['identity', 'login'], status: 'accepted', hubRefs: ['secrets', 'audit'] }),
  concept({ id: 'secrets', name: 'Secrets', group: 'security', tags: ['keys'], status: 'proposed', hubRefs: ['audit'] }),
  concept({ id: 'audit', name: 'Audit trail', group: 'compliance', tags: ['identity', 'logging'], status: 'accepted' }),
  concept({ id: 'backup', name: 'Backup and recovery', group: 'operability', tags: ['logging'], status: 'draft', description: 'Restore the data after a loss.' }),
  concept({ id: 'versioning', name: 'API versioning', group: 'api', tags: ['identity'], hubRefs: ['versioning', 'auth', 'auth'] }),
]

const shown = (): string[] => useHubStore.getState().filteredConcepts().map((c) => c.id)

beforeEach(() => {
  useHubStore.setState({ concepts: CATALOGUE, activeCategory: null, searchQuery: '', activeTags: new Set(), activeStatuses: new Set(), sortBy: 'name' })
})

describe('tag and status chips', () => {
  it('a chosen tag leaves only the concepts that carry it, and a second tag adds those that carry the other', () => {
    useHubStore.getState().toggleTag('logging')
    expect(shown()).toEqual(['audit', 'backup'])
    useHubStore.getState().toggleTag('keys')
    expect(shown()).toEqual(['audit', 'backup', 'secrets'])
    // Toggled again, the chip is off.
    useHubStore.getState().toggleTag('logging')
    expect(shown()).toEqual(['secrets'])
  })

  it('chosen statuses work the same way, and a concept without a status matches none', () => {
    useHubStore.getState().toggleStatus('draft')
    expect(shown()).toEqual(['backup'])
    useHubStore.getState().toggleStatus('proposed')
    expect(shown()).toEqual(['backup', 'secrets'])
    expect(shown()).not.toContain('versioning')
  })

  it('tags, statuses, the category and the search narrow each other', () => {
    const s = useHubStore.getState()
    s.toggleTag('identity')
    expect(shown()).toEqual(['versioning', 'audit', 'auth'])
    s.toggleStatus('accepted')
    expect(shown()).toEqual(['audit', 'auth'])
    s.setCategory('security')
    expect(shown()).toEqual(['auth'])
    s.setCategory(null)
    s.setSearch('trail')
    expect(shown()).toEqual(['audit'])
    // The search reads the name, the description and the tags.
    s.setTags(new Set())
    s.setStatuses(new Set())
    s.setSearch('RESTORE')
    expect(shown()).toEqual(['backup'])
    s.setSearch('login')
    expect(shown()).toEqual(['auth'])
  })

  it('each chip has the number of concepts of the whole catalogue that carry its value, the most used first', () => {
    const s = useHubStore.getState()
    expect(s.allTags()).toEqual([
      { tag: 'identity', count: 3 },
      { tag: 'logging', count: 2 },
      { tag: 'login', count: 1 },
      { tag: 'keys', count: 1 },
    ])
    expect(s.allStatuses()).toEqual([
      { status: 'accepted', count: 2 },
      { status: 'proposed', count: 1 },
      { status: 'draft', count: 1 },
    ])
    // The counts are the catalogue's, whatever is chosen.
    s.toggleTag('keys')
    expect(useHubStore.getState().allTags()[0]).toEqual({ tag: 'identity', count: 3 })
  })

  it('a catalogue where no concept has a status has no status chip', () => {
    useHubStore.setState({ concepts: CATALOGUE.map((c) => ({ ...c, preview: {} })) })
    expect(useHubStore.getState().allStatuses()).toEqual([])
  })
})

describe('the Sort list', () => {
  it('Name orders by name', () => {
    expect(useHubStore.getState().sortBy).toBe('name')
    expect(useHubStore.getState().filteredConcepts().map((c) => c.name)).toEqual(['API versioning', 'Audit trail', 'Authentication', 'Backup and recovery', 'Secrets'])
  })

  it('Category orders by the groups\' own order, by name within a group', () => {
    useHubStore.getState().setSortBy('category')
    // security, api, compliance, operability.
    expect(shown()).toEqual(['auth', 'secrets', 'versioning', 'audit', 'backup'])
  })

  it('Connections orders by how many concepts each links to or is linked from, ties by name', () => {
    // auth → secrets, audit; ← versioning: 3. audit ← auth, secrets: 2. secrets → audit; ← auth: 2.
    // versioning → auth (itself and the repeat not counted): 1. backup: 0.
    expect(Object.fromEntries(buildConnectionCounts(CATALOGUE))).toEqual({ auth: 3, secrets: 2, audit: 2, versioning: 1, backup: 0 })
    useHubStore.getState().setSortBy('connections')
    expect(shown()).toEqual(['auth', 'audit', 'secrets', 'versioning', 'backup'])
  })

  it('a sort orders what the chips left', () => {
    const s = useHubStore.getState()
    s.setSortBy('connections')
    s.toggleTag('identity')
    expect(shown()).toEqual(['auth', 'audit', 'versioning'])
  })
})
