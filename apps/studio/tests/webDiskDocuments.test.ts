// Models the browser keeps on the user's disk (File System Access API): a
// single file, or a Markdown folder. The browser hands Studio a handle,
// which Studio stores in IndexedDB; after a reload the handle is still
// there, but the permission to use it is not until the user grants it again.
//
//   - Until then nothing is read from or written to the file or folder: a
//     save of the empty or stale model the page holds would replace the
//     user's files.
//   - Removing such a model from the list removes the entry and the stored
//     handle, never the file or the folder.
//
// The browser is the part replaced here: the pickers, the handles (which
// count what is done to them) and IndexedDB. A reload is a fresh copy of
// Studio's modules over the same storage.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { serializeToMdFolder } from '@radical/common/formats/mdFolder'
import type { DiagramData } from '@radical/common/c4'

class MemLS {
  private map = new Map<string, string>()
  getItem(k: string): string | null { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string): void { this.map.set(k, String(v)) }
  removeItem(k: string): void { this.map.delete(k) }
  clear(): void { this.map.clear() }
  key(i: number): string | null { return [...this.map.keys()][i] ?? null }
  get length(): number { return this.map.size }
}

/** IndexedDB as far as Studio's handle store uses it: one database of
 *  object stores, each a map, with the requests answered a moment later. */
function fakeIndexedDB() {
  const stores = new Map<string, Map<string, unknown>>()
  const later = (fn: () => void): void => { setTimeout(fn, 0) }
  let created = false
  return {
    /** The keys under which a handle is stored. */
    keys: (): string[] => [...(stores.get('handles')?.keys() ?? [])],
    open() {
      const req: any = {}
      const db = {
        objectStoreNames: { contains: (name: string) => stores.has(name) },
        createObjectStore: (name: string) => { stores.set(name, new Map()) },
        transaction(name: string) {
          const tx: any = {}
          const data = stores.get(name)!
          tx.objectStore = () => ({
            put: (value: unknown, key: string) => { data.set(key, value) },
            get: (key: string) => { const got: any = { result: data.get(key) }; later(() => got.onsuccess?.()); return got },
            delete: (key: string) => { data.delete(key) },
          })
          later(() => tx.oncomplete?.())
          return tx
        },
        close() {},
      }
      later(() => {
        req.result = db
        if (!created) { created = true; req.onupgradeneeded?.() }
        req.onsuccess?.()
      })
      return req
    },
  }
}

type Permission = 'granted' | 'prompt' | 'denied'
let clock = 0

/** What a handle's permission is, and what asking the user gives. */
class Access {
  permission: Permission = 'granted'
  /** Whether the user says yes when asked. */
  grants = true
  queryPermission = (): Promise<Permission> => Promise.resolve(this.permission)
  requestPermission = (): Promise<Permission> => {
    this.permission = this.grants ? 'granted' : 'denied'
    return Promise.resolve(this.permission)
  }
}

class FakeFile extends Access {
  kind = 'file' as const
  lastModified = ++clock
  reads = 0
  writes = 0
  constructor(public name: string, public data: string) { super() }
  getFile(): Promise<{ text(): Promise<string>; lastModified: number; size: number }> {
    this.reads++
    return Promise.resolve({ text: () => Promise.resolve(this.data), lastModified: this.lastModified, size: this.data.length })
  }
  createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }> {
    return Promise.resolve({
      write: (d: string) => { this.data = d; this.writes++; this.lastModified = ++clock; return Promise.resolve() },
      close: () => Promise.resolve(),
    })
  }
}

