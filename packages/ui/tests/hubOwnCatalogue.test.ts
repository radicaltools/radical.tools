/**
 * Where a production build reads the concern packs: the Hub beside itself,
 * so that it shows the catalogue it was built with and waits for no other
 * server (ADR Fonts are served with the pages); Studio from the Hub, with
 * its own copy as the fallback.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

const g = globalThis as { __RADICAL_PROFILE?: string }

/** The addresses asked for the catalogue by a build of `profile`; `down`: the first is not there. */
async function asked(profile: 'viewer' | undefined, down = false): Promise<string[]> {
  g.__RADICAL_PROFILE = profile
  vi.resetModules()
  vi.stubEnv('DEV', false)
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    return down && urls.length === 1 ? new Response('', { status: 404 }) : new Response('[]', { headers: { 'content-type': 'application/json' } })
  })
  const { useHubStore } = await import('../src/store/hubStore')
  await useHubStore.getState().fetchConcepts()
  expect(useHubStore.getState().error).toBeNull()
  return urls
}

describe('the catalogue a build reads', () => {
  afterEach(() => {
    delete g.__RADICAL_PROFILE
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it("is the one beside it in the Hub, and the Hub's in Studio", async () => {
    expect(await asked('viewer')).toEqual(['/hub/index.json'])
    expect(await asked(undefined)).toEqual(['https://hub.radical.tools/hub/index.json'])
    expect(await asked('viewer', true)).toEqual(['/hub/index.json', 'https://hub.radical.tools/hub/index.json'])
  })
})
