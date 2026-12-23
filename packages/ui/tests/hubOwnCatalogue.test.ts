/**
 * Where the Hub store reads the concern packs: the Hub's own site from the
 * catalogue served beside it (ADR Fonts are served with the pages), Studio
 * from the Hub its source names (ADR One Hub address, read live).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HubReader, type HubAnswer } from '@radical/common/hubReader'
import type { HubConceptSummary } from '@radical/common/hubFormat'

const summary = (id: string): HubConceptSummary => ({
  id, category: 'concern', name: id, description: '', tags: [], file: `concern/${id}.radical`, nodeCount: 1, relationCount: 0, rootTypes: ['adr'], preview: {},
  concern: { id, trigger: 'LIST NODES', why: 'w', group: 'Operations' },
})
const answer = (body: unknown): HubAnswer => ({ status: 200, type: 'application/json', body: JSON.stringify(body) })

beforeEach(() => vi.resetModules())
afterEach(() => vi.unstubAllGlobals())

describe('where the packs come from', () => {
  it("the Hub's own site reads the catalogue beside it, and nothing else", async () => {
    const urls: string[] = []
    vi.stubGlobal('location', { origin: 'https://hub.radical.tools' })
    vi.stubGlobal('fetch', async (url: string) => { urls.push(url); return new Response(JSON.stringify([summary('one')]), { headers: { 'content-type': 'application/json' } }) })
    const { useHubStore } = await import('../src/store/hubStore')
    await useHubStore.getState().fetchConcepts()
    expect(urls).toEqual(['https://hub.radical.tools/hub/v2/index.json'])
    expect(useHubStore.getState()).toMatchObject({ error: null, loading: false, hub: { state: 'read' }, concepts: [{ id: 'one' }] })
  })

  it('follows the address of its source, and shows no pack of another Hub meanwhile', async () => {
    const { setHubSource, useHubStore } = await import('../src/store/hubStore')
    let address = 'https://a.example'
    const reader = new HubReader({
      accepted: () => true,
      get: async (url) => {
        // The person opens another model while the first Hub answers.
        if (url.startsWith('https://a.example/')) address = 'https://b.example'
        return url.endsWith('index.json') ? answer([summary(url.startsWith('https://a.') ? 'of-a' : 'of-b')]) : answer({ hub: { id: 'of-b' }, nodes: [{ id: 'n', type: 'adr' }] })
      },
    })
    setHubSource({ reader, address: async () => address })
    await useHubStore.getState().fetchConcepts()
    expect(useHubStore.getState()).toMatchObject({ hub: { hub: 'https://b.example' }, concepts: [{ id: 'of-b' }] })
    expect((await useHubStore.getState().loadConcept('of-b')).nodes).toHaveLength(1)
    await expect(useHubStore.getState().loadConcept('of-a')).rejects.toThrow('Unknown hub concept')
  })

  it('says why there are no packs: the Hub is away, or its address cannot be told', async () => {
    const { setHubSource, useHubStore } = await import('../src/store/hubStore')
    const reader = new HubReader({ accepted: () => true, get: async () => { throw new TypeError('Failed to fetch') } })
    setHubSource({ reader, address: async () => 'https://a.example' })
    await useHubStore.getState().fetchConcepts()
    expect(useHubStore.getState()).toMatchObject({ hub: { state: 'none' }, concepts: [], error: 'Open decisions were not checked: the Hub a.example was not read: it does not answer (Failed to fetch).' })
    setHubSource({ reader, address: async () => { throw new Error('.radical/radical.json: "hub" is the address of a Hub') } })
    await useHubStore.getState().fetchConcepts()
    expect(useHubStore.getState()).toMatchObject({ hub: { state: 'no-address' }, error: 'Open decisions were not checked: .radical/radical.json: "hub" is the address of a Hub.' })
  })
})