class FakeDir extends Access {
  kind = 'directory' as const
  children = new Map<string, FakeDir | FakeFile>()
  /** What was listed, made or removed in this folder and below. */
  touched: string[] = []
  constructor(public name: string, private root?: FakeDir) { super() }
  private note(what: string): void { (this.root ?? this).touched.push(what) }
  async *entries(): AsyncIterableIterator<[string, FakeDir | FakeFile]> {
    this.note(`list ${this.name}`)
    for (const [k, v] of this.children) yield [k, v]
  }
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FakeDir> {
    let child = this.children.get(name)
    if (!child) {
      if (!opts?.create) return Promise.reject(new Error('NotFound'))
      this.note(`make ${name}/`)
      child = new FakeDir(name, this.root ?? this)
      this.children.set(name, child)
    }
    if (!(child instanceof FakeDir)) return Promise.reject(new Error('TypeMismatch'))
    return Promise.resolve(child)
  }
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FakeFile> {
    let child = this.children.get(name)
    if (!child) {
      if (!opts?.create) return Promise.reject(new Error('NotFound'))
      this.note(`make ${name}`)
      child = new FakeFile(name, '')
      this.children.set(name, child)
    }
    if (!(child instanceof FakeFile)) return Promise.reject(new Error('TypeMismatch'))
    return Promise.resolve(child)
  }
  removeEntry(name: string): Promise<void> {
    this.note(`remove ${name}`)
    this.children.delete(name)
    return Promise.resolve()
  }
  /** Every file below, path → content. */
  files(prefix = ''): Record<string, string> {
    const out: Record<string, string> = {}
    for (const [name, child] of this.children) {
      if (child instanceof FakeDir) Object.assign(out, child.files(`${prefix}${name}/`))
      else out[`${prefix}${name}`] = child.data
    }
    return out
  }
  /** How often a file below was written. */
  writes(): number {
    return [...this.children.values()].reduce((n, child) => n + (child instanceof FakeDir ? child.writes() : child.writes), 0)
  }
}

/** A folder on the user's disk holding `model` as a Markdown folder. */
function modelFolder(name: string, model: DiagramData): FakeDir {
  const root = new FakeDir(name)
  for (const [path, content] of Object.entries(serializeToMdFolder(model, name))) {
    const parts = path.split('/')
    let dir = root
    for (const part of parts.slice(0, -1)) {
      if (!dir.children.has(part)) dir.children.set(part, new FakeDir(part, root))
      dir = dir.children.get(part) as FakeDir
    }
    dir.children.set(parts.at(-1)!, new FakeFile(parts.at(-1)!, content))
  }
  return root
}

const sys = (id: string, label: string) => ({ id, type: 'system' as const, label, collapsed: false, x: 0, y: 0, width: 400, height: 300 })
const SHOP: DiagramData = { nodes: [sys('sys1', 'Shop')], relations: [] }
const EMPTY: DiagramData = { nodes: [], relations: [] }

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await wait(0) }
async function until(check: () => boolean, ms = 4000): Promise<void> {
  const end = Date.now() + ms
  while (!check() && Date.now() < end) await wait(25)
}

const g = globalThis as any
let db: ReturnType<typeof fakeIndexedDB>

/** The pickers of a browser with the File System Access API: the user picks
 *  `file` in Open file…, `folder` in Open folder…. */
function browser(picks: { file?: FakeFile; folder?: FakeDir }): void {
  g.window.showOpenFilePicker = async () => (picks.file ? [picks.file] : [])
  g.window.showSaveFilePicker = async () => { throw new Error('dismissed') }
  g.window.showDirectoryPicker = async () => { if (!picks.folder) throw new Error('dismissed'); return picks.folder }
}

/** Studio loaded in the page: a fresh copy of its document store, over the
 *  browser's storage as it is. With `page`, also its persistence and the
 *  model store, as the app runs them. */
async function visit(opts?: { page?: boolean }) {
  vi.resetModules()
  const { documents } = await import('../src/renderer/src/store/documentStore')
  const { loadHandle } = await import('../src/renderer/src/persist/webFolder')
  if (!opts?.page) return { documents, loadHandle }
  const { reloadActiveDocument } = await import('../src/renderer/src/persistence/autosave')
  const { useDiagramStore } = await import('@radical/ui/store/diagramStore')
  useDiagramStore.getState().setAppMode('designer')
  const labels = (): string[] => Object.values(useDiagramStore.getState().c4Nodes).map((n) => n.label).sort()
  return { documents, loadHandle, reloadActiveDocument, useDiagramStore, labels }
}

