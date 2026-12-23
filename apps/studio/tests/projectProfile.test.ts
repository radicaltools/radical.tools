/**
 * The project profile kept with a model: in a folder's check.json, or for a
 * model in the browser in the documents' index. It moves with the model, no
 * answer given is lost to another, and one that could not be kept is said.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { DiagramData } from '@radical/common/c4'
import type { ScopeQuestion } from '@radical/common/concernScope'
import { documents, StorageFullError, useDocumentsStore } from '../src/renderer/src/store/documentStore'
import { adoptProfile, saveProjectProfile } from '../src/renderer/src/persistence/inspector'
import { READ_ONLY_NOTICE } from '../src/renderer/src/persistence/readOnly'

class MemLS {
  full = false
  private map = new Map<string, string>()
  getItem(k: string): string | null { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string): void { if (this.full) throw new Error('QuotaExceededError'); this.map.set(k, String(v)) }
  removeItem(k: string): void { this.map.delete(k) }
  clear(): void { this.map.clear() }
  key(i: number): string | null { return [...this.map.keys()][i] ?? null }
  get length(): number { return this.map.size }
}

const option = (value: string) => ({ value, label: value, description: value })
const QUESTIONS: ScopeQuestion[] = [
  { key: 'SIZE', label: 'How large?', default: 'small', options: [option('small'), option('team')] },
  { key: 'USERS', label: 'Who?', default: 'staff', options: [option('staff'), option('public')] },
]
const MODEL: DiagramData = { nodes: [{ id: 'sys', type: 'system', label: 'Shop', collapsed: false, x: 0, y: 0, width: 400, height: 300 }], relations: [] }

let storage: MemLS
const doc = (id: string) => useDocumentsStore.getState().docs.find((d) => d.id === id)

/** A disk with one folder: its model and its check.json. */
function installFolder(config: string | null = null): { config: string | null } {
  const files: Record<string, string> = {}
  const disk = { config }
  ;(globalThis as any).window.electronAPI = {
    pickFolder: vi.fn(async () => ({ success: true, folderPath: '/tmp/model' })),
    readFolder: vi.fn(async () => ({ success: true, files: { ...files } })),
    readFile: vi.fn(async () => ({ success: false })),
    writeFolder: vi.fn(async (_: string, written: Record<string, string>) => { Object.assign(files, written); return { success: true } }),
    readCheckFiles: vi.fn(async () => ({ success: true, config: disk.config })),
    writeCheckConfig: vi.fn(async (_: string, content: string) => { disk.config = content; return { success: true } }),
  }
  return disk
}
const profileIn = (config: string | null): unknown => JSON.parse(config ?? '{}').profile

describe('the project profile kept with a model', () => {
  beforeEach(() => {
    storage = new MemLS()
    ;(globalThis as any).localStorage = storage
    delete (globalThis as any).window.electronAPI
  })

  it('goes into the folder a model of the browser is saved in, and back with it (Profile moves with the model)', async () => {
    const disk = installFolder()
    const { id } = documents.createLSDocument('Shop', MODEL)
    documents.setActiveId(id)
    await saveProjectProfile({ SIZE: 'team' }, QUESTIONS)
    expect(doc(id)!.profile).toEqual({ SIZE: 'team', USERS: 'staff' })
    await documents.saveAsFolder(id, MODEL)
    expect(profileIn(disk.config)).toEqual({ SIZE: 'team', USERS: 'staff' })
    // One place holds it: check.json, which is versioned with the model.
    expect(doc(id)!.profile).toBeUndefined()

    documents.moveToBrowser(id, MODEL, await documents.readProfile(id))
    expect(doc(id)).toMatchObject({ source: 'ls', profile: { SIZE: 'team', USERS: 'staff' } })
  })

  it('leaves the profile a folder has as it is', async () => {
    const disk = installFolder('{ "rules": { "orphan": "off" }, "profile": { "SIZE": "small" } }')
    const { id } = documents.createLSDocument('Shop', MODEL)
    documents.setActiveId(id)
    await saveProjectProfile({ SIZE: 'team' }, QUESTIONS)
    await documents.saveAsFolder(id, MODEL, () => true)
    expect(profileIn(disk.config)).toEqual({ SIZE: 'small' })
  })

  it('keeps both of two answers given before the first is written (Two answers given at once)', async () => {
    const disk = installFolder('{ "rules": { "orphan": "off" }, "profile": { "SIZE": "small", "USERS": "staff" } }')
    const { id } = documents.createLSDocument('Shop', MODEL)
    documents.setActiveId(id)
    await documents.saveAsFolder(id, MODEL, () => true)
    await Promise.all([saveProjectProfile({ SIZE: 'team' }, QUESTIONS), saveProjectProfile({ USERS: 'public' }, QUESTIONS)])
    expect(JSON.parse(disk.config!)).toEqual({ rules: { orphan: 'off' }, profile: { SIZE: 'team', USERS: 'public' } })
  })

  it('says when the browser takes no more, and keeps the answers it had (Profile that cannot be kept)', async () => {
    const { id } = documents.createLSDocument('Shop', MODEL)
    documents.setActiveId(id)
    await saveProjectProfile({ SIZE: 'team' }, QUESTIONS)
    storage.full = true
    await expect(saveProjectProfile({ SIZE: 'small' }, QUESTIONS)).rejects.toThrow(StorageFullError)
    storage.full = false
    expect(doc(id)!.profile).toEqual({ SIZE: 'team', USERS: 'staff' })
    // The next answer is saved again.
    await saveProjectProfile({ USERS: 'public' }, QUESTIONS)
    expect(doc(id)!.profile).toEqual({ SIZE: 'team', USERS: 'public' })
  })

  it('takes from a link the answers it knows, one it does not know costing that answer alone', async () => {
    const { id } = documents.createLSDocument('Shop', MODEL)
    documents.setActiveId(id)
    expect(await adoptProfile({ TEAM: 'big' }, QUESTIONS)).toBe(false)
    expect(await adoptProfile({ SIZE: 'team', TEAM: 'big', USERS: 'aliens' }, QUESTIONS)).toBe(true)
    expect(doc(id)!.profile).toEqual({ SIZE: 'team', USERS: 'staff' })
  })

  it('is refused by a model read from GitHub', async () => {
    const { id } = documents.createLSDocument('Shop', MODEL)
    documents.setActiveId(id)
    const { docs } = useDocumentsStore.getState()
    useDocumentsStore.setState({ docs: docs.map((d) => (d.id === id ? { ...d, source: 'gh' as const } : d)) })
    expect(await adoptProfile({ SIZE: 'team' }, QUESTIONS)).toBe(false)
    await expect(saveProjectProfile({ SIZE: 'team' }, QUESTIONS)).rejects.toThrow(READ_ONLY_NOTICE)
  })
})
