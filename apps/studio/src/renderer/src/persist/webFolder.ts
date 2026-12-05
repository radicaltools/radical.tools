// ─── Web folder backend (File System Access API) ─────────────────────────────
//
// Lets the browser build operate on a real directory of Markdown files, the
// same md-folder format the Electron build uses. Directory handles obtained
// from `showDirectoryPicker()` are persisted in IndexedDB (they are
// structured-cloneable), keyed by document id, so a folder-backed document
// survives reloads — though the browser re-prompts for permission on the next
// session (a `verifyPermission` call within a user gesture re-grants it).
//
// Reads and writes go through an `MdFolderSession` over `handleFolderStorage`,
// which is handle-driven and side-effect-isolated so it can be unit-tested
// against an in-memory fake directory handle.
//
// A model can also live in a single `.radical` file: the file handle from
// `showOpenFilePicker()` / `showSaveFilePicker()` is stored the same way and
// needs the same re-grant after a reload.

import { MD_MANIFEST_FILE, deserializeFromMdFolder, isMdFolderModelPath } from '@radical/common/formats/mdFolder'
import { OLD_STATE_DIR, STATE_DIR, SELECTION_GITIGNORE_CONTENT } from '@radical/common/formats/canvasSelection'
import { MODEL_CACHE_DIR, MODEL_CACHE_NAMES } from '@radical/common/formats/modelCache'
import { readEach, type MdFolderStorage } from '@radical/common/formats/mdFolderSync'
import { DEPS_FILE, FEDERATION_FILE } from '@radical/common/federation'
import { RADICAL_DIR, modelBelow, modelFolderCandidates, noModelIn, startsEmpty } from '@radical/common/modelFolders'
import { FINDING_FILE, findingsFolderOf } from '@radical/crucible/format'

// Minimal structural typings for the File System Access API (avoids depending
// on lib.dom variants that may not ship these definitions).
export interface FsWritable {
  write(data: string): Promise<void>
  close(): Promise<void>
  abort?(): Promise<void>
}

export interface FsFileHandle {
  kind: 'file'
  name: string
  getFile(): Promise<{ text(): Promise<string>; lastModified: number; size: number }>
  createWritable(options?: { keepExistingData?: boolean; mode?: 'exclusive' | 'siloed' }): Promise<FsWritable>
  queryPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>
  requestPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>
}
export interface FsDirHandle {
  kind: 'directory'
  name: string
  entries(): AsyncIterableIterator<[string, FsDirHandle | FsFileHandle]>
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FsDirHandle>
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FsFileHandle>
  removeEntry(name: string, opts?: { recursive?: boolean }): Promise<void>
  queryPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>
  requestPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>
}

/** True when this environment can operate on a directory (Chromium browsers). */
export function webFolderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function' &&
    typeof indexedDB !== 'undefined'
  )
}

/** Prompt the user to choose a directory (read/write). Null if cancelled. */
export async function pickWebDirectory(): Promise<FsDirHandle | null> {
  const w = window as unknown as { showDirectoryPicker?: (o?: unknown) => Promise<FsDirHandle> }
  if (typeof w.showDirectoryPicker !== 'function') return null
  try {
    return await w.showDirectoryPicker({ mode: 'readwrite' })
  } catch {
    return null // user dismissed the picker
  }
}

/** What a picked folder opens: the model, and the repository's .radical/
 *  folder that holds its radical.json, when there is one. The model is
 *  where the CLI finds it (modelFolderCandidates): the folder itself when it
 *  has a radical.md; else the model of the .radical/ folder itself (a
 *  picker showing hidden folders may pick it), the .radical/model of a
 *  repository picked (the picker hides .radical/), or its architecture/,
 *  the old layout; else the folder itself when it is empty, for a new
 *  model. A folder of other files with no model is refused (noModelIn):
 *  opened as an empty model, it got .state/ at once and a second model
 *  beside its code at the first edit. */
export async function openedFolder(picked: FsDirHandle): Promise<{ model: FsDirHandle; radical: FsDirHandle | null }> {
  const hasManifest = (dir: FsDirHandle) => dir.getFileHandle('radical.md').then(() => true, () => false)
  const folderAt = async (path: string): Promise<FsDirHandle | null> => {
    let dir: FsDirHandle | null = picked
    for (const part of path ? path.split('/') : []) dir = dir && await dir.getDirectoryHandle(part).catch(() => null)
    return dir
  }
  for (const candidate of modelFolderCandidates(picked.name)) {
    const model = await folderAt(candidate)
    if (!model || !(await hasManifest(model))) continue
    if (!candidate) return { model, radical: null }
    const radical = picked.name === RADICAL_DIR ? picked : await picked.getDirectoryHandle(RADICAL_DIR).catch(() => null)
    return { model, radical }
  }
  const names: string[] = []
  for await (const [name] of picked.entries()) names.push(name)
  if (!startsEmpty(names)) throw new Error(noModelIn(picked.name))
  return { model: picked, radical: null }
}

