// ─── The Hub of the open model ───────────────────────────────────────────────
//
// Which Hub Studio takes the concern packs from (ADR One Hub address, read
// live): "hub" of the repository's .radical/radical.json, as the CLI and the
// MCP server read it, or hub.radical.tools; for a model that has no
// repository (kept in this browser or in one file) the address of Studio's
// settings. Studio adds how it fetches, which other Hubs the person accepted
// here, and the copy kept in IndexedDB.

import { DEFAULT_HUB, HUB_ADDRESS_RULE, HubReader, hubAddress, hubGet } from '@radical/common/hubReader'
import { parseRepositoryFile, serializeRepositoryFile, type RepositoryFile } from '@radical/common/repositoryMapping'
import { setHubSource, useHubStore } from '@radical/ui/store/hubStore'
import { host } from '../platform/host'
import { documents, useDocumentsStore } from '../store/documentStore'
import { keepHub, keptHub } from './keptHub'

const SETTING = 'radical-hub'
const ACCEPTED = 'radical-hubs-accepted'

const stored = (key: string): string | null => { try { return localStorage.getItem(key) } catch { return null } }

/** The Hub of a project that names none (RADICAL_HUB of a development build). */
const DEFAULT = hubAddress(import.meta.env.VITE_RADICAL_HUB) ?? DEFAULT_HUB

/** The Hub in Studio's settings, for models without a repository. */
export const settingsHub = (): string => hubAddress(stored(SETTING)) ?? DEFAULT

/** The Hubs the person accepted in this Studio. */
function acceptedHubs(): string[] {
  try {
    const list = JSON.parse(stored(ACCEPTED) ?? '[]') as unknown
    return Array.isArray(list) ? list.map(hubAddress).filter((h): h is string => !!h) : []
  } catch { return [] }
}

function remember(hub: string): void {
  localStorage.setItem(ACCEPTED, JSON.stringify([...new Set([...acceptedHubs(), hub])]))
}

/** Whether a model can name its Hub in a repository of its own. */
const inRepository = (source: string | undefined): boolean => source === 'md' || source === 'gh'
const activeSource = (): string | undefined => {
  const id = documents.getActiveId()
  return useDocumentsStore.getState().docs.find((d) => d.id === id)?.source
}

/** The Hub of the open model; rejects when its radical.json does not read. */
async function projectHub(): Promise<string> {
  const id = documents.getActiveId()
  if (!id || !inRepository(activeSource())) return settingsHub()
  const files = await documents.readCheckFiles(id).catch(() => null)
  if (!files) throw new Error('the folder of this model cannot be read yet')
  return (files.repository === null ? undefined : parseRepositoryFile(files.repository).hub) ?? DEFAULT
}

const get = hubGet(async (url, init) => {
  const request = host().httpRequest
  if (!request) return fetch(url, init)
  // The desktop app and VS Code fetch outside the page: no CORS, no page policy.
  const res = await request({ url: String(url), method: 'GET', headers: { accept: 'application/json' } })
  return new Response(res.status === 204 || res.status === 304 ? null : res.body, { status: res.status, headers: res.headers })
})

// Once, as Studio starts (persistence/inspector.ts imports this first).
setHubSource({
  address: projectHub,
  reader: new HubReader({ get, ours: [DEFAULT], accepted: (hub) => acceptedHubs().includes(hub), kept: keptHub, keep: keepHub }),
})

/** Accepts the Hub the project names, in this Studio, and reads it. */
export async function acceptHub(hub: string): Promise<void> {
  remember(hub)
  await useHubStore.getState().fetchConcepts(true)
}

/** Where the open model's Hub is written: the repository's radical.json,
 *  Studio's settings, or a repository Studio cannot write. */
export type HubPlace = 'repository' | 'settings' | 'unreachable'
export async function hubPlace(): Promise<HubPlace> {
  const id = documents.getActiveId()
  if (!id || !inRepository(activeSource())) return 'settings'
  return await documents.canWriteRepositoryFile(id) ? 'repository' : 'unreachable'
}

/** Takes `text` as the Hub of the open model ('' for hub.radical.tools). The
 *  person typed it, which accepts it here. Throws, saying why, when it is no
 *  Hub's address or cannot be written. */
export async function changeHub(text: string): Promise<void> {
  const hub = text.trim() ? hubAddress(text) : undefined
  if (hub === null) throw new Error(`A Hub's address is ${HUB_ADDRESS_RULE}.`)
  if (await hubPlace() === 'settings') {
    if (hub && hub !== DEFAULT) localStorage.setItem(SETTING, hub); else localStorage.removeItem(SETTING)
  } else {
    const id = documents.getActiveId()!
    const text = (await documents.readCheckFiles(id))?.repository
    const { hub: _before, ...rest } = text ? parseRepositoryFile(withoutHub(text)) : { implements: [], verifies: [] } as RepositoryFile
    await documents.writeRepositoryFile(id, serializeRepositoryFile({ ...rest, ...(hub ? { hub } : {}) } as RepositoryFile))
  }
  if (hub) remember(hub)
  await useHubStore.getState().fetchConcepts(true)
}

/** radical.json's text without its "hub", so that an address that does not
 *  read can be corrected here; as it is when it is no JSON at all. */
function withoutHub(text: string): string {
  try {
    const { hub: _hub, ...rest } = JSON.parse(text) as Record<string, unknown>
    return JSON.stringify(rest)
  } catch { return text }
}