beforeEach(() => {
  g.localStorage = new MemLS()
  if (!g.crypto?.randomUUID) g.crypto = { randomUUID: () => 'id-' + Math.random().toString(36).slice(2) }
  db = fakeIndexedDB()
  g.indexedDB = db
  delete g.window.electronAPI
})
afterEach(() => {
  for (const name of ['indexedDB', 'showOpenFilePicker', 'showSaveFilePicker', 'showDirectoryPicker', 'electronAPI']) delete g[name]
})

describe('a browser file or folder model whose permission is not granted again', () => {
  it('a file is neither read nor written until Reconnect grants access, and is read again then', async () => {
    const file = new FakeFile('shop.radical', JSON.stringify(SHOP, null, 2))
    browser({ file })

    // The first visit: opened with the picker, which grants access.
    const first = await visit()
    const meta = (await first.documents.importFromFile())!
    expect(meta).toMatchObject({ source: 'fs', name: 'shop' })
    expect(first.documents.awaitsReconnect(meta.id)).toBe(false)
    expect((await first.documents.loadDocument(meta.id))!.nodes.map((n) => n.label)).toEqual(['Shop'])

    // The page is loaded again: the handle is there, the permission is not.
    file.permission = 'prompt'
    const onDisk = file.data
    const [reads, writes] = [file.reads, file.writes]
    const app = await visit({ page: true })
    await settle()
    expect(app.documents.getActiveId()).toBe(meta.id)
    expect(app.documents.awaitsReconnect(meta.id)).toBe(true)
    expect(await app.documents.loadDocument(meta.id)).toBeNull()
    // The user edits what the page shows meanwhile, and a save is asked for.
    app.useDiagramStore!.getState().addNode(sys('', 'Stray') as any)
    await wait(900)
    await app.documents.saveDocument(meta.id, EMPTY)
    expect(file.writes).toBe(writes)
    expect(file.reads).toBe(reads)
    expect(file.data).toBe(onDisk)

    // Asked, the user refuses: as before.
    file.grants = false
    expect(await app.documents.reconnect(meta.id)).toBe(false)
    expect(app.documents.awaitsReconnect(meta.id)).toBe(true)
    await app.documents.saveDocument(meta.id, EMPTY)
    expect(file.data).toBe(onDisk)

    // Reconnect… on its row: access granted, then the model is read again.
    file.permission = 'prompt'
    file.grants = true
    expect(await app.documents.reconnect(meta.id)).toBe(true)
    expect(app.documents.awaitsReconnect(meta.id)).toBe(false)
    app.reloadActiveDocument!()
    await until(() => app.labels!().join() === 'Shop')
    expect(app.labels!()).toEqual(['Shop'])
    expect(file.data).toBe(onDisk)

    // From here edits are saved to the file.
    app.useDiagramStore!.getState().addNode(sys('', 'Billing') as any)
    await until(() => file.data.includes('Billing'))
    expect((JSON.parse(file.data) as DiagramData).nodes.map((n) => n.label).sort()).toEqual(['Billing', 'Shop'])
  }, 20_000)

  it('a folder is neither read nor written until Reconnect grants access, and is read again then', async () => {
    const folder = modelFolder('shop-model', SHOP)
    browser({ folder })

    const first = await visit()
    const meta = (await first.documents.importFromFolder())!
    expect(meta).toMatchObject({ source: 'md' })
    expect(first.documents.awaitsReconnect(meta.id)).toBe(false)
    expect((await first.documents.loadDocument(meta.id))!.nodes.map((n) => n.label)).toEqual(['Shop'])
    await settle()

    // The page is loaded again.
    folder.permission = 'prompt'
    const onDisk = folder.files()
    const writes = folder.writes()
    folder.touched.length = 0
    const app = await visit()
    expect(app.documents.awaitsReconnect(meta.id)).toBe(true)
    expect(await app.documents.loadDocument(meta.id)).toBeNull()
    // The empty model a page without the folder's holds: written, it would
    // take every element's file out of the folder.
    await app.documents.saveDocument(meta.id, EMPTY)
    await settle()
    expect(folder.touched).toEqual([])
    expect(folder.writes()).toBe(writes)
    expect(folder.files()).toEqual(onDisk)

    // Reconnect… on its row.
    expect(await app.documents.reconnect(meta.id)).toBe(true)
    expect(app.documents.awaitsReconnect(meta.id)).toBe(false)
    const model = (await app.documents.loadDocument(meta.id))!
    expect(model.nodes.map((n) => n.label)).toEqual(['Shop'])
    await app.documents.saveDocument(meta.id, { ...model, nodes: [...model.nodes, sys('sys2', 'Billing')] })
    expect(Object.values(folder.files()).some((text) => text.includes('Billing'))).toBe(true)
    expect(Object.keys(folder.files())).toEqual(expect.arrayContaining(Object.keys(onDisk)))
  }, 20_000)
})