/** The model a picked folder holds (see openedFolder). */
export async function modelHandleOf(picked: FsDirHandle): Promise<FsDirHandle> {
  return (await openedFolder(picked)).model
}

/** What a folder picked to write a model into holds besides its model
 *  files: the names of its entries, and the model below it that Open would
 *  find in its place (modelBelow), with that model's name. */
export async function pickedFolderHolds(picked: FsDirHandle): Promise<{ names: string[]; below?: { path: string; model?: string } }> {
  const names: string[] = []
  for await (const [name] of picked.entries()) names.push(name)
  const manifestAt = async (path: string): Promise<FsFileHandle | null> => {
    let dir: FsDirHandle | null = picked
    for (const part of path.split('/')) dir = dir && await dir.getDirectoryHandle(part).catch(() => null)
    return dir && dir.getFileHandle(MD_MANIFEST_FILE).catch(() => null)
  }
  const path = await modelBelow(picked.name, async (p) => !!(await manifestAt(p)))
  if (!path) return { names }
  const manifest = await manifestAt(path)
  const text = manifest ? await (await manifest.getFile()).text().catch(() => '') : ''
  let model: string | undefined
  try {
    model = deserializeFromMdFolder({ [MD_MANIFEST_FILE]: text }).name
  } catch {
    // A manifest that does not read: the refusal names the folder only.
  }
  return { names, below: { path, ...(model ? { model } : {}) } }
}

/** True when this environment can keep a model in a single file it reads and
 *  writes back (Chromium browsers). */
export function webFileSupported(): boolean {
  const w = typeof window !== 'undefined'
    ? window as unknown as { showOpenFilePicker?: unknown; showSaveFilePicker?: unknown }
    : null
  return (
    !!w &&
    typeof w.showOpenFilePicker === 'function' &&
    typeof w.showSaveFilePicker === 'function' &&
    typeof indexedDB !== 'undefined'
  )
}

const MODEL_FILE_TYPES = [
  { description: 'Radical model', accept: { 'application/json': ['.radical', '.json'] } },
]

/** Prompt the user to choose a model file to open. Null if cancelled. */
export async function pickWebFileToOpen(): Promise<FsFileHandle | null> {
  const w = window as unknown as { showOpenFilePicker?: (o?: unknown) => Promise<FsFileHandle[]> }
  if (typeof w.showOpenFilePicker !== 'function') return null
  try {
    const [handle] = await w.showOpenFilePicker({ types: MODEL_FILE_TYPES, multiple: false })
    return handle ?? null
  } catch {
    return null // user dismissed the picker
  }
}

/** Prompt the user for a file to save a model into. Null if cancelled. */
export async function pickWebFileToSave(suggestedName: string): Promise<FsFileHandle | null> {
  const w = window as unknown as { showSaveFilePicker?: (o?: unknown) => Promise<FsFileHandle> }
  if (typeof w.showSaveFilePicker !== 'function') return null
  try {
    return await w.showSaveFilePicker({ suggestedName, types: MODEL_FILE_TYPES })
  } catch {
    return null // user dismissed the picker
  }
}

export async function readFileHandle(handle: FsFileHandle): Promise<string> {
  return (await handle.getFile()).text()
}

export async function writeFileHandle(handle: FsFileHandle, content: string): Promise<void> {
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
}

/** Confirm (and optionally request) read/write access to a stored handle. */
export async function verifyPermission(
  handle: FsDirHandle | FsFileHandle,
  mode: 'read' | 'readwrite',
  request: boolean,
): Promise<boolean> {
  try {
    if (handle.queryPermission && (await handle.queryPermission({ mode })) === 'granted') return true
    if (request && handle.requestPermission && (await handle.requestPermission({ mode })) === 'granted') {
      return true
    }
  } catch {
    /* older/partial implementations — treat as denied */
  }
  return false
}

/** Read a single file by its relative POSIX path (e.g. a lazily-loaded node
 *  body), without walking the rest of the tree. */
export async function readOneFileFromHandle(handle: FsDirHandle, relPath: string): Promise<string> {
  const parts = relPath.split('/')
  let dir = handle
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i])
  }
  const fileHandle = await dir.getFileHandle(parts[parts.length - 1])
  const file = await fileHandle.getFile()
  return file.text()
}

/** A model folder behind a directory handle, for an `MdFolderSession`. Only
 *  the manifest, the top-level sidecars and `nodes/**` are listed; hidden
 *  entries are ignored. Stamps are the files' lastModified + size. */
export function handleFolderStorage(root: FsDirHandle): MdFolderStorage {
  const stampOf = async (file: FsFileHandle): Promise<string> => {
    const f = await file.getFile()
    return `${f.lastModified}:${f.size}`
  }
  const dirFor = async (parts: string[], create: boolean): Promise<FsDirHandle> => {
    let dir = root
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create })
    return dir
  }
  // The files as the last listing found them: a read goes straight to the
  // file instead of through each of its folders again.
  let listed = new Map<string, FsFileHandle>()
  const cacheDir = MODEL_CACHE_DIR.split('/').slice(1)
  return {
    async readCache(name) {
      if (!MODEL_CACHE_NAMES.has(name)) return null
      try {
        let dir = await root.getDirectoryHandle(STATE_DIR)
        for (const part of cacheDir) dir = await dir.getDirectoryHandle(part)
        return await (await (await dir.getFileHandle(name)).getFile()).text()
      } catch {
        return null
      }
    },
    async writeCache(name, content) {
      if (!MODEL_CACHE_NAMES.has(name)) throw new Error(`not a cache file: ${name}`)
      let dir = await editorStateDirOf(root)
      for (const part of cacheDir) dir = await dir.getDirectoryHandle(part, { create: true })
      // The browser writes beside the file and swaps it in on close: a
      // reader never finds half a cache.
      await writeText(dir, name, content)
    },
    async list() {
      const files = new Map<string, FsFileHandle>()
      const walk = async (dir: FsDirHandle, rel: string): Promise<void> => {
        const dirs: Promise<void>[] = []
        for await (const [name, entry] of dir.entries()) {
          if (name.startsWith('.')) continue
          const child = rel ? `${rel}/${name}` : name
          if (entry.kind === 'directory') {
            if (rel || name === 'nodes') dirs.push(walk(entry as FsDirHandle, child))
          } else if (isMdFolderModelPath(child)) {
            files.set(child, entry as FsFileHandle)
          }
        }
        await Promise.all(dirs)
      }
      await walk(root, '')
      const paths = [...files.keys()].sort()
      const found = await readEach(paths, (path) => stampOf(files.get(path)!).catch(() => undefined))
      const stamps: Record<string, string> = {}
      paths.forEach((path, i) => { if (found[i] !== undefined) stamps[path] = found[i] }) // else gone meanwhile
      listed = files
      return stamps
    },
    async read(rel) {
      const file = listed.get(rel)
      if (file) {
        try { return await (await file.getFile()).text() } catch { /* moved or gone since: look it up */ }
      }
      return readOneFileFromHandle(root, rel)
    },
    async write(rel, content) {
      const parts = rel.split('/')
      const dir = await dirFor(parts.slice(0, -1), true)
      const file = await dir.getFileHandle(parts[parts.length - 1], { create: true })
      const writable = await file.createWritable()
      await writable.write(content)
      await writable.close()
      return stampOf(file)
    },
    async remove(rel) {
      const parts = rel.split('/')
      try {
        const dir = await dirFor(parts.slice(0, -1), false)
        await dir.removeEntry(parts[parts.length - 1])
      } catch {
        /* already gone */
      }
    },
  }
}

async function writeText(dir: FsDirHandle, name: string, content: string): Promise<void> {
  const writable = await (await dir.getFileHandle(name, { create: true })).createWritable()
  await writable.write(content)
  await writable.close()
}

/** Writes the canvas selection file (see canvasSelection) under the model
 *  folder's `.state/`, with the `.gitignore` that keeps it out of git. */
export async function writeSelectionToHandle(root: FsDirHandle, content: string): Promise<void> {
  await writeEditorStateToHandle(root, 'selection.json', content)
}

/** Writes the model's base (see modelBase) under `.state/`, as a Forge
 *  run does where git saved none. */
export async function writeModelBaseToHandle(root: FsDirHandle, content: string): Promise<void> {
  await writeEditorStateToHandle(root, 'base.json', content)
}

/** The model folder's `.state/`, made when missing, with the
 *  `.gitignore` that keeps it out of version control. */
async function editorStateDirOf(root: FsDirHandle): Promise<FsDirHandle> {
  const dir = await root.getDirectoryHandle(STATE_DIR, { create: true })
  try { await dir.getFileHandle('.gitignore') }
  catch { await writeText(dir, '.gitignore', SELECTION_GITIGNORE_CONTENT) }
  return dir
}