describe('a file or folder model removed from the list of models', () => {
  it('in the browser: the entry and its stored handle go, the file and the folder stay as they are', async () => {
    const file = new FakeFile('shop.radical', JSON.stringify(SHOP, null, 2))
    const folder = modelFolder('shop-model', SHOP)
    browser({ file, folder })
    const { documents, loadHandle } = await visit()
    const fileDoc = (await documents.importFromFile())!
    const folderDoc = (await documents.importFromFolder())!
    await documents.loadDocument(folderDoc.id)
    await settle()
    expect(documents.listDocuments().map((d) => d.id).sort()).toEqual([fileDoc.id, folderDoc.id].sort())
    expect(db.keys().sort()).toEqual([fileDoc.id, folderDoc.id].sort())
    const onDisk = { file: file.data, folder: folder.files() }
    const writes = { file: file.writes, folder: folder.writes() }
    folder.touched.length = 0

    documents.deleteDocument(fileDoc.id)
    documents.deleteDocument(folderDoc.id)
    await settle()

    expect(documents.listDocuments()).toEqual([])
    expect(await loadHandle(fileDoc.id)).toBeNull()
    expect(await loadHandle(folderDoc.id)).toBeNull()
    expect(file.data).toBe(onDisk.file)
    expect(file.writes).toBe(writes.file)
    expect(folder.files()).toEqual(onDisk.folder)
    expect(folder.writes()).toBe(writes.folder)
    expect(folder.touched.filter((what) => !what.startsWith('list '))).toEqual([])
    // Gone from the list, a save asked for it late writes nothing either.
    await documents.saveDocument(fileDoc.id, EMPTY)
    await documents.saveDocument(folderDoc.id, EMPTY)
    expect(file.data).toBe(onDisk.file)
    expect(folder.files()).toEqual(onDisk.folder)
  })

  it('in the desktop app: the entries go, and the app asks nothing of the disk', async () => {
    // Every capability the desktop app gives the page (src/preload/index.ts),
    // each writing down that it was asked.
    const capabilities = [...readFileSync(new URL('../src/preload/index.ts', import.meta.url), 'utf8').matchAll(/^ {2}(\w+): \(/gm)].map(([, name]) => name)
    expect(capabilities).toEqual(expect.arrayContaining(['readFile', 'writeFile', 'readFolder', 'writeFolder']))
    const asked: string[] = []
    g.window.electronAPI = Object.fromEntries(capabilities.map((name) => [name, (...args: unknown[]) => {
      asked.push(`${name} ${String(args[0])}`)
      return Promise.resolve({ success: false })
    }]))
    const { documents } = await visit()
    const fileDoc = documents.createFSDocument('/tmp/shop.radical')
    const folderDoc = documents.createMdDocument('/tmp/shop-model')
    expect(documents.listDocuments().map((d) => d.source).sort()).toEqual(['fs', 'md'])
    // The fake is heard: a read of the file goes through it.
    await documents.loadDocument(fileDoc.id).catch(() => null)
    expect(asked).toEqual(['readFile /tmp/shop.radical'])
    asked.length = 0

    documents.deleteDocument(fileDoc.id)
    documents.deleteDocument(folderDoc.id)
    await settle()

    expect(documents.listDocuments()).toEqual([])
    expect(documents.getActiveId()).toBeNull()
    expect(asked).toEqual([])
  })
})