async function writeEditorStateToHandle(root: FsDirHandle, name: string, content: string): Promise<void> {
  await writeText(await editorStateDirOf(root), name, content)
}

/** A state file (`name` under the model folder's `.state/`), or under its
 *  old `.radical/` while `.state/` lacks it; null when there is none. */
async function readStateFromHandle(root: FsDirHandle, name: string): Promise<string | null> {
  for (const dirName of [STATE_DIR, OLD_STATE_DIR]) {
    try {
      const dir = await root.getDirectoryHandle(dirName)
      return await (await (await dir.getFileHandle(name)).getFile()).text()
    } catch { /* not there: the next place */ }
  }
  return null
}

/** The Forge run status file (see forgeRunStatus) of the model folder's
 *  state, or null when there is none. */
export async function readForgeRunFromHandle(root: FsDirHandle): Promise<string | null> {
  return readStateFromHandle(root, 'forge-run.json')
}

/** The Assay run status file (see assayRunStatus) of the model folder's
 *  state, or null when there is none. */
export async function readAssayRunFromHandle(root: FsDirHandle): Promise<string | null> {
  return readStateFromHandle(root, 'assay-run.json')
}

/** The agent activity file (see agentActivity) of the model folder's
 *  state, or null when there is none. */
export async function readAgentActivityFromHandle(root: FsDirHandle): Promise<string | null> {
  return readStateFromHandle(root, 'agent-activity.json')
}

/** The model's base (see modelBase) of the model folder's state, or null
 *  when there is none. */
export async function readModelBaseFromHandle(root: FsDirHandle): Promise<string | null> {
  return readStateFromHandle(root, 'base.json')
}

/** What a federation keeps beside the model: its deps.json and the other
 *  models fetched into `.state/federation.json`; each null when there is
 *  none. */
export async function readFederationFromHandle(root: FsDirHandle): Promise<{ deps: string | null; federation: string | null }> {
  let deps: string | null
  try { deps = await (await (await root.getFileHandle(DEPS_FILE)).getFile()).text() } catch { deps = null }
  return { deps, federation: await readStateFromHandle(root, FEDERATION_FILE.slice(STATE_DIR.length + 1)) }
}

/** Writes the repository's radical.json into its .radical/ folder (the
 *  handle kept), or into the .radical/ of a repository handle kept by an
 *  earlier version. */
export async function writeRepositoryFileToHandle(repository: FsDirHandle, content: string): Promise<void> {
  const dir = repository.name === '.radical' ? repository : await repository.getDirectoryHandle('.radical', { create: true })
  await writeText(dir, 'radical.json', content)
}

/** What `radical check` and `radical sense` keep beside the model:
 *  `.state/test-results.json`, `.state/measurements.json`,
 *  `.state/ci-fetch.json` and the
 *  model's check.json and reviews.json, and with the repository's .radical/
 *  folder (`repository`) its radical.json; each null when there is none. */
export async function readCheckFilesFromHandle(root: FsDirHandle, repository?: FsDirHandle | null): Promise<{ results: string | null; measurements: string | null; ciFetch: string | null; config: string | null; reviews: string | null; repository: string | null }> {
  const text = async (dir: FsDirHandle, name: string): Promise<string | null> => {
    try { return await (await (await dir.getFileHandle(name)).getFile()).text() } catch { return null }
  }
  return {
    results: await readStateFromHandle(root, 'test-results.json'),
    measurements: await readStateFromHandle(root, 'measurements.json'),
    ciFetch: await readStateFromHandle(root, 'ci-fetch.json'),
    config: await text(root, 'check.json'),
    // The repository's .radical/reviews.json, else the model folder's.
    reviews: (repository ? await text(repository.name === '.radical' ? repository : await repository.getDirectoryHandle('.radical').catch(() => repository), 'reviews.json') : null) ?? await text(root, 'reviews.json'),
    // The repository's .radical/ beside the model: its mapping. A handle
    // kept before .radical/ was kept is the repository's own.
    repository: repository
      ? await text(repository, 'radical.json') ?? await repository.getDirectoryHandle('.radical').then((dir) => text(dir, 'radical.json'), () => null)
      : null,
  }
}

/** The findings folder of the repository whose .radical/ folder (or, kept
 *  by an earlier version, whose root) is `repository`, as its Crucible
 *  settings name it; null without settings, or for a folder this handle
 *  cannot reach (outside .radical/ when only .radical/ is kept). */
async function findingsFolderHandle(repository: FsDirHandle, create = false): Promise<{ dir: FsDirHandle | null; path: string } | null> {
  const isRadical = repository.name === '.radical'
  const text = async (dir: FsDirHandle | null, name: string): Promise<string | null> => {
    if (!dir) return null
    try { return await (await (await dir.getFileHandle(name)).getFile()).text() } catch { return null }
  }
  const sub = async (dir: FsDirHandle | null, parts: string[]): Promise<FsDirHandle | null> => {
    for (const part of parts) {
      if (!dir) return null
      dir = await dir.getDirectoryHandle(part, create ? { create: true } : undefined).catch(() => null)
    }
    return dir
  }
  const radical = isRadical ? repository : await repository.getDirectoryHandle('.radical').catch(() => null)
  let settings = await text(await sub(radical, ['crucible']), 'crucible.json')
  let old = false
  if (settings === null && !isRadical) { settings = await text(repository, 'crucible.json'); old = settings !== null }
  if (settings === null) return null
  const path = findingsFolderOf(settings, old)
  const parts = path.split('/').filter((p) => p && p !== '.')
  if (parts.some((p) => p === '..')) return null
  if (isRadical) {
    if (parts[0] !== '.radical') return null
    return { dir: await sub(repository, parts.slice(1)), path }
  }
  return { dir: await sub(repository, parts), path }
}

/** Crucible's findings of the repository (see findingsFolderHandle): each
 *  F-0001.md's text by id, and the folder's path; null without settings. */
export async function readFindingsFromHandle(repository: FsDirHandle): Promise<{ folder: string; files: Record<string, string>; suites: Record<string, string> } | null> {
  const folder = await findingsFolderHandle(repository)
  if (!folder) return null
  // The suite specs, .radical/crucible/suites/*.json.
  const suites: Record<string, string> = {}
  const radical = repository.name === '.radical' ? repository : await repository.getDirectoryHandle('.radical').catch(() => null)
  const suitesDir = radical ? await radical.getDirectoryHandle('crucible').then((d) => d.getDirectoryHandle('suites')).catch(() => null) : null
  if (suitesDir) {
    const names: string[] = []
    for await (const [name, entry] of suitesDir.entries()) if (entry.kind === 'file' && name.endsWith('.json')) names.push(name)
    for (const name of names.sort()) {
      try { suites[`.radical/crucible/suites/${name}`] = await (await (await suitesDir.getFileHandle(name)).getFile()).text() } catch { /* gone meanwhile */ }
    }
  }
  const files: Record<string, string> = {}
  if (folder.dir) {
    const names: string[] = []
    for await (const [name, entry] of folder.dir.entries()) if (entry.kind === 'file' && FINDING_FILE.test(name)) names.push(name)
    for (const name of names.sort()) {
      try { files[name.slice(0, -3)] = await (await (await folder.dir.getFileHandle(name)).getFile()).text() } catch { /* gone meanwhile */ }
    }
  }
  return { folder: folder.path, files, suites }
}

/** Writes finding `id`'s file, only while it holds `expected`; else what it holds now. */
export async function writeFindingToHandle(repository: FsDirHandle, id: string, content: string, expected: string): Promise<{ written: true } | { written: false; current: string | null }> {
  if (!FINDING_FILE.test(`${id}.md`)) throw new Error(`Not a finding id: ${id}`)
  const folder = await findingsFolderHandle(repository)
  if (!folder?.dir) throw new Error('Studio cannot reach the repository\'s findings folder.')
  let current: string | null
  try { current = await (await (await folder.dir.getFileHandle(`${id}.md`)).getFile()).text() } catch { current = null }
  if (current !== expected) return { written: false, current }
  await writeText(folder.dir, `${id}.md`, content)
  return { written: true }
}

/** Writes the model's check.json, as the Inspector's Settings save it. */
export async function writeCheckConfigToHandle(root: FsDirHandle, content: string): Promise<void> {
  await writeText(root, 'check.json', content)
}

// ─── IndexedDB handle persistence ────────────────────────────────────────────

const DB_NAME = 'radical-fs'
const DB_VERSION = 1
const STORE = 'handles'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveHandle(key: string, handle: FsDirHandle | FsFileHandle): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(handle, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

/** The handle stored under `key`: a directory for a folder document, a file
 *  for a file document. */
export async function loadHandle<H extends FsDirHandle | FsFileHandle = FsDirHandle>(key: string): Promise<H | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDb()
  try {
    return await new Promise<H | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(key)
      req.onsuccess = () => resolve((req.result as H) ?? null)
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

export async function removeHandle(key: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
